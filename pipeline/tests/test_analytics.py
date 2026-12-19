"""Offline unit tests for RRG precision, zero-division/NaN guards, anomaly gates, rankings, and MarketRegime."""

from __future__ import annotations

import numpy as np
import pandas as pd
import pytest

from src.analytics.metrics import (
    calc_rsi_wilder,
    classify_anomaly_level,
    classify_volume_action,
    compute_etf_snapshot,
    select_anomaly_top25,
    select_focus_top8,
    select_home_top6,
)
from src.analytics.regime import classify_vix_zone, compute_market_regime
from src.analytics.rrg import compute_rrg, wma
from src.models import EtfConfigItem, EtfSnapshot, MarketRegime


def _make_etf_cfg(
    ticker: str = "XLK",
    pool: str = "core",
    category: str = "us_sectors",
    rrg_group: str | None = "sectors",
    flags: list[str] | None = None,
) -> EtfConfigItem:
    return EtfConfigItem.model_validate(
        {
            "ticker": ticker,
            "name_zh": f"测试{ticker}",
            "asset_type": "etf",
            "pool": pool,
            "category": category,
            "rrg_group": None if pool == "watchlist_extra" else rrg_group,
            "history_group": "watchlist_extra" if pool == "watchlist_extra" else category,
            "flags": flags or [],
            "top_holdings": [],
            "news_keywords": ["tech stocks", "sector ETF"],
        }
    )


def _make_ohlcv(
    dates: pd.DatetimeIndex,
    close: np.ndarray,
    volume: np.ndarray | None = None,
    spread: float = 0.01,
) -> pd.DataFrame:
    c = np.asarray(close, dtype=float)
    v = np.full(len(c), 1_000_000.0) if volume is None else np.asarray(volume, dtype=float)
    return pd.DataFrame(
        {
            "Open": c,
            "High": c * (1.0 + spread),
            "Low": c * (1.0 - spread),
            "Close": c,
            "Volume": v,
        },
        index=dates,
    )


def test_wma10_and_rrg_precision_and_holiday_actual_dates() -> None:
    # Build 260 weekdays, then drop Good Friday 2026-04-03 so that week's actual last date is Thu 2026-04-02
    all_days = pd.bdate_range("2025-06-02", "2026-06-05")
    days_without_good_friday = all_days[all_days != pd.Timestamp("2026-04-03")]

    n = len(days_without_good_friday)
    t = np.linspace(0, 6.0, n)
    spy_close = pd.Series(500.0 * np.exp(0.0003 * np.arange(n)), index=days_without_good_friday)
    etf_close = pd.Series(
        100.0 * np.exp(0.0005 * np.arange(n) + 0.08 * np.sin(t)),
        index=days_without_good_friday,
    )

    # Check exact WMA10 formula manually on a simple sequence
    seq = pd.Series(np.arange(1.0, 12.0))
    w = wma(seq, 10)
    assert pd.isna(w.iloc[8])
    expected_9 = np.dot(np.arange(1.0, 11.0), np.arange(1.0, 11.0)) / 55.0
    assert w.iloc[9] == pytest.approx(expected_9, rel=1e-9)

    # Cut right at Thursday 2026-04-02 (holiday Friday week)
    cut_etf = etf_close.loc[: "2026-04-02"]
    cut_spy = spy_close.loc[: "2026-04-02"]
    rrg = compute_rrg(cut_etf, cut_spy, rrg_group="sectors", is_partial_week=False)
    assert rrg is not None
    assert rrg["rrg_eligible"] is True
    assert len(rrg["tail"]) == 8
    # Last tail date MUST be real trading Thursday 2026-04-02, NOT synthetic Friday 2026-04-03
    assert rrg["tail"][-1]["d"] == "2026-04-02"
    assert rrg["quadrant"] in ("leading", "weakening", "lagging", "improving")
    assert rrg["prev_quadrant"] in ("leading", "weakening", "lagging", "improving")


def test_rrg_null_group_and_insufficient_weeks() -> None:
    days = pd.bdate_range("2026-01-02", periods=60)  # ~12 weeks (<30)
    s = pd.Series(np.linspace(100.0, 110.0, len(days)), index=days)
    assert compute_rrg(s, s, rrg_group=None, is_partial_week=True) is None

    rrg = compute_rrg(s, s, rrg_group="sectors", is_partial_week=True)
    assert rrg == {
        "rrg_eligible": False,
        "is_partial_week": True,
        "quadrant": None,
        "prev_quadrant": None,
        "tail": [],
    }


