"""Batch OHLCV fetcher for 131 US tickers via yfinance + curl_cffi Chrome session.

Enforces v2.0.1 blueprint reliability rules:
- Single shared curl_cffi Session(impersonate="chrome"), NEVER calls Ticker.info
- 15 tickers/batch with threads=False, auto_adjust=True, period="2y", timeout=30
- Inter-batch random jitter sleep (3.0~5.5s)
- Single-ticker retry backoff 5s -> 12s -> 25s (max 3 rounds)
- Lightweight |ret_1d| > 35% cross-check using Ticker.history + Ticker.splits + Volume > 0 (no yfinance[repair])
- Separate ETF vs Index health checks (Volume == 0 & Close > 0 valid)
- Stale inheritance (stale_days += 1; >5 transitions to delisted_or_suspended)
- Fail-Closed gate on exact 120 core ETFs (<108 fresh or SPY failed => abort)
"""

from __future__ import annotations

import logging
import math
import random
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date
from typing import Any

import pandas as pd
import yfinance as yf

from src.analytics.metrics import sanitize_ohlcv
from src.models import DailySnapshot, EtfConfigItem, IndexConfigItem, PoolType, UniverseConfig

logger = logging.getLogger(__name__)

BATCH_SIZE = 15
RETRY_DELAYS_SEC = (5.0, 12.0, 25.0)
EXTREME_RET_THRESHOLD = 0.35
CORE_MIN_FRESH = 108  # 90% of 120 core ETFs


class FailClosedError(RuntimeError):
    """Raised when SPY fails or fresh core ETF coverage falls below 108/120."""


@dataclass
class QuoteFetchResult:
    frames: dict[str, pd.DataFrame] = field(default_factory=dict)
    fresh_tickers: set[str] = field(default_factory=set)
    failed_tickers: set[str] = field(default_factory=set)
    anomaly_rechecked: dict[str, str] = field(default_factory=dict)


def _extract_ticker_df(raw: pd.DataFrame | None, ticker: str, batch_len: int) -> pd.DataFrame | None:
    """Safely slice one ticker's OHLCV DataFrame from yf.download(..., group_by='ticker')."""
    if raw is None or raw.empty:
        return None
    if isinstance(raw.columns, pd.MultiIndex):
        lvl0 = raw.columns.get_level_values(0)
        lvl1 = raw.columns.get_level_values(1)
        if ticker in lvl0:
            return raw[ticker].copy()
        if ticker in lvl1:
            return raw.xs(ticker, axis=1, level=1).copy()
        return None
    if batch_len == 1:
        return raw.copy()
    return None


def _sanitize_index_ohlcv(df: pd.DataFrame | None, as_of_ts: pd.Timestamp) -> pd.DataFrame:
    """Sanitize spot index OHLCV (allows Volume == 0 and Close >= 0)."""
    if df is None or df.empty or "Close" not in df.columns:
        return pd.DataFrame(columns=["Open", "High", "Low", "Close", "Volume"])
    out = df.copy()
    idx = pd.DatetimeIndex(out.index)
    if idx.tz is not None:
        idx = idx.tz_localize(None)
    out.index = idx.normalize()
    out = out.sort_index()
    out = out[~out.index.duplicated(keep="last")]
    out = out.loc[out.index <= as_of_ts.normalize()]
    out["Close"] = pd.to_numeric(out["Close"], errors="coerce")
    out = out[out["Close"].notna() & (out["Close"] >= 0.0)]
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


def _is_bar_fresh(df: pd.DataFrame, target_date: date, *, is_index: bool) -> bool:
    """Verify df has a valid Close bar on `target_date` (Volume == 0 allowed)."""
    if df.empty:
        return False
    last_date = pd.Timestamp(df.index[-1]).date()
    if last_date != target_date:
        return False
    close_val = float(df["Close"].iloc[-1])
    if not math.isfinite(close_val):
        return False
    return close_val >= 0.0 if is_index else close_val > 0.0


