"""Generate realistic, schema-validated `web/mock-data/` fixtures for MGETF.

Produces:
- `web/mock-data/manifest.json`
- `web/mock-data/latest.json`
- `web/mock-data/archive/2026-12-16.json`, `2026-12-17.json`, `2026-12-18.json`
- `web/mock-data/history/<group>.json` (9 groups x 252 trading days)
- `web/mock-data/history/tickers/<TICKER>.json` (128 ETFs x hybrid 6-tuple OHLCV: 504d daily + ~219w weekly)

All metrics are computed deterministically from simulated ~6-year OHLCV series
using the exact v2.0.1 blueprint formulas, then double-validated against both
Pydantic v2 models and exported JSON Schemas (`config/schemas/*.schema.json`).

Usage:
    cd pipeline && uv run python -m src.generate_mock
"""

from __future__ import annotations

import hashlib
import json
import math
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import exchange_calendars as xcals
import jsonschema
import numpy as np
import pandas as pd

from src import SCHEMA_VERSION
from src.exporter import DAILY_CANDLE_DAYS, build_long_ticker_history
from src.models import (
    ALL_HISTORY_GROUPS,
    DailySnapshot,
    EtfConfigItem,
    HistoryGroup,
    Manifest,
    UniverseConfig,
    compute_overall_health,
)

REPO_ROOT = Path(__file__).resolve().parents[2]
CONFIG_PATH = REPO_ROOT / "config" / "etfs.json"
SCHEMA_DIR = REPO_ROOT / "config" / "schemas"
MOCK_DIR = REPO_ROOT / "web" / "mock-data"

ARCHIVE_DATES = ("2026-12-16", "2026-12-17", "2026-12-18")
LATEST_DATE = ARCHIVE_DATES[-1]
MOCK_TRADING_DAYS = 1560


# Base price, annualized drift, daily vol, base dollar volume (USD), factor loadings
# Factors: [market, tech_growth, duration_bond, commodity, intl, crypto]
CATEGORY_DEFAULTS: dict[str, tuple[float, float, float, float, tuple[float, ...]]] = {
    "us_broad": (260.0, 0.11, 0.0095, 2.2e9, (1.00, 0.15, 0.05, 0.02, 0.10, 0.02)),
    "us_sectors": (110.0, 0.09, 0.0110, 1.1e9, (0.85, 0.10, 0.08, 0.08, 0.05, 0.00)),
    "factors_dividend": (125.0, 0.10, 0.0092, 6.5e8, (0.92, 0.05, 0.06, 0.02, 0.05, 0.00)),
    "fixed_income": (92.0, 0.03, 0.0050, 7.5e8, (0.08, 0.02, 0.90, -0.08, 0.05, 0.00)),
    "commodities_fx": (58.0, 0.07, 0.0130, 4.8e8, (0.15, -0.02, 0.10, 0.92, 0.18, 0.05)),
    "global_intl": (64.0, 0.08, 0.0115, 5.2e8, (0.55, 0.05, 0.06, 0.18, 0.85, 0.00)),
    "us_subsectors": (135.0, 0.12, 0.0145, 5.5e8, (0.88, 0.28, 0.02, 0.10, 0.05, 0.02)),
    "themes_crypto": (52.0, 0.15, 0.0185, 4.0e8, (0.78, 0.55, 0.05, 0.05, 0.08, 0.30)),
}

# Realistic price & profile overrides for key tickers
TICKER_OVERRIDES: dict[str, dict[str, Any]] = {
    "SPY": {"price": 612.0, "drift": 0.13, "vol": 0.0085, "dvol": 3.4e10, "beta": (1.00, 0.18, 0.04, 0.02, 0.08, 0.02)},
    "VOO": {"price": 562.0, "drift": 0.13, "vol": 0.0085, "dvol": 3.2e9, "beta": (1.00, 0.18, 0.04, 0.02, 0.08, 0.02)},
    "VTI": {"price": 302.0, "drift": 0.125, "vol": 0.0088, "dvol": 1.1e9, "beta": (1.00, 0.16, 0.04, 0.02, 0.08, 0.02)},
    "QQQ": {"price": 538.0, "drift": 0.19, "vol": 0.0118, "dvol": 1.8e10, "beta": (0.95, 0.72, 0.06, -0.02, 0.05, 0.05)},
    "QQQM": {"price": 221.0, "drift": 0.19, "vol": 0.0118, "dvol": 8.5e8, "beta": (0.95, 0.72, 0.06, -0.02, 0.05, 0.05)},
    "DIA": {"price": 446.0, "drift": 0.10, "vol": 0.0078, "dvol": 1.6e9, "beta": (0.88, -0.05, 0.04, 0.06, 0.05, 0.00)},
    "IWM": {"price": 232.0, "drift": 0.07, "vol": 0.0128, "dvol": 6.8e9, "beta": (0.95, 0.12, 0.15, 0.08, 0.08, 0.04)},
    "XLK": {"price": 248.0, "drift": 0.22, "vol": 0.0128, "dvol": 1.9e9, "beta": (0.92, 0.82, 0.05, -0.03, 0.04, 0.04)},
    "XLF": {"price": 51.5, "drift": 0.16, "vol": 0.0102, "dvol": 2.1e9, "beta": (0.88, -0.06, -0.18, 0.05, 0.05, 0.02)},
    "XLV": {"price": 146.0, "drift": 0.04, "vol": 0.0085, "dvol": 1.2e9, "beta": (0.62, -0.05, 0.12, -0.02, 0.04, 0.00)},
    "XLE": {"price": 88.5, "drift": -0.04, "vol": 0.0135, "dvol": 1.5e9, "beta": (0.55, -0.15, -0.08, 0.82, 0.12, 0.00)},
    "XLP": {"price": 82.0, "drift": 0.05, "vol": 0.0068, "dvol": 9.8e8, "beta": (0.48, -0.12, 0.18, 0.02, 0.03, 0.00)},
    "XLU": {"price": 81.5, "drift": 0.14, "vol": 0.0095, "dvol": 9.2e8, "beta": (0.45, 0.18, 0.42, 0.02, 0.02, 0.00)},
    "XLRE": {"price": 42.8, "drift": 0.02, "vol": 0.0105, "dvol": 4.2e8, "beta": (0.62, -0.02, 0.58, 0.02, 0.04, 0.00)},
    "XLC": {"price": 103.0, "drift": 0.21, "vol": 0.0115, "dvol": 6.8e8, "beta": (0.88, 0.62, 0.05, -0.02, 0.06, 0.03)},
    "SCHD": {"price": 28.9, "drift": 0.08, "vol": 0.0074, "dvol": 4.5e8, "beta": (0.76, -0.12, 0.10, 0.06, 0.04, 0.00)},
    "SMH": {"price": 264.0, "drift": 0.30, "vol": 0.0185, "dvol": 2.6e9, "beta": (0.95, 0.96, 0.02, 0.02, 0.12, 0.08)},
    "SOXX": {"price": 238.0, "drift": 0.27, "vol": 0.0178, "dvol": 1.1e9, "beta": (0.94, 0.92, 0.02, 0.02, 0.10, 0.07)},
    "SGOV": {"price": 100.42, "drift": 0.043, "vol": 0.00045, "dvol": 9.5e8, "beta": (0.00, 0.00, 0.04, 0.00, 0.00, 0.00)},
    "SHY": {"price": 82.4, "drift": 0.038, "vol": 0.0012, "dvol": 4.8e8, "beta": (0.02, 0.00, 0.25, -0.02, 0.00, 0.00)},
    "JAAA": {"price": 50.8, "drift": 0.054, "vol": 0.0009, "dvol": 2.4e8, "beta": (0.03, 0.00, 0.06, 0.00, 0.00, 0.00)},
    "BKLN": {"price": 21.1, "drift": 0.065, "vol": 0.0018, "dvol": 1.6e8, "beta": (0.14, 0.00, 0.04, 0.00, 0.02, 0.00)},
    "IEF": {"price": 93.8, "drift": 0.015, "vol": 0.0052, "dvol": 7.5e8, "beta": (-0.06, 0.02, 0.92, -0.06, 0.03, 0.00)},
    "TLT": {"price": 89.6, "drift": -0.03, "vol": 0.0102, "dvol": 3.4e9, "beta": (-0.08, 0.05, 1.45, -0.10, 0.04, 0.00)},
    "EDV": {"price": 71.2, "drift": -0.05, "vol": 0.0145, "dvol": 2.2e8, "beta": (-0.10, 0.06, 1.85, -0.12, 0.05, 0.00)},
    "HYG": {"price": 79.8, "drift": 0.07, "vol": 0.0038, "dvol": 2.8e9, "beta": (0.48, 0.08, 0.35, 0.05, 0.08, 0.04)},
    "BND": {"price": 73.1, "drift": 0.025, "vol": 0.0038, "dvol": 5.5e8, "beta": (0.02, 0.01, 0.85, -0.04, 0.02, 0.00)},
    "GLD": {"price": 256.0, "drift": 0.24, "vol": 0.0096, "dvol": 2.2e9, "beta": (0.10, 0.05, 0.38, 0.72, 0.22, 0.12)},
    "SLV": {"price": 30.8, "drift": 0.22, "vol": 0.0165, "dvol": 7.8e8, "beta": (0.16, 0.06, 0.32, 0.85, 0.25, 0.14)},
    "USO": {"price": 71.4, "drift": -0.12, "vol": 0.0185, "dvol": 5.2e8, "beta": (0.18, -0.08, -0.15, 0.96, 0.15, 0.02)},
    "UUP": {"price": 29.4, "drift": 0.03, "vol": 0.0040, "dvol": 1.2e8, "beta": (-0.12, -0.05, -0.28, -0.45, -0.78, -0.08)},
    "FXE": {"price": 97.2, "drift": -0.02, "vol": 0.0042, "dvol": 8.5e7, "beta": (0.10, 0.04, 0.25, 0.35, 0.75, 0.04)},
    "FXY": {"price": 60.5, "drift": -0.04, "vol": 0.0056, "dvol": 1.1e8, "beta": (-0.18, -0.10, 0.55, 0.12, 0.42, -0.08)},
    "KWEB": {"price": 31.8, "drift": 0.11, "vol": 0.0210, "dvol": 8.2e8, "beta": (0.38, 0.25, 0.06, 0.10, 0.95, 0.10)},
    "FXI": {"price": 32.4, "drift": 0.12, "vol": 0.0175, "dvol": 1.1e9, "beta": (0.35, 0.15, 0.05, 0.12, 0.92, 0.06)},
    "EWZ": {"price": 25.8, "drift": -0.18, "vol": 0.0165, "dvol": 5.8e8, "beta": (0.42, -0.05, 0.08, 0.52, 0.75, 0.02)},
    "KRE": {"price": 59.4, "drift": -0.08, "vol": 0.0172, "dvol": 8.9e8, "beta": (0.78, -0.12, -0.22, 0.04, 0.04, 0.02)},
    "XBI": {"price": 94.2, "drift": 0.06, "vol": 0.0178, "dvol": 8.4e8, "beta": (0.72, 0.28, 0.26, -0.02, 0.04, 0.05)},
    "TAN": {"price": 36.2, "drift": -0.26, "vol": 0.0225, "dvol": 1.5e8, "beta": (0.65, 0.18, 0.35, 0.10, 0.18, 0.04)},
    "ICLN": {"price": 12.6, "drift": -0.20, "vol": 0.0165, "dvol": 1.1e8, "beta": (0.62, 0.15, 0.38, 0.12, 0.25, 0.02)},
    "LIT": {"price": 41.5, "drift": -0.15, "vol": 0.0185, "dvol": 1.2e8, "beta": (0.60, 0.22, 0.10, 0.45, 0.42, 0.04)},
    "AIQ": {"price": 41.8, "drift": 0.26, "vol": 0.0145, "dvol": 2.4e8, "beta": (0.90, 0.85, 0.04, 0.00, 0.12, 0.06)},
    "GRID": {"price": 134.0, "drift": 0.24, "vol": 0.0135, "dvol": 1.8e8, "beta": (0.78, 0.45, 0.12, 0.12, 0.22, 0.02)},
    "DTCR": {"price": 18.9, "drift": 0.21, "vol": 0.0138, "dvol": 9.5e7, "beta": (0.72, 0.58, 0.35, 0.02, 0.08, 0.02)},
    "IBIT": {"price": 58.6, "drift": 0.42, "vol": 0.0320, "dvol": 2.4e9, "beta": (0.35, 0.30, 0.05, 0.12, 0.10, 1.00)},
    "ETHA": {"price": 27.4, "drift": 0.14, "vol": 0.0380, "dvol": 5.5e8, "beta": (0.35, 0.32, 0.05, 0.10, 0.10, 1.05)},
    "BLOK": {"price": 46.2, "drift": 0.26, "vol": 0.0310, "dvol": 1.4e8, "beta": (0.58, 0.42, 0.05, 0.05, 0.10, 0.85)},
    "AVUV": {"price": 97.4, "drift": 0.09, "vol": 0.0120, "dvol": 2.6e8, "beta": (0.92, -0.05, 0.08, 0.10, 0.06, 0.02)},
    "VT": {"price": 124.0, "drift": 0.10, "vol": 0.0085, "dvol": 3.4e8, "beta": (0.82, 0.12, 0.06, 0.08, 0.45, 0.02)},
    "VXUS": {"price": 64.5, "drift": 0.07, "vol": 0.0095, "dvol": 3.8e8, "beta": (0.52, 0.05, 0.06, 0.16, 0.88, 0.00)},
}

