"""Best-Effort auxiliary flow fetchers (ICI Weekly ETF/Long-Term Flows + Farside BTC/ETH).

Strictly isolated from core quotes & overall health:
- Never raises unhandled exceptions
- ICI: skips fetch if cached <7d and not Wed/Thu ET; dynamic semantic row matching + <2% sum check;
  <=14d ok, 15..21d stale, >21d unavailable
- Farside: curl_cffi Chrome session; immediate graceful degrade on 403/429/Cloudflare challenge
  (NEVER attempts anti-bot bypass); <=5 trading days stale, >5 trading days unavailable
- Persists cache to `<state-dir>/cache/macro_aux.json`
"""

from __future__ import annotations

import json
import logging
import math
import re
from datetime import UTC, date, datetime
from pathlib import Path
from typing import Any
from zoneinfo import ZoneInfo

from bs4 import BeautifulSoup

from src.calendar_guard import count_trading_days_between

logger = logging.getLogger(__name__)

US_EASTERN = ZoneInfo("America/New_York")
ICI_COMBINED_URL = "https://www.ici.org/research/stats/combined_flows"
FARSIDE_BTC_URL = "https://farside.co.uk/btc/"
FARSIDE_ETH_URL = "https://farside.co.uk/eth/"

CHALLENGE_MARKERS = (
    "just a moment...",
    "cf-browser-verification",
    "challenge-platform",
    "cf-turnstile",
    "attention required! | cloudflare",
    "verify you are human",
)


