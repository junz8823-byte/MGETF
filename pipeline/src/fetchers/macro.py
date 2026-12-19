"""Macro indicators (FRED full vs US Treasury free CSV + HYG/IEF zero-key) and Spot Index builder.

Implements v2.0.1 blueprint §3.2 & §5.2:
- Full mode (FRED_API_KEY): fetches all 7 canonical series from FRED
- Zero-key mode: US Treasury free nominal + real CSV (with automatic YYYY-1 cross-year stitch
  when current year has <25 valid rows, plus SIFMA bond holiday tolerance) + in-pool HYG/IEF proxy
  (is_proxy=True) + NFCI unavailable_no_key
- Cross-ratio 10x scale guard for ^TNX / ^IRX against Treasury CSV or prior valid reference
- Direct spread_10y_3m_pct derivation and macro cache persistence
"""

from __future__ import annotations

import csv
import io
import logging
import math
from dataclasses import dataclass
from datetime import date, datetime
from typing import Any

import pandas as pd

from src.analytics.regime import classify_vix_zone
from src.models import IndexConfigItem, MacroSeriesMeta, UniverseConfig

logger = logging.getLogger(__name__)

TREASURY_NOMINAL_URL = (
    "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/"
    "daily-treasury-rates.csv/{year}/all?type=daily_treasury_yield_curve"
    "&field_tdr_date_value={year}&page&_format=csv"
)
TREASURY_REAL_URL = (
    "https://home.treasury.gov/resource-center/data-chart-center/interest-rates/"
    "daily-treasury-rates.csv/{year}/all?type=daily_treasury_real_yield_curve"
    "&field_tdr_date_value={year}&page&_format=csv"
)
FRED_OBS_URL = (
    "https://api.stlouisfed.org/fred/series/observations"
    "?series_id={series_id}&api_key={api_key}&file_type=json&sort_order=desc&limit=45"
)


@dataclass
class MacroFetchOutput:
    macro_series: list[dict[str, Any]]
    macro_health: dict[str, Any]
    treasury_refs: dict[str, float]  # e.g. {"10 Yr": 4.98, "3 Mo": 4.42}
    cache_update: dict[str, Any]


def _parse_float(raw: str | None) -> float | None:
    if raw is None:
        return None
    txt = str(raw).strip().replace(",", "")
    if not txt or txt in (".", "N/A", "ND", "-", "--"):
        return None
    try:
        v = float(txt)
        return v if math.isfinite(v) else None
    except ValueError:
        return None


def _parse_treasury_date(raw: str) -> date | None:
    txt = raw.strip()
    for fmt in ("%m/%d/%Y", "%Y-%m-%d", "%m/%d/%y"):
        try:
            return datetime.strptime(txt, fmt).date()
        except ValueError:
            continue
    return None


def parse_treasury_csv(csv_text: str, *, cutoff_date: date) -> dict[date, dict[str, float]]:
    """Parse US Treasury daily rates CSV into {date: {normalized_col_lower: value}}."""
    rows_by_date: dict[date, dict[str, float]] = {}
    reader = csv.DictReader(io.StringIO(csv_text.lstrip("\ufeff")))
    if not reader.fieldnames:
        return rows_by_date

    for row in reader:
        date_raw = row.get("Date") or row.get("date")
        if not date_raw:
            continue
        parsed_d = _parse_treasury_date(date_raw)
        if parsed_d is None or parsed_d > cutoff_date:
            continue
        vals: dict[str, float] = {}
        for k, v in row.items():
            if k is None or k.strip().lower() == "date":
                continue
            fv = _parse_float(v)
            if fv is not None:
                vals[k.strip().lower()] = fv
        if vals:
            rows_by_date[parsed_d] = vals
    return rows_by_date