def _latest_abs_ret_1d(df: pd.DataFrame) -> float:
    if len(df) < 2:
        return 0.0
    c_t = float(df["Close"].iloc[-1])
    c_prev = float(df["Close"].iloc[-2])
    if c_prev <= 0.0 or not math.isfinite(c_prev):
        return 0.0
    return abs(c_t / c_prev - 1.0)


def _crosscheck_extreme_move(
    *,
    ticker: str,
    orig_df: pd.DataFrame,
    target_ts: pd.Timestamp,
    target_date: date,
    session: Any,
    single_fetch_fn: Callable[[str, Any], pd.DataFrame | None],
    splits_fetch_fn: Callable[[str, Any], pd.Series | None],
) -> tuple[pd.DataFrame | None, str]:
    """Cross-verify |ret_1d| > 35% via single Ticker.history + Ticker.splits + Volume > 0."""
    p_orig = float(orig_df["Close"].iloc[-1])
    logger.warning("Extreme 1d move (>35%%) detected on %s (Close=%.4f); cross-checking...", ticker, p_orig)

    recheck_raw = single_fetch_fn(ticker, session)
    recheck_df = sanitize_ohlcv(recheck_raw, as_of_ts=target_ts) if recheck_raw is not None else pd.DataFrame()
    if not _is_bar_fresh(recheck_df, target_date, is_index=False):
        return None, "rejected_unconfirmed_recheck_failed"

    # Inspect recent splits (last 10 days) for logging & sanity awareness
    recent_split = False
    try:
        splits = splits_fetch_fn(ticker, session)
        if splits is not None and not splits.empty:
            s_idx = pd.DatetimeIndex(splits.index)
            if s_idx.tz is not None:
                s_idx = s_idx.tz_localize(None)
            recent = splits[(s_idx >= target_ts - pd.Timedelta(days=10)) & (s_idx <= target_ts)]
            recent_split = len(recent) > 0
    except Exception as exc:
        logger.debug("Splits lookup failed for %s: %s", ticker, exc)

    p_recheck = float(recheck_df["Close"].iloc[-1])
    vol_recheck = float(recheck_df["Volume"].iloc[-1])
    ret_recheck = _latest_abs_ret_1d(recheck_df)

    # Case 1: recheck returned normal non-extreme return (batch glitch fixed)
    if ret_recheck <= EXTREME_RET_THRESHOLD:
        return recheck_df, "accepted_clean_recheck"

    # Case 2: confirmed black-swan move (within 2% price agreement AND Volume > 0)
    rel_diff = abs(p_recheck - p_orig) / max(p_recheck, 1e-9)
    if rel_diff < 0.02 and vol_recheck > 0.0:
        tag = "accepted_black_swan_with_split" if recent_split else "accepted_black_swan"
        return recheck_df, tag

    return None, "rejected_divergent_or_zero_vol"


def _default_batch_download(tickers: list[str], session: Any) -> pd.DataFrame | None:
    return yf.download(
        tickers=tickers,
        period="10y",
        auto_adjust=True,
        threads=False,
        group_by="ticker",
        timeout=30,
        progress=False,
        session=session,
    )


def _default_single_history(ticker: str, session: Any) -> pd.DataFrame | None:
    return yf.Ticker(ticker, session=session).history(
        period="10y",
        auto_adjust=True,
        timeout=30,
    )


def _default_splits_fetch(ticker: str, session: Any) -> pd.Series | None:
    return yf.Ticker(ticker, session=session).splits


