"""Static JSON exporter, 9-group SPY-aligned history reindexer, 60-day archive pruner, and 3-schema validator."""

from __future__ import annotations

import hashlib
import json
import logging
import math
import re
from pathlib import Path
from typing import Any

import jsonschema
import numpy as np
import pandas as pd

from src import SCHEMA_VERSION
from src.models import (
    ALL_HISTORY_GROUPS,
    DailySnapshot,
    EtfConfigItem,
    HistoryGroup,
    HistoryGroupId,
    Manifest,
    UniverseConfig,
)

logger = logging.getLogger(__name__)

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_SCHEMA_DIR = REPO_ROOT / "config" / "schemas"
ARCHIVE_FILENAME_RE = re.compile(r"^(\d{4}-\d{2}-\d{2})\.json$")
MAX_ARCHIVE_FILES = 60
MAX_HISTORY_DAYS = 252
DAILY_CANDLE_DAYS = 504
SKIP_DEPLOY_FILENAME = ".skip_deploy"


def dump_strict_json(obj: Any, *, pretty: bool = False) -> str:
    """Serialize JSON forbidding NaN / Infinity."""
    if pretty:
        return json.dumps(obj, ensure_ascii=False, indent=2, allow_nan=False) + "\n"
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n"


def _reject_nan_constant(const: str) -> Any:
    raise ValueError(f"Illegal non-JSON constant encountered: {const}")


def load_strict_json(path: Path) -> Any:
    return json.loads(path.read_text(encoding="utf-8"), parse_constant=_reject_nan_constant)


def resolve_state_public_dir(state_dir: Path) -> Path:
    """Support both `<state-dir>/public_data/` (data-state layout) and flat `<state-dir>/`."""
    nested = state_dir / "public_data"
    if (nested / "latest.json").exists() or (nested / "manifest.json").exists() or nested.exists():
        return nested
    if (state_dir / "latest.json").exists() or (state_dir / "manifest.json").exists():
        return state_dir
    return nested


def load_existing_snapshot(state_dir: Path) -> DailySnapshot | None:
    pub = resolve_state_public_dir(state_dir)
    latest_path = pub / "latest.json"
    if not latest_path.exists():
        return None
    try:
        return DailySnapshot.model_validate(load_strict_json(latest_path))
    except Exception as exc:
        logger.warning("Failed to load existing snapshot %s: %s", latest_path, exc)
        return None


def load_existing_history_groups(state_dir: Path) -> dict[HistoryGroupId, HistoryGroup]:
    pub = resolve_state_public_dir(state_dir)
    hist_dir = pub / "history"
    loaded: dict[HistoryGroupId, HistoryGroup] = {}
    if not hist_dir.exists():
        return loaded
    for grp in ALL_HISTORY_GROUPS:
        p = hist_dir / f"{grp}.json"
        if not p.exists():
            continue
        try:
            loaded[grp] = HistoryGroup.model_validate(load_strict_json(p))
        except Exception as exc:
            logger.warning("Failed to load existing history group %s: %s", p, exc)
    return loaded


def write_skip_deploy(output_dir: Path, reason: str) -> Path:
    """Create `<output-dir>/.skip_deploy` sentinel with single-line reason."""
    output_dir.mkdir(parents=True, exist_ok=True)
    sentinel = output_dir / SKIP_DEPLOY_FILENAME
    sentinel.write_text(f"{reason.strip()}\n", encoding="utf-8")
    return sentinel


def clear_skip_deploy(output_dir: Path) -> None:
    sentinel = output_dir / SKIP_DEPLOY_FILENAME
    if sentinel.exists():
        sentinel.unlink()