# Scripted shock events on the 3 archive days to showcase rich anomalies & regime shifts
# Format: date -> ticker -> (ret_override, rvol_mult, close_bias)
# close_bias in [-1, 1] steers intraday CLV gap
SCRIPTED_DAYS: dict[str, dict[str, tuple[float, float, float]]] = {
    "2026-12-16": {
        "SPY": (-0.0018, 1.02, -0.15),
        "QQQ": (0.0012, 1.08, 0.20),
        "XLP": (0.0038, 1.15, 0.42),
        "IWM": (-0.0068, 1.25, -0.45),
        "HYG": (-0.0005, 1.04, -0.10),
        "IEF": (0.0022, 1.12, 0.35),
        "USO": (-0.0430, 2.35, -0.78),
        "XLE": (-0.0265, 1.95, -0.64),
        "XOP": (-0.0360, 2.15, -0.72),
        "TLT": (0.0195, 1.88, 0.65),
        "XBI": (0.0340, 2.05, 0.72),
        "KWEB": (-0.0390, 2.10, -0.66),
        "TAN": (-0.0480, 1.95, -0.75),
    },
    "2026-12-17": {
        "SPY": (0.0074, 1.08, 0.62),
        "QQQ": (0.0138, 1.22, 0.76),
        "XLP": (-0.0022, 0.96, -0.25),
        "IWM": (0.0096, 1.18, 0.58),
        "HYG": (0.0036, 1.14, 0.50),
        "IEF": (0.0008, 0.98, 0.12),
        "SMH": (0.0395, 2.28, 0.82),
        "XLK": (0.0225, 1.85, 0.74),
        "AIQ": (0.0310, 2.12, 0.78),
        "GRID": (0.0285, 2.04, 0.70),
        "GLD": (0.0192, 1.92, 0.68),
        "KRE": (-0.0290, 1.88, -0.62),
        "IBIT": (0.0640, 2.20, 0.80),
        "EWZ": (-0.0320, 1.72, -0.58),
    },
    "2026-12-18": {
        # Quad witching Friday: elevate broad market volume moderately, give clear high-rel_rvol leaders
        "SPY": (0.0062, 1.38, 0.56),
        "VOO": (0.0061, 1.32, 0.55),
        "QQQ": (0.0118, 1.46, 0.68),
        "QQQM": (0.0117, 1.40, 0.67),
        "XLP": (-0.0028, 1.28, -0.32),
        "IWM": (0.0084, 1.44, 0.52),
        "HYG": (0.0028, 1.32, 0.44),
        "IEF": (-0.0014, 1.26, -0.22),
        "SMH": (0.0415, 3.15, 0.84),
        "SOXX": (0.0385, 2.40, 0.80),
        "XLK": (0.0235, 2.95, 0.74),
        "GRID": (0.0345, 3.10, 0.78),
        "DTCR": (0.0320, 2.90, 0.72),
        "GLD": (0.0205, 2.88, 0.70),
        "KWEB": (0.0460, 3.25, 0.76),
        "XBI": (-0.0385, 3.05, -0.74),
        "USO": (-0.0395, 3.10, -0.68),
        "XLE": (-0.0275, 2.95, -0.62),
        "TLT": (-0.0195, 2.85, -0.58),
        "IBIT": (0.0680, 3.35, 0.82),
        "XLI": (0.0038, 4.35, -0.45),  # heavy_turnover + fade_high example
        "KRE": (-0.0110, 2.60, 0.55),  # dip_absorb example
        "TAN": (-0.0420, 2.95, -0.78),
    },
}


def get_trading_dates(end_date: str, count: int = MOCK_TRADING_DAYS) -> pd.DatetimeIndex:
    """Fetch `count` real XNYS sessions ending on `end_date`, with weekday fallback."""
    end_ts = pd.Timestamp(end_date)
    start_ts = end_ts - pd.Timedelta(days=int(count * 1.65) + 15)
    try:
        cal = xcals.get_calendar("XNYS")
        sessions = cal.sessions_in_range(start_ts, end_ts)
        if len(sessions) >= count:
            return pd.DatetimeIndex(sessions[-count:]).tz_localize(None)
    except Exception:
        pass
    bdays = pd.bdate_range(end=end_ts, periods=count)
    return bdays


def is_partial_week(target_date: pd.Timestamp) -> bool:
    """Return True if XNYS has another trading session later in the same Mon-Fri week."""
    friday = target_date + pd.Timedelta(days=(4 - target_date.weekday()))
    if target_date >= friday:
        return False
    try:
        cal = xcals.get_calendar("XNYS")
        later = cal.sessions_in_range(target_date + pd.Timedelta(days=1), friday)
        return len(later) > 0
    except Exception:
        return target_date.weekday() < 4


def wma(series: pd.Series, window: int = 10) -> pd.Series:
    weights = np.arange(1, window + 1, dtype=float)
    denom = float(weights.sum())
    return series.rolling(window=window, min_periods=window).apply(
        lambda x: float(np.dot(x, weights) / denom), raw=True
    )


def calc_rsi_wilder(close: pd.Series, period: int = 14) -> float | None:
    if len(close) < period + 1:
        return None
    delta = close.diff().dropna()
    gain = delta.clip(lower=0.0)
    loss = (-delta).clip(lower=0.0)
    avg_gain = gain.ewm(alpha=1.0 / period, adjust=False).mean().iloc[-1]
    avg_loss = loss.ewm(alpha=1.0 / period, adjust=False).mean().iloc[-1]
    if avg_gain == 0.0 and avg_loss == 0.0:
        return 50.0
    if avg_loss == 0.0:
        return 100.0
    rs = avg_gain / avg_loss
    return round(float(100.0 - 100.0 / (1.0 + rs)), 1)