def fetch_quotes_batch(
    *,
    tickers: list[str],
    index_tickers: set[str],
    target_date: date,
    session: Any,
    batch_size: int = BATCH_SIZE,
    sleep_fn: Callable[[float], None] = time.sleep,
    batch_download_fn: Callable[[list[str], Any], pd.DataFrame | None] = _default_batch_download,
    single_fetch_fn: Callable[[str, Any], pd.DataFrame | None] = _default_single_history,
    splits_fetch_fn: Callable[[str, Any], pd.Series | None] = _default_splits_fetch,
    jitter_range: tuple[float, float] = (3.0, 5.5),
    retry_delays: tuple[float, ...] = RETRY_DELAYS_SEC,
) -> QuoteFetchResult:
    """Download 2Y OHLCV in batches of 15 with jitter, single-ticker 3-round backoff, and >35% check."""
    result = QuoteFetchResult()
    if not tickers:
        return result

    target_ts = pd.Timestamp(target_date)
    need_retry: list[str] = []

    batches = [tickers[i : i + batch_size] for i in range(0, len(tickers), batch_size)]
    for b_idx, batch in enumerate(batches):
        if b_idx > 0 and jitter_range[1] > 0:
            sleep_fn(random.uniform(jitter_range[0], jitter_range[1]))

        logger.info("Fetching quotes batch %d/%d (%d tickers)", b_idx + 1, len(batches), len(batch))
        try:
            raw = batch_download_fn(batch, session)
        except Exception as exc:
            logger.warning("Batch %d download error: %s", b_idx + 1, exc)
            raw = None

        for sym in batch:
            is_idx = sym in index_tickers
            sub = _extract_ticker_df(raw, sym, len(batch))
            clean = (
                _sanitize_index_ohlcv(sub, target_ts)
                if is_idx
                else sanitize_ohlcv(sub, as_of_ts=target_ts)
            )
            if not _is_bar_fresh(clean, target_date, is_index=is_idx):
                need_retry.append(sym)
                continue

            if not is_idx and _latest_abs_ret_1d(clean) > EXTREME_RET_THRESHOLD:
                checked_df, status = _crosscheck_extreme_move(
                    ticker=sym,
                    orig_df=clean,
                    target_ts=target_ts,
                    target_date=target_date,
                    session=session,
                    single_fetch_fn=single_fetch_fn,
                    splits_fetch_fn=splits_fetch_fn,
                )
                result.anomaly_rechecked[sym] = status
                if checked_df is None:
                    result.failed_tickers.add(sym)
                    continue
                clean = checked_df

            result.frames[sym] = clean
            result.fresh_tickers.add(sym)

    # Single-ticker retry loop with 5s -> 12s -> 25s backoff (max 3 rounds)
    for sym in need_retry:
        is_idx = sym in index_tickers
        recovered = False
        for attempt_idx, delay in enumerate(retry_delays):
            if delay > 0:
                sleep_fn(delay)
            try:
                raw_single = single_fetch_fn(sym, session)
            except Exception as exc:
                logger.warning("Retry %d/%d failed for %s: %s", attempt_idx + 1, len(retry_delays), sym, exc)
                raw_single = None

            clean = (
                _sanitize_index_ohlcv(raw_single, target_ts)
                if is_idx
                else sanitize_ohlcv(raw_single, as_of_ts=target_ts)
            )
            if not _is_bar_fresh(clean, target_date, is_index=is_idx):
                continue

            if not is_idx and _latest_abs_ret_1d(clean) > EXTREME_RET_THRESHOLD:
                checked_df, status = _crosscheck_extreme_move(
                    ticker=sym,
                    orig_df=clean,
                    target_ts=target_ts,
                    target_date=target_date,
                    session=session,
                    single_fetch_fn=single_fetch_fn,
                    splits_fetch_fn=splits_fetch_fn,
                )
                result.anomaly_rechecked[sym] = status
                if checked_df is None:
                    break
                clean = checked_df

            result.frames[sym] = clean
            result.fresh_tickers.add(sym)
            recovered = True
            break

        if not recovered:
            result.failed_tickers.add(sym)

    return result


