"""ETF multi-horizon returns, valuation position, volume/anomaly radar, and deterministic rankings."""

from __future__ import annotations

import math
from typing import Any

import numpy as np
import pandas as pd

from src.analytics.rrg import compute_rrg
from src.models import (
    AnomalyLevel,
    CalendarFlag,
    EtfConfigItem,
    FlagType,
    MarketSession,
    RsiZone,
    TrendState,
    VolumeAction,
)

ANOMALY_LEVEL_RANK: dict[AnomalyLevel, int] = {
    "strong_anomaly": 3,
    "extreme_move": 2,
    "heavy_turnover": 1,
    "none": 0,
}


def sanitize_ohlcv(df: pd.DataFrame, as_of_ts: pd.Timestamp | None = None) -> pd.DataFrame:
    """Normalize OHLCV DataFrame: naive DatetimeIndex, sorted, deduplicated, positive Close."""
    if df is None or df.empty:
        return pd.DataFrame(columns=["Open", "High", "Low", "Close", "Volume"])

    out = df.copy()
    idx = pd.DatetimeIndex(out.index)
    if idx.tz is not None:
        idx = idx.tz_localize(None)
    out.index = idx.normalize()
    out = out.sort_index()
    out = out[~out.index.duplicated(keep="last")]
    if as_of_ts is not None:
        cutoff = pd.Timestamp(as_of_ts).tz_localize(None).normalize()
        out = out.loc[out.index <= cutoff]

    if "Close" not in out.columns:
        return pd.DataFrame(columns=["Open", "High", "Low", "Close", "Volume"])

    out["Close"] = pd.to_numeric(out["Close"], errors="coerce")
    out = out[out["Close"].notna() & np.isfinite(out["Close"]) & (out["Close"] > 0.0)]
    if out.empty:
        return pd.DataFrame(columns=["Open", "High", "Low", "Close", "Volume"])

    for col in ("Open", "High", "Low"):
        if col in out.columns:
            out[col] = pd.to_numeric(out[col], errors="coerce").fillna(out["Close"])
        else:
            out[col] = out["Close"]

    if "Volume" in out.columns:
        out["Volume"] = pd.to_numeric(out["Volume"], errors="coerce").fillna(0.0).clip(lower=0.0)
    else:
        out["Volume"] = 0.0

    return out[["Open", "High", "Low", "Close", "Volume"]]


def calc_rsi_wilder(close: pd.Series, period: int = 14) -> float | None:
    """Wilder RSI using ewm(alpha=1/period, adjust=False) with edge-case guards."""
    if len(close) < period + 1:
        return None
    delta = close.diff().dropna()
    if delta.empty:
        return None
    gain = delta.clip(lower=0.0)
    loss = (-delta).clip(lower=0.0)
    avg_gain = float(gain.ewm(alpha=1.0 / period, adjust=False).mean().iloc[-1])
    avg_loss = float(loss.ewm(alpha=1.0 / period, adjust=False).mean().iloc[-1])
    if not (math.isfinite(avg_gain) and math.isfinite(avg_loss)):
        return None
    if avg_gain == 0.0 and avg_loss == 0.0:
        return 50.0
    if avg_loss == 0.0:
        return 100.0
    rs = avg_gain / avg_loss
    val = 100.0 - 100.0 / (1.0 + rs)
    return round(float(np.clip(val, 0.0, 100.0)), 1)


def compute_spy_rvol(spy_df: pd.DataFrame) -> float | None:
    """Compute SPY's latest RVOL (dollar_vol / prior 20d rolling median)."""
    if spy_df.empty or "Volume" not in spy_df.columns:
        return None
    spy_dvol = spy_df["Close"] * spy_df["Volume"]
    med20 = spy_dvol.rolling(20, min_periods=15).median().shift(1)
    med_t = med20.iloc[-1]
    dvol_t = float(spy_dvol.iloc[-1])
    if pd.isna(med_t) or float(med_t) <= 0.0 or dvol_t <= 0.0:
        return None
    val = dvol_t / float(med_t)
    return val if math.isfinite(val) and val > 0.0 else None


def classify_volume_action(
    *,
    eff_rvol: float | None,
    r_1d: float,
    clv_t: float,
) -> VolumeAction:
    """Classify volume-price action using blueprint v2.0.1 thresholds."""
    if eff_rvol is None or eff_rvol < 1.2:
        return "neutral"
    if r_1d > 0.0 and clv_t >= 0.35:
        return "breakout_buy"
    if r_1d >= 0.0 and clv_t <= -0.25:
        return "fade_high"
    if r_1d < 0.0 and clv_t <= -0.35:
        return "heavy_sell"
    if r_1d <= 0.0 and clv_t >= 0.25:
        return "dip_absorb"
    return "neutral"