def load_aux_cache(state_dir: Path) -> dict[str, Any]:
    cache_path = state_dir / "cache" / "macro_aux.json"
    if not cache_path.exists():
        return {}
    try:
        data = json.loads(cache_path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except Exception as exc:
        logger.warning("Failed reading macro_aux cache %s: %s", cache_path, exc)
        return {}


def save_aux_cache(state_dir: Path, cache: dict[str, Any]) -> Path:
    cache_path = state_dir / "cache" / "macro_aux.json"
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(cache, ensure_ascii=False, indent=2, allow_nan=False) + "\n"
    cache_path.write_text(payload, encoding="utf-8")
    return cache_path


def _parse_number(text: str) -> float | None:
    s = text.strip().replace(",", "").replace("$", "")
    if not s or s in ("-", "--", "N/A", "n/a", "—"):
        return None
    neg = False
    if s.startswith("(") and s.endswith(")"):
        neg = True
        s = s[1:-1].strip()
    try:
        val = float(s)
        if not math.isfinite(val):
            return None
        return -val if neg else val
    except ValueError:
        return None


def _parse_ici_date(raw: str) -> date | None:
    txt = re.sub(r"\s+", " ", raw.strip())
    for fmt in ("%m/%d/%Y", "%Y-%m-%d", "%m/%d/%y", "%b %d, %Y", "%B %d, %Y"):
        try:
            return datetime.strptime(txt, fmt).date()
        except ValueError:
            continue
    return None


def _parse_farside_date(raw: str) -> date | None:
    txt = re.sub(r"\s+", " ", raw.strip())
    for fmt in ("%d %b %Y", "%d %B %Y", "%Y-%m-%d", "%m/%d/%Y"):
        try:
            return datetime.strptime(txt, fmt).date()
        except ValueError:
            continue
    return None


def _is_challenge_response(status_code: int, body: str) -> bool:
    if status_code in (401, 403, 429, 503):
        return True
    low = body[:8000].lower()
    return any(marker in low for marker in CHALLENGE_MARKERS)


def parse_ici_html(html: str) -> list[dict[str, Any]] | None:
    """Parse ICI combined weekly flows table with dynamic semantic matching & <2% sum verification."""
    soup = BeautifulSoup(html, "lxml")
    for table in soup.find_all("table"):
        rows = table.find_all("tr")
        if len(rows) < 5:
            continue

        # Find header row containing parseable dates
        date_cols: list[tuple[int, date]] = []
        header_idx = -1
        for r_idx, tr in enumerate(rows[:3]):
            cells = [c.get_text(" ", strip=True) for c in tr.find_all(["th", "td"])]
            found: list[tuple[int, date]] = []
            for c_idx, txt in enumerate(cells):
                d_obj = _parse_ici_date(txt)
                if d_obj is not None:
                    found.append((c_idx, d_obj))
            if len(found) >= 2:
                date_cols = found
                header_idx = r_idx
                break

        if not date_cols:
            continue

        # Dynamic semantic row label matching
        row_values: dict[str, dict[int, float | None]] = {}
        for tr in rows[header_idx + 1 :]:
            cells = [c.get_text(" ", strip=True) for c in tr.find_all(["th", "td"])]
            if len(cells) < 2:
                continue
            label = re.sub(r"\s+", " ", cells[0].strip().lower())
            key: str | None = None
            if "domestic" in label:
                key = "equity_domestic"
            elif "world" in label or "international" in label:
                key = "equity_world"
            elif "taxable" in label:
                key = "bond_taxable"
            elif "municipal" in label or "muni" in label:
                key = "bond_muni"
            elif "commodity" in label:
                key = "commodity"
            elif "hybrid" in label:
                key = "hybrid"
            elif label == "total" or label.startswith("total long-term") or label.startswith("total combined"):
                key = "total"

            if key is None or key in row_values:
                continue
            col_map: dict[int, float | None] = {}
            for c_idx, _ in date_cols:
                col_map[c_idx] = _parse_number(cells[c_idx]) if c_idx < len(cells) else None
            row_values[key] = col_map

        required_parts = (
            "equity_domestic",
            "equity_world",
            "bond_taxable",
            "bond_muni",
            "commodity",
            "hybrid",
        )
        if not all(k in row_values for k in required_parts):
            continue

        weeks: list[dict[str, Any]] = []
        valid_table = True
        for c_idx, d_obj in date_cols:
            eq_dom = row_values["equity_domestic"].get(c_idx)
            eq_wld = row_values["equity_world"].get(c_idx)
            bd_tax = row_values["bond_taxable"].get(c_idx)
            bd_mun = row_values["bond_muni"].get(c_idx)
            comm = row_values["commodity"].get(c_idx)
            hyb = row_values["hybrid"].get(c_idx)
            tot = row_values.get("total", {}).get(c_idx)

            parts = [eq_dom, eq_wld, bd_tax, bd_mun, comm, hyb]
            if any(p is None for p in parts):
                continue
            parts_sum = sum(float(p) for p in parts if p is not None)
            if tot is not None:
                denom = max(abs(tot), 1.0)
                if abs(parts_sum - tot) > 2.0 and abs(parts_sum - tot) / denom >= 0.02:
                    logger.warning(
                        "ICI sum check failed on %s: parts=%.1f vs total=%.1f",
                        d_obj,
                        parts_sum,
                        tot,
                    )
                    valid_table = False
                    break
            else:
                tot = round(parts_sum, 1)

            weeks.append(
                {
                    "week_ending": d_obj.isoformat(),
                    "equity_domestic": round(float(eq_dom), 1) if eq_dom is not None else None,
                    "equity_world": round(float(eq_wld), 1) if eq_wld is not None else None,
                    "bond_taxable": round(float(bd_tax), 1) if bd_tax is not None else None,
                    "bond_muni": round(float(bd_mun), 1) if bd_mun is not None else None,
                    "commodity": round(float(comm), 1) if comm is not None else None,
                    "hybrid": round(float(hyb), 1) if hyb is not None else None,
                    "total": round(float(tot), 1) if tot is not None else None,
                }
            )

        if valid_table and weeks:
            weeks.sort(key=lambda x: x["week_ending"])
            return weeks[-4:]

    return None


def _evaluate_ici_freshness(
    weeks: list[dict[str, Any]] | None,
    *,
    target_date: date,
    from_cache_fallback: bool,
) -> tuple[dict[str, Any], dict[str, Any]]:
    if not weeks:
        return (
            {
                "status": "unavailable",
                "week_ending": None,
                "unit": "USD_M",
                "latest": None,
                "history_4w": [],
            },
            {"status": "unavailable", "week_ending": None},
        )
    latest = weeks[-1]
    wk_date = date.fromisoformat(latest["week_ending"])
    age_days = (target_date - wk_date).days
    if age_days > 21:
        return (
            {
                "status": "unavailable",
                "week_ending": None,
                "unit": "USD_M",
                "latest": None,
                "history_4w": [],
            },
            {"status": "unavailable", "week_ending": None},
        )
    status = "stale" if (from_cache_fallback or age_days > 14) else "ok"
    return (
        {
            "status": status,
            "week_ending": latest["week_ending"],
            "unit": "USD_M",
            "latest": latest,
            "history_4w": weeks[-4:],
        },
        {"status": status, "week_ending": latest["week_ending"]},
    )


def fetch_ici_weekly(
    *,
    target_date: date,
    session: Any,
    cache: dict[str, Any],
    now_utc: datetime | None = None,
    force_refresh: bool = False,
) -> tuple[dict[str, Any], dict[str, Any], list[dict[str, Any]] | None]:
    """Fetch ICI weekly flows (with <7d non-Wed/Thu cache skip and <=21d stale policy)."""
    now = now_utc or datetime.now(UTC)
    if now.tzinfo is None:
        now = now.replace(tzinfo=UTC)
    et_weekday = now.astimezone(US_EASTERN).weekday()  # 2=Wed, 3=Thu

    cached_weeks: list[dict[str, Any]] | None = cache.get("ici_weeks")
    if cached_weeks and not force_refresh:
        try:
            wk_d = date.fromisoformat(cached_weeks[-1]["week_ending"])
            age_days = (target_date - wk_d).days
            if age_days < 7 and et_weekday not in (2, 3):
                logger.info("ICI cache fresh (%dd old, non-Wed/Thu); skipping fetch", age_days)
                ici_obj, ici_health = _evaluate_ici_freshness(
                    cached_weeks, target_date=target_date, from_cache_fallback=False
                )
                return ici_obj, ici_health, cached_weeks
        except Exception:
            pass

    parsed_weeks: list[dict[str, Any]] | None = None
    try:
        resp = session.get(ICI_COMBINED_URL, timeout=20)
        if resp.status_code == 200 and not _is_challenge_response(resp.status_code, resp.text):
            parsed_weeks = parse_ici_html(resp.text)
        else:
            logger.warning("ICI fetch HTTP %s (degrading to cache)", resp.status_code)
    except Exception as exc:
        logger.warning("ICI fetch error (degrading to cache): %s", exc)

    if parsed_weeks:
        ici_obj, ici_health = _evaluate_ici_freshness(
            parsed_weeks, target_date=target_date, from_cache_fallback=False
        )
        return ici_obj, ici_health, parsed_weeks

    ici_obj, ici_health = _evaluate_ici_freshness(
        cached_weeks, target_date=target_date, from_cache_fallback=True
    )
    return ici_obj, ici_health, cached_weeks


def parse_farside_html(html: str, *, target_date: date) -> tuple[dict[str, Any] | None, str | None]:
    """Parse Farside BTC or ETH daily flow HTML table into (FarsideAssetFlow dict, latest_date_str)."""
    soup = BeautifulSoup(html, "lxml")
    for table in soup.find_all("table"):
        rows = table.find_all("tr")
        if len(rows) < 6:
            continue

        # Merge top header rows (Row 0 has 'Total', Row 1 has fund tickers; ETH has Fee/Staking/Seed + spacer)
        col_names: dict[int, str] = {}
        data_start_idx = 0
        for r_idx, tr in enumerate(rows[:12]):
            cells = [c.get_text(" ", strip=True) for c in tr.find_all(["th", "td"])]
            if not cells:
                continue
            if _parse_farside_date(cells[0]) is not None:
                data_start_idx = r_idx
                break
            first_low = cells[0].strip().lower()
            if first_low.startswith(("fee", "staking", "seed")):
                continue
            for c_idx, txt in enumerate(cells):
                clean = txt.strip()
                if not clean:
                    continue
                if clean.lower() == "total":
                    col_names[c_idx] = "TOTAL"
                elif re.fullmatch(r"[A-Z0-9]{2,8}", clean):
                    col_names[c_idx] = clean

        total_col = next((idx for idx, name in col_names.items() if name == "TOTAL"), None)
        if total_col is None or data_start_idx == 0:
            continue

        daily_records: list[tuple[date, float, dict[str, float]]] = []
        for tr in rows[data_start_idx:]:
            cells = [c.get_text(" ", strip=True) for c in tr.find_all(["th", "td"])]
            if not cells:
                continue
            first = cells[0].strip()
            if first.lower() in ("total", "average", "maximum", "minimum", ""):
                continue
            d_obj = _parse_farside_date(first)
            if d_obj is None or d_obj > target_date:
                continue
            if total_col >= len(cells):
                continue
            tot_val = _parse_number(cells[total_col])
            if tot_val is None:
                continue

            fund_vals: dict[str, float] = {}
            for c_idx, fname in col_names.items():
                if fname == "TOTAL" or c_idx >= len(cells):
                    continue
                fv = _parse_number(cells[c_idx])
                if fv is not None and fv != 0.0:
                    fund_vals[fname] = round(fv, 1)
            daily_records.append((d_obj, round(tot_val, 1), fund_vals))

        if not daily_records:
            continue

        daily_records.sort(key=lambda x: x[0])
        last_10 = daily_records[-10:]
        latest_d, latest_tot, latest_funds = last_10[-1]
        flow_5d = round(sum(r[1] for r in last_10[-5:]), 1)
        top_funds = [
            {"ticker": tk, "flow_1d": fv}
            for tk, fv in sorted(latest_funds.items(), key=lambda kv: (-abs(kv[1]), kv[0]))[:5]
        ]
        asset_flow = {
            "flow_1d": latest_tot,
            "flow_5d": flow_5d,
            "top_funds": top_funds,
            "series_10d": [{"date": r[0].isoformat(), "total": r[1]} for r in last_10],
        }
        return asset_flow, latest_d.isoformat()

    return None, None


def _fetch_one_farside(url: str, target_date: date, session: Any) -> tuple[dict[str, Any] | None, str | None]:
    try:
        resp = session.get(url, timeout=20)
        if _is_challenge_response(resp.status_code, resp.text):
            logger.warning("Farside %s blocked/challenged (HTTP %s); degrading gracefully", url, resp.status_code)
            return None, None
        if resp.status_code != 200:
            logger.warning("Farside %s HTTP %s; degrading gracefully", url, resp.status_code)
            return None, None
        return parse_farside_html(resp.text, target_date=target_date)
    except Exception as exc:
        logger.warning("Farside %s fetch error: %s", url, exc)
        return None, None


def fetch_farside_flows(
    *,
    target_date: date,
    session: Any,
    cache: dict[str, Any],
) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any] | None]:
    """Fetch Farside BTC & ETH daily flows with <=5 trading days stale guard."""
    btc_data, btc_date = _fetch_one_farside(FARSIDE_BTC_URL, target_date, session)
    eth_data, eth_date = _fetch_one_farside(FARSIDE_ETH_URL, target_date, session)

    cached_fs = cache.get("farside") or {}
    from_cache = False
    if btc_data is None and cached_fs.get("btc"):
        btc_data = cached_fs["btc"]
        btc_date = cached_fs.get("btc_date")
        from_cache = True
    if eth_data is None and cached_fs.get("eth"):
        eth_data = cached_fs["eth"]
        eth_date = cached_fs.get("eth_date")
        from_cache = True

    dates = [d for d in (btc_date, eth_date) if d]
    if not dates or (btc_data is None and eth_data is None):
        return (
            {
                "status": "unavailable",
                "flow_as_of_date": None,
                "unit": "USD_M",
                "btc": None,
                "eth": None,
            },
            {"status": "unavailable", "flow_as_of_date": None},
            cached_fs or None,
        )

    latest_str = max(dates)
    lag_tdays = count_trading_days_between(date.fromisoformat(latest_str), target_date)
    if lag_tdays > 5:
        return (
            {
                "status": "unavailable",
                "flow_as_of_date": None,
                "unit": "USD_M",
                "btc": None,
                "eth": None,
            },
            {"status": "unavailable", "flow_as_of_date": None},
            cached_fs or None,
        )

    status = "stale" if (from_cache or lag_tdays > 0) else "ok"
    new_cache = {
        "btc": btc_data,
        "btc_date": btc_date,
        "eth": eth_data,
        "eth_date": eth_date,
    }
    return (
        {
            "status": status,
            "flow_as_of_date": latest_str,
            "unit": "USD_M",
            "btc": btc_data,
            "eth": eth_data,
        },
        {"status": status, "flow_as_of_date": latest_str},
        new_cache,
    )
