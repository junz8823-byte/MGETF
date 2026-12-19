"""Relative Rotation Graph (RRG) engine (weekly W-FRI double-smoothed WMA10 vs SPY)."""

from __future__ import annotations

import math
from typing import Any

import numpy as np
import pandas as pd

from src.models import RrgGroupId, RrgQuadrant


def wma(series: pd.Series, window: int = 10) -> pd.Series:
    """Linearly weighted moving average with weights 1..window."""
    weights = np.arange(1, window + 1, dtype=float)
    denom = float(weights.sum())
    return series.rolling(window=window, min_periods=window).apply(
        lambda x: float(np.dot(x, weights) / denom),
        raw=True,
    )


def classify_quadrant(rs: float, mom: float) -> RrgQuadrant:
    """Map (RS-Ratio, RS-Momentum) to canonical RRG quadrant."""
    if rs >= 100.0 and mom >= 100.0:
        return "leading"
    if rs >= 100.0 and mom < 100.0:
        return "weakening"
    if rs < 100.0 and mom < 100.0:
        return "lagging"
    return "improving"


def compute_rrg(
    close: pd.Series,
    spy_close: pd.Series,
    *,
    rrg_group: RrgGroupId | None,
    is_partial_week: bool,
    tail_length: int = 8,
) -> dict[str, Any] | None:
    """Compute weekly double-smoothed WMA10 RRG tail using actual last trading dates per week."""
    if rrg_group is None:
        return None

    clean_etf = close.dropna()
    clean_etf = clean_etf[clean_etf > 0]
    clean_spy = spy_close.dropna()
    clean_spy = clean_spy[clean_spy > 0]

    if clean_etf.empty or clean_spy.empty:
        return {
            "rrg_eligible": False,
            "is_partial_week": is_partial_week,
            "quadrant": None,
            "prev_quadrant": None,
            "tail": [],
        }

    w_etf = clean_etf.resample("W-FRI").last().dropna()
    w_spy = clean_spy.resample("W-FRI").last().dropna()
    actual_dates = clean_etf.index.to_series().resample("W-FRI").max().dropna()

    common_w = w_etf.index.intersection(w_spy.index).intersection(actual_dates.index)
    w_etf = w_etf.loc[common_w]
    w_spy = w_spy.loc[common_w]
    actual_dates = actual_dates.loc[common_w]

    if len(w_etf) < 30:
        return {
            "rrg_eligible": False,
            "is_partial_week": is_partial_week,
            "quadrant": None,
            "prev_quadrant": None,
            "tail": [],
        }

    rs = w_etf / w_spy
    s1 = wma(rs, 10)
    s2 = wma(s1, 10)
    rs_ratio = 100.0 * (s1 / s2.replace(0.0, np.nan))
    wma_ratio = wma(rs_ratio, 10)
    rs_mom = 100.0 * (rs_ratio / wma_ratio.replace(0.0, np.nan))

    rrg_df = pd.DataFrame({"d": actual_dates, "rs": rs_ratio, "mom": rs_mom}).dropna()
    rrg_df = rrg_df[
        np.isfinite(rrg_df["rs"])
        & np.isfinite(rrg_df["mom"])
        & (rrg_df["rs"] > 0.0)
        & (rrg_df["mom"] > 0.0)
    ]

    if len(rrg_df) < 2:
        return {
            "rrg_eligible": False,
            "is_partial_week": is_partial_week,
            "quadrant": None,
            "prev_quadrant": None,
            "tail": [],
        }

    tail_df = rrg_df.iloc[-tail_length:]
    tail: list[dict[str, Any]] = []
    for row in tail_df.itertuples(index=False):
        rs_val = round(float(row.rs), 2)
        mom_val = round(float(row.mom), 2)
        if not (math.isfinite(rs_val) and math.isfinite(mom_val) and rs_val > 0 and mom_val > 0):
            continue
        tail.append(
            {
                "d": pd.Timestamp(row.d).strftime("%Y-%m-%d"),
                "rs": rs_val,
                "mom": mom_val,
            }
        )

    if len(tail) < 2:
        return {
            "rrg_eligible": False,
            "is_partial_week": is_partial_week,
            "quadrant": None,
            "prev_quadrant": None,
            "tail": [],
        }

    return {
        "rrg_eligible": True,
        "is_partial_week": is_partial_week,
        "quadrant": classify_quadrant(tail[-1]["rs"], tail[-1]["mom"]),
        "prev_quadrant": classify_quadrant(tail[-2]["rs"], tail[-2]["mom"]),
        "tail": tail,
    }