def classify_anomaly_level(
    *,
    pool: str,
    flags: list[FlagType],
    market_session: MarketSession,
    calendar_flags: list[CalendarFlag],
    r_1d: float,
    z_ret: float | None,
    rvol: float | None,
    rel_rvol: float | None,
) -> AnomalyLevel:
    """Apply strict priority strong_anomaly > extreme_move > heavy_turnover > none."""
    if (
        pool == "watchlist_extra"
        or "ultra_low_vol_cash" in flags
        or "delisted_or_suspended" in flags
    ):
        return "none"

    if z_ret is None:
        return "none"

    abs_r = abs(r_1d)
    if "low_vol_credit" in flags:
        return "extreme_move" if (z_ret >= 2.5 and abs_r >= 0.005) else "none"

    if rvol is None:
        return "none"

    if market_session == "early_close":
        if rel_rvol is None:
            return "none"
        if rel_rvol >= 1.5 and z_ret >= 1.8 and abs_r >= 0.005:
            return "strong_anomaly"
        if z_ret >= 2.5 and rel_rvol >= 1.2 and abs_r >= 0.005:
            return "extreme_move"
        if rel_rvol >= 2.0 and z_ret < 1.0:
            return "heavy_turnover"
        return "none"

    if "quad_witching" in calendar_flags:
        if rel_rvol is None:
            return "none"
        if rvol >= 2.0 and rel_rvol >= 1.3 and z_ret >= 1.8 and abs_r >= 0.005:
            return "strong_anomaly"
        if z_ret >= 2.5 and rel_rvol >= 1.1 and abs_r >= 0.005:
            return "extreme_move"
        if rvol >= 3.0 and rel_rvol >= 1.8 and z_ret < 1.0:
            return "heavy_turnover"
        return "none"

    if rvol >= 1.5 and z_ret >= 1.8 and abs_r >= 0.005:
        return "strong_anomaly"
    if z_ret >= 2.5 and rvol >= 1.2 and abs_r >= 0.005:
        return "extreme_move"
    if rvol >= 2.2 and z_ret < 1.0:
        return "heavy_turnover"
    return "none"