def test_zero_amplitude_zero_volume_and_flat_series_no_nan() -> None:
    days = pd.bdate_range("2025-01-02", periods=260)
    # 1. Completely flat price (zero amplitude, zero std -> tests ddof=1 + floor 0.0035 + pos_52w=0.5 + RSI=50.0)
    flat_df = _make_ohlcv(days, np.full(260, 100.0), spread=0.0)
    spy_df = _make_ohlcv(days, np.linspace(500.0, 560.0, 260), spread=0.005)
    etf_cfg = _make_etf_cfg("XLK")

    snap = compute_etf_snapshot(
        etf=etf_cfg,
        df=flat_df,
        spy_df=spy_df,
        as_of_ts=days[-1],
        market_session="regular",
        calendar_flags=[],
        partial_week=False,
    )
    EtfSnapshot.model_validate(snap)
    assert snap["valuation"]["dd_52w"] == 0.0
    assert snap["valuation"]["pos_52w"] == 0.5
    assert snap["valuation"]["rsi_14"] == 50.0
    assert snap["valuation"]["rsi_zone"] == "normal"
    assert snap["volume_flow"]["clv_gap"] == 0.0
    assert snap["volume_flow"]["z_ret"] == 0.0
    assert snap["volume_flow"]["anomaly_level"] == "none"

    # 2. Volume == 0 with Close > 0 -> retains price/returns/valuation, nullifies volume metrics
    zero_vol_df = _make_ohlcv(days, np.linspace(100.0, 120.0, 260), volume=np.zeros(260))
    snap_zv = compute_etf_snapshot(
        etf=etf_cfg,
        df=zero_vol_df,
        spy_df=spy_df,
        as_of_ts=days[-1],
        market_session="regular",
        calendar_flags=[],
        partial_week=False,
    )
    EtfSnapshot.model_validate(snap_zv)
    assert snap_zv["price"] == 120.0
    assert snap_zv["ret"]["1d"] is not None
    assert snap_zv["valuation"]["rsi_14"] == 100.0
    assert snap_zv["valuation"]["rsi_zone"] == "overbought"
    assert snap_zv["volume_flow"] == {
        "dollar_vol": None,
        "rvol": None,
        "rel_rvol": None,
        "clv_gap": None,
        "z_ret": None,
        "anomaly_score": None,
        "anomaly_level": "none",
        "volume_action": "neutral",
        "flow_5d": None,
    }


def test_short_history_and_rsi_under_15() -> None:
    days = pd.bdate_range("2026-11-01", periods=10)
    df = _make_ohlcv(days, np.linspace(50.0, 55.0, 10))
    snap = compute_etf_snapshot(
        etf=_make_etf_cfg("ETHA", category="themes_crypto", rrg_group="themes_crypto"),
        df=df,
        spy_df=df,
        as_of_ts=days[-1],
        market_session="regular",
        calendar_flags=[],
        partial_week=False,
    )
    EtfSnapshot.model_validate(snap)
    assert "short_history" in snap["flags"]
    assert snap["valuation"]["ma200_dev"] is None
    assert snap["valuation"]["trend_state"] == "insufficient"
    assert snap["valuation"]["rsi_14"] is None
    assert snap["valuation"]["rsi_zone"] is None
    assert calc_rsi_wilder(pd.Series([100.0] * 14), 14) is None
    assert calc_rsi_wilder(pd.Series([100.0] * 20), 14) == 50.0