def fetch_treasury_series_with_cross_year(
    *,
    url_template: str,
    target_date: date,
    session: Any,
    min_rows_for_single_year: int = 25,
) -> dict[date, dict[str, float]]:
    """Fetch Treasury CSV for target_date.year; stitch YYYY-1 if <min_rows_for_single_year (handles early Jan <2 rows)."""
    year = target_date.year
    merged: dict[date, dict[str, float]] = {}

    def _get_year(y: int) -> dict[date, dict[str, float]]:
        url = url_template.format(year=y)
        try:
            resp = session.get(url, timeout=20)
            if resp.status_code != 200:
                logger.warning("Treasury CSV %s returned HTTP %s", url, resp.status_code)
                return {}
            return parse_treasury_csv(resp.text, cutoff_date=target_date)
        except Exception as exc:
            logger.warning("Treasury CSV fetch error (%s): %s", url, exc)
            return {}

    cur_rows = _get_year(year)
    merged.update(cur_rows)

    # Automatic cross-year stitch (early January or sparse current-year CSV)
    if len(cur_rows) < min_rows_for_single_year:
        prev_rows = _get_year(year - 1)
        for d, v in prev_rows.items():
            merged.setdefault(d, v)

    return merged


def _extract_dated_series(
    rows_by_date: dict[date, dict[str, float]],
    col_key_lower: str,
) -> list[tuple[date, float]]:
    pts: list[tuple[date, float]] = []
    for d in sorted(rows_by_date.keys()):
        if col_key_lower in rows_by_date[d]:
            pts.append((d, rows_by_date[d][col_key_lower]))
    return pts


def _series_changes(
    pts: list[tuple[date, float]],
    *,
    is_weekly: bool = False,
) -> tuple[float | None, float | None, float | None, str | None]:
    """Return (latest_val, chg_5d, chg_20d, obs_date) from ascending (date, val) list."""
    if not pts:
        return None, None, None, None
    latest_d, latest_v = pts[-1]
    step_short = 1 if is_weekly else 5
    step_long = 4 if is_weekly else 20
    chg_5d = round(latest_v - pts[-(step_short + 1)][1], 2) if len(pts) > step_short else None
    chg_20d = round(latest_v - pts[-(step_long + 1)][1], 2) if len(pts) > step_long else None
    return round(latest_v, 2), chg_5d, chg_20d, latest_d.isoformat()


def _fetch_fred_series(
    series_id: str,
    api_key: str,
    target_date: date,
    session: Any,
) -> list[tuple[date, float]]:
    url = FRED_OBS_URL.format(series_id=series_id, api_key=api_key)
    try:
        resp = session.get(url, timeout=20)
        if resp.status_code != 200:
            logger.warning("FRED %s returned HTTP %s", series_id, resp.status_code)
            return []
        payload = resp.json()
        obs = payload.get("observations") or []
        pts: list[tuple[date, float]] = []
        for item in obs:
            d_raw = item.get("date")
            v = _parse_float(item.get("value"))
            if not d_raw or v is None:
                continue
            d_obj = date.fromisoformat(d_raw)
            if d_obj <= target_date:
                pts.append((d_obj, v))
        pts.sort(key=lambda x: x[0])
        return pts
    except Exception as exc:
        logger.warning("FRED %s fetch error: %s", series_id, exc)
        return []


def _build_hyg_ief_proxy(
    *,
    meta: MacroSeriesMeta,
    frames: dict[str, pd.DataFrame],
) -> dict[str, Any] | None:
    """Compute HYG/IEF relative ratio proxy when FRED_API_KEY is absent."""
    hyg_df = frames.get("HYG")
    ief_df = frames.get("IEF")
    if hyg_df is None or ief_df is None or hyg_df.empty or ief_df.empty:
        return None
    common = hyg_df.index.intersection(ief_df.index)
    if len(common) == 0:
        return None
    h = hyg_df.loc[common, "Close"]
    i = ief_df.loc[common, "Close"]
    ratio = (h / i.replace(0.0, float("nan"))).dropna()
    if ratio.empty:
        return None
    latest_v = float(ratio.iloc[-1])
    obs_date = pd.Timestamp(ratio.index[-1]).strftime("%Y-%m-%d")
    chg_5d = (
        round((latest_v / float(ratio.iloc[-6]) - 1.0) * 100.0, 2) if len(ratio) >= 6 else None
    )
    chg_20d = (
        round((latest_v / float(ratio.iloc[-21]) - 1.0) * 100.0, 2) if len(ratio) >= 21 else None
    )
    return {
        "id": meta.id,
        "fred_id": meta.fred_id,
        "name_zh": meta.name_zh,
        "value": round(latest_v, 4),
        "unit": "ratio",
        "chg_5d": chg_5d,
        "chg_20d": chg_20d,
        "obs_date": obs_date,
        "source": "etf_proxy",
        "is_proxy": True,
        "status": "ok",
    }