def simulate_ohlcv(
    etfs: list[EtfConfigItem],
    dates: pd.DatetimeIndex,
    seed: int = 20261218,
) -> dict[str, pd.DataFrame]:
    """Generate correlated ~6Y OHLCV DataFrames for all 128 ETFs (preserving trailing 2Y seed trajectory)."""
    rng = np.random.default_rng(seed)
    n_total = len(dates)
    n_tail = min(n_total, DAILY_CANDLE_DAYS)
    n_prior = n_total - n_tail
    tail_dates = dates[-n_tail:]

    # 6 macro latent daily factors for trailing 2Y window
    raw_factors = rng.normal(0.0, 0.0075, size=(n_tail, 6))
    raw_factors[:, 2] *= 0.65  # bond duration factor
    raw_factors[:, 3] *= 1.15  # commodity factor
    raw_factors[:, 4] *= 0.95  # intl factor
    raw_factors[:, 5] *= 2.40  # crypto factor
    # Add gentle trend waves so RRG trajectories rotate smoothly across quadrants
    t = np.linspace(0.0, 4.0 * np.pi, n_tail)
    raw_factors[:, 1] += 0.00055 * np.sin(t + 0.3)
    raw_factors[:, 2] += 0.00035 * np.cos(t * 0.9)
    raw_factors[:, 3] += 0.00050 * np.sin(t * 0.8 + 1.4)
    raw_factors[:, 4] += 0.00045 * np.cos(t * 1.1 + 0.7)

    # Prior multi-year macro latent factors (~4+ years prior to trailing 2Y)
    rng_prior = np.random.default_rng(seed + 10_000)
    if n_prior > 0:
        raw_factors_prior = rng_prior.normal(0.0, 0.0075, size=(n_prior, 6))
        raw_factors_prior[:, 2] *= 0.65
        raw_factors_prior[:, 3] *= 1.15
        raw_factors_prior[:, 4] *= 0.95
        raw_factors_prior[:, 5] *= 2.20
        t_prior = np.linspace(0.0, (n_prior / 252.0) * 2.0 * np.pi, n_prior)
        raw_factors_prior[:, 0] += 0.00040 * np.sin(t_prior * 0.65)
        raw_factors_prior[:, 1] += 0.00055 * np.sin(t_prior + 0.3)
        raw_factors_prior[:, 2] += 0.00035 * np.cos(t_prior * 0.9)
        raw_factors_prior[:, 3] += 0.00050 * np.sin(t_prior * 0.8 + 1.4)
        raw_factors_prior[:, 4] += 0.00045 * np.cos(t_prior * 1.1 + 0.7)
    else:
        raw_factors_prior = np.zeros((0, 6), dtype=float)
        t_prior = np.zeros(0, dtype=float)

    tail_date_to_idx = {d.strftime("%Y-%m-%d"): idx for idx, d in enumerate(tail_dates)}
    frames: dict[str, pd.DataFrame] = {}

    for etf in etfs:
        base_price, drift, vol, dvol, beta = CATEGORY_DEFAULTS[etf.category]
        ov = TICKER_OVERRIDES.get(etf.ticker, {})
        base_price = float(ov.get("price", base_price * rng.uniform(0.55, 1.55)))
        drift = float(ov.get("drift", drift + rng.uniform(-0.08, 0.09)))
        vol = float(ov.get("vol", vol * rng.uniform(0.85, 1.20)))
        dvol = float(ov.get("dvol", dvol * rng.uniform(0.45, 1.65)))
        beta_vec = np.array(ov.get("beta", beta), dtype=float)

        # Idiosyncratic slow sine wave for smooth RRG rotation
        phase = rng.uniform(0.0, 2.0 * np.pi)
        wave = 0.00035 * np.sin(t * rng.uniform(0.7, 1.3) + phase)
        if "ultra_low_vol_cash" in etf.flags:
            wave = np.zeros(n_tail)

        sys_ret = raw_factors @ beta_vec * (vol / 0.011)
        idio_ret = rng.normal(drift / 252.0, vol * 0.65, size=n_tail) + wave
        daily_ret = np.clip(sys_ret * 0.65 + idio_ret, -0.14, 0.14)

        # Apply scripted archive-day moves
        rvol_mult = np.ones(n_tail, dtype=float)
        close_bias = rng.uniform(-0.65, 0.65, size=n_tail)
        for day_str, day_map in SCRIPTED_DAYS.items():
            if day_str in tail_date_to_idx and etf.ticker in day_map:
                idx = tail_date_to_idx[day_str]
                ret_ov, rv_m, c_bias = day_map[etf.ticker]
                daily_ret[idx] = ret_ov
                rvol_mult[idx] = rv_m
                close_bias[idx] = c_bias

        # Build prices anchored so final close lands near realistic base_price
        cum = np.cumprod(1.0 + daily_ret)
        close_tail = base_price * (cum / cum[-1])
        close_tail = np.maximum(close_tail, 1.5)

        prev_close_tail = np.concatenate([[close_tail[0]], close_tail[:-1]])
        intraday_amp_tail = np.maximum(
            np.abs(daily_ret) * 1.45, vol * rng.uniform(0.55, 1.15, size=n_tail)
        )
        span_tail = np.maximum(prev_close_tail * intraday_amp_tail, close_tail * 0.0008)

        # Construct High / Low around Close consistent with close_bias
        # clv ~ (2*C - H - L) / (H - L) => H = C + span*(1 - bias)/2, L = C - span*(1 + bias)/2
        b_tail = np.clip(close_bias, -0.92, 0.92)
        high_tail = np.maximum(close_tail + span_tail * (1.0 - b_tail) * 0.5, close_tail)
        low_tail = np.maximum(
            np.minimum(close_tail - span_tail * (1.0 + b_tail) * 0.5, close_tail), 0.1
        )
        open_tail = np.clip(prev_close_tail * (1.0 + daily_ret * 0.35), low_tail, high_tail)

        # Log-normal realistic daily volume scaled by scripted rvol multipliers
        vol_noise_tail = rng.lognormal(mean=0.0, sigma=0.22, size=n_tail)
        base_shares = dvol / base_price
        volume_tail = np.maximum(np.round(base_shares * vol_noise_tail * rvol_mult), 1000).astype(
            int
        )

        if n_prior > 0:
            phase_p = rng_prior.uniform(0.0, 2.0 * np.pi)
            wave_p = 0.00035 * np.sin(t_prior * rng_prior.uniform(0.7, 1.3) + phase_p)
            if "ultra_low_vol_cash" in etf.flags:
                wave_p = np.zeros(n_prior)
            drift_p = float(np.clip(drift, -0.14, 0.20))
            sys_ret_p = raw_factors_prior @ beta_vec * (vol / 0.011)
            idio_ret_p = rng_prior.normal(drift_p / 252.0, vol * 0.65, size=n_prior) + wave_p
            daily_ret_p = np.clip(sys_ret_p * 0.65 + idio_ret_p, -0.14, 0.14)

            anchor_end = float(close_tail[0]) / max(1.0 + float(daily_ret[0]), 0.2)
            cum_p = np.cumprod(1.0 + daily_ret_p)
            close_p = np.maximum(anchor_end * (cum_p / cum_p[-1]), 1.5)

            prev_close_p = np.concatenate([[close_p[0]], close_p[:-1]])
            amp_p = np.maximum(
                np.abs(daily_ret_p) * 1.45, vol * rng_prior.uniform(0.55, 1.15, size=n_prior)
            )
            span_p = np.maximum(prev_close_p * amp_p, close_p * 0.0008)
            b_p = np.clip(rng_prior.uniform(-0.65, 0.65, size=n_prior), -0.92, 0.92)
            high_p = np.maximum(close_p + span_p * (1.0 - b_p) * 0.5, close_p)
            low_p = np.maximum(np.minimum(close_p - span_p * (1.0 + b_p) * 0.5, close_p), 0.1)
            open_p = np.clip(prev_close_p * (1.0 + daily_ret_p * 0.35), low_p, high_p)

            vol_noise_p = rng_prior.lognormal(mean=0.0, sigma=0.22, size=n_prior)
            volume_p = np.maximum(np.round(base_shares * vol_noise_p), 1000).astype(int)

            open_arr = np.concatenate([open_p, open_tail])
            high_arr = np.concatenate([high_p, high_tail])
            low_arr = np.concatenate([low_p, low_tail])
            close_arr = np.concatenate([close_p, close_tail])
            volume_arr = np.concatenate([volume_p, volume_tail])
        else:
            open_arr = open_tail
            high_arr = high_tail
            low_arr = low_tail
            close_arr = close_tail
            volume_arr = volume_tail

        df = pd.DataFrame(
            {
                "Open": np.round(open_arr, 4),
                "High": np.round(high_arr, 4),
                "Low": np.round(low_arr, 4),
                "Close": np.round(close_arr, 4),
                "Volume": volume_arr,
            },
            index=dates,
        )
        frames[etf.ticker] = df

    return frames


@dataclass(frozen=True)
class DayMacroPreset:
    vix: tuple[float, float, float]  # value, chg_abs, chg_pct
    tnx: tuple[float, float, float]  # value, chg_abs, chg_bp
    irx: tuple[float, float, float]  # value, chg_abs, chg_bp
    dgs10: tuple[float, float, str]  # value, chg_5d, obs_date
    dgs2: tuple[float, float, str]
    dfii10: tuple[float, float, str]
    hy_oas: tuple[float, float, str]
    nfci: tuple[float, float, str]
    calendar_flags: list[str]
    generated_at: str
    summary_tag: str
    macro_commentary: str
    bullets: list[dict[str, Any]]
    news: list[dict[str, Any]]


