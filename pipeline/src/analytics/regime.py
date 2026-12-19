"""Deterministic 5-factor Market Regime classifier (v2.0.1 blueprint)."""

from __future__ import annotations

from typing import Any, Literal

from src.models import IndexZone, RegimeLabel

ScoreVal = Literal[-1, 0, 1]


def classify_vix_zone(value: float | None) -> IndexZone:
    """Map VIX spot level to canonical zone."""
    if value is None:
        return "neutral"
    if value < 15.0:
        return "calm"
    if value < 20.0:
        return "normal"
    if value < 30.0:
        return "elevated"
    return "panic"


def _fresh_ret1d(etf_map: dict[str, dict[str, Any]], ticker: str) -> float | None:
    item = etf_map.get(ticker)
    if not item:
        return None
    flags = item.get("flags") or []
    if "stale" in flags or "delisted_or_suspended" in flags:
        return None
    val = item.get("ret", {}).get("1d")
    return float(val) if val is not None else None


def _build_summary_tag(
    *,
    label: RegimeLabel,
    vix_item: dict[str, Any],
    etf_map: dict[str, dict[str, Any]],
) -> str:
    """Deterministic Chinese regime summary tag (no emojis)."""
    sectors = [
        item
        for item in etf_map.values()
        if item.get("category") == "us_sectors"
        and "stale" not in (item.get("flags") or [])
        and item.get("ret", {}).get("1d") is not None
    ]
    sectors.sort(key=lambda x: (-float(x["ret"]["1d"]), x["ticker"]))
    top_sec = sectors[0]["name_zh"] if sectors else ""
    bot_sec = sectors[-1]["name_zh"] if len(sectors) >= 2 else ""

    vix_val = None if vix_item.get("is_stale") else vix_item.get("value")

    if label == "risk_on":
        lead = f"{top_sec}领涨" if top_sec else "风险资产走强"
        return f"风险偏好回升·{lead}·盘面偏多"
    if label == "risk_off":
        lag = f"{bot_sec}承压" if bot_sec else "避险资产占优"
        return f"避险情绪升温·{lag}·防守主导"
    if label == "cautious":
        vix_note = f"VIX高于{int(vix_val)}" if vix_val is not None else "波动率高企"
        return f"高波谨慎震荡·{vix_note}·控制敞口"
    if top_sec and bot_sec and top_sec != bot_sec:
        return f"盘面结构分化·{top_sec}偏强/{bot_sec}偏弱"
    return "盘面结构分化·多空均衡拉锯"


def compute_market_regime(
    *,
    etf_map: dict[str, dict[str, Any]],
    indices: list[dict[str, Any]],
    macro_series: list[dict[str, Any]],
) -> dict[str, Any]:
    """Compute 5-factor MarketRegime strictly matching `models.MarketRegime`."""
    idx_map = {item["ticker"]: item for item in indices}

    spy_r = _fresh_ret1d(etf_map, "SPY")
    qqq_r = _fresh_ret1d(etf_map, "QQQ")
    xlp_r = _fresh_ret1d(etf_map, "XLP")
    iwm_r = _fresh_ret1d(etf_map, "IWM")
    hyg_r = _fresh_ret1d(etf_map, "HYG")
    ief_r = _fresh_ret1d(etf_map, "IEF")

    # 1. SPY ±0.3%
    s_spy: ScoreVal = (
        0 if spy_r is None else (1 if spy_r >= 0.3 else (-1 if spy_r <= -0.3 else 0))
    )

    # 2. (QQQ - XLP) ±0.5%
    if qqq_r is None or xlp_r is None:
        s_qqq_xlp: ScoreVal = 0
    else:
        diff_qx = qqq_r - xlp_r
        s_qqq_xlp = 1 if diff_qx >= 0.5 else (-1 if diff_qx <= -0.5 else 0)

    # 3. IWM ±0.5%
    s_iwm: ScoreVal = (
        0 if iwm_r is None else (1 if iwm_r >= 0.5 else (-1 if iwm_r <= -0.5 else 0))
    )

    # 4. VIX (<18 and daily drop => +1; >=22 or daily spike >=8% => -1; stale/missing => 0)
    vix_item = idx_map["^VIX"]
    vix_val = None if vix_item.get("is_stale") else vix_item.get("value")
    vix_chg = None if vix_item.get("is_stale") else vix_item.get("chg_abs")
    vix_pct = None if vix_item.get("is_stale") else vix_item.get("chg_pct")

    if vix_val is None:
        s_vix: ScoreVal = 0
    elif vix_val >= 22.0 or (vix_pct is not None and vix_pct >= 8.0):
        s_vix = -1
    elif vix_val < 18.0 and (vix_chg is not None and vix_chg < 0.0):
        s_vix = 1
    else:
        s_vix = 0

    # 5. (HYG - IEF) ±0.15%
    if hyg_r is None or ief_r is None:
        s_hyg_ief: ScoreVal = 0
    else:
        diff_hi = hyg_r - ief_r
        s_hyg_ief = 1 if diff_hi >= 0.15 else (-1 if diff_hi <= -0.15 else 0)

    total = s_spy + s_qqq_xlp + s_iwm + s_vix + s_hyg_ief
    if total >= 2:
        label: RegimeLabel = "risk_on"
    elif total <= -2:
        label = "risk_off"
    elif vix_val is not None and vix_val >= 25.0:
        label = "cautious"
    else:
        label = "mixed"

    tnx_val = idx_map["^TNX"].get("value")
    irx_val = idx_map["^IRX"].get("value")
    spread_10y_3m: float | None = (
        round(float(tnx_val) - float(irx_val), 2)
        if (tnx_val is not None and irx_val is not None)
        else None
    )

    return {
        "label": label,
        "summary_tag": _build_summary_tag(label=label, vix_item=vix_item, etf_map=etf_map),
        "score": {
            "spy": s_spy,
            "qqq_vs_xlp": s_qqq_xlp,
            "iwm": s_iwm,
            "vix": s_vix,
            "hyg_vs_ief": s_hyg_ief,
            "total": total,
        },
        "spread_10y_3m_pct": spread_10y_3m,
        "indices": indices,
        "macro_series": macro_series,
    }