def test_volume_action_and_anomaly_priority_and_session_gates() -> None:
    # Volume action branches
    assert classify_volume_action(eff_rvol=1.1, r_1d=0.03, clv_t=0.8) == "neutral"
    assert classify_volume_action(eff_rvol=None, r_1d=0.03, clv_t=0.8) == "neutral"
    assert classify_volume_action(eff_rvol=1.5, r_1d=0.02, clv_t=0.40) == "breakout_buy"
    assert classify_volume_action(eff_rvol=1.5, r_1d=0.01, clv_t=-0.30) == "fade_high"
    assert classify_volume_action(eff_rvol=1.5, r_1d=-0.02, clv_t=-0.40) == "heavy_sell"
    assert classify_volume_action(eff_rvol=1.5, r_1d=-0.01, clv_t=0.30) == "dip_absorb"

    # Strict exemptions: watchlist_extra / ultra_low_vol_cash / delisted_or_suspended
    for pool, fl in [
        ("watchlist_extra", []),
        ("core", ["ultra_low_vol_cash"]),
        ("core", ["delisted_or_suspended"]),
    ]:
        assert (
            classify_anomaly_level(
                pool=pool,
                flags=fl,  # type: ignore[arg-type]
                market_session="regular",
                calendar_flags=[],
                r_1d=0.05,
                z_ret=4.0,
                rvol=3.5,
                rel_rvol=3.0,
            )
            == "none"
        )

    # low_vol_credit only triggers extreme_move
    assert (
        classify_anomaly_level(
            pool="core",
            flags=["low_vol_credit"],
            market_session="regular",
            calendar_flags=[],
            r_1d=0.008,
            z_ret=2.8,
            rvol=3.0,
            rel_rvol=2.5,
        )
        == "extreme_move"
    )
    assert (
        classify_anomaly_level(
            pool="core",
            flags=["low_vol_credit"],
            market_session="regular",
            calendar_flags=[],
            r_1d=0.003,  # < 0.005 threshold
            z_ret=3.0,
            rvol=3.0,
            rel_rvol=2.5,
        )
        == "none"
    )

    # Quad witching raises thresholds (rvol=1.7 triggers on regular, NOT on quad_witching)
    assert (
        classify_anomaly_level(
            pool="core",
            flags=[],
            market_session="regular",
            calendar_flags=[],
            r_1d=0.02,
            z_ret=2.0,
            rvol=1.7,
            rel_rvol=1.4,
        )
        == "strong_anomaly"
    )
    assert (
        classify_anomaly_level(
            pool="core",
            flags=[],
            market_session="regular",
            calendar_flags=["quad_witching"],
            r_1d=0.02,
            z_ret=2.0,
            rvol=1.7,
            rel_rvol=1.4,
        )
        == "none"
    )
    # Early close uses rel_rvol even when raw rvol is < 1.0
    assert (
        classify_anomaly_level(
            pool="core",
            flags=[],
            market_session="early_close",
            calendar_flags=["early_close"],
            r_1d=0.02,
            z_ret=2.0,
            rvol=0.7,
            rel_rvol=1.6,
        )
        == "strong_anomaly"
    )


def test_deterministic_top6_top25_top8_selections() -> None:
    def _stub(ticker: str, cat: str, ret1d: float, lvl: str, score: float, flags: list[str] | None = None) -> dict:
        return {
            "ticker": ticker,
            "name_zh": ticker,
            "pool": "core",
            "category": cat,
            "flags": flags or [],
            "ret": {"1d": ret1d},
            "volume_flow": {"anomaly_level": lvl, "anomaly_score": score},
        }

    etfs = [
        _stub("A1", "us_sectors", 4.0, "strong_anomaly", 6.0),
        _stub("A2", "us_sectors", 3.5, "strong_anomaly", 5.5),
        _stub("A3", "us_sectors", 3.2, "strong_anomaly", 5.0),  # 3rd in us_sectors -> skipped in Top6
        _stub("B1", "themes_crypto", 5.0, "strong_anomaly", 4.8),
        _stub("C1", "global_intl", -3.0, "extreme_move", 4.2),
        _stub("D1", "commodities_fx", 2.5, "heavy_turnover", 3.1),
        _stub("E1", "fixed_income", -2.5, "strong_anomaly", 2.9),
        _stub("STALE1", "us_broad", 9.0, "strong_anomaly", 99.0, flags=["stale"]),  # excluded
        _stub("G1", "us_broad", 6.0, "none", 1.0),
        _stub("G2", "us_subsectors", 4.5, "none", 1.0),
        _stub("L1", "us_subsectors", -5.0, "none", 1.0),
        _stub("L2", "factors_dividend", -4.0, "none", 1.0),
        _stub("L3", "fixed_income", -3.5, "none", 1.0),
    ]

    top6 = select_home_top6(etfs)
    assert len(top6) == 6
    assert "A3" not in [x["ticker"] for x in top6]
    assert "STALE1" not in [x["ticker"] for x in top6]
    assert len(select_anomaly_top25(etfs)) == 7

    focus8 = select_focus_top8(etfs)
    tickers8 = [x["ticker"] for x in focus8]
    assert len(tickers8) <= 8
    assert len(set(tickers8)) == len(tickers8)
    # Anomaly Top 3 with max 1 per category -> A1 (us_sectors), B1 (themes_crypto), E1 (fixed_income)
    assert tickers8[:3] == ["A1", "B1", "E1"]
    assert "STALE1" not in tickers8


