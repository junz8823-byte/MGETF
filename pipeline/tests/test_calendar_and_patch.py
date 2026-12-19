"""Offline tests for calendar_guard, quad witching, early close, zombie exclusion, and partial-patch monotonicity."""

from __future__ import annotations

import json
import shutil
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

from src.calendar_guard import (
    SessionInfo,
    get_session_info,
    is_partial_week,
    is_quad_witching,
    plan_execution,
    resolve_target_date,
)
from src.export_schemas import REPO_ROOT
from src.exporter import load_strict_json
from src.fetchers.quotes import QuoteFetchResult
from src.main import run_partial_patch_mode
from src.models import DailySnapshot, UniverseConfig


def _load_mock_snapshot() -> DailySnapshot:
    return DailySnapshot.model_validate(
        load_strict_json(REPO_ROOT / "web" / "mock-data" / "latest.json")
    )


def _load_config() -> UniverseConfig:
    return UniverseConfig.model_validate(load_strict_json(REPO_ROOT / "config" / "etfs.json"))


def test_quad_witching_early_close_and_date_out_of_bounds_fallback() -> None:
    # 2026-12-18 is 3rd Friday of December -> quad witching
    assert is_quad_witching(date(2026, 12, 18)) is True
    assert is_quad_witching(date(2026, 12, 17)) is False
    # 2025-11-28 (day after Thanksgiving) -> early close (<6h)
    ec = get_session_info(date(2025, 11, 28))
    assert ec.is_trading_day is True
    assert ec.market_session == "early_close"
    assert "early_close" in ec.calendar_flags

    # 2026-04-02 (Thursday before Good Friday 2026-04-03) -> NOT partial week!
    assert is_partial_week(date(2026, 4, 2)) is False
    assert is_partial_week(date(2026, 12, 17)) is True

    # Far-future year 2035 triggers DateOutOfBounds -> graceful weekday + SPY fallback
    future_info, reason = resolve_target_date(
        now_utc=datetime(2035, 6, 12, 23, 25, tzinfo=UTC),  # Tue ET
        spy_dates=[date(2035, 6, 12)],
    )
    assert reason is None
    assert future_info is not None
    assert future_info.target_date == date(2035, 6, 12)
    assert future_info.calendar_degraded is True