def apply_10x_yield_guard(
    yf_val: float,
    yf_prev: float | None,
    ref_val: float | None,
) -> tuple[float, float | None, bool]:
    """Cross-ratio 10x scale guard for ^TNX / ^IRX.

    Divides by 10 ONLY when abs(yf_val / 10 - ref_val) < abs(yf_val - ref_val).
    """
    if ref_val is not None and math.isfinite(ref_val) and ref_val > 0.0:
        if abs(yf_val / 10.0 - ref_val) < abs(yf_val - ref_val):
            return yf_val / 10.0, (yf_prev / 10.0 if yf_prev is not None else None), True
    return yf_val, yf_prev, False


def build_spot_indices(
    *,
    index_configs: list[IndexConfigItem],
    frames: dict[str, pd.DataFrame],
    inherited_indices: dict[str, dict[str, Any]],
    treasury_refs: dict[str, float],
    cached_index_refs: dict[str, float],
    target_date_str: str,
) -> tuple[list[dict[str, Any]], dict[str, float]]:
    """Build the 3 canonical SpotIndexItem dicts (^VIX, ^TNX, ^IRX) with 10x guard."""
    items: list[dict[str, Any]] = []
    updated_refs: dict[str, float] = dict(cached_index_refs)

    for cfg in index_configs:
        sym = cfg.ticker
        df = frames.get(sym)
        if df is not None and not df.empty:
            val = float(df["Close"].iloc[-1])
            prev_val = float(df["Close"].iloc[-2]) if len(df) >= 2 else None
            obs_str = pd.Timestamp(df.index[-1]).strftime("%Y-%m-%d")

            if cfg.display_change == "bp":
                ref_val: float | None = None
                if cfg.treasury_col and cfg.treasury_col in treasury_refs:
                    ref_val = treasury_refs[cfg.treasury_col]
                elif sym in cached_index_refs:
                    ref_val = cached_index_refs[sym]
                val, prev_val, scaled = apply_10x_yield_guard(val, prev_val, ref_val)
                if scaled:
                    logger.info("Applied /10 yield scale normalization on %s (ref=%.3f)", sym, ref_val)
                val_r = round(val, 2)
                chg_abs = round(val - prev_val, 3) if prev_val is not None else None
                chg_bp = round((val - prev_val) * 100.0, 1) if prev_val is not None else None
                updated_refs[sym] = val_r
                items.append(
                    {
                        "ticker": sym,
                        "name_zh": cfg.name_zh,
                        "asset_type": "index",
                        "value": val_r,
                        "chg_abs": chg_abs,
                        "chg_bp": chg_bp,
                        "chg_pct": None,
                        "level_zone": "neutral",
                        "as_of_date": obs_str,
                        "is_stale": obs_str != target_date_str,
                    }
                )
            else:
                val_r = round(val, 2)
                chg_abs = round(val - prev_val, 2) if prev_val is not None else None
                chg_pct = (
                    round((val / prev_val - 1.0) * 100.0, 2)
                    if (prev_val is not None and prev_val > 0.0)
                    else None
                )
                updated_refs[sym] = val_r
                items.append(
                    {
                        "ticker": sym,
                        "name_zh": cfg.name_zh,
                        "asset_type": "index",
                        "value": val_r,
                        "chg_abs": chg_abs,
                        "chg_bp": None,
                        "chg_pct": chg_pct,
                        "level_zone": classify_vix_zone(val_r),
                        "as_of_date": obs_str,
                        "is_stale": obs_str != target_date_str,
                    }
                )
        elif sym in inherited_indices:
            item = dict(inherited_indices[sym])
            item["is_stale"] = True
            items.append(item)
        else:
            items.append(
                {
                    "ticker": sym,
                    "name_zh": cfg.name_zh,
                    "asset_type": "index",
                    "value": None,
                    "chg_abs": None,
                    "chg_bp": None,
                    "chg_pct": None,
                    "level_zone": "neutral",
                    "as_of_date": target_date_str,
                    "is_stale": True,
                }
            )

    return items, updated_refs


