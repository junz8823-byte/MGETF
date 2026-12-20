"""MGETF daily offline data, quant analytics, AI briefing, and static JSON pipeline CLI.

Usage:
    cd pipeline && uv run python -m src.main \
        --config ../config/etfs.json \
        --state-dir <state-dir> \
        --output-dir <output-dir> \
        [--date YYYY-MM-DD] [--force] [--skip-ai] [--is-final-attempt]
"""

from __future__ import annotations

import argparse
import json
import logging
import os
import sys
import time
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any

import pandas as pd

from src import SCHEMA_VERSION
from src.ai_summary import generate_ai_brief
from src.analytics.metrics import compute_etf_snapshot, select_focus_top8
from src.analytics.regime import compute_market_regime
from src.calendar_guard import (
    SessionInfo,
    fetch_spy_sentinel_dates,
    plan_execution,
    resolve_target_date,
)
from src.exporter import (
    DEFAULT_SCHEMA_DIR,
    REPO_ROOT,
    build_history_groups,
    export_snapshot_bundle,
    load_existing_history_groups,
    load_existing_snapshot,
    write_skip_deploy,
)
from src.fetchers import create_http_session
from src.fetchers.flows_aux import (
    fetch_farside_flows,
    fetch_ici_weekly,
    load_aux_cache,
    save_aux_cache,
)
from src.fetchers.macro import build_spot_indices, fetch_macro_data
from src.fetchers.news import fetch_news
from src.fetchers.quotes import (
    FailClosedError,
    all_universe_tickers,
    build_stale_inheritance,
    enforce_fail_closed,
    fetch_quotes_batch,
)
from src.models import (
    DailySnapshot,
    UniverseConfig,
    compute_overall_health,
)

logger = logging.getLogger("mgetf.pipeline")

DEFAULT_CONFIG_PATH = REPO_ROOT / "config" / "etfs.json"


class MonotonicityViolationError(RuntimeError):
    """Raised if partial patch reduces fresh ticker coverage below existing snapshot."""


def _configure_logging() -> None:
    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
        datefmt="%Y-%m-%dT%H:%M:%SZ",
    )


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="MGETF offline US ETF analytics & snapshot pipeline")
    parser.add_argument(
        "--config",
        type=Path,
        default=DEFAULT_CONFIG_PATH,
        help="Path to config/etfs.json SSOT (default: ../config/etfs.json)",
    )
    parser.add_argument(
        "--state-dir",
        type=Path,
        required=True,
        help="State directory containing prior public_data/ and cache/macro_aux.json",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        required=True,
        help="Output directory where manifest/latest/archive/history JSONs are written",
    )
    parser.add_argument(
        "--date",
        type=str,
        default=None,
        help="Explicit target US trade date (YYYY-MM-DD)",
    )
    parser.add_argument(
        "--force",
        action="store_true",
        help="Force full rebuild even if today's snapshot exists or today is non-trading day",
    )
    parser.add_argument(
        "--skip-ai",
        action="store_true",
        help="Skip Gemini API call and emit deterministic template briefing",
    )
    parser.add_argument(
        "--is-final-attempt",
        action="store_true",
        help="Mark run as final daily attempt (08:37 BJT): hard exit 1 if SPY not settled",
    )
    return parser.parse_args(argv)


def _load_config(config_path: Path) -> UniverseConfig:
    resolved = config_path if config_path.is_absolute() else (Path.cwd() / config_path).resolve()
    if not resolved.exists() and DEFAULT_CONFIG_PATH.exists():
        resolved = DEFAULT_CONFIG_PATH
    raw = json.loads(resolved.read_text(encoding="utf-8"))
    return UniverseConfig.model_validate(raw)


def _build_quotes_health(
    *,
    config: UniverseConfig,
    stale_tickers: list[dict[str, Any]],
) -> dict[str, Any]:
    total_universe = len(config.etfs) + len(config.watchlist_extra) + len(config.indices)
    stale_core = sum(1 for s in stale_tickers if s["pool"] == "core")
    core_total = len(config.etfs)
    core_fresh = max(0, core_total - stale_core)
    total_fresh = max(0, total_universe - len(stale_tickers))
    status = "ok" if len(stale_tickers) == 0 else "partial_stale"
    return {
        "status": status,
        "coverage": f"{total_fresh}/{total_universe}",
        "core_fresh": core_fresh,
        "core_total": core_total,
        "source": "yfinance",
    }