def build_day_presets() -> dict[str, DayMacroPreset]:
    return {
        "2026-12-16": DayMacroPreset(
            vix=(17.85, 0.62, 3.60),
            tnx=(4.24, -0.05, -5.0),
            irx=(4.12, -0.01, -1.0),
            dgs10=(4.29, -0.06, "2026-12-15"),
            dgs2=(4.04, -0.04, "2026-12-15"),
            dfii10=(1.94, -0.04, "2026-12-15"),
            hy_oas=(3.18, 0.06, "2026-12-15"),
            nfci=(-0.44, -0.01, "2026-12-11"),
            calendar_flags=[],
            generated_at="2026-12-16T23:25:18Z",
            summary_tag="油价下挫·利率回落·盘面分化",
            macro_commentary="10Y 美债名义与实际利率同步下行 5bp，长久期美债 TLT 显著走强缓解估值压力；高收益信用利差仅小幅走阔 6bp，整体金融条件维持宽松区间。",
            bullets=[
                {
                    "tag": "regime",
                    "text": "美股整体缩量分化，大盘标普小幅整理而小盘股 IWM 承压走弱，资金转向必选消费 XLP 与长债 TLT 防御。",
                    "tickers": ["SPY", "IWM", "XLP", "TLT"],
                    "evidence_news_ids": ["N1", "N2"],
                },
                {
                    "tag": "anomaly",
                    "text": "原油期货 USO 与上游油气 XOP 放量下挫，拖累能源板块 XLE 领跌一级行业。",
                    "tickers": ["USO", "XOP", "XLE"],
                    "evidence_news_ids": ["N3"],
                },
                {
                    "tag": "sector",
                    "text": "长端收益率回落叠加临床催化，生物科技 XBI 逆势放量走强。",
                    "tickers": ["XBI", "TLT"],
                    "evidence_news_ids": ["N4"],
                },
                {
                    "tag": "risk",
                    "text": "中概互联 KWEB 与光伏 TAN 承压回落，高波动主题仓位出现阶段性获利了结。",
                    "tickers": ["KWEB", "TAN"],
                    "evidence_news_ids": ["N5"],
                },
            ],
            news=[
                {
                    "id": "N1",
                    "tickers": ["SPY", "TLT", "IEF"],
                    "title_zh": "美联储会议前美债收益率回落，市场押注通胀延续温和下行",
                    "title_en": "Treasury yields slip ahead of Fed policy decision as inflation cools",
                    "summary_zh": "10年期美债收益率下行5个基点，长久期国债ETF放量反弹。",
                    "confidence": "high",
                    "source": "Reuters",
                    "provider": "finnhub",
                    "requires_proxy": False,
                    "published_at": "2026-12-16T19:45:00Z",
                    "url": "https://www.reuters.com/markets/us/treasury-yields-slip-fed-2026-12-16/",
                },
                {
                    "id": "N2",
                    "tickers": ["IWM", "XLP"],
                    "title_zh": "小盘股在利率决议前跑输防御板块，投资者降低周期敞口",
                    "title_en": "Small caps lag defensive staples as investors trim cyclical risk",
                    "summary_zh": "罗素2000指数承压，必选消费板块录得温和避险流入。",
                    "confidence": "medium",
                    "source": "CNBC",
                    "provider": "cnbc_rss",
                    "requires_proxy": False,
                    "published_at": "2026-12-16T18:20:00Z",
                    "url": "https://www.cnbc.com/2026/12/16/small-caps-lag-defensive-sectors.html",
                },
                {
                    "id": "N3",
                    "tickers": ["USO", "XLE", "XOP"],
                    "title_zh": "EIA 原油库存超预期累库，WTI 原油与美国油气开采股集体下挫",
                    "title_en": "Crude oil slides after surprise EIA inventory build hits energy producers",
                    "summary_zh": "原油库存增幅超出市场预期，拖累能源ETF与油气上游板块放量下跌。",
                    "confidence": "high",
                    "source": "Bloomberg",
                    "provider": "finnhub",
                    "requires_proxy": False,
                    "published_at": "2026-12-16T16:10:00Z",
                    "url": "https://www.bloomberg.com/news/articles/2026-12-16/crude-oil-slides-eia-inventory",
                },
                {
                    "id": "N4",
                    "tickers": ["XBI", "IHI"],
                    "title_zh": "多项生物科技三期临床达标叠加并购预期，推动等权生科指数放量拉升",
                    "title_en": "Biotech shares rally on late-stage trial readouts and M&A momentum",
                    "summary_zh": "中小市值生物科技管线进展提振风险偏好，XBI 成交额显著放大。",
                    "confidence": "high",
                    "source": "Yahoo Finance",
                    "provider": "yahoo_news",
                    "requires_proxy": False,
                    "published_at": "2026-12-16T17:30:00Z",
                    "url": "https://finance.yahoo.com/news/biotech-rally-trial-readouts-20261216.html",
                },
                {
                    "id": "N5",
                    "tickers": ["KWEB", "FXI", "TAN"],
                    "title_zh": "离岸中概与光伏产业链承压，海外资金短线获利回吐",
                    "title_en": "China internet ADRs and solar equities retreat amid profit taking",
                    "summary_zh": "关税预期反复令中概互联与新能源板块出现资金净流出。",
                    "confidence": "medium",
                    "source": "Google News",
                    "provider": "google_news_rss",
                    "requires_proxy": True,
                    "published_at": "2026-12-16T15:05:00Z",
                    "url": "https://news.google.com/rss/articles/mgetf-kweb-tan-20261216",
                },
                {
                    "id": "N6",
                    "tickers": ["SMH", "XLK"],
                    "title_zh": "云厂商维持2027年AI资本开支指引，半导体板块获逢低承接",
                    "title_en": "Hyperscalers reaffirm 2027 AI capex plans, supporting chipmakers",
                    "summary_zh": "数据中心算力订单能见度保持高位，科技权重股尾盘企稳。",
                    "confidence": "high",
                    "source": "Reuters",
                    "provider": "finnhub",
                    "requires_proxy": False,
                    "published_at": "2026-12-16T20:15:00Z",
                    "url": "https://www.reuters.com/technology/hyperscalers-ai-capex-2026-12-16/",
                },
            ],
        ),
        "2026-12-17": DayMacroPreset(
            vix=(16.10, -1.75, -9.80),
            tnx=(4.21, -0.03, -3.0),
            irx=(4.11, -0.01, -1.0),
            dgs10=(4.24, -0.08, "2026-12-16"),
            dgs2=(4.00, -0.06, "2026-12-16"),
            dfii10=(1.90, -0.06, "2026-12-16"),
            hy_oas=(3.08, -0.05, "2026-12-16"),
            nfci=(-0.46, -0.02, "2026-12-11"),
            calendar_flags=[],
            generated_at="2026-12-17T23:24:51Z",
            summary_tag="AI算力领涨·波动收敛·风险偏好回升",
            macro_commentary="10Y 美债与 TIPS 实际利率连续两日温和回落，10Y-2Y 期限利差维持 +0.24% 正陡峭形态；高收益信用利差收窄至 3.08%，配合 VIX 跌回 16 区间，显著利好成长股估值扩张。",
            bullets=[
                {
                    "tag": "regime",
                    "text": "VIX 骤降近 10% 回落至 16.10，标普 SPY、纳指 QQQ 与小盘 IWM 同步走强，盘面切换为明确 Risk-On。",
                    "tickers": ["SPY", "QQQ", "IWM"],
                    "evidence_news_ids": ["N1"],
                },
                {
                    "tag": "theme",
                    "text": "半导体 SMH 与 AI 主题 AIQ 放量领涨，电力基建 GRID 同步走强强化 AI 算力与电网主线。",
                    "tickers": ["SMH", "XLK", "AIQ", "GRID"],
                    "evidence_news_ids": ["N2", "N3"],
                },
                {
                    "tag": "macro",
                    "text": "实际利率走低推动现货黄金 GLD 放量突破，比特币现货 IBIT 随风险偏好回升强势拉涨。",
                    "tickers": ["GLD", "IBIT"],
                    "evidence_news_ids": ["N4", "N5"],
                },
                {
                    "tag": "risk",
                    "text": "区域银行 KRE 与巴西 EWZ 逆势回落，反映局部商业地产敞口与拉美汇率波动扰动。",
                    "tickers": ["KRE", "EWZ"],
                    "evidence_news_ids": ["N6"],
                },
            ],
            news=[
                {
                    "id": "N1",
                    "tickers": ["SPY", "QQQ", "IWM"],
                    "title_zh": "美股全面反弹且波动率显著回落，温和通胀表态提振风险偏好",
                    "title_en": "US equities rally broadly as cooling inflation expectations crush VIX",
                    "summary_zh": "大小盘同步上行，信用利差收窄带动风险资产普涨。",
                    "confidence": "high",
                    "source": "Reuters",
                    "provider": "finnhub",
                    "requires_proxy": False,
                    "published_at": "2026-12-17T20:10:00Z",
                    "url": "https://www.reuters.com/markets/us/equities-rally-vix-drops-2026-12-17/",
                },
                {
                    "id": "N2",
                    "tickers": ["SMH", "XLK", "AIQ"],
                    "title_zh": "晶圆代工与网络芯片订单展望上调，半导体 ETF 放量涨近 4%",
                    "title_en": "Chipmakers surge as foundry and AI networking demand beats guidance",
                    "summary_zh": "NVDA、TSM、AVGO 领涨推动 SMH 录得高强度放量突破。",
                    "confidence": "high",
                    "source": "Bloomberg",
                    "provider": "finnhub",
                    "requires_proxy": False,
                    "published_at": "2026-12-17T18:40:00Z",
                    "url": "https://www.bloomberg.com/news/articles/2026-12-17/chipmakers-surge-ai-demand",
                },
                {
                    "id": "N3",
                    "tickers": ["GRID", "DTCR", "XLU"],
                    "title_zh": "北美数据中心并网投资加速，智能电网与电力设备板块放量走强",
                    "title_en": "Grid modernization stocks climb on surging data center power contracts",
                    "summary_zh": "电网变压器与配电设备订单积压创纪录，GRID 延续多头趋势。",
                    "confidence": "high",
                    "source": "CNBC",
                    "provider": "cnbc_rss",
                    "requires_proxy": False,
                    "published_at": "2026-12-17T17:15:00Z",
                    "url": "https://www.cnbc.com/2026/12/17/grid-modernization-data-center-power.html",
                },
                {
                    "id": "N4",
                    "tickers": ["GLD", "SLV"],
                    "title_zh": "美债实际利率回落叠加央行购金数据，现货黄金 ETF 放量上攻",
                    "title_en": "Gold ETF advances on softer real yields and steady central bank buying",
                    "summary_zh": "10年期TIPS利率下行至1.90%，支撑贵金属强势格局。",
                    "confidence": "high",
                    "source": "Yahoo Finance",
                    "provider": "yahoo_news",
                    "requires_proxy": False,
                    "published_at": "2026-12-17T16:50:00Z",
                    "url": "https://finance.yahoo.com/news/gold-etf-advances-real-yields-20261217.html",
                },
                {
                    "id": "N5",
                    "tickers": ["IBIT", "ETHA", "BLOK"],
                    "title_zh": "美国比特币现货 ETF 单日净流入超 3 亿美元，数字资产板块联动大涨",
                    "title_en": "US spot Bitcoin ETFs attract over $300M in daily net inflows",
                    "summary_zh": "机构配置资金持续回流，IBIT 领跑高波动主题池。",
                    "confidence": "high",
                    "source": "CoinDesk",
                    "provider": "yahoo_news",
                    "requires_proxy": False,
                    "published_at": "2026-12-17T19:05:00Z",
                    "url": "https://www.coindesk.com/markets/2026/12/17/spot-bitcoin-etf-inflows/",
                },
                {
                    "id": "N6",
                    "tickers": ["KRE", "EWZ"],
                    "title_zh": "商业地产再融资担忧令区域银行承压，巴西资产受财政议题拖累",
                    "title_en": "Regional banks dip on CRE refinancing focus while Brazil ETF lags",
                    "summary_zh": "KRE 与 EWZ 出现逆势下跌，与科技成长板块形成明显背离。",
                    "confidence": "medium",
                    "source": "Google News",
                    "provider": "google_news_rss",
                    "requires_proxy": True,
                    "published_at": "2026-12-17T15:35:00Z",
                    "url": "https://news.google.com/rss/articles/mgetf-kre-ewz-20261217",
                },
            ],
        ),
        "2026-12-18": DayMacroPreset(
            vix=(15.42, -0.68, -4.22),
            tnx=(4.26, 0.05, 5.0),
            irx=(4.12, 0.01, 1.0),
            dgs10=(4.21, -0.09, "2026-12-17"),
            dgs2=(3.98, -0.07, "2026-12-17"),
            dfii10=(1.88, -0.07, "2026-12-17"),
            hy_oas=(3.02, -0.10, "2026-12-17"),
            nfci=(-0.48, -0.04, "2026-12-11"),
            calendar_flags=["quad_witching"],
            generated_at="2026-12-18T23:26:12Z",
            summary_tag="四巫日放量走强·AI与非美共振·风险偏好稳健",
            macro_commentary="10Y 美债即期小幅回升 5bp 至 4.26%（10Y-3M 利差走阔至 +0.14%），长债 TLT 同步承压；高收益信用利差 HY OAS 进一步收窄至 3.02% 且芝加哥金融条件 NFCI 保持 -0.48 宽松区间，跨资产信用与波动率环境仍偏向风险资产。",
            bullets=[
                {
                    "tag": "regime",
                    "text": "四巫日期权交割日全市场放量收涨，SPY、QQQ 与 IWM 延续共振走高，VIX 进一步下探至 15.42（正常偏低区），市场处于明确 Risk-On。",
                    "tickers": ["SPY", "QQQ", "IWM"],
                    "evidence_news_ids": ["N1", "N2"],
                },
                {
                    "tag": "theme",
                    "text": "AI 算力链全线爆发：半导体 SMH（+4.15%）、智能电网 GRID 与数据中心 DTCR 获超额放量强攻，科技 XLK 在 11 大行业中领跑 Leading 象限。",
                    "tickers": ["SMH", "XLK", "GRID", "DTCR"],
                    "evidence_news_ids": ["N3", "N4"],
                },
                {
                    "tag": "sector",
                    "text": "跨市场催化显现：中概互联 KWEB 受政策与业绩利好大涨 4.60%，现货黄金 GLD 与比特币现货 IBIT 同步放量突破；工业 XLI 出现巨量换手震荡。",
                    "tickers": ["KWEB", "GLD", "IBIT", "XLI"],
                    "evidence_news_ids": ["N5", "N6", "N7"],
                },
                {
                    "tag": "anomaly",
                    "text": "原油 USO、能源 XLE、生物科技 XBI 及光伏 TAN 放量下挫，长债 TLT 受 10Y 收益率反弹 5bp 拖累回落，能源与高久期利率敏感板块承压。",
                    "tickers": ["USO", "XLE", "XBI", "TAN", "TLT"],
                    "evidence_news_ids": ["N8", "N9", "N10"],
                },
            ],
            news=[
                {
                    "id": "N1",
                    "tickers": ["SPY", "QQQ", "IWM"],
                    "title_zh": "四巫日巨额期权到期平稳过渡，美股三大股指连涨两日收高",
                    "title_en": "Wall Street advances into quad witching close as breadth strengthens",
                    "summary_zh": "期权与期货集中到期推升全市场成交额，大小盘与信用资产保持强势共振。",
                    "confidence": "high",
                    "source": "Reuters",
                    "provider": "finnhub",
                    "requires_proxy": False,
                    "published_at": "2026-12-18T21:05:00Z",
                    "url": "https://www.reuters.com/markets/us/wall-street-quad-witching-2026-12-18/",
                },
                {
                    "id": "N2",
                    "tickers": ["TLT", "IEF", "HYG"],
                    "title_zh": "强劲服务业数据推高长端美债收益率 5bp，高收益债相对国债继续走强",
                    "title_en": "10-year Treasury yield climbs 5 bps on firm services data; credit outperforms",
                    "summary_zh": "经济增长韧性压制长久期美债 TLT，高收益信用利差 HY OAS 进一步收窄。",
                    "confidence": "high",
                    "source": "Bloomberg",
                    "provider": "finnhub",
                    "requires_proxy": False,
                    "published_at": "2026-12-18T19:40:00Z",
                    "url": "https://www.bloomberg.com/news/articles/2026-12-18/treasury-yields-climb-credit-outperforms",
                },
                {
                    "id": "N3",
                    "tickers": ["SMH", "XLK", "SOXX"],
                    "title_zh": "下一代 AI 加速器与 CoWoS 先进封装产能上修，半导体板块领跑大盘",
                    "title_en": "Semiconductor ETF jumps over 4% as AI foundry packaging capacity expands",
                    "summary_zh": "NVDA、TSM、AVGO 供应链消息催化半导体放量强攻，带动科技一级行业突破。",
                    "confidence": "high",
                    "source": "Reuters",
                    "provider": "finnhub",
                    "requires_proxy": False,
                    "published_at": "2026-12-18T18:55:00Z",
                    "url": "https://www.reuters.com/technology/semiconductor-etf-jumps-ai-packaging-2026-12-18/",
                },
                {
                    "id": "N4",
                    "tickers": ["GRID", "DTCR", "AIQ"],
                    "title_zh": "多家超大规模云厂商签下十年期清洁电力与机柜托管协议，电网基建大涨",
                    "title_en": "Grid and data center ETFs rally on multi-year hyperscale power agreements",
                    "summary_zh": "算力电力瓶颈驱动电网升级与数据中心 REITs 估值重估。",
                    "confidence": "high",
                    "source": "CNBC",
                    "provider": "cnbc_rss",
                    "requires_proxy": False,
                    "published_at": "2026-12-18T17:30:00Z",
                    "url": "https://www.cnbc.com/2026/12/18/grid-data-center-hyperscale-power.html",
                },
                {
                    "id": "N5",
                    "tickers": ["KWEB", "FXI", "ASHR"],
                    "title_zh": "消费刺激细则叠加互联网巨头回购提速，中概互联 KWEB 放量大涨 4.6%",
                    "title_en": "China internet ETF surges 4.6% on policy support and accelerated buybacks",
                    "summary_zh": "海外资金回补低估值中概科技股，带动亚洲新兴资产相对强弱改善。",
                    "confidence": "high",
                    "source": "Bloomberg",
                    "provider": "finnhub",
                    "requires_proxy": False,
                    "published_at": "2026-12-18T16:20:00Z",
                    "url": "https://www.bloomberg.com/news/articles/2026-12-18/china-internet-etf-surges-buybacks",
                },
                {
                    "id": "N6",
                    "tickers": ["GLD", "SLV", "GDX"],
                    "title_zh": "全球黄金 ETF 连续四周录得净申购，现货黄金 GLD 刷新阶段高点",
                    "title_en": "Gold ETFs post fourth straight week of inflows as bullion hits fresh highs",
                    "summary_zh": "主权资产配置多元化与地缘对冲需求继续托举贵金属强势趋势。",
                    "confidence": "high",
                    "source": "Yahoo Finance",
                    "provider": "yahoo_news",
                    "requires_proxy": False,
                    "published_at": "2026-12-18T18:10:00Z",
                    "url": "https://finance.yahoo.com/news/gold-etfs-fourth-week-inflows-20261218.html",
                },
                {
                    "id": "N7",
                    "tickers": ["IBIT", "ETHA", "BLOK"],
                    "title_zh": "Farside 数据显示 BTC 现货 ETF 单日净流入 3.84 亿美元，IBIT 放量冲高",
                    "title_en": "Spot Bitcoin ETF inflows accelerate to $384M led by BlackRock IBIT",
                    "summary_zh": "年末机构配置资金持续涌入合规现货产品，加密货币主题全面领涨。",
                    "confidence": "high",
                    "source": "Yahoo Finance",
                    "provider": "yahoo_news",
                    "requires_proxy": False,
                    "published_at": "2026-12-18T20:30:00Z",
                    "url": "https://finance.yahoo.com/news/spot-bitcoin-etf-inflows-ibit-20261218.html",
                },
                {
                    "id": "N8",
                    "tickers": ["USO", "XLE", "XOP"],
                    "title_zh": "非 OPEC 产油国供应预期上调，原油跌破关键支撑拖累能源股放量走弱",
                    "title_en": "Oil slides on higher non-OPEC supply outlook, weighing on US energy ETFs",
                    "summary_zh": "WTI 原油延续下行通道，XLE 与 USO 资金流向转为明显净流出。",
                    "confidence": "high",
                    "source": "Reuters",
                    "provider": "finnhub",
                    "requires_proxy": False,
                    "published_at": "2026-12-18T17:50:00Z",
                    "url": "https://www.reuters.com/business/energy/oil-slides-non-opec-supply-2026-12-18/",
                },
                {
                    "id": "N9",
                    "tickers": ["XBI", "XLV"],
                    "title_zh": "头部生物科技管线审评延期引发板块普跌，XBI 放量回吐周内涨幅",
                    "title_en": "Biotech ETF tumbles after FDA review delay weighs on clinical-stage names",
                    "summary_zh": "监管审批节奏放缓引发中小生科股获利盘集中出逃。",
                    "confidence": "high",
                    "source": "CNBC",
                    "provider": "cnbc_rss",
                    "requires_proxy": False,
                    "published_at": "2026-12-18T16:45:00Z",
                    "url": "https://www.cnbc.com/2026/12/18/biotech-etf-tumbles-fda-delay.html",
                },
                {
                    "id": "N10",
                    "tickers": ["TAN", "ICLN"],
                    "title_zh": "美债利率反弹叠加补贴政策不确定性，光伏太阳能 TAN 深度回调",
                    "title_en": "Solar stocks slide further as higher bond yields pressure clean energy valuations",
                    "summary_zh": "长端利率回升对高融资依赖度的户用光伏与逆变器厂商构成估值压制。",
                    "confidence": "medium",
                    "source": "Google News",
                    "provider": "google_news_rss",
                    "requires_proxy": True,
                    "published_at": "2026-12-18T15:15:00Z",
                    "url": "https://news.google.com/rss/articles/mgetf-tan-icln-20261218",
                },
                {
                    "id": "N11",
                    "tickers": ["XLI", "ITA"],
                    "title_zh": "指数季度再平衡与四巫日交割叠加，工业板块 XLI 出现巨量换手",
                    "title_en": "Industrial ETF sees heavy turnover on quarterly index rebalance and expiry",
                    "summary_zh": "尾盘被动资金调仓令 XLI 相对成交额飙升，全天价格小幅冲高回落。",
                    "confidence": "medium",
                    "source": "Yahoo Finance",
                    "provider": "yahoo_news",
                    "requires_proxy": False,
                    "published_at": "2026-12-18T20:45:00Z",
                    "url": "https://finance.yahoo.com/news/industrial-etf-heavy-turnover-rebalance-20261218.html",
                },
                {
                    "id": "N12",
                    "tickers": ["KRE", "XLF"],
                    "title_zh": "区域银行盘中下探后获买盘承接，陡峭收益率曲线缓和净息差担忧",
                    "title_en": "Regional banks find dip-buying support as steeper yield curve aids NIM outlook",
                    "summary_zh": "10Y-3M 利差走阔支撑银行业盈利预期，KRE 尾盘缩窄跌幅显露探底承接。",
                    "confidence": "medium",
                    "source": "Google News",
                    "provider": "google_news_rss",
                    "requires_proxy": True,
                    "published_at": "2026-12-18T19:12:00Z",
                    "url": "https://news.google.com/rss/articles/mgetf-kre-xlf-20261218",
                },
            ],
        ),
    }