def test_dual_trigger_0723_vs_0837_and_zombie_and_farside_isolation() -> None:
    snap = _load_mock_snapshot()
    info = SessionInfo(
        target_date=date(2026, 12, 18),
        is_trading_day=True,
        market_session="regular",
        calendar_flags=["quad_witching"],
        is_partial_week=False,
    )

    # 1. 07:23 first attempt with SPY not yet settled -> soft skip (exit 0 + .skip_deploy)
    p_skip = plan_execution(
        session_info=info,
        skip_reason=None,
        spy_dates=[date(2026, 12, 17)],
        existing_snapshot=None,
        is_final_attempt=False,
    )
    assert p_skip.mode == "skip"
    assert "not_settled_yet" in p_skip.reason

    # 2. 08:37 final attempt with SPY still missing -> hard fail (exit 1)
    p_fail = plan_execution(
        session_info=info,
        skip_reason=None,
        spy_dates=[date(2026, 12, 17)],
        existing_snapshot=None,
        is_final_attempt=True,
    )
    assert p_fail.mode == "fail"
    assert "not_settled_final_attempt" in p_fail.reason

    # 3. Same day already 100% healthy -> skip (already_complete)
    p_done = plan_execution(
        session_info=info,
        skip_reason=None,
        spy_dates=[date(2026, 12, 18)],
        existing_snapshot=snap,
        is_final_attempt=True,
        now_utc=datetime(2026, 12, 19, 0, 37, tzinfo=UTC),
    )
    assert p_done.mode == "skip"
    assert p_done.reason == "already_complete"

    # 4. Zombie ticker (stale_days=6 + delisted_or_suspended) MUST be excluded; stale_days=2 included;
    #    farside stale NEVER puts tickers into patch_tickers!
    mut = snap.model_dump(mode="json", by_alias=True)
    mut["meta"]["stale_tickers"] = [
        {"ticker": "ARKX", "pool": "core", "as_of_date": "2026-12-10", "stale_days": 6},
        {"ticker": "KSA", "pool": "core", "as_of_date": "2026-12-16", "stale_days": 2},
    ]
    mut["meta"]["data_health"]["quotes"]["status"] = "partial_stale"
    mut["meta"]["data_health"]["quotes"]["core_fresh"] = 118
    mut["meta"]["data_health"]["quotes"]["coverage"] = "129/131"
    mut["meta"]["data_health"]["ai"]["status"] = "fallback_template_error"
    mut["meta"]["data_health"]["ai"]["model"] = "template"
    mut["meta"]["data_health"]["flows_farside"]["status"] = "stale"
    mut["meta"]["data_health"]["flows_farside"]["flow_as_of_date"] = "2026-12-17"
    mut["meta"]["data_health"]["overall"] = "degraded"
    for e in mut["etfs"]:
        if e["ticker"] == "ARKX":
            e["flags"] = ["delisted_or_suspended"]
            e["volume_flow"]["anomaly_level"] = "none"
    snap_with_gaps = DailySnapshot.model_validate(mut)

    p_patch = plan_execution(
        session_info=info,
        skip_reason=None,
        spy_dates=[date(2026, 12, 18)],
        existing_snapshot=snap_with_gaps,
        is_final_attempt=True,
        has_gemini_key=True,
    )
    assert p_patch.mode == "partial_patch"
    assert p_patch.patch_tickers == ["KSA"]  # ARKX zombie excluded!
    assert p_patch.patch_ai is True
    assert p_patch.patch_farside is True

    # 5. Farside-only lag -> patch_tickers MUST be empty!
    mut_fs = snap.model_dump(mode="json", by_alias=True)
    mut_fs["meta"]["data_health"]["flows_farside"]["status"] = "stale"
    mut_fs["meta"]["data_health"]["flows_farside"]["flow_as_of_date"] = "2026-12-17"
    snap_fs_only = DailySnapshot.model_validate(mut_fs)
    p_fs = plan_execution(
        session_info=info,
        skip_reason=None,
        spy_dates=[date(2026, 12, 18)],
        existing_snapshot=snap_fs_only,
        is_final_attempt=True,
    )
    assert p_fs.mode == "partial_patch"
    assert p_fs.patch_tickers == []
    assert p_fs.patch_farside is True