def _series_from_fresh_df(
    df: pd.DataFrame,
    target_dates_idx: pd.DatetimeIndex,
) -> dict[str, Any]:
    """Compute 200MA on full 2Y series, then strictly reindex onto SPY's <=252 dates."""
    ma200_full = df["Close"].rolling(200, min_periods=200).mean()
    close_aligned = df["Close"].reindex(target_dates_idx)
    ma200_aligned = ma200_full.reindex(target_dates_idx)
    vol_aligned = df["Volume"].reindex(target_dates_idx)

    close_list: list[float | None] = []
    for v in close_aligned:
        if pd.notna(v) and math.isfinite(float(v)) and float(v) > 0.0:
            close_list.append(round(float(v), 2))
        else:
            close_list.append(None)

    ma200_list: list[float | None] = []
    for v in ma200_aligned:
        if pd.notna(v) and math.isfinite(float(v)) and float(v) > 0.0:
            ma200_list.append(round(float(v), 2))
        else:
            ma200_list.append(None)

    vol_list: list[int | None] = []
    for v in vol_aligned:
        if pd.notna(v) and math.isfinite(float(v)) and float(v) >= 0.0:
            vol_list.append(int(round(float(v))))
        else:
            vol_list.append(None)

    valid_closes = [v for v in close_list if v is not None]
    high_52w = max(valid_closes) if valid_closes else None
    return {
        "close": close_list,
        "ma200": ma200_list,
        "volume": vol_list,
        "high_52w": high_52w,
    }


def reindex_stale_history_series(
    prev_dates: list[str],
    prev_series: dict[str, Any],
    new_dates: list[str],
) -> dict[str, Any]:
    """Strictly reindex a stale ticker's historical arrays by date map onto `new_dates` (missing => None).

    NEVER copies stale arrays positionally, preventing 1-day-per-miss misalignment drift.
    """
    prev_close = prev_series.get("close") or []
    prev_ma200 = prev_series.get("ma200") or []
    prev_vol = prev_series.get("volume") or []

    close_by_d = {d: prev_close[i] for i, d in enumerate(prev_dates) if i < len(prev_close)}
    ma200_by_d = {d: prev_ma200[i] for i, d in enumerate(prev_dates) if i < len(prev_ma200)}
    vol_by_d = {d: prev_vol[i] for i, d in enumerate(prev_dates) if i < len(prev_vol)}

    new_close = [close_by_d.get(d, None) for d in new_dates]
    new_ma200 = [ma200_by_d.get(d, None) for d in new_dates]
    new_vol = [vol_by_d.get(d, None) for d in new_dates]
    valid_closes = [v for v in new_close if v is not None and v > 0]
    high_52w = max(valid_closes) if valid_closes else None

    return {
        "close": new_close,
        "ma200": new_ma200,
        "volume": new_vol,
        "high_52w": high_52w,
    }


def build_history_groups(
    *,
    config: UniverseConfig,
    as_of_date: str,
    frames: dict[str, pd.DataFrame],
    prev_histories: dict[HistoryGroupId, HistoryGroup],
    present_etf_tickers: set[str],
) -> dict[HistoryGroupId, HistoryGroup]:
    """Build all 9 SPY-aligned HistoryGroup models (<=252 dates, strict date-map reindex for stale)."""
    spy_df = frames.get("SPY")
    if spy_df is not None and not spy_df.empty:
        spy_dates_idx = pd.DatetimeIndex(spy_df.index[-MAX_HISTORY_DAYS:])
        dates_str = [pd.Timestamp(d).strftime("%Y-%m-%d") for d in spy_dates_idx]
    else:
        # Partial patch path where SPY wasn't re-fetched: preserve existing SPY date axis
        ref_hist = prev_histories.get("us_broad") or next(iter(prev_histories.values()), None)
        if ref_hist is None:
            raise ValueError("Cannot build history groups: neither SPY DataFrame nor prior history exists")
        dates_str = list(ref_hist.dates)
        spy_dates_idx = pd.DatetimeIndex([pd.Timestamp(d) for d in dates_str])

    all_etfs: list[EtfConfigItem] = list(config.etfs) + list(config.watchlist_extra)
    grouped: dict[HistoryGroupId, list[EtfConfigItem]] = {g: [] for g in ALL_HISTORY_GROUPS}
    for etf in all_etfs:
        if etf.ticker in present_etf_tickers:
            grouped[etf.history_group].append(etf)

    result: dict[HistoryGroupId, HistoryGroup] = {}
    for grp in ALL_HISTORY_GROUPS:
        prev_hg = prev_histories.get(grp)
        series_map: dict[str, Any] = {}
        for etf in grouped[grp]:
            tk = etf.ticker
            if tk in frames and not frames[tk].empty:
                series_map[tk] = _series_from_fresh_df(frames[tk], spy_dates_idx)
            elif prev_hg is not None and tk in prev_hg.series:
                series_map[tk] = reindex_stale_history_series(
                    prev_dates=prev_hg.dates,
                    prev_series=prev_hg.series[tk].model_dump(mode="json"),
                    new_dates=dates_str,
                )
            else:
                # Cold-start missing series fallback (all None of equal length)
                n = len(dates_str)
                series_map[tk] = {
                    "close": [None] * n,
                    "ma200": [None] * n,
                    "volume": [None] * n,
                    "high_52w": None,
                }

        result[grp] = HistoryGroup.model_validate(
            {
                "schema_version": SCHEMA_VERSION,
                "group": grp,
                "as_of_date": as_of_date,
                "dates": dates_str,
                "series": series_map,
            }
        )
    return result