def _run_full_mode(
    *,
    config: UniverseConfig,
    session_info: SessionInfo,
    existing_snapshot: DailySnapshot | None,
    state_dir: Path,
    output_dir: Path,
    session: Any,
    skip_ai: bool,
    now_utc: datetime,
) -> int:
    target_d = session_info.target_date
    target_str = target_d.isoformat()
    target_ts = pd.Timestamp(target_d)
    generated_at = now_utc.strftime("%Y-%m-%dT%H:%M:%SZ")

    tickers, index_tickers = all_universe_tickers(config)
    logger.info("Starting FULL pipeline for %s (%d tickers, session=%s, flags=%s)",
                target_str, len(tickers), session_info.market_session, session_info.calendar_flags)

    quote_res = fetch_quotes_batch(
        tickers=tickers,
        index_tickers=index_tickers,
        target_date=target_d,
        session=session,
    )
    core_fresh, core_total = enforce_fail_closed(
        fresh_tickers=quote_res.fresh_tickers,
        config=config,
    )
    logger.info("Quotes fetched: fresh=%d/%d (core=%d/%d), failed=%d",
                len(quote_res.fresh_tickers), len(tickers), core_fresh, core_total, len(quote_res.failed_tickers))

    inherited_etfs, inherited_indices, stale_records = build_stale_inheritance(
        failed_tickers=quote_res.failed_tickers,
        config=config,
        existing_snapshot=existing_snapshot,
        target_date_str=target_str,
    )

    spy_df = quote_res.frames["SPY"]
    all_etf_cfgs = list(config.etfs) + list(config.watchlist_extra)
    etf_items: list[dict[str, Any]] = []
    for cfg_item in all_etf_cfgs:
        tk = cfg_item.ticker
        if tk in quote_res.frames:
            etf_items.append(
                compute_etf_snapshot(
                    etf=cfg_item,
                    df=quote_res.frames[tk],
                    spy_df=spy_df,
                    as_of_ts=target_ts,
                    market_session=session_info.market_session,
                    calendar_flags=session_info.calendar_flags,
                    partial_week=session_info.is_partial_week,
                )
            )
        elif tk in inherited_etfs:
            etf_items.append(inherited_etfs[tk])

    etf_map = {e["ticker"]: e for e in etf_items}

    # Macro & spot indices
    aux_cache = load_aux_cache(state_dir)
    fred_key = os.environ.get("FRED_API_KEY")
    macro_out = fetch_macro_data(
        config=config,
        target_date=target_d,
        frames=quote_res.frames,
        session=session,
        fred_api_key=fred_key,
        cached_macro=aux_cache.get("macro_last_valid"),
    )
    spot_indices, updated_idx_refs = build_spot_indices(
        index_configs=list(config.indices),
        frames=quote_res.frames,
        inherited_indices=inherited_indices,
        treasury_refs=macro_out.treasury_refs,
        cached_index_refs=aux_cache.get("index_refs") or {},
        target_date_str=target_str,
    )
    market_regime = compute_market_regime(
        etf_map=etf_map,
        indices=spot_indices,
        macro_series=macro_out.macro_series,
    )

    # Best-Effort Aux Flows (completely isolated)
    ici_obj, ici_health, ici_cache_weeks = fetch_ici_weekly(
        target_date=target_d,
        session=session,
        cache=aux_cache,
        now_utc=now_utc,
    )
    farside_obj, farside_health, farside_cache = fetch_farside_flows(
        target_date=target_d,
        session=session,
        cache=aux_cache,
    )
    aux_cache["macro_last_valid"] = macro_out.cache_update
    aux_cache["index_refs"] = updated_idx_refs
    if ici_cache_weeks is not None:
        aux_cache["ici_weeks"] = ici_cache_weeks
    if farside_cache is not None:
        aux_cache["farside"] = farside_cache
    save_aux_cache(state_dir, aux_cache)

    # News
    focus_etfs = select_focus_top8(etf_items)
    focus_tickers = [e["ticker"] for e in focus_etfs]
    finnhub_key = os.environ.get("FINNHUB_API_KEY")
    news_items, news_health = fetch_news(
        config=config,
        focus_tickers=focus_tickers,
        target_date=target_d,
        session=session,
        finnhub_api_key=finnhub_key,
        now_utc=now_utc,
    )

    # AI summary (or deterministic template)
    ai_res = generate_ai_brief(
        as_of_date=target_str,
        market_session=session_info.market_session,
        calendar_flags=session_info.calendar_flags,
        market_regime=market_regime,
        etfs=etf_items,
        news=news_items,
        api_key=os.environ.get("GEMINI_API_KEY"),
        skip_ai=skip_ai,
    )

    quotes_health = _build_quotes_health(config=config, stale_tickers=stale_records)
    overall = compute_overall_health(
        quotes_status=quotes_health["status"],
        macro_status=macro_out.macro_health["status"],
        news_status=news_health["status"],
        ai_status=ai_res.ai_health["status"],
    )

    snapshot_dict = {
        "meta": {
            "schema_version": SCHEMA_VERSION,
            "as_of_date": target_str,
            "generated_at": generated_at,
            "build_hash": "000000000000",
            "market_session": session_info.market_session,
            "calendar_flags": session_info.calendar_flags,
            "stale_tickers": stale_records,
            "data_health": {
                "overall": overall,
                "quotes": quotes_health,
                "macro": macro_out.macro_health,
                "flows_ici": ici_health,
                "flows_farside": farside_health,
                "news": news_health,
                "ai": ai_res.ai_health,
            },
        },
        "market_regime": market_regime,
        "ai_brief": ai_res.ai_brief,
        "etfs": etf_items,
        "aux_flows": {
            "ici_weekly": ici_obj,
            "farside": farside_obj,
        },
        "news": ai_res.enriched_news,
    }

    prev_histories = load_existing_history_groups(state_dir)
    history_groups = build_history_groups(
        config=config,
        as_of_date=target_str,
        frames=quote_res.frames,
        prev_histories=prev_histories,
        present_etf_tickers=set(etf_map.keys()),
    )

    manifest = export_snapshot_bundle(
        snapshot_dict=snapshot_dict,
        history_groups=history_groups,
        state_dir=state_dir,
        output_dir=output_dir,
        schema_dir=DEFAULT_SCHEMA_DIR,
        frames=quote_res.frames,
    )
    logger.info(
        "FULL export completed: as_of=%s, build_hash=%s, overall=%s, quotes=%s, macro=%s, news=%s(%d), ai=%s, archives=%d",
        manifest.latest_date,
        manifest.build_hash,
        overall,
        quotes_health["coverage"],
        macro_out.macro_health["status"],
        news_health["status"],
        news_health["count"],
        ai_res.ai_health["status"],
        len(manifest.available_dates),
    )
    return 0