def test_partial_patch_recovers_stale_ticker_without_refetching_fresh_pool(tmp_path: Path) -> None:
    cfg = _load_config()
    mock_src = REPO_ROOT / "web" / "mock-data"
    state_dir = tmp_path / "state"
    pub_dir = state_dir / "public_data"
    shutil.copytree(mock_src, pub_dir)

    # Mark KSA as stale_days=1 in state_dir/public_data/latest.json
    snap_raw = json.loads((pub_dir / "latest.json").read_text(encoding="utf-8"))
    snap_raw["meta"]["stale_tickers"] = [
        {"ticker": "KSA", "pool": "core", "as_of_date": "2026-12-17", "stale_days": 1}
    ]
    snap_raw["meta"]["data_health"]["quotes"]["status"] = "partial_stale"
    snap_raw["meta"]["data_health"]["quotes"]["core_fresh"] = 119
    snap_raw["meta"]["data_health"]["quotes"]["coverage"] = "130/131"
    snap_raw["meta"]["data_health"]["overall"] = "degraded"
    for e in snap_raw["etfs"]:
        if e["ticker"] == "KSA":
            e["flags"] = ["stale"]
            e["as_of_date"] = "2026-12-17"
    (pub_dir / "latest.json").write_text(json.dumps(snap_raw), encoding="utf-8")
    existing = DailySnapshot.model_validate(snap_raw)

    # Mock quote fetcher that tracks EXACT tickers requested
    requested_calls: list[list[str]] = []
    dates = pd.bdate_range(end="2026-12-18", periods=300)

    def _fake_fetch_quotes(*, tickers: list[str], **kwargs: Any) -> QuoteFetchResult:
        requested_calls.append(list(tickers))
        frames: dict[str, pd.DataFrame] = {}
        for tk in tickers:
            base = 612.0 if tk == "SPY" else 42.5
            closes = np.linspace(base * 0.9, base, len(dates))
            frames[tk] = pd.DataFrame(
                {
                    "Open": closes,
                    "High": closes * 1.01,
                    "Low": closes * 0.99,
                    "Close": closes,
                    "Volume": np.full(len(dates), 500_000.0),
                },
                index=dates,
            )
        return QuoteFetchResult(frames=frames, fresh_tickers=set(tickers))

    info = SessionInfo(
        target_date=date(2026, 12, 18),
        is_trading_day=True,
        market_session="regular",
        calendar_flags=["quad_witching"],
        is_partial_week=False,
    )
    rc = run_partial_patch_mode(
        config=cfg,
        session_info=info,
        existing_snapshot=existing,
        patch_tickers=["KSA"],
        patch_macro=False,
        patch_news=False,
        patch_ai=False,
        patch_ici=False,
        patch_farside=False,
        state_dir=state_dir,
        output_dir=pub_dir,
        session=None,
        skip_ai=True,
        now_utc=datetime(2026, 12, 19, 0, 38, tzinfo=UTC),
        quote_fetch_fn=_fake_fetch_quotes,
    )
    assert rc == 0
    # MUST have fetched ONLY KSA (and SPY benchmark ref), NEVER the other 129 tickers!
    assert requested_calls == [["KSA"], ["SPY"]]

    updated = DailySnapshot.model_validate(load_strict_json(pub_dir / "latest.json"))
    assert updated.meta.stale_tickers == []
    assert updated.meta.data_health.quotes.core_fresh == 120
    assert updated.meta.data_health.quotes.status == "ok"
    assert updated.meta.data_health.overall == "healthy"
    assert updated.meta.build_hash != existing.meta.build_hash
    ksa = next(e for e in updated.etfs if e.ticker == "KSA")
    assert ksa.as_of_date == "2026-12-18"
    assert "stale" not in ksa.flags


def test_partial_patch_farside_only_never_calls_quotes_fetcher(tmp_path: Path) -> None:
    cfg = _load_config()
    mock_src = REPO_ROOT / "web" / "mock-data"
    state_dir = tmp_path / "state"
    pub_dir = state_dir / "public_data"
    shutil.copytree(mock_src, pub_dir)
    existing = DailySnapshot.model_validate(load_strict_json(pub_dir / "latest.json"))

    def _forbidden_quote_fetch(**kwargs: Any) -> QuoteFetchResult:
        raise AssertionError("flows_farside partial patch must NEVER trigger quote fetching")

    class _ChallengeSession:
        def get(self, url: str, timeout: int = 20) -> Any:
            class _R:
                status_code = 403
                text = "Just a moment... cf-turnstile"

            return _R()

    info = SessionInfo(
        target_date=date(2026, 12, 18),
        is_trading_day=True,
        market_session="regular",
        calendar_flags=["quad_witching"],
        is_partial_week=False,
    )
    rc = run_partial_patch_mode(
        config=cfg,
        session_info=info,
        existing_snapshot=existing,
        patch_tickers=[],
        patch_macro=False,
        patch_news=False,
        patch_ai=False,
        patch_ici=False,
        patch_farside=True,
        state_dir=state_dir,
        output_dir=pub_dir,
        session=_ChallengeSession(),
        skip_ai=True,
        now_utc=datetime(2026, 12, 19, 0, 38, tzinfo=UTC),
        quote_fetch_fn=_forbidden_quote_fetch,
    )
    assert rc == 0