def validate_output_dir(output_dir: Path, schema_dir: Path = DEFAULT_SCHEMA_DIR) -> Manifest:
    """Validate manifest, latest, today's archive, and all 9 history groups against 3 JSON Schemas + Pydantic."""
    manifest_schema = json.loads((schema_dir / "manifest.schema.json").read_text(encoding="utf-8"))
    latest_schema = json.loads((schema_dir / "latest.schema.json").read_text(encoding="utf-8"))
    history_schema = json.loads((schema_dir / "history.schema.json").read_text(encoding="utf-8"))

    v_manifest = jsonschema.Draft202012Validator(manifest_schema)
    v_latest = jsonschema.Draft202012Validator(latest_schema)
    v_history = jsonschema.Draft202012Validator(history_schema)

    def _validate(path: Path, validator: jsonschema.Draft202012Validator, model_cls: Any) -> Any:
        data = load_strict_json(path)
        validator.validate(data)
        return model_cls.model_validate(data)

    manifest: Manifest = _validate(output_dir / "manifest.json", v_manifest, Manifest)
    _validate(output_dir / "latest.json", v_latest, DailySnapshot)

    today_archive = output_dir / "archive" / f"{manifest.latest_date}.json"
    _validate(today_archive, v_latest, DailySnapshot)

    for grp in ALL_HISTORY_GROUPS:
        _validate(output_dir / "history" / f"{grp}.json", v_history, HistoryGroup)

    return manifest


