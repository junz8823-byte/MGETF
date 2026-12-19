"""US market calendar guard, session flags, SPY sentinel, and idempotent run planner.

Implements v2.0.1 blueprint calendar & scheduling gates:
- XNYS offline calendar via `exchange_calendars` with graceful `DateOutOfBounds` fallback
- Early-close detection (session duration < 6h) and Quad Witching detection
- SPY 5-day settlement sentinel
- 07:23 / 08:37 BJT dual-trigger idempotency and partial-patch planning
"""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from datetime import UTC, date, datetime, timedelta
from functools import lru_cache
from typing import Any, Literal
from zoneinfo import ZoneInfo

import exchange_calendars as xcals
import pandas as pd

from src.models import CalendarFlag, DailySnapshot, MarketSession

logger = logging.getLogger(__name__)

US_EASTERN = ZoneInfo("America/New_York")


@dataclass(frozen=True)
class SessionInfo:
    target_date: date
    is_trading_day: bool
    market_session: MarketSession
    calendar_flags: list[CalendarFlag]
    is_partial_week: bool
    calendar_degraded: bool = False


@dataclass(frozen=True)
class RunPlan:
    mode: Literal["full", "partial_patch", "skip", "fail"]
    target_date: str | None = None
    reason: str = ""
    patch_tickers: list[str] = field(default_factory=list)
    patch_macro: bool = False
    patch_news: bool = False
    patch_ai: bool = False
    patch_ici: bool = False
    patch_farside: bool = False


@lru_cache(maxsize=1)
def get_xnys_calendar() -> Any:
    """Return cached XNYS exchange calendar."""
    return xcals.get_calendar("XNYS")


def _safe_is_session(cal: Any, d: date) -> tuple[bool, bool]:
    """Return (is_session, degraded_flag). Falls back to weekday on DateOutOfBounds."""
    ts = pd.Timestamp(d)
    try:
        return bool(cal.is_session(ts)), False
    except Exception as exc:
        logger.warning("XNYS calendar is_session(%s) degraded: %s", d, exc)
        return d.weekday() < 5, True


def latest_trading_day_on_or_before(d: date, cal: Any | None = None) -> tuple[date, bool]:
    """Return the most recent US trading date <= d, with weekday fallback."""
    cal = cal or _try_get_calendar()
    if cal is not None:
        ts = pd.Timestamp(d)
        try:
            if cal.is_session(ts):
                return d, False
            prev_ts = cal.date_to_session(ts, direction="previous")
            return prev_ts.date(), False
        except Exception as exc:
            logger.warning("XNYS calendar date_to_session(%s) degraded: %s", d, exc)
    cur = d
    while cur.weekday() >= 5:
        cur -= timedelta(days=1)
    return cur, True


def _try_get_calendar() -> Any | None:
    try:
        return get_xnys_calendar()
    except Exception as exc:
        logger.warning("Failed to initialize XNYS calendar: %s", exc)
        return None


def is_quad_witching(d: date, cal: Any | None = None) -> bool:
    """Return True if `d` is a Quad Witching day (3rd Friday of Mar/Jun/Sep/Dec, or prior trading day if closed)."""
    if d.month not in (3, 6, 9, 12):
        return False
    first_of_month = date(d.year, d.month, 1)
    days_to_first_friday = (4 - first_of_month.weekday()) % 7
    third_friday = first_of_month + timedelta(days=days_to_first_friday + 14)

    cal = cal or _try_get_calendar()
    if cal is not None:
        is_sess, degraded = _safe_is_session(cal, third_friday)
        if not degraded:
            if is_sess:
                return d == third_friday
            prev_day, _ = latest_trading_day_on_or_before(third_friday - timedelta(days=1), cal=cal)
            return d == prev_day
    return d == third_friday


def is_partial_week(d: date, cal: Any | None = None) -> bool:
    """Return True if XNYS has at least one trading session strictly after `d` within the same Mon-Fri week."""
    friday = d + timedelta(days=4 - d.weekday())
    if d >= friday:
        return False
    cal = cal or _try_get_calendar()
    if cal is not None:
        try:
            later = cal.sessions_in_range(pd.Timestamp(d + timedelta(days=1)), pd.Timestamp(friday))
            return len(later) > 0
        except Exception as exc:
            logger.warning("XNYS calendar sessions_in_range(%s..%s) degraded: %s", d, friday, exc)
    return d.weekday() < 4