def fetch_macro_data(
    *,
    config: UniverseConfig,
    target_date: date,
    frames: dict[str, pd.DataFrame],
    session: Any,
    fred_api_key: str | None = None,
    cached_macro: dict[str, dict[str, Any]] | None = None,
) -> MacroFetchOutput:
    """Fetch 7 macro series using FRED (if key set) or US Treasury CSV + HYG/IEF proxy (zero-key)."""
    cached_map = cached_macro or {}
    meta_by_id: dict[str, MacroSeriesMeta] = {m.id: m for m in config.macro_series}
    results_by_id: dict[str, dict[str, Any]] = {}
    treasury_refs: dict[str, float] = {}

    has_fred = bool(fred_api_key and fred_api_key.strip())

    # 1. Try FRED when key is provided
    fred_ok_count = 0
    if has_fred:
        key = fred_api_key.strip()  # type: ignore[union-attr]
        for meta in config.macro_series:
            pts = _fetch_fred_series(meta.fred_id, key, target_date, session)
            if pts:
                val, c5, c20, obs_d = _series_changes(pts, is_weekly=(meta.freq == "weekly"))
                if val is not None:
                    results_by_id[meta.id] = {
                        "id": meta.id,
                        "fred_id": meta.fred_id,
                        "name_zh": meta.name_zh,
                        "value": val,
                        "unit": meta.unit,
                        "chg_5d": c5,
                        "chg_20d": c20,
                        "obs_date": obs_d,
                        "source": "fred",
                        "is_proxy": False,
                        "status": "ok",
                    }
                    fred_ok_count += 1
                    if meta.id == "dgs10":
                        treasury_refs["10 Yr"] = val

    # 2. Fetch US Treasury free CSV (always in zero-key mode, or to patch missing first-5 / get 3 Mo ref)
    need_treasury = (not has_fred) or any(
        sid not in results_by_id for sid in ("dgs10", "dgs2", "t10y2y", "dfii10", "t10yie")
    )
    nominal_rows: dict[date, dict[str, float]] = {}
    real_rows: dict[date, dict[str, float]] = {}
    if need_treasury:
        nominal_rows = fetch_treasury_series_with_cross_year(
            url_template=TREASURY_NOMINAL_URL,
            target_date=target_date,
            session=session,
        )
        real_rows = fetch_treasury_series_with_cross_year(
            url_template=TREASURY_REAL_URL,
            target_date=target_date,
            session=session,
        )

    # Extract Treasury reference points for 10x yield scale guard
    pts_10y = _extract_dated_series(nominal_rows, "10 yr")
    pts_3m = _extract_dated_series(nominal_rows, "3 mo")
    pts_2y = _extract_dated_series(nominal_rows, "2 yr")
    pts_real_10y = _extract_dated_series(real_rows, "10 yr")

    if pts_10y:
        treasury_refs.setdefault("10 Yr", pts_10y[-1][1])
    if pts_3m:
        treasury_refs.setdefault("3 Mo", pts_3m[-1][1])

    # Build derived Treasury series (t10y2y, t10yie) on aligned dates
    nom_10_map = dict(pts_10y)
    nom_2_map = dict(pts_2y)
    real_10_map = dict(pts_real_10y)

    pts_t10y2y = [
        (d, nom_10_map[d] - nom_2_map[d])
        for d in sorted(set(nom_10_map.keys()) & set(nom_2_map.keys()))
    ]
    pts_t10yie = [
        (d, nom_10_map[d] - real_10_map[d])
        for d in sorted(set(nom_10_map.keys()) & set(real_10_map.keys()))
    ]

    treasury_series_map: dict[str, list[tuple[date, float]]] = {
        "dgs10": pts_10y,
        "dgs2": pts_2y,
        "t10y2y": pts_t10y2y,
        "dfii10": pts_real_10y,
        "t10yie": pts_t10yie,
    }

    treasury_ok_count = 0
    for sid, pts in treasury_series_map.items():
        if sid in results_by_id:
            continue
        meta = meta_by_id[sid]
        if pts:
            val, c5, c20, obs_d = _series_changes(pts, is_weekly=False)
            if val is not None and obs_d is not None:
                # SIFMA bond-holiday tolerance: up to 5 calendar days lag still counts as ok
                age_days = (target_date - date.fromisoformat(obs_d)).days
                item_status = "ok" if age_days <= 5 else "stale"
                if item_status == "ok":
                    treasury_ok_count += 1
                results_by_id[sid] = {
                    "id": meta.id,
                    "fred_id": meta.fred_id,
                    "name_zh": meta.name_zh,
                    "value": val,
                    "unit": meta.unit,
                    "chg_5d": c5,
                    "chg_20d": c20,
                    "obs_date": obs_d,
                    "source": "us_treasury",
                    "is_proxy": False,
                    "status": item_status,
                }

    # Fallback dgs10 to ^TNX Yahoo proxy if both FRED and Treasury failed
    if "dgs10" not in results_by_id and "^TNX" in frames and not frames["^TNX"].empty:
        tnx_df = frames["^TNX"]
        raw_v = float(tnx_df["Close"].iloc[-1])
        prev_ref = (cached_map.get("dgs10") or {}).get("value")
        val_norm, _, _ = apply_10x_yield_guard(raw_v, None, prev_ref)
        meta = meta_by_id["dgs10"]
        results_by_id["dgs10"] = {
            "id": meta.id,
            "fred_id": meta.fred_id,
            "name_zh": meta.name_zh,
            "value": round(val_norm, 2),
            "unit": meta.unit,
            "chg_5d": None,
            "chg_20d": None,
            "obs_date": pd.Timestamp(tnx_df.index[-1]).strftime("%Y-%m-%d"),
            "source": "yahoo_proxy",
            "is_proxy": True,
            "status": "ok",
        }

    # 3. hy_oas zero-key / fallback proxy (HYG / IEF)
    if "hy_oas" not in results_by_id:
        proxy_item = _build_hyg_ief_proxy(meta=meta_by_id["hy_oas"], frames=frames)
        if proxy_item is not None:
            results_by_id["hy_oas"] = proxy_item

    # 4. nfci zero-key -> unavailable_no_key
    if "nfci" not in results_by_id and not has_fred:
        meta = meta_by_id["nfci"]
        results_by_id["nfci"] = {
            "id": meta.id,
            "fred_id": meta.fred_id,
            "name_zh": meta.name_zh,
            "value": None,
            "unit": meta.unit,
            "chg_5d": None,
            "chg_20d": None,
            "obs_date": None,
            "source": "none",
            "is_proxy": False,
            "status": "unavailable_no_key",
        }

    # 5. Cache fallback for any remaining missing series
    used_cache = False
    for meta in config.macro_series:
        if meta.id in results_by_id:
            continue
        cached_item = cached_map.get(meta.id)
        if cached_item and cached_item.get("value") is not None:
            item = dict(cached_item)
            item["status"] = "stale"
            results_by_id[meta.id] = item
            used_cache = True
        else:
            results_by_id[meta.id] = {
                "id": meta.id,
                "fred_id": meta.fred_id,
                "name_zh": meta.name_zh,
                "value": None,
                "unit": meta.unit,
                "chg_5d": None,
                "chg_20d": None,
                "obs_date": None,
                "source": "none",
                "is_proxy": False,
                "status": "unavailable",
            }

    ordered_series = [results_by_id[m.id] for m in config.macro_series]

    # Determine MacroHealth
    if has_fred and fred_ok_count == 7:
        macro_health = {"status": "ok", "source": "fred"}
    elif not has_fred and treasury_ok_count == 5 and results_by_id["hy_oas"]["status"] == "ok":
        macro_health = {"status": "zero_key_treasury", "source": "us_treasury"}
    elif any(item["status"] == "ok" for item in ordered_series):
        src = "mixed" if (fred_ok_count > 0 or treasury_ok_count > 0) else "yahoo_proxy"
        macro_health = {"status": "partial_proxy", "source": src}
    else:
        macro_health = {"status": "stale", "source": "cache" if used_cache else "us_treasury"}

    # Update last-valid cache for items with valid values
    cache_update: dict[str, Any] = dict(cached_map)
    for item in ordered_series:
        if item["value"] is not None and item["status"] == "ok":
            cache_update[item["id"]] = item

    return MacroFetchOutput(
        macro_series=ordered_series,
        macro_health=macro_health,
        treasury_refs=treasury_refs,
        cache_update=cache_update,
    )