def test_market_regime_scoring_and_missing_zero_rule() -> None:
    macro_stub = [
        {
            "id": sid,
            "fred_id": sid.upper(),
            "name_zh": sid,
            "value": 4.0,
            "unit": "%",
            "chg_5d": 0.0,
            "chg_20d": 0.0,
            "obs_date": "2026-12-18",
            "source": "us_treasury",
            "is_proxy": False,
            "status": "ok",
        }
        for sid in ("dgs10", "dgs2", "t10y2y", "dfii10", "t10yie", "hy_oas", "nfci")
    ]

    def _indices(vix: float | None, vix_chg: float | None, vix_pct: float | None, vix_stale: bool = False) -> list[dict]:
        return [
            {
                "ticker": "^VIX",
                "name_zh": "VIX",
                "asset_type": "index",
                "value": vix,
                "chg_abs": vix_chg,
                "chg_bp": None,
                "chg_pct": vix_pct,
                "level_zone": classify_vix_zone(vix),
                "as_of_date": "2026-12-18",
                "is_stale": vix_stale,
            },
            {
                "ticker": "^TNX",
                "name_zh": "10Y",
                "asset_type": "index",
                "value": 4.98,
                "chg_abs": 0.02,
                "chg_bp": 2.0,
                "chg_pct": None,
                "level_zone": "neutral",
                "as_of_date": "2026-12-18",
                "is_stale": False,
            },
            {
                "ticker": "^IRX",
                "name_zh": "3M",
                "asset_type": "index",
                "value": 4.42,
                "chg_abs": 0.0,
                "chg_bp": 0.0,
                "chg_pct": None,
                "level_zone": "neutral",
                "as_of_date": "2026-12-18",
                "is_stale": False,
            },
        ]

    # 1. Cautious regime: neutral score (-1..+1) with fresh VIX >= 25
    etf_map_mid = {
        "SPY": {"ticker": "SPY", "name_zh": "标普500", "category": "us_broad", "flags": [], "ret": {"1d": 0.4}},
        "QQQ": {"ticker": "QQQ", "name_zh": "纳指100", "category": "us_broad", "flags": ["stale"], "ret": {"1d": 5.0}},  # stale => 0
        "XLP": {"ticker": "XLP", "name_zh": "必选消费", "category": "us_sectors", "flags": [], "ret": {"1d": 0.0}},
        "IWM": {"ticker": "IWM", "name_zh": "罗素2000", "category": "us_broad", "flags": [], "ret": {"1d": 0.1}},
        "HYG": {"ticker": "HYG", "name_zh": "高收益债", "category": "fixed_income", "flags": [], "ret": {"1d": 0.0}},
        "IEF": {"ticker": "IEF", "name_zh": "中债", "category": "fixed_income", "flags": [], "ret": {"1d": 0.0}},
    }
    reg = compute_market_regime(etf_map=etf_map_mid, indices=_indices(26.5, 1.2, 4.7), macro_series=macro_stub)
    MarketRegime.model_validate(reg)
    assert reg["score"] == {"spy": 1, "qqq_vs_xlp": 0, "iwm": 0, "vix": -1, "hyg_vs_ief": 0, "total": 0}
    assert reg["label"] == "cautious"
    assert reg["spread_10y_3m_pct"] == 0.56

    # 2. All stale/missing => every item 0 => mixed
    reg_empty = compute_market_regime(etf_map={}, indices=_indices(28.0, 2.0, 10.0, vix_stale=True), macro_series=macro_stub)
    MarketRegime.model_validate(reg_empty)
    assert reg_empty["score"]["total"] == 0
    assert reg_empty["label"] == "mixed"