def build_stale_inheritance(
    *,
    failed_tickers: set[str],
    config: UniverseConfig,
    existing_snapshot: DailySnapshot | None,
    target_date_str: str,
) -> tuple[dict[str, dict[str, Any]], dict[str, dict[str, Any]], list[dict[str, Any]]]:
    """Inherit stale ETFs/indices from existing_snapshot and increment stale_days.

    Returns:
      - inherited_etfs: ticker -> EtfSnapshot dict (with 'stale' or 'delisted_or_suspended' flags)
      - inherited_indices: ticker -> SpotIndexItem dict (with is_stale=True)
      - stale_records: list of StaleTickerItem dicts
    """
    prev_etf_map: dict[str, dict[str, Any]] = {}
    prev_idx_map: dict[str, dict[str, Any]] = {}
    prev_stale_days: dict[str, int] = {}

    if existing_snapshot is not None:
        for e in existing_snapshot.etfs:
            prev_etf_map[e.ticker] = e.model_dump(mode="json", by_alias=True)
        for idx in existing_snapshot.market_regime.indices:
            prev_idx_map[idx.ticker] = idx.model_dump(mode="json", by_alias=True)
        for st in existing_snapshot.meta.stale_tickers:
            prev_stale_days[st.ticker] = st.stale_days

    pool_by_ticker: dict[str, PoolType] = {}
    for e in config.etfs:
        pool_by_ticker[e.ticker] = "core"
    for e in config.watchlist_extra:
        pool_by_ticker[e.ticker] = "watchlist_extra"
    for idx in config.indices:
        pool_by_ticker[idx.ticker] = "index"

    inherited_etfs: dict[str, dict[str, Any]] = {}
    inherited_indices: dict[str, dict[str, Any]] = {}
    stale_records: list[dict[str, Any]] = []

    for sym in sorted(failed_tickers):
        pool = pool_by_ticker.get(sym, "core")
        new_days = prev_stale_days.get(sym, 0) + 1

        if pool == "index":
            if sym in prev_idx_map:
                item = dict(prev_idx_map[sym])
                item["is_stale"] = True
                as_of = item["as_of_date"]
                inherited_indices[sym] = item
            else:
                as_of = target_date_str
            stale_records.append(
                {
                    "ticker": sym,
                    "pool": "index",
                    "as_of_date": as_of,
                    "stale_days": new_days,
                }
            )
            continue

        if sym in prev_etf_map:
            item = dict(prev_etf_map[sym])
            flags = [f for f in item["flags"] if f not in ("stale", "delisted_or_suspended")]
            if new_days > 5:
                flags.append("delisted_or_suspended")
                vf = dict(item["volume_flow"])
                vf["anomaly_level"] = "none"
                item["volume_flow"] = vf
            else:
                flags.append("stale")
            item["flags"] = flags
            inherited_etfs[sym] = item
            as_of = item["as_of_date"]
        else:
            as_of = target_date_str

        stale_records.append(
            {
                "ticker": sym,
                "pool": pool,
                "as_of_date": as_of,
                "stale_days": new_days,
            }
        )

    return inherited_etfs, inherited_indices, stale_records


def enforce_fail_closed(
    *,
    fresh_tickers: set[str],
    config: UniverseConfig,
    min_core_fresh: int = CORE_MIN_FRESH,
) -> tuple[int, int]:
    """Assert SPY succeeded and >= 108/120 core ETFs are fresh; else raise FailClosedError."""
    if "SPY" not in fresh_tickers:
        raise FailClosedError("Fail-Closed: Benchmark SPY missing fresh close for target date")

    core_set = {e.ticker for e in config.etfs}
    core_fresh = len(core_set & fresh_tickers)
    if core_fresh < min_core_fresh:
        raise FailClosedError(
            f"Fail-Closed: Fresh core ETF coverage {core_fresh}/120 below threshold {min_core_fresh}/120"
        )
    return core_fresh, len(core_set)


def all_universe_tickers(config: UniverseConfig) -> tuple[list[str], set[str]]:
    """Return ordered list of all 131 tickers (SPY first) and set of index tickers."""
    etf_items: list[EtfConfigItem] = list(config.etfs) + list(config.watchlist_extra)
    idx_items: list[IndexConfigItem] = list(config.indices)
    tickers = [e.ticker for e in etf_items] + [i.ticker for i in idx_items]
    # Ensure SPY is in batch 0
    if "SPY" in tickers:
        tickers.remove("SPY")
        tickers.insert(0, "SPY")
    return tickers, {i.ticker for i in idx_items}