def compute_etf_snapshot(
    *,
    etf: EtfConfigItem,
    df: pd.DataFrame,
    spy_df: pd.DataFrame,
    as_of_ts: pd.Timestamp,
    market_session: MarketSession,
    calendar_flags: list[CalendarFlag],
    partial_week: bool,
    extra_dynamic_flags: list[FlagType] | None = None,
) -> dict[str, Any]:
    """Compute full EtfSnapshot dict from sanitized 2Y OHLCV."""
    sub = sanitize_ohlcv(df, as_of_ts=as_of_ts)
    if sub.empty:
        raise ValueError(f"Empty valid OHLCV series for {etf.ticker} up to {as_of_ts}")

    spy_sub = sanitize_ohlcv(spy_df, as_of_ts=as_of_ts)
    close = sub["Close"]
    high = sub["High"]
    low = sub["Low"]
    volume = sub["Volume"]
    n = len(close)
    p_t = float(close.iloc[-1])
    etf_last_ts = pd.Timestamp(close.index[-1])

    # 1. Multi-horizon returns (% * 100, rounded to 2 decimals)
    def _ret_k(k: int) -> float | None:
        if n <= k:
            return None
        prev = float(close.iloc[-(k + 1)])
        if prev <= 0.0 or not math.isfinite(prev):
            return None
        val = (p_t / prev - 1.0) * 100.0
        return round(val, 2) if math.isfinite(val) else None

    prev_year = etf_last_ts.year - 1
    prev_yr_series = close.loc[close.index.year == prev_year]
    if len(prev_yr_series) > 0 and float(prev_yr_series.iloc[-1]) > 0.0:
        ret_ytd: float | None = round((p_t / float(prev_yr_series.iloc[-1]) - 1.0) * 100.0, 2)
    else:
        ret_ytd = None

    ret_dict = {
        "1d": _ret_k(1),
        "5d": _ret_k(5),
        "1m": _ret_k(21),
        "3m": _ret_k(63),
        "ytd": ret_ytd,
        "1y": _ret_k(252),
    }

    # 2. Valuation & Trend
    w_52 = close.iloc[-252:]
    is_partial_52w = len(w_52) < 252
    if len(w_52) >= 20:
        high_52w = float(w_52.max())
        low_52w = float(w_52.min())
        dd_52w: float | None = min(0.0, round((p_t / high_52w - 1.0) * 100.0, 2))
        if high_52w == low_52w:
            pos_52w: float | None = 0.5
        else:
            pos_52w = round(float(np.clip((p_t - low_52w) / (high_52w - low_52w), 0.0, 1.0)), 4)
    else:
        dd_52w = None
        pos_52w = None

    flags: list[FlagType] = list(etf.flags)
    if extra_dynamic_flags:
        for fl in extra_dynamic_flags:
            if fl not in flags:
                flags.append(fl)

    if n >= 200:
        ma50 = float(close.iloc[-50:].mean())
        ma200 = float(close.iloc[-200:].mean())
        if ma200 > 0.0 and math.isfinite(ma200):
            ma200_dev: float | None = round((p_t / ma200 - 1.0) * 100.0, 2)
            if p_t > ma50 > ma200:
                trend_state: TrendState = "bull"
            elif p_t < ma50 < ma200:
                trend_state = "bear"
            else:
                trend_state = "neutral"
        else:
            ma200_dev = None
            trend_state = "insufficient"
            if "short_history" not in flags:
                flags.append("short_history")
    else:
        ma200_dev = None
        trend_state = "insufficient"
        if "short_history" not in flags:
            flags.append("short_history")

    rsi_14 = calc_rsi_wilder(close, 14)
    rsi_zone: RsiZone | None
    if rsi_14 is None:
        rsi_zone = None
    elif rsi_14 >= 70.0:
        rsi_zone = "overbought"
    elif rsi_14 <= 30.0:
        rsi_zone = "oversold"
    else:
        rsi_zone = "normal"

    # 3. Volume, CLV & Anomaly Radar
    rets = close.pct_change()
    r_1d = float(rets.iloc[-1]) if (len(rets) >= 2 and pd.notna(rets.iloc[-1])) else 0.0
    vol_t = float(volume.iloc[-1])

    if vol_t <= 0.0 and p_t > 0.0:
        volume_flow: dict[str, Any] = {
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
    else:
        dvol_ser = close * volume
        med20 = dvol_ser.rolling(20, min_periods=15).median().shift(1)
        med20_t = med20.iloc[-1]
        rvol_val: float | None = (
            float(dvol_ser.iloc[-1] / med20_t)
            if (pd.notna(med20_t) and float(med20_t) > 0.0)
            else None
        )
        if rvol_val is not None and not math.isfinite(rvol_val):
            rvol_val = None

        spy_rvol = compute_spy_rvol(spy_sub)
        rel_rvol_val: float | None = (
            (rvol_val / spy_rvol)
            if (rvol_val is not None and spy_rvol is not None and spy_rvol > 0.0)
            else None
        )
        if rel_rvol_val is not None and not math.isfinite(rel_rvol_val):
            rel_rvol_val = None

        prev_c = close.shift(1).fillna(close)
        th = np.maximum(high, prev_c)
        tl = np.minimum(low, prev_c)
        denom = th - tl
        with np.errstate(divide="ignore", invalid="ignore"):
            raw_clv = np.where(denom <= 0.0, 0.0, ((close - tl) - (th - close)) / denom)
        clv_ser = pd.Series(raw_clv, index=sub.index).fillna(0.0).clip(-1.0, 1.0)
        clv_t = float(clv_ser.iloc[-1])

        w5_dvol = dvol_ser.iloc[-5:]
        w5_clv = clv_ser.iloc[-5:]
        dvol_sum = float(w5_dvol.sum())
        flow_5d_val = (
            float(np.clip((w5_clv * w5_dvol).sum() / dvol_sum, -1.0, 1.0))
            if dvol_sum > 0.0
            else 0.0
        )

        std20 = rets.rolling(20, min_periods=15).std(ddof=1).shift(1).iloc[-1]
        std60 = rets.rolling(60, min_periods=20).std(ddof=1).shift(1).iloc[-1]
        sigma_eff = float(
            np.nanmax(
                np.array(
                    [
                        float(std20) if pd.notna(std20) else np.nan,
                        float(std60) if pd.notna(std60) else np.nan,
                        0.0035,
                    ],
                    dtype=float,
                )
            )
        )
        z_ret_val = abs(r_1d) / sigma_eff
        anomaly_score_val: float | None = (
            z_ret_val * math.sqrt(max(rvol_val, 0.5)) if rvol_val is not None else None
        )

        eff_rvol = rel_rvol_val if market_session == "early_close" else rvol_val
        volume_action = classify_volume_action(eff_rvol=eff_rvol, r_1d=r_1d, clv_t=clv_t)
        anomaly_level = classify_anomaly_level(
            pool=etf.pool,
            flags=flags,
            market_session=market_session,
            calendar_flags=calendar_flags,
            r_1d=r_1d,
            z_ret=z_ret_val,
            rvol=rvol_val,
            rel_rvol=rel_rvol_val,
        )

        volume_flow = {
            "dollar_vol": round(float(dvol_ser.iloc[-1]), 2),
            "rvol": round(rvol_val, 2) if rvol_val is not None else None,
            "rel_rvol": round(rel_rvol_val, 2) if rel_rvol_val is not None else None,
            "clv_gap": round(clv_t, 4),
            "z_ret": round(z_ret_val, 2),
            "anomaly_score": round(anomaly_score_val, 2) if anomaly_score_val is not None else None,
            "anomaly_level": anomaly_level,
            "volume_action": volume_action,
            "flow_5d": round(flow_5d_val, 4),
        }

    # 4. RRG
    rrg_obj = compute_rrg(
        close=close,
        spy_close=spy_sub["Close"] if not spy_sub.empty else pd.Series(dtype=float),
        rrg_group=etf.rrg_group,
        is_partial_week=partial_week,
    )

    return {
        "ticker": etf.ticker,
        "name_zh": etf.name_zh,
        "asset_type": "etf",
        "pool": etf.pool,
        "category": etf.category,
        "rrg_group": etf.rrg_group,
        "history_group": etf.history_group,
        "flags": flags,
        "as_of_date": etf_last_ts.strftime("%Y-%m-%d"),
        "price": round(p_t, 2),
        "ret": ret_dict,
        "valuation": {
            "dd_52w": dd_52w,
            "is_partial_52w": is_partial_52w,
            "pos_52w": pos_52w,
            "ma200_dev": ma200_dev,
            "trend_state": trend_state,
            "rsi_14": rsi_14,
            "rsi_zone": rsi_zone,
        },
        "volume_flow": volume_flow,
        "rrg": rrg_obj,
    }


def _is_fresh_core(item: dict[str, Any]) -> bool:
    if item.get("pool") != "core":
        return False
    flags = item.get("flags") or []
    return "stale" not in flags and "delisted_or_suspended" not in flags


def _anomaly_sort_key(item: dict[str, Any]) -> tuple[int, float, float, str]:
    vf = item["volume_flow"]
    lvl = vf["anomaly_level"]
    score = vf["anomaly_score"] if vf["anomaly_score"] is not None else -1.0
    ret1d = abs(item["ret"]["1d"]) if item["ret"]["1d"] is not None else -1.0
    return (-ANOMALY_LEVEL_RANK.get(lvl, 0), -float(score), -float(ret1d), item["ticker"])


def select_home_top6(etfs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Homepage Top 6 anomalies (core fresh only, max 2 per category)."""
    candidates = [
        e for e in etfs if _is_fresh_core(e) and e["volume_flow"]["anomaly_level"] != "none"
    ]
    candidates.sort(key=_anomaly_sort_key)
    selected: list[dict[str, Any]] = []
    cat_counts: dict[str, int] = {}
    for item in candidates:
        cat = item["category"]
        if cat_counts.get(cat, 0) >= 2:
            continue
        selected.append(item)
        cat_counts[cat] = cat_counts.get(cat, 0) + 1
        if len(selected) >= 6:
            break
    return selected


def select_anomaly_top25(etfs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Rotation & Anomaly tab Top 25 anomalies (core fresh only)."""
    candidates = [
        e for e in etfs if _is_fresh_core(e) and e["volume_flow"]["anomaly_level"] != "none"
    ]
    candidates.sort(key=_anomaly_sort_key)
    return candidates[:25]


def select_focus_top8(etfs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Deterministic Top <=8 focus ETFs for News & AI:
    1) Anomaly Top 3 (max 1 per category)
    2) Positive 1d return Top 3 (deduplicated)
    3) Negative 1d return Top 3 (deduplicated)
    Hard cap at 8.
    """
    fresh_core = [e for e in etfs if _is_fresh_core(e)]
    picked: list[dict[str, Any]] = []
    seen: set[str] = set()

    # 1. Anomaly Top 3 (max 1 per category)
    anomalies = [e for e in fresh_core if e["volume_flow"]["anomaly_level"] != "none"]
    anomalies.sort(key=_anomaly_sort_key)
    used_cats: set[str] = set()
    for item in anomalies:
        if item["category"] in used_cats:
            continue
        picked.append(item)
        seen.add(item["ticker"])
        used_cats.add(item["category"])
        if len(picked) >= 3:
            break

    # 2. Top 3 positive 1d gainers (deduplicated)
    gainers = [
        e
        for e in fresh_core
        if e["ticker"] not in seen and e["ret"]["1d"] is not None and e["ret"]["1d"] > 0.0
    ]
    gainers.sort(key=lambda e: (-float(e["ret"]["1d"]), e["ticker"]))
    for item in gainers[:3]:
        picked.append(item)
        seen.add(item["ticker"])

    # 3. Top 3 negative 1d decliners (deduplicated)
    losers = [
        e
        for e in fresh_core
        if e["ticker"] not in seen and e["ret"]["1d"] is not None and e["ret"]["1d"] < 0.0
    ]
    losers.sort(key=lambda e: (float(e["ret"]["1d"]), e["ticker"]))
    for item in losers[:3]:
        if len(picked) >= 8:
            break
        picked.append(item)
        seen.add(item["ticker"])

    return picked[:8]