def run_partial_patch_mode(
    *,
    config: UniverseConfig,
    session_info: SessionInfo,
    existing_snapshot: DailySnapshot,
    patch_tickers: list[str],
    patch_macro: bool,
    patch_news: bool,
    patch_ai: bool,
    patch_ici: bool,
    patch_farside: bool,
    state_dir: Path,
    output_dir: Path,
    session: Any,
    skip_ai: bool,
    now_utc: datetime,
    quote_fetch_fn: Any = fetch_quotes_batch,
) -> int:
    """Execute surgical 08:37 partial-patch mode with monotonicity gate and in-memory recomputation."""
    target_d = session_info.target_date
    target_str = target_d.isoformat()
    target_ts = pd.Timestamp(target_d)
    generated_at = now_utc.strftime("%Y-%m-%dT%H:%M:%SZ")

    prev_data = existing_snapshot.model_dump(mode="json", by_alias=True)
    prev_core_fresh = existing_snapshot.meta.data_health.quotes.core_fresh
    total_universe = len(config.etfs) + len(config.watchlist_extra) + len(config.indices)
    prev_total_fresh = total_universe - len(existing_snapshot.meta.stale_tickers)

    etf_map: dict[str, dict[str, Any]] = {e["ticker"]: dict(e) for e in prev_data["etfs"]}
    indices_map: dict[str, dict[str, Any]] = {
        i["ticker"]: dict(i) for i in prev_data["market_regime"]["indices"]
    }
    stale_map: dict[str, dict[str, Any]] = {
        s["ticker"]: dict(s) for s in prev_data["meta"]["stale_tickers"]
    }

    macro_series = list(prev_data["market_regime"]["macro_series"])
    macro_health = dict(prev_data["meta"]["data_health"]["macro"])
    ici_obj = dict(prev_data["aux_flows"]["ici_weekly"])
    ici_health = dict(prev_data["meta"]["data_health"]["flows_ici"])
    farside_obj = dict(prev_data["aux_flows"]["farside"])
    farside_health = dict(prev_data["meta"]["data_health"]["flows_farside"])
    news_items = list(prev_data["news"])
    news_health = dict(prev_data["meta"]["data_health"]["news"])
    ai_brief = dict(prev_data["ai_brief"])
    ai_health = dict(prev_data["meta"]["data_health"]["ai"])

    aux_cache = load_aux_cache(state_dir)
    patched_frames: dict[str, pd.DataFrame] = {}
    any_material_change = False

    # 1. Surgical quote patch ONLY for patch_tickers (never already-fresh tickers, never triggered by farside)
    all_etf_cfgs = {e.ticker: e for e in (list(config.etfs) + list(config.watchlist_extra))}
    idx_cfgs = {i.ticker: i for i in config.indices}
    index_tickers = set(idx_cfgs.keys())

    if patch_tickers:
        logger.info("Partial-patch refetching %d stale tickers: %s", len(patch_tickers), patch_tickers)
        q_res = quote_fetch_fn(
            tickers=list(patch_tickers),
            index_tickers=index_tickers,
            target_date=target_d,
            session=session,
        )
        recovered_etfs = [t for t in patch_tickers if t in q_res.fresh_tickers and t in all_etf_cfgs]
        recovered_idxs = [t for t in patch_tickers if t in q_res.fresh_tickers and t in idx_cfgs]

        spy_df: pd.DataFrame | None = q_res.frames.get("SPY")
        if recovered_etfs and spy_df is None:
            spy_res = quote_fetch_fn(
                tickers=["SPY"],
                index_tickers=index_tickers,
                target_date=target_d,
                session=session,
            )
            spy_df = spy_res.frames.get("SPY")

        for tk in recovered_etfs:
            if spy_df is None or spy_df.empty:
                logger.warning("Cannot recompute recovered ETF %s without SPY reference; skipping", tk)
                continue
            etf_map[tk] = compute_etf_snapshot(
                etf=all_etf_cfgs[tk],
                df=q_res.frames[tk],
                spy_df=spy_df,
                as_of_ts=target_ts,
                market_session=session_info.market_session,
                calendar_flags=session_info.calendar_flags,
                partial_week=session_info.is_partial_week,
            )
            stale_map.pop(tk, None)
            patched_frames[tk] = q_res.frames[tk]
            any_material_change = True

        if recovered_idxs:
            rebuilt_idxs, updated_idx_refs = build_spot_indices(
                index_configs=[idx_cfgs[t] for t in recovered_idxs],
                frames=q_res.frames,
                inherited_indices={},
                treasury_refs={},
                cached_index_refs=aux_cache.get("index_refs") or {},
                target_date_str=target_str,
            )
            aux_cache["index_refs"] = updated_idx_refs
            for item in rebuilt_idxs:
                indices_map[item["ticker"]] = item
                stale_map.pop(item["ticker"], None)
                any_material_change = True

    # Enforce strict monotonicity gate: new_fresh_count >= prev_fresh_count
    new_stale_records = sorted(stale_map.values(), key=lambda x: x["ticker"])
    new_quotes_health = _build_quotes_health(config=config, stale_tickers=new_stale_records)
    new_total_fresh = total_universe - len(new_stale_records)
    if new_quotes_health["core_fresh"] < prev_core_fresh or new_total_fresh < prev_total_fresh:
        raise MonotonicityViolationError(
            f"Partial patch violated monotonicity: core {new_quotes_health['core_fresh']} < {prev_core_fresh} "
            f"or total {new_total_fresh} < {prev_total_fresh}"
        )

    # Canonical ETF order
    ordered_etfs = [
        etf_map[e.ticker]
        for e in (list(config.etfs) + list(config.watchlist_extra))
        if e.ticker in etf_map
    ]
    ordered_indices = [indices_map[i.ticker] for i in config.indices]

    # 2. Macro patch (if needed)
    if patch_macro:
        macro_frames = dict(patched_frames)
        # Reconstruct HYG/IEF Close series from existing fixed_income history if not refetched
        fi_hist = load_existing_history_groups(state_dir).get("fixed_income")
        if fi_hist is not None:
            h_idx = pd.DatetimeIndex([pd.Timestamp(d) for d in fi_hist.dates])
            for sym in ("HYG", "IEF"):
                if sym not in macro_frames and sym in fi_hist.series:
                    s = pd.Series(fi_hist.series[sym].close, index=h_idx, dtype=float).dropna()
                    if not s.empty:
                        macro_frames[sym] = pd.DataFrame({"Close": s})
        macro_out = fetch_macro_data(
            config=config,
            target_date=target_d,
            frames=macro_frames,
            session=session,
            fred_api_key=os.environ.get("FRED_API_KEY"),
            cached_macro=aux_cache.get("macro_last_valid"),
        )
        if macro_out.macro_series != macro_series:
            macro_series = macro_out.macro_series
            macro_health = macro_out.macro_health
            aux_cache["macro_last_valid"] = macro_out.cache_update
            any_material_change = True

    # 3. Aux flows patch (strictly isolated, never touches quotes)
    if patch_ici:
        new_ici, new_ici_h, ici_weeks = fetch_ici_weekly(
            target_date=target_d,
            session=session,
            cache=aux_cache,
            now_utc=now_utc,
            force_refresh=True,
        )
        if ici_weeks is not None:
            aux_cache["ici_weeks"] = ici_weeks
        if new_ici != ici_obj:
            ici_obj = new_ici
            ici_health = new_ici_h
            any_material_change = True

    if patch_farside:
        new_fs, new_fs_h, fs_cache = fetch_farside_flows(
            target_date=target_d,
            session=session,
            cache=aux_cache,
        )
        if fs_cache is not None:
            aux_cache["farside"] = fs_cache
        if new_fs != farside_obj:
            farside_obj = new_fs
            farside_health = new_fs_h
            any_material_change = True

    save_aux_cache(state_dir, aux_cache)

    # 4. Recompute market_regime in-memory
    market_regime = compute_market_regime(
        etf_map=etf_map,
        indices=ordered_indices,
        macro_series=macro_series,
    )

    # 5. News patch (if degraded)
    if patch_news:
        focus_tickers = [e["ticker"] for e in select_focus_top8(ordered_etfs)]
        new_news, new_news_h = fetch_news(
            config=config,
            focus_tickers=focus_tickers,
            target_date=target_d,
            session=session,
            finnhub_api_key=os.environ.get("FINNHUB_API_KEY"),
            now_utc=now_utc,
        )
        if new_news_h["count"] >= news_health["count"] and new_news != news_items:
            news_items = new_news
            news_health = new_news_h
            any_material_change = True

    # 6. AI retry (if previous AI errored)
    if patch_ai:
        ai_res = generate_ai_brief(
            as_of_date=target_str,
            market_session=session_info.market_session,
            calendar_flags=session_info.calendar_flags,
            market_regime=market_regime,
            etfs=ordered_etfs,
            news=news_items,
            api_key=os.environ.get("GEMINI_API_KEY"),
            skip_ai=skip_ai,
        )
        if ai_res.ai_health["status"] != "fallback_template_error":
            ai_brief = ai_res.ai_brief
            ai_health = ai_res.ai_health
            news_items = ai_res.enriched_news
            any_material_change = True

    if not any_material_change:
        logger.info("Partial-patch produced no new data for %s; skipping redeploy", target_str)
        write_skip_deploy(output_dir, f"partial_patch_no_change:{target_str}")
        return 0

    overall = compute_overall_health(
        quotes_status=new_quotes_health["status"],
        macro_status=macro_health["status"],
        news_status=news_health["status"],
        ai_status=ai_health["status"],
    )

    snapshot_dict = {
        "meta": {
            "schema_version": SCHEMA_VERSION,
            "as_of_date": target_str,
            "generated_at": generated_at,
            "build_hash": "000000000000",
            "market_session": session_info.market_session,
            "calendar_flags": session_info.calendar_flags,
            "stale_tickers": new_stale_records,
            "data_health": {
                "overall": overall,
                "quotes": new_quotes_health,
                "macro": macro_health,
                "flows_ici": ici_health,
                "flows_farside": farside_health,
                "news": news_health,
                "ai": ai_health,
            },
        },
        "market_regime": market_regime,
        "ai_brief": ai_brief,
        "etfs": ordered_etfs,
        "aux_flows": {
            "ici_weekly": ici_obj,
            "farside": farside_obj,
        },
        "news": news_items,
    }

    prev_histories = load_existing_history_groups(state_dir)
    history_groups = build_history_groups(
        config=config,
        as_of_date=target_str,
        frames=patched_frames,
        prev_histories=prev_histories,
        present_etf_tickers=set(etf_map.keys()),
    )

    manifest = export_snapshot_bundle(
        snapshot_dict=snapshot_dict,
        history_groups=history_groups,
        state_dir=state_dir,
        output_dir=output_dir,
        schema_dir=DEFAULT_SCHEMA_DIR,
    )
    logger.info(
        "PARTIAL-PATCH completed: as_of=%s, build_hash=%s, quotes=%s, overall=%s",
        manifest.latest_date,
        manifest.build_hash,
        new_quotes_health["coverage"],
        overall,
    )
    return 0