def get_session_info(target_date: date, cal: Any | None = None) -> SessionInfo:
    """Inspect XNYS trading status, early-close (<6h), quad witching, and partial-week state."""
    cal = cal or _try_get_calendar()
    degraded = cal is None
    if cal is not None:
        is_trading, degraded = _safe_is_session(cal, target_date)
    else:
        is_trading = target_date.weekday() < 5

    market_session: MarketSession = "regular"
    flags: list[CalendarFlag] = []

    if is_trading and cal is not None and not degraded:
        ts = pd.Timestamp(target_date)
        try:
            open_ts = cal.session_open(ts)
            close_ts = cal.session_close(ts)
            duration_hours = (close_ts - open_ts).total_seconds() / 3600.0
            if duration_hours < 6.0:
                market_session = "early_close"
                flags.append("early_close")
        except Exception as exc:
            logger.warning("XNYS session_open/close(%s) degraded: %s", target_date, exc)
            degraded = True

    if is_trading and is_quad_witching(target_date, cal=cal):
        flags.append("quad_witching")

    partial_wk = is_partial_week(target_date, cal=cal) if is_trading else False
    return SessionInfo(
        target_date=target_date,
        is_trading_day=is_trading,
        market_session=market_session,
        calendar_flags=flags,
        is_partial_week=partial_wk,
        calendar_degraded=degraded,
    )


def fetch_spy_sentinel_dates(session: Any) -> list[date]:
    """Fetch recent ~5 trading days of SPY closes as settlement sentinel (no Ticker.info)."""
    import yfinance as yf

    try:
        ticker = yf.Ticker("SPY", session=session)
        hist = ticker.history(period="10d", auto_adjust=True, timeout=20)
        if hist is None or hist.empty or "Close" not in hist.columns:
            return []
        valid = hist["Close"].dropna()
        valid = valid[valid > 0]
        dates: list[date] = []
        for idx in valid.index:
            ts = pd.Timestamp(idx)
            if ts.tzinfo is not None:
                ts = ts.tz_localize(None)
            dates.append(ts.date())
        return sorted(set(dates))[-5:]
    except Exception as exc:
        logger.warning("SPY sentinel fetch failed: %s", exc)
        return []


def resolve_target_date(
    *,
    explicit_date: str | None = None,
    now_utc: datetime | None = None,
    force: bool = False,
    spy_dates: list[date] | None = None,
    cal: Any | None = None,
) -> tuple[SessionInfo | None, str | None]:
    """Resolve target US trade date and SessionInfo, or return (None, skip_reason)."""
    now = now_utc or datetime.now(UTC)
    if now.tzinfo is None:
        now = now.replace(tzinfo=UTC)
    today_et = now.astimezone(US_EASTERN).date()
    cal = cal or _try_get_calendar()

    if explicit_date:
        parsed = date.fromisoformat(explicit_date)
        info = get_session_info(parsed, cal=cal)
        if info.is_trading_day:
            return info, None
        if not force:
            return None, f"non_trading_day:{explicit_date}"
        fallback_d, _ = latest_trading_day_on_or_before(parsed, cal=cal)
        return get_session_info(fallback_d, cal=cal), None

    info = get_session_info(today_et, cal=cal)

    # Calendar DateOutOfBounds fallback: weekday + SPY latest settled trading day
    if info.calendar_degraded:
        if today_et.weekday() >= 5 and not force:
            return None, f"non_trading_day:{today_et.isoformat()}"
        if spy_dates:
            latest_spy = max(spy_dates)
            if latest_spy <= today_et:
                return get_session_info(latest_spy, cal=cal), None
        if not force and today_et.weekday() >= 5:
            return None, f"non_trading_day:{today_et.isoformat()}"

    if not info.is_trading_day:
        if not force:
            return None, f"non_trading_day:{today_et.isoformat()}"
        fallback_d, _ = latest_trading_day_on_or_before(today_et, cal=cal)
        if spy_dates:
            settled = [d for d in spy_dates if d <= fallback_d]
            if settled:
                fallback_d = max(settled)
        return get_session_info(fallback_d, cal=cal), None

    # Trading day + force: if market hasn't closed yet (SPY lacks today_et), use latest settled SPY bar
    if force and spy_dates and info.target_date not in spy_dates:
        settled = [d for d in spy_dates if d <= info.target_date]
        if settled:
            return get_session_info(max(settled), cal=cal), None

    return info, None