def build_long_ticker_history(df: pd.DataFrame) -> list[list[Any]]:
    """Build hybrid-granularity [date, open, high, low, close, volume] bars: daily for last 504 trading days, weekly prior."""
    if df is None or df.empty or "Close" not in df.columns:
        return []

    out = df.copy()
    close_num = pd.to_numeric(out["Close"], errors="coerce").astype(float)
    valid_close = close_num.notna() & np.isfinite(close_num) & (close_num > 0.0)
    out = out.loc[valid_close].copy()
    if out.empty:
        return []
    out["Close"] = close_num.loc[valid_close]

    idx = pd.DatetimeIndex(out.index)
    if idx.tz is not None:
        idx = idx.tz_localize(None)
    out.index = idx
    out = out.sort_index(kind="mergesort")
    out.index = pd.DatetimeIndex(out.index).normalize()
    out = out[~out.index.duplicated(keep="last")]

    close_s = out["Close"]
    cols: dict[str, pd.Series] = {"Close": close_s}
    for col in ("Open", "High", "Low"):
        if col in out.columns:
            s_col = pd.to_numeric(out[col], errors="coerce").astype(float)
            ok = s_col.notna() & np.isfinite(s_col) & (s_col > 0.0)
            cols[col] = s_col.where(ok, close_s)
        else:
            cols[col] = close_s.copy()

    max_oc = np.maximum(cols["Open"], cols["Close"])
    min_oc = np.minimum(cols["Open"], cols["Close"])
    cols["High"] = np.maximum(cols["High"], max_oc)
    cols["Low"] = np.minimum(cols["Low"], min_oc)

    if "Volume" in out.columns:
        v_col = pd.to_numeric(out["Volume"], errors="coerce").astype(float)
        v_ok = v_col.notna() & np.isfinite(v_col) & (v_col >= 0.0)
        cols["Volume"] = v_col.where(v_ok, 0.0)
    else:
        cols["Volume"] = pd.Series(0.0, index=out.index, dtype=float)

    clean = pd.DataFrame(
        {
            "Open": cols["Open"],
            "High": cols["High"],
            "Low": cols["Low"],
            "Close": cols["Close"],
            "Volume": cols["Volume"],
        },
        index=out.index,
    )

    if len(clean) <= DAILY_CANDLE_DAYS:
        daily_part = clean
        weekly_part = clean.iloc[0:0]
    else:
        cutoff = len(clean) - DAILY_CANDLE_DAYS
        older = clean.iloc[:cutoff]
        daily_part = clean.iloc[cutoff:]

        weekly_agg = older.resample("W-FRI").agg(
            {
                "Open": "first",
                "High": "max",
                "Low": "min",
                "Close": "last",
                "Volume": "sum",
            }
        )
        actual_week_end = older.index.to_series().resample("W-FRI").max()
        valid_weeks = weekly_agg["Close"].notna() & actual_week_end.notna()
        weekly_part = weekly_agg.loc[valid_weeks].copy()
        weekly_part.index = pd.DatetimeIndex(actual_week_end.loc[valid_weeks])
        weekly_part = weekly_part.loc[weekly_part.index < daily_part.index[0]]
        if not weekly_part.empty:
            w_max_oc = np.maximum(weekly_part["Open"], weekly_part["Close"])
            w_min_oc = np.minimum(weekly_part["Open"], weekly_part["Close"])
            weekly_part["High"] = np.maximum(weekly_part["High"], w_max_oc)
            weekly_part["Low"] = np.minimum(weekly_part["Low"], w_min_oc)

    def _format_bars(frame: pd.DataFrame) -> list[list[Any]]:
        bars: list[list[Any]] = []
        for dt, o_raw, h_raw, l_raw, c_raw, v_raw in frame.itertuples(index=True, name=None):
            o = float(o_raw)
            h = float(h_raw)
            low_v = float(l_raw)
            c = float(c_raw)
            v = float(v_raw)
            if not (
                math.isfinite(o)
                and math.isfinite(h)
                and math.isfinite(low_v)
                and math.isfinite(c)
                and math.isfinite(v)
                and o > 0.0
                and h > 0.0
                and low_v > 0.0
                and c > 0.0
                and v >= 0.0
            ):
                continue
            o_r = round(o, 2)
            c_r = round(c, 2)
            h_r = max(round(h, 2), o_r, c_r)
            l_r = min(round(low_v, 2), o_r, c_r)
            bars.append([pd.Timestamp(dt).strftime("%Y-%m-%d"), o_r, h_r, l_r, c_r, int(round(v))])
        return bars

    return _format_bars(weekly_part) + _format_bars(daily_part)