def run_pipeline(args: argparse.Namespace) -> int:
    t0 = time.monotonic()
    now_utc = datetime.now(UTC)
    config = _load_config(args.config)
    existing_snapshot = load_existing_snapshot(args.state_dir)
    session = create_http_session()

    try:
        spy_dates: list[date] = fetch_spy_sentinel_dates(session)
        logger.info("SPY 5d sentinel dates: %s", [d.isoformat() for d in spy_dates])

        session_info, skip_reason = resolve_target_date(
            explicit_date=args.date,
            now_utc=now_utc,
            force=args.force,
            spy_dates=spy_dates,
        )
        plan = plan_execution(
            session_info=session_info,
            skip_reason=skip_reason,
            spy_dates=spy_dates,
            existing_snapshot=existing_snapshot,
            force=args.force,
            is_final_attempt=args.is_final_attempt,
            skip_ai=args.skip_ai,
            has_gemini_key=bool((os.environ.get("GEMINI_API_KEY") or "").strip()),
            now_utc=now_utc,
        )
        logger.info("Execution plan: mode=%s target=%s reason=%s", plan.mode, plan.target_date, plan.reason)

        if plan.mode == "skip":
            write_skip_deploy(args.output_dir, plan.reason)
            logger.info("Graceful skip (%s); wrote .skip_deploy (%.1fs)", plan.reason, time.monotonic() - t0)
            return 0

        if plan.mode == "fail":
            logger.error("Hard failure (%s); exiting 1 (%.1fs)", plan.reason, time.monotonic() - t0)
            return 1

        assert session_info is not None
        if plan.mode == "full":
            rc = _run_full_mode(
                config=config,
                session_info=session_info,
                existing_snapshot=existing_snapshot,
                state_dir=args.state_dir,
                output_dir=args.output_dir,
                session=session,
                skip_ai=args.skip_ai,
                now_utc=now_utc,
            )
            logger.info("Pipeline finished in %.1fs (rc=%d)", time.monotonic() - t0, rc)
            return rc

        assert existing_snapshot is not None
        rc = run_partial_patch_mode(
            config=config,
            session_info=session_info,
            existing_snapshot=existing_snapshot,
            patch_tickers=plan.patch_tickers,
            patch_macro=plan.patch_macro,
            patch_news=plan.patch_news,
            patch_ai=plan.patch_ai,
            patch_ici=plan.patch_ici,
            patch_farside=plan.patch_farside,
            state_dir=args.state_dir,
            output_dir=args.output_dir,
            session=session,
            skip_ai=args.skip_ai,
            now_utc=now_utc,
        )
        logger.info("Pipeline finished in %.1fs (rc=%d)", time.monotonic() - t0, rc)
        return rc
    except (FailClosedError, MonotonicityViolationError) as exc:
        logger.error("Pipeline gate aborted: %s", exc)
        return 1
    finally:
        try:
            session.close()
        except Exception:
            pass


def main(argv: list[str] | None = None) -> int:
    _configure_logging()
    args = parse_args(argv)
    return run_pipeline(args)


if __name__ == "__main__":
    sys.exit(main())