def compute_etf_metrics(
    etf: EtfConfigItem,
    df: pd.DataFrame,
    spy_df: pd.DataFrame,
    as_of_ts: pd.Timestamp,
    calendar_flags: list[str],
    market_session: str,
    partial_week: bool,
) -> dict[str, Any]:
    """Compute exact v2.0.1 metrics for a single ETF on `as_of_ts`."""
    sub = df.loc[:as_of_ts]
    spy_sub = spy_df.loc[:as_of_ts]

    close = sub["Close"]
    high = sub["High"]
    low = sub["Low"]
    volume = sub["Volume"]
    n = len(close)
    p_t = float(close.iloc[-1])

    # 1. Multi-horizon returns (% rounded to 2 decimals)
    def _ret_k(k: int) -> float | None:
        if n <= k:
            return None
        return round((p_t / float(close.iloc[-(k + 1)]) - 1.0) * 100.0, 2)

    prev_year = as_of_ts.year - 1
    prev_yr_series = close.loc[close.index.year == prev_year]
    ret_ytd = (
        round((p_t / float(prev_yr_series.iloc[-1]) - 1.0) * 100.0, 2)
        if len(prev_yr_series) > 0
        else None
    )
    ret_dict = {
        "1d": _ret_k(1),
        "5d": _ret_k(5),
        "1m": _ret_k(21),
        "3m": _ret_k(63),
        "ytd": ret_ytd,
        "1y": _ret_k(252),
    }

    # 2. Valuation metrics
    w_52 = close.iloc[-252:]
    is_partial_52w = len(w_52) < 252
    high_52w = float(w_52.max()) if len(w_52) >= 20 else None
    low_52w = float(w_52.min()) if len(w_52) >= 20 else None
    if high_52w is not None and low_52w is not None:
        dd_52w = min(0.0, round((p_t / high_52w - 1.0) * 100.0, 2))
        if high_52w == low_52w:
            pos_52w = 0.5
        else:
            pos_52w = round(float(np.clip((p_t - low_52w) / (high_52w - low_52w), 0.0, 1.0)), 4)
    else:
        dd_52w = None
        pos_52w = None

    flags = list(etf.flags)
    if n >= 200:
        ma50 = float(close.iloc[-50:].mean())
        ma200 = float(close.iloc[-200:].mean())
        ma200_dev = round((p_t / ma200 - 1.0) * 100.0, 2)
        if p_t > ma50 > ma200:
            trend_state = "bull"
        elif p_t < ma50 < ma200:
            trend_state = "bear"
        else:
            trend_state = "neutral"
    else:
        ma200_dev = None
        trend_state = "insufficient"
        if "short_history" not in flags:
            flags.append("short_history")

    rsi_14 = calc_rsi_wilder(close, 14)
    if rsi_14 is None:
        rsi_zone = None
    elif rsi_14 >= 70.0:
        rsi_zone = "overbought"
    elif rsi_14 <= 30.0:
        rsi_zone = "oversold"
    else:
        rsi_zone = "normal"

    # 3. Volume & anomaly metrics
    rets = close.pct_change()
    r_1d = float(rets.iloc[-1]) if pd.notna(rets.iloc[-1]) else 0.0
    vol_t = int(volume.iloc[-1])

    if vol_t == 0 and p_t > 0:
        volume_flow = {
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
        rvol_ser = dvol_ser / med20
        rvol_val = float(rvol_ser.iloc[-1]) if pd.notna(rvol_ser.iloc[-1]) else None

        spy_dvol = spy_sub["Close"] * spy_sub["Volume"]
        spy_rvol_ser = spy_dvol / spy_dvol.rolling(20, min_periods=15).median().shift(1)
        spy_rvol = float(spy_rvol_ser.iloc[-1]) if pd.notna(spy_rvol_ser.iloc[-1]) else 1.0
        rel_rvol_val = (rvol_val / spy_rvol) if (rvol_val is not None and spy_rvol > 0) else None

        prev_c = close.shift(1)
        th = np.maximum(high, prev_c)
        tl = np.minimum(low, prev_c)
        denom = th - tl
        clv_ser = pd.Series(
            np.where(denom == 0.0, 0.0, ((close - tl) - (th - close)) / denom),
            index=sub.index,
        ).clip(-1.0, 1.0)
        clv_t = float(clv_ser.iloc[-1])

        w5_dvol = dvol_ser.iloc[-5:]
        w5_clv = clv_ser.iloc[-5:]
        dvol_sum = float(w5_dvol.sum())
        flow_5d_val = (
            float(np.clip((w5_clv * w5_dvol).sum() / dvol_sum, -1.0, 1.0)) if dvol_sum > 0 else 0.0
        )

        std20 = rets.rolling(20, min_periods=15).std(ddof=1).shift(1).iloc[-1]
        std60 = rets.rolling(60, min_periods=20).std(ddof=1).shift(1).iloc[-1]
        sigma_candidates = [0.0035]
        if pd.notna(std20):
            sigma_candidates.append(float(std20))
        if pd.notna(std60):
            sigma_candidates.append(float(std60))
        sigma_eff = max(sigma_candidates)
        z_ret_val = abs(r_1d) / sigma_eff
        anomaly_score_val = (
            z_ret_val * math.sqrt(max(rvol_val, 0.5)) if rvol_val is not None else None
        )

        eff_rvol = rel_rvol_val if market_session == "early_close" else rvol_val
        if eff_rvol is None or eff_rvol < 1.2:
            volume_action = "neutral"
        elif r_1d > 0 and clv_t >= 0.35:
            volume_action = "breakout_buy"
        elif r_1d >= 0 and clv_t <= -0.25:
            volume_action = "fade_high"
        elif r_1d < 0 and clv_t <= -0.35:
            volume_action = "heavy_sell"
        elif r_1d <= 0 and clv_t >= 0.25:
            volume_action = "dip_absorb"
        else:
            volume_action = "neutral"

        # Anomaly level rules (priority: strong_anomaly > extreme_move > heavy_turnover > none)
        is_quad = "quad_witching" in calendar_flags
        if (
            etf.pool == "watchlist_extra"
            or "ultra_low_vol_cash" in flags
            or "delisted_or_suspended" in flags
        ):
            anomaly_level = "none"
        elif "low_vol_credit" in flags:
            anomaly_level = "extreme_move" if (z_ret_val >= 2.5 and abs(r_1d) >= 0.005) else "none"
        elif rvol_val is None or rel_rvol_val is None:
            anomaly_level = "none"
        elif market_session == "early_close":
            if rel_rvol_val >= 1.5 and z_ret_val >= 1.8 and abs(r_1d) >= 0.005:
                anomaly_level = "strong_anomaly"
            elif z_ret_val >= 2.5 and rel_rvol_val >= 1.2 and abs(r_1d) >= 0.005:
                anomaly_level = "extreme_move"
            elif rel_rvol_val >= 2.0 and z_ret_val < 1.0:
                anomaly_level = "heavy_turnover"
            else:
                anomaly_level = "none"
        elif is_quad:
            if rvol_val >= 2.0 and rel_rvol_val >= 1.3 and z_ret_val >= 1.8 and abs(r_1d) >= 0.005:
                anomaly_level = "strong_anomaly"
            elif z_ret_val >= 2.5 and rel_rvol_val >= 1.1 and abs(r_1d) >= 0.005:
                anomaly_level = "extreme_move"
            elif rvol_val >= 3.0 and rel_rvol_val >= 1.8 and z_ret_val < 1.0:
                anomaly_level = "heavy_turnover"
            else:
                anomaly_level = "none"
        else:
            if rvol_val >= 1.5 and z_ret_val >= 1.8 and abs(r_1d) >= 0.005:
                anomaly_level = "strong_anomaly"
            elif z_ret_val >= 2.5 and rvol_val >= 1.2 and abs(r_1d) >= 0.005:
                anomaly_level = "extreme_move"
            elif rvol_val >= 2.2 and z_ret_val < 1.0:
                anomaly_level = "heavy_turnover"
            else:
                anomaly_level = "none"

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

    # 4. RRG (Weekly W-FRI double-smoothed WMA10 vs SPY)
    if etf.rrg_group is None:
        rrg_obj = None
    else:
        w_etf = close.resample("W-FRI").last().dropna()
        w_spy = spy_sub["Close"].resample("W-FRI").last().dropna()
        actual_dates = close.index.to_series().resample("W-FRI").max().dropna()
        common_w = w_etf.index.intersection(w_spy.index).intersection(actual_dates.index)
        w_etf = w_etf.loc[common_w]
        w_spy = w_spy.loc[common_w]
        actual_dates = actual_dates.loc[common_w]

        if len(w_etf) < 30:
            rrg_obj = {
                "rrg_eligible": False,
                "is_partial_week": partial_week,
                "quadrant": None,
                "prev_quadrant": None,
                "tail": [],
            }
        else:
            rs = w_etf / w_spy
            s1 = wma(rs, 10)
            s2 = wma(s1, 10)
            rs_ratio = 100.0 * (s1 / s2)
            rs_mom = 100.0 * (rs_ratio / wma(rs_ratio, 10))
            rrg_df = pd.DataFrame(
                {"d": actual_dates, "rs": rs_ratio, "mom": rs_mom}
            ).dropna()
            tail_df = rrg_df.iloc[-8:]
            tail = [
                {
                    "d": pd.Timestamp(row.d).strftime("%Y-%m-%d"),
                    "rs": round(float(row.rs), 2),
                    "mom": round(float(row.mom), 2),
                }
                for row in tail_df.itertuples(index=False)
            ]

            def _quad(rs_v: float, mom_v: float) -> str:
                if rs_v >= 100.0 and mom_v >= 100.0:
                    return "leading"
                if rs_v >= 100.0 and mom_v < 100.0:
                    return "weakening"
                if rs_v < 100.0 and mom_v < 100.0:
                    return "lagging"
                return "improving"

            rrg_obj = {
                "rrg_eligible": True,
                "is_partial_week": partial_week,
                "quadrant": _quad(tail[-1]["rs"], tail[-1]["mom"]),
                "prev_quadrant": _quad(tail[-2]["rs"], tail[-2]["mom"]),
                "tail": tail,
            }

    return {
        "ticker": etf.ticker,
        "name_zh": etf.name_zh,
        "asset_type": "etf",
        "pool": etf.pool,
        "category": etf.category,
        "rrg_group": etf.rrg_group,
        "history_group": etf.history_group,
        "flags": flags,
        "as_of_date": as_of_ts.strftime("%Y-%m-%d"),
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


def vix_zone(val: float) -> str:
    if val < 15.0:
        return "calm"
    if val < 20.0:
        return "normal"
    if val < 30.0:
        return "elevated"
    return "panic"


def compute_regime(
    etf_map: dict[str, dict[str, Any]],
    preset: DayMacroPreset,
    as_of_date: str,
) -> dict[str, Any]:
    def _ret1d(sym: str) -> float | None:
        item = etf_map.get(sym)
        if not item:
            return None
        return item["ret"]["1d"]

    spy_r = _ret1d("SPY")
    qqq_r = _ret1d("QQQ")
    xlp_r = _ret1d("XLP")
    iwm_r = _ret1d("IWM")
    hyg_r = _ret1d("HYG")
    ief_r = _ret1d("IEF")

    s_spy = 0 if spy_r is None else (1 if spy_r >= 0.3 else (-1 if spy_r <= -0.3 else 0))
    if qqq_r is None or xlp_r is None:
        s_qqq_xlp = 0
    else:
        diff = qqq_r - xlp_r
        s_qqq_xlp = 1 if diff >= 0.5 else (-1 if diff <= -0.5 else 0)

    s_iwm = 0 if iwm_r is None else (1 if iwm_r >= 0.5 else (-1 if iwm_r <= -0.5 else 0))

    vix_val, vix_chg, vix_pct = preset.vix
    if vix_val >= 22.0 or vix_pct >= 8.0:
        s_vix = -1
    elif vix_val < 18.0 and vix_chg < 0.0:
        s_vix = 1
    else:
        s_vix = 0

    if hyg_r is None or ief_r is None:
        s_hyg_ief = 0
    else:
        diff_credit = hyg_r - ief_r
        s_hyg_ief = 1 if diff_credit >= 0.15 else (-1 if diff_credit <= -0.15 else 0)

    total = s_spy + s_qqq_xlp + s_iwm + s_vix + s_hyg_ief
    if total >= 2:
        label = "risk_on"
    elif total <= -2:
        label = "risk_off"
    elif vix_val >= 25.0:
        label = "cautious"
    else:
        label = "mixed"

    tnx_val, tnx_chg, tnx_bp = preset.tnx
    irx_val, irx_chg, irx_bp = preset.irx
    spread_10y_3m = round(tnx_val - irx_val, 2)

    dgs10_v, dgs10_c5, dgs10_d = preset.dgs10
    dgs2_v, dgs2_c5, dgs2_d = preset.dgs2
    dfii10_v, dfii10_c5, dfii10_d = preset.dfii10
    hy_v, hy_c5, hy_d = preset.hy_oas
    nfci_v, nfci_c5, nfci_d = preset.nfci

    t10y2y_v = round(dgs10_v - dgs2_v, 2)
    t10y2y_c5 = round(dgs10_c5 - dgs2_c5, 2)
    t10yie_v = round(dgs10_v - dfii10_v, 2)
    t10yie_c5 = round(dgs10_c5 - dfii10_c5, 2)

    return {
        "label": label,
        "summary_tag": preset.summary_tag,
        "score": {
            "spy": s_spy,
            "qqq_vs_xlp": s_qqq_xlp,
            "iwm": s_iwm,
            "vix": s_vix,
            "hyg_vs_ief": s_hyg_ief,
            "total": total,
        },
        "spread_10y_3m_pct": spread_10y_3m,
        "indices": [
            {
                "ticker": "^VIX",
                "name_zh": "VIX 恐慌指数",
                "asset_type": "index",
                "value": vix_val,
                "chg_abs": vix_chg,
                "chg_bp": None,
                "chg_pct": vix_pct,
                "level_zone": vix_zone(vix_val),
                "as_of_date": as_of_date,
                "is_stale": False,
            },
            {
                "ticker": "^TNX",
                "name_zh": "10Y 美债收益率",
                "asset_type": "index",
                "value": tnx_val,
                "chg_abs": tnx_chg,
                "chg_bp": tnx_bp,
                "chg_pct": None,
                "level_zone": "neutral",
                "as_of_date": as_of_date,
                "is_stale": False,
            },
            {
                "ticker": "^IRX",
                "name_zh": "3M 美债收益率",
                "asset_type": "index",
                "value": irx_val,
                "chg_abs": irx_chg,
                "chg_bp": irx_bp,
                "chg_pct": None,
                "level_zone": "neutral",
                "as_of_date": as_of_date,
                "is_stale": False,
            },
        ],
        "macro_series": [
            {
                "id": "dgs10",
                "fred_id": "DGS10",
                "name_zh": "10Y 美债名义收益率",
                "value": dgs10_v,
                "unit": "%",
                "chg_5d": dgs10_c5,
                "chg_20d": round(dgs10_c5 * 1.4, 2),
                "obs_date": dgs10_d,
                "source": "fred",
                "is_proxy": False,
                "status": "ok",
            },
            {
                "id": "dgs2",
                "fred_id": "DGS2",
                "name_zh": "2Y 美债名义收益率",
                "value": dgs2_v,
                "unit": "%",
                "chg_5d": dgs2_c5,
                "chg_20d": round(dgs2_c5 * 1.3, 2),
                "obs_date": dgs2_d,
                "source": "fred",
                "is_proxy": False,
                "status": "ok",
            },
            {
                "id": "t10y2y",
                "fred_id": "T10Y2Y",
                "name_zh": "10Y-2Y 期限利差",
                "value": t10y2y_v,
                "unit": "%",
                "chg_5d": t10y2y_c5,
                "chg_20d": round(t10y2y_c5 * 1.5, 2),
                "obs_date": dgs10_d,
                "source": "fred",
                "is_proxy": False,
                "status": "ok",
            },
            {
                "id": "dfii10",
                "fred_id": "DFII10",
                "name_zh": "10Y TIPS 实际利率",
                "value": dfii10_v,
                "unit": "%",
                "chg_5d": dfii10_c5,
                "chg_20d": round(dfii10_c5 * 1.2, 2),
                "obs_date": dfii10_d,
                "source": "fred",
                "is_proxy": False,
                "status": "ok",
            },
            {
                "id": "t10yie",
                "fred_id": "T10YIE",
                "name_zh": "10Y 盈亏平衡通胀预期",
                "value": t10yie_v,
                "unit": "%",
                "chg_5d": t10yie_c5,
                "chg_20d": round(t10yie_c5 * 1.1, 2),
                "obs_date": dgs10_d,
                "source": "fred",
                "is_proxy": False,
                "status": "ok",
            },
            {
                "id": "hy_oas",
                "fred_id": "BAMLH0A0HYM2",
                "name_zh": "高收益债信用利差 (HY OAS)",
                "value": hy_v,
                "unit": "%",
                "chg_5d": hy_c5,
                "chg_20d": round(hy_c5 * 1.8, 2),
                "obs_date": hy_d,
                "source": "fred",
                "is_proxy": False,
                "status": "ok",
            },
            {
                "id": "nfci",
                "fred_id": "NFCI",
                "name_zh": "芝加哥联储金融条件 (NFCI)",
                "value": nfci_v,
                "unit": "index",
                "chg_5d": nfci_c5,
                "chg_20d": round(nfci_c5 * 1.5, 2),
                "obs_date": nfci_d,
                "source": "fred",
                "is_proxy": False,
                "status": "ok",
            },
        ],
    }


def build_aux_flows(as_of_date: str) -> dict[str, Any]:
    ici_history = [
        {
            "week_ending": "2026-11-18",
            "equity_domestic": 9840.0,
            "equity_world": 2650.0,
            "bond_taxable": 5920.0,
            "bond_muni": 380.0,
            "commodity": 610.0,
            "hybrid": -140.0,
            "total": 19260.0,
        },
        {
            "week_ending": "2026-11-25",
            "equity_domestic": 11250.0,
            "equity_world": 3120.0,
            "bond_taxable": 6480.0,
            "bond_muni": 410.0,
            "commodity": 740.0,
            "hybrid": -95.0,
            "total": 21905.0,
        },
        {
            "week_ending": "2026-12-02",
            "equity_domestic": 8420.0,
            "equity_world": 2190.0,
            "bond_taxable": 7150.0,
            "bond_muni": 490.0,
            "commodity": 920.0,
            "hybrid": -160.0,
            "total": 19010.0,
        },
        {
            "week_ending": "2026-12-09",
            "equity_domestic": 13680.0,
            "equity_world": 3540.0,
            "bond_taxable": 6890.0,
            "bond_muni": 445.0,
            "commodity": 1080.0,
            "hybrid": -115.0,
            "total": 25520.0,
        },
    ]

    btc_series_all = [
        ("2026-12-03", 142.4),
        ("2026-12-04", -68.2),
        ("2026-12-07", 218.5),
        ("2026-12-08", 164.0),
        ("2026-12-09", 95.8),
        ("2026-12-10", -42.5),
        ("2026-12-11", 188.2),
        ("2026-12-14", 210.6),
        ("2026-12-15", 132.4),
        ("2026-12-16", 86.2),
        ("2026-12-17", 312.5),
        ("2026-12-18", 384.2),
    ]
    eth_series_all = [
        ("2026-12-03", 14.2),
        ("2026-12-04", -18.5),
        ("2026-12-07", 26.8),
        ("2026-12-08", 11.4),
        ("2026-12-09", -6.2),
        ("2026-12-10", -12.8),
        ("2026-12-11", 19.6),
        ("2026-12-14", 24.5),
        ("2026-12-15", 9.8),
        ("2026-12-16", -8.4),
        ("2026-12-17", 36.2),
        ("2026-12-18", 52.8),
    ]
    btc_slice = [p for p in btc_series_all if p[0] <= as_of_date][-10:]
    eth_slice = [p for p in eth_series_all if p[0] <= as_of_date][-10:]

    btc_1d = btc_slice[-1][1]
    btc_5d = round(sum(v for _, v in btc_slice[-5:]), 1)
    eth_1d = eth_slice[-1][1]
    eth_5d = round(sum(v for _, v in eth_slice[-5:]), 1)

    return {
        "ici_weekly": {
            "status": "ok",
            "week_ending": "2026-12-09",
            "unit": "USD_M",
            "latest": ici_history[-1],
            "history_4w": ici_history,
        },
        "farside": {
            "status": "ok",
            "flow_as_of_date": as_of_date,
            "unit": "USD_M",
            "btc": {
                "flow_1d": btc_1d,
                "flow_5d": btc_5d,
                "top_funds": [
                    {"ticker": "IBIT", "flow_1d": round(btc_1d * 0.68, 1)},
                    {"ticker": "FBTC", "flow_1d": round(btc_1d * 0.22, 1)},
                    {"ticker": "BITB", "flow_1d": round(btc_1d * 0.10, 1)},
                ],
                "series_10d": [{"date": d, "total": v} for d, v in btc_slice],
            },
            "eth": {
                "flow_1d": eth_1d,
                "flow_5d": eth_5d,
                "top_funds": [
                    {"ticker": "ETHA", "flow_1d": round(eth_1d * 0.72, 1)},
                    {"ticker": "FETH", "flow_1d": round(eth_1d * 0.28, 1)},
                ],
                "series_10d": [{"date": d, "total": v} for d, v in eth_slice],
            },
        },
    }


def dump_json(obj: Any, *, pretty: bool = False) -> str:
    if pretty:
        return json.dumps(obj, ensure_ascii=False, indent=2, allow_nan=False) + "\n"
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n"


def validate_mock_outputs(output_dir: Path, schema_dir: Path) -> None:
    """Validate every generated JSON against JSON Schema, Pydantic v2, and 6-tuple OHLCV invariants."""
    manifest_schema = json.loads((schema_dir / "manifest.schema.json").read_text(encoding="utf-8"))
    latest_schema = json.loads((schema_dir / "latest.schema.json").read_text(encoding="utf-8"))
    history_schema = json.loads((schema_dir / "history.schema.json").read_text(encoding="utf-8"))

    v_manifest = jsonschema.Draft202012Validator(manifest_schema)
    v_latest = jsonschema.Draft202012Validator(latest_schema)
    v_history = jsonschema.Draft202012Validator(history_schema)

    def _reject_const(c: str) -> Any:
        raise ValueError(f"Illegal JSON constant {c} in {output_dir}")

    def _check_file(path: Path, validator: jsonschema.Draft202012Validator, model_cls: Any) -> Any:
        raw = path.read_text(encoding="utf-8")
        data = json.loads(raw, parse_constant=_reject_const)
        validator.validate(data)
        return model_cls.model_validate(data)

    manifest = _check_file(output_dir / "manifest.json", v_manifest, Manifest)
    latest = _check_file(output_dir / "latest.json", v_latest, DailySnapshot)

    for d in manifest.available_dates:
        _check_file(output_dir / "archive" / f"{d}.json", v_latest, DailySnapshot)

    total_hist_tickers = 0
    for grp in manifest.history_groups:
        hg = _check_file(output_dir / "history" / f"{grp}.json", v_history, HistoryGroup)
        assert len(hg.dates) == 252, f"{grp}: expected 252 dates, got {len(hg.dates)}"
        total_hist_tickers += len(hg.series)

    assert total_hist_tickers == 128, f"Expected 128 ETFs across 9 history groups, got {total_hist_tickers}"
    assert len(latest.etfs) == 128, f"Expected 128 ETFs in latest.json, got {len(latest.etfs)}"

    tickers_dir = output_dir / "history" / "tickers"
    assert tickers_dir.is_dir(), f"Missing tickers directory: {tickers_dir}"
    expected_tickers = {e.ticker for e in latest.etfs if not e.ticker.startswith("^")}
    assert len(expected_tickers) == 128, f"Expected 128 ETF tickers, got {len(expected_tickers)}"
    actual_files = {p.name for p in tickers_dir.iterdir() if p.is_file()}
    expected_files = {f"{tk}.json" for tk in expected_tickers}
    assert actual_files == expected_files, (
        f"Ticker files mismatch: missing={sorted(expected_files - actual_files)}, "
        f"stale={sorted(actual_files - expected_files)}"
    )

    min_bars = 10**9
    max_bars = 0
    for tk in sorted(expected_tickers):
        t_path = tickers_dir / f"{tk}.json"
        t_data = json.loads(t_path.read_text(encoding="utf-8"), parse_constant=_reject_const)
        assert t_data["ticker"] == tk
        assert t_data["as_of"] == LATEST_DATE
        assert t_data["granularity"] == "ohlcv_daily_2y_weekly_10y"
        pts = t_data["points"]
        assert isinstance(pts, list) and len(pts) > 650, f"{tk}: expected >650 bars, got {len(pts)}"
        min_bars = min(min_bars, len(pts))
        max_bars = max(max_bars, len(pts))
        prev_d = ""
        for bar in pts:
            assert isinstance(bar, list) and len(bar) == 6, f"{tk}: invalid bar {bar}"
            d_str, o, h, low_v, c, v = bar
            assert isinstance(d_str, str) and d_str > prev_d, f"{tk}: non-ascending date {d_str}"
            prev_d = d_str
            assert low_v > 0 and o > 0 and c > 0 and h > 0, f"{tk}: non-positive price in {bar}"
            assert low_v <= min(o, c) and max(o, c) <= h, f"{tk}: envelope violation in {bar}"
            assert isinstance(v, int) and not isinstance(v, bool) and v >= 0, (
                f"{tk}: invalid volume in {bar}"
            )

    print(
        f"Validated 100% PASS: manifest + latest + {len(manifest.available_dates)} archives + "
        f"{len(manifest.history_groups)} history groups (252d x {total_hist_tickers} ETFs) + "
        f"{len(expected_tickers)} ticker OHLCV packs ({min_bars}..{max_bars} bars each)"
    )


def generate_all(output_dir: Path = MOCK_DIR) -> None:
    cfg = UniverseConfig.model_validate(json.loads(CONFIG_PATH.read_text(encoding="utf-8")))
    all_etfs = list(cfg.etfs) + list(cfg.watchlist_extra)

    dates = get_trading_dates(LATEST_DATE, count=MOCK_TRADING_DAYS)
    frames = simulate_ohlcv(all_etfs, dates)
    spy_df = frames["SPY"]

    # Build 9 history groups (last 252 trading days ending LATEST_DATE)
    hist_dates_idx = dates[-252:]
    hist_dates_str = [d.strftime("%Y-%m-%d") for d in hist_dates_idx]
    grouped_etfs: dict[str, list[EtfConfigItem]] = {g: [] for g in ALL_HISTORY_GROUPS}
    for etf in all_etfs:
        grouped_etfs[etf.history_group].append(etf)

    tickers_dir = output_dir / "history" / "tickers"
    tickers_dir.mkdir(parents=True, exist_ok=True)
    (output_dir / "archive").mkdir(parents=True, exist_ok=True)

    hasher = hashlib.sha256()

    history_payloads: dict[str, str] = {}
    for grp in ALL_HISTORY_GROUPS:
        series_map: dict[str, Any] = {}
        for etf in grouped_etfs[grp]:
            df = frames[etf.ticker]
            ma200_full = df["Close"].rolling(200, min_periods=200).mean()
            close_aligned = df["Close"].reindex(hist_dates_idx)
            ma200_aligned = ma200_full.reindex(hist_dates_idx)
            vol_aligned = df["Volume"].reindex(hist_dates_idx)

            close_list = [round(float(v), 2) if pd.notna(v) else None for v in close_aligned]
            ma200_list = [round(float(v), 2) if pd.notna(v) else None for v in ma200_aligned]
            vol_list = [int(v) if pd.notna(v) else None for v in vol_aligned]
            valid_closes = [v for v in close_list if v is not None]
            high_52w = max(valid_closes) if valid_closes else None

            series_map[etf.ticker] = {
                "close": close_list,
                "ma200": ma200_list,
                "volume": vol_list,
                "high_52w": high_52w,
            }

        hg_model = HistoryGroup.model_validate(
            {
                "schema_version": SCHEMA_VERSION,
                "group": grp,
                "as_of_date": LATEST_DATE,
                "dates": hist_dates_str,
                "series": series_map,
            }
        )
        payload = dump_json(hg_model.model_dump(mode="json", by_alias=True))
        history_payloads[grp] = payload
        hasher.update(payload.encode("utf-8"))

    # Build 3 archive snapshots (2026-12-16, 2026-12-17, 2026-12-18)
    presets = build_day_presets()
    preliminary_snapshots: dict[str, dict[str, Any]] = {}
    for day_str in ARCHIVE_DATES:
        preset = presets[day_str]
        as_of_ts = pd.Timestamp(day_str)
        partial_wk = is_partial_week(as_of_ts)
        market_session = "early_close" if "early_close" in preset.calendar_flags else "regular"

        etf_items = [
            compute_etf_metrics(
                etf=etf,
                df=frames[etf.ticker],
                spy_df=spy_df,
                as_of_ts=as_of_ts,
                calendar_flags=preset.calendar_flags,
                market_session=market_session,
                partial_week=partial_wk,
            )
            for etf in all_etfs
        ]
        etf_map = {item["ticker"]: item for item in etf_items}
        regime = compute_regime(etf_map, preset, day_str)
        aux_flows = build_aux_flows(day_str)

        overall = compute_overall_health("ok", "ok", "ok", "ok")
        snapshot_raw = {
            "meta": {
                "schema_version": SCHEMA_VERSION,
                "as_of_date": day_str,
                "generated_at": preset.generated_at,
                "build_hash": "000000000000",  # replaced after content hash
                "market_session": market_session,
                "calendar_flags": preset.calendar_flags,
                "stale_tickers": [],
                "data_health": {
                    "overall": overall,
                    "quotes": {
                        "status": "ok",
                        "coverage": "131/131",
                        "core_fresh": 120,
                        "core_total": 120,
                        "source": "yfinance",
                    },
                    "macro": {"status": "ok", "source": "fred"},
                    "flows_ici": {"status": "ok", "week_ending": "2026-12-09"},
                    "flows_farside": {"status": "ok", "flow_as_of_date": day_str},
                    "news": {
                        "status": "ok",
                        "sources": sorted({n["provider"] for n in preset.news}),
                        "count": len(preset.news),
                    },
                    "ai": {"status": "ok", "model": "gemini-3.5-flash-lite"},
                },
            },
            "market_regime": regime,
            "ai_brief": {
                "is_fallback": False,
                "market_bullets": preset.bullets,
                "macro_commentary": preset.macro_commentary,
                "disclaimer": "基于公开收盘数据自动生成，仅供参考，不构成投资建议。",
            },
            "etfs": etf_items,
            "aux_flows": aux_flows,
            "news": preset.news,
        }
        hasher.update(dump_json(snapshot_raw).encode("utf-8"))
        preliminary_snapshots[day_str] = snapshot_raw

    build_hash = hasher.hexdigest()[:12]

    # Write 9 history group files
    for grp, payload in history_payloads.items():
        (output_dir / "history" / f"{grp}.json").write_text(payload, encoding="utf-8")

    # Write per-ticker 6-tuple OHLCV hybrid history files and prune stale files
    expected_ticker_files: set[str] = set()
    for etf in all_etfs:
        if etf.ticker.startswith("^"):
            continue
        pts = build_long_ticker_history(frames[etf.ticker])
        assert pts, f"Empty long ticker history for {etf.ticker}"
        fname = f"{etf.ticker}.json"
        expected_ticker_files.add(fname)
        ticker_payload = dump_json(
            {
                "ticker": etf.ticker,
                "as_of": pts[-1][0],
                "granularity": "ohlcv_daily_2y_weekly_10y",
                "points": pts,
            }
        )
        (tickers_dir / fname).write_text(ticker_payload, encoding="utf-8")

    for existing_fp in list(tickers_dir.iterdir()):
        if existing_fp.is_file() and existing_fp.name not in expected_ticker_files:
            existing_fp.unlink()

    # Stamp build_hash, validate via Pydantic, write archive/* and latest.json
    latest_payload = ""
    for day_str in ARCHIVE_DATES:
        raw = preliminary_snapshots[day_str]
        raw["meta"]["build_hash"] = build_hash
        snap_model = DailySnapshot.model_validate(raw)
        payload = dump_json(snap_model.model_dump(mode="json", by_alias=True))
        (output_dir / "archive" / f"{day_str}.json").write_text(payload, encoding="utf-8")
        if day_str == LATEST_DATE:
            latest_payload = payload

    (output_dir / "latest.json").write_text(latest_payload, encoding="utf-8")

    manifest_model = Manifest.model_validate(
        {
            "schema_version": SCHEMA_VERSION,
            "build_hash": build_hash,
            "latest_date": LATEST_DATE,
            "generated_at": presets[LATEST_DATE].generated_at,
            "available_dates": sorted(ARCHIVE_DATES, reverse=True),
            "history_groups": list(ALL_HISTORY_GROUPS),
        }
    )
    (output_dir / "manifest.json").write_text(
        dump_json(manifest_model.model_dump(mode="json", by_alias=True), pretty=True),
        encoding="utf-8",
    )

    validate_mock_outputs(output_dir, SCHEMA_DIR)


def main() -> None:
    generate_all()


if __name__ == "__main__":
    main()