def count_trading_days_between(start_d: date, end_d: date, cal: Any | None = None) -> int:
    """Count US trading sessions strictly after `start_d` up to and including `end_d`."""
    if end_d <= start_d:
        return 0
    cal = cal or _try_get_calendar()
    if cal is not None:
        try:
            sessions = cal.sessions_in_range(
                pd.Timestamp(start_d + timedelta(days=1)),
                pd.Timestamp(end_d),
            )
            return len(sessions)
        except Exception:
            pass
    # Weekday fallback
    count = 0
    cur = start_d + timedelta(days=1)
    while cur <= end_d:
        if cur.weekday() < 5:
            count += 1
        cur += timedelta(days=1)
    return count


def plan_execution(
    *,
    session_info: SessionInfo | None,
    skip_reason: str | None,
    spy_dates: list[date],
    existing_snapshot: DailySnapshot | None,
    force: bool = False,
    is_final_attempt: bool = False,
    skip_ai: bool = False,
    has_gemini_key: bool = False,
    now_utc: datetime | None = None,
) -> RunPlan:
    """Decide full run, partial patch, graceful skip, or final-attempt hard failure."""
    if session_info is None:
        return RunPlan(mode="skip", reason=skip_reason or "non_trading_day")

    target_d = session_info.target_date
    target_str = target_d.isoformat()

    # Check SPY settlement sentinel (when running for latest/live date without force bypassing)
    spy_has_target = target_d in spy_dates or (bool(spy_dates) and max(spy_dates) >= target_d)
    if not spy_has_target and not force:
        if is_final_attempt:
            return RunPlan(
                mode="fail",
                target_date=target_str,
                reason=f"not_settled_final_attempt:SPY_missing_{target_str}",
            )
        return RunPlan(
            mode="skip",
            target_date=target_str,
            reason=f"not_settled_yet:SPY_missing_{target_str}",
        )

    # Full run if forced, cold start, or new trade date
    if force or existing_snapshot is None or existing_snapshot.meta.as_of_date != target_str:
        return RunPlan(mode="full", target_date=target_str, reason="full_run")

    # Same as_of_date exists -> evaluate targeted partial-patch conditions
    # 1. Stale tickers with 1 <= stale_days <= 5 ONLY (strictly exclude delisted_or_suspended >5)
    delisted_tickers = {
        e.ticker for e in existing_snapshot.etfs if "delisted_or_suspended" in e.flags
    }
    patch_tickers = [
        item.ticker
        for item in existing_snapshot.meta.stale_tickers
        if 1 <= item.stale_days <= 5 and item.ticker not in delisted_tickers
    ]

    health = existing_snapshot.meta.data_health

    # 2. Macro degraded retry (zero_key_treasury is healthy zero-key, do not retry)
    patch_macro = health.macro.status in ("partial_proxy", "stale")

    # 3. News degraded retry (zero_key_rss is healthy zero-key)
    patch_news = health.news.status in ("partial", "empty")

    # 4. AI error retry (fallback_template_no_key is not an error)
    patch_ai = (
        health.ai.status == "fallback_template_error" and not skip_ai and has_gemini_key
    )

    # 5. Aux flows lag check (strictly isolated: NEVER triggers quote refetch!)
    now = now_utc or datetime.now(UTC)
    if now.tzinfo is None:
        now = now.replace(tzinfo=UTC)
    today_et_weekday = now.astimezone(US_EASTERN).weekday()  # 2=Wed, 3=Thu

    ici_h = health.flows_ici
    patch_ici = False
    if ici_h.status != "ok":
        patch_ici = True
    elif ici_h.week_ending is not None and today_et_weekday in (2, 3):
        age_days = (target_d - date.fromisoformat(ici_h.week_ending)).days
        if age_days >= 7:
            patch_ici = True

    farside_h = health.flows_farside
    patch_farside = farside_h.status != "ok" or farside_h.flow_as_of_date != target_str

    if not any([patch_tickers, patch_macro, patch_news, patch_ai, patch_ici, patch_farside]):
        return RunPlan(mode="skip", target_date=target_str, reason="already_complete")

    return RunPlan(
        mode="partial_patch",
        target_date=target_str,
        reason="partial_patch",
        patch_tickers=patch_tickers,
        patch_macro=patch_macro,
        patch_news=patch_news,
        patch_ai=patch_ai,
        patch_ici=patch_ici,
        patch_farside=patch_farside,
    )