def export_snapshot_bundle(
    *,
    snapshot_dict: dict[str, Any],
    history_groups: dict[HistoryGroupId, HistoryGroup],
    state_dir: Path,
    output_dir: Path,
    schema_dir: Path = DEFAULT_SCHEMA_DIR,
    frames: dict[str, pd.DataFrame] | None = None,
) -> Manifest:
    """Dual-write latest + archive (pruned <=60 descending), 9 history packs, manifest, and validate 3 schemas."""
    as_of_date: str = snapshot_dict["meta"]["as_of_date"]
    generated_at: str = snapshot_dict["meta"]["generated_at"]

    output_dir.mkdir(parents=True, exist_ok=True)
    out_archive_dir = output_dir / "archive"
    out_history_dir = output_dir / "history"
    out_archive_dir.mkdir(parents=True, exist_ok=True)
    out_history_dir.mkdir(parents=True, exist_ok=True)

    # Discover existing archives from state_dir AND output_dir
    state_pub = resolve_state_public_dir(state_dir)
    existing_archive_paths: dict[str, Path] = {}
    for candidate_dir in (state_pub / "archive", out_archive_dir):
        if not candidate_dir.exists():
            continue
        for fp in candidate_dir.iterdir():
            m = ARCHIVE_FILENAME_RE.match(fp.name)
            if m and fp.is_file():
                existing_archive_paths[m.group(1)] = fp

    all_dates = set(existing_archive_paths.keys()) | {as_of_date}
    kept_dates = sorted(all_dates, reverse=True)[:MAX_ARCHIVE_FILES]
    kept_set = set(kept_dates)
    latest_date = kept_dates[0]

    # Serialize history groups & compute deterministic content build_hash
    hasher = hashlib.sha256()
    history_payloads: dict[HistoryGroupId, str] = {}
    for grp in ALL_HISTORY_GROUPS:
        payload = dump_strict_json(history_groups[grp].model_dump(mode="json", by_alias=True))
        history_payloads[grp] = payload
        hasher.update(payload.encode("utf-8"))

    # Hash pre-stamped snapshot + kept_dates
    snap_for_hash = dict(snapshot_dict)
    snap_meta_for_hash = dict(snapshot_dict["meta"])
    snap_meta_for_hash["build_hash"] = "000000000000"
    snap_for_hash["meta"] = snap_meta_for_hash
    hasher.update(dump_strict_json(snap_for_hash).encode("utf-8"))
    hasher.update(",".join(kept_dates).encode("utf-8"))
    build_hash = hasher.hexdigest()[:12]

    # Stamp build_hash & validate snapshot
    final_snapshot = dict(snapshot_dict)
    final_meta = dict(snapshot_dict["meta"])
    final_meta["build_hash"] = build_hash
    final_snapshot["meta"] = final_meta
    snap_model = DailySnapshot.model_validate(final_snapshot)
    snap_payload = dump_strict_json(snap_model.model_dump(mode="json", by_alias=True))

    # Copy kept prior archives into output_dir/archive (when output_dir != state_pub)
    for d in kept_dates:
        if d == as_of_date:
            continue
        dst = out_archive_dir / f"{d}.json"
        src = existing_archive_paths.get(d)
        if src is not None and src.resolve() != dst.resolve():
            dst.write_bytes(src.read_bytes())

    # Write today's archive
    (out_archive_dir / f"{as_of_date}.json").write_text(snap_payload, encoding="utf-8")

    # Prune any archive files beyond kept <=60
    for fp in list(out_archive_dir.iterdir()):
        m = ARCHIVE_FILENAME_RE.match(fp.name)
        if m and m.group(1) not in kept_set:
            fp.unlink()

    # Write latest.json (if as_of_date is latest_date, write snap_payload; else mirror latest_date archive)
    if as_of_date == latest_date:
        (output_dir / "latest.json").write_text(snap_payload, encoding="utf-8")
    else:
        latest_arch = out_archive_dir / f"{latest_date}.json"
        if latest_arch.exists():
            (output_dir / "latest.json").write_bytes(latest_arch.read_bytes())
        else:
            (output_dir / "latest.json").write_text(snap_payload, encoding="utf-8")

    # Write all 9 history groups
    for grp, payload in history_payloads.items():
        (out_history_dir / f"{grp}.json").write_text(payload, encoding="utf-8")

    # Write per-ticker 10Y hybrid-granularity history files under history/tickers/{TICKER}.json
    out_tickers_dir = out_history_dir / "tickers"
    state_tickers_dir = state_pub / "history" / "tickers"
    if state_tickers_dir.exists() and state_tickers_dir.resolve() != out_tickers_dir.resolve():
        out_tickers_dir.mkdir(parents=True, exist_ok=True)
        for fp in state_tickers_dir.glob("*.json"):
            dst = out_tickers_dir / fp.name
            if not dst.exists():
                dst.write_bytes(fp.read_bytes())
    if frames:
        out_tickers_dir.mkdir(parents=True, exist_ok=True)
        for tk, df in frames.items():
            if tk.startswith("^"):
                continue
            pts = build_long_ticker_history(df)
            if not pts:
                continue
            ticker_payload = dump_strict_json(
                {
                    "ticker": tk,
                    "as_of": pts[-1][0],
                    "granularity": "ohlcv_daily_2y_weekly_10y",
                    "points": pts,
                }
            )
            (out_tickers_dir / f"{tk}.json").write_text(ticker_payload, encoding="utf-8")

    # Write manifest.json
    manifest_model = Manifest.model_validate(
        {
            "schema_version": SCHEMA_VERSION,
            "build_hash": build_hash,
            "latest_date": latest_date,
            "generated_at": generated_at,
            "available_dates": kept_dates,
            "history_groups": list(ALL_HISTORY_GROUPS),
        }
    )
    (output_dir / "manifest.json").write_text(
        dump_strict_json(manifest_model.model_dump(mode="json", by_alias=True), pretty=True),
        encoding="utf-8",
    )

    # Strict 3-schema + Pydantic validation before clearing skip sentinel
    validated_manifest = validate_output_dir(output_dir, schema_dir=schema_dir)
    clear_skip_deploy(output_dir)
    return validated_manifest
