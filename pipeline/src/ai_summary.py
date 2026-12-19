"""Daily AI market briefing generator using modern `google-genai` Interactions API.

Strictly complies with v2.0.1 blueprint & `gemini-api-dev` skill:
- Uses `client.interactions.create(...)` with top-level `response_format` JSON Schema
- NEVER passes deprecated `temperature`, `top_p`, `top_k`, `thinking_budget`, or prefilled turns
- Primary model default `gemini-3.5-flash-lite` with independent `thinking_level="minimal"`
- Fallback model default `gemini-3.8-flash` with independent `thinking_level="low"`
- Immediate fallback on HTTP 400 (zero retry); max 1 retry on HTTP 429 / 503
- AI returns only short news IDs (`N1..N20`); Python grounds & preserves authoritative URLs
- Deterministic 4-bullet + 2-sentence macro template fallback when no key or API fails
"""

from __future__ import annotations

import json
import logging
import os
import re
import time
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

from src.analytics.metrics import select_focus_top8, select_home_top6
from src.models import AiBrief, AiHealth, NewsConfidence

logger = logging.getLogger(__name__)

DEFAULT_PRIMARY_MODEL = "gemini-3.5-flash-lite"
DEFAULT_FALLBACK_MODEL = "gemini-3.8-flash"
STANDARD_DISCLAIMER = "基于公开收盘数据自动生成，仅供参考，不构成投资建议。"

SYSTEM_INSTRUCTION = (
    "你是一名专业的跨资产美股 ETF 买方研究分析师。请严格依据给定的当日收盘量化数据、"
    "宏观利率与信用指标以及带短编号（N1..N20）的新闻标题，用简明、客观、克制的专业简体中文"
    "输出结构化每日简报。\n"
    "铁律：\n"
    "1. 绝不使用任何 Emoji 表情符号。\n"
    "2. 严禁编造任何数据或新闻编号；evidence_news_ids 必须仅从输入新闻的 N1..N20 中选取。\n"
    "3. 严禁输出任何网址 URL。\n"
    "4. market_bullets 固定输出 4 条核心要点（覆盖市场状态、板块/主题轮动、量价异动与风险提示）。\n"
    "5. macro_commentary 固定输出 2 句精炼宏观利率与信用点评。\n"
    "6. 对输入新闻逐条给出简明中文标题（title_zh）与一句话中文摘要（summary_zh）。"
)

# Remove common emoji unicode ranges defensively
_EMOJI_RE = re.compile(
    "["
    "\U0001F300-\U0001FAFF"
    "\U00002600-\U000027BF"
    "\U0001F1E0-\U0001F1FF"
    "]+",
    flags=re.UNICODE,
)


class _AiBulletSchema(BaseModel):
    model_config = ConfigDict(extra="forbid")

    tag: Literal["regime", "sector", "theme", "macro", "anomaly", "risk"]
    text: str = Field(min_length=1, description="Concise Chinese briefing bullet without emojis.")
    tickers: list[str] = Field(description="Relevant ETF ticker symbols from the universe.")
    evidence_news_ids: list[str] = Field(
        description="Short news IDs from input (e.g. N1, N3) supporting this bullet."
    )


class _NewsTranslationSchema(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(description="Exact short ID from input (e.g. N1).")
    title_zh: str = Field(min_length=1, description="Concise Chinese headline.")
    summary_zh: str = Field(min_length=1, description="One-sentence Chinese summary.")
    confidence: NewsConfidence = Field(description="Evidence relevance: high, medium, or none.")


class _AiStructuredOutput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    market_bullets: list[_AiBulletSchema] = Field(min_length=4, max_length=4)
    macro_commentary: str = Field(min_length=1)
    news_translations: list[_NewsTranslationSchema] = Field(default_factory=list)


@dataclass(frozen=True)
class ModelSlotConfig:
    model: str
    thinking_level: Literal["minimal", "low", "medium", "high"]
    role: Literal["primary", "fallback"]


@dataclass
class AiSummaryResult:
    ai_brief: dict[str, Any]
    ai_health: dict[str, Any]
    enriched_news: list[dict[str, Any]]


def _strip_emojis(text: str) -> str:
    return _EMOJI_RE.sub("", text).strip()


def _resolve_thinking_level(model_name: str, default_level: Literal["minimal", "low"]) -> Literal["minimal", "low"]:
    """Gemini 4 models reject 'minimal'; upgrade to 'low' if user overrides env var to gemini-4-*."""
    if default_level == "minimal" and model_name.startswith("gemini-4"):
        return "low"
    return default_level


def build_model_slots(
    primary_model: str | None = None,
    fallback_model: str | None = None,
) -> tuple[ModelSlotConfig, ModelSlotConfig]:
    """Construct independent primary (`minimal`) and fallback (`low`) model configs."""
    p_name = (primary_model or os.environ.get("GEMINI_PRIMARY_MODEL") or DEFAULT_PRIMARY_MODEL).strip()
    f_name = (fallback_model or os.environ.get("GEMINI_FALLBACK_MODEL") or DEFAULT_FALLBACK_MODEL).strip()
    primary = ModelSlotConfig(
        model=p_name,
        thinking_level=_resolve_thinking_level(p_name, "minimal"),
        role="primary",
    )
    fallback = ModelSlotConfig(
        model=f_name,
        thinking_level=_resolve_thinking_level(f_name, "low"),
        role="fallback",
    )
    return primary, fallback


def build_interaction_kwargs(slot: ModelSlotConfig, prompt: str) -> dict[str, Any]:
    """Build exact `client.interactions.create(...)` kwargs with NO deprecated sampling params."""
    return {
        "model": slot.model,
        "input": prompt,
        "system_instruction": SYSTEM_INSTRUCTION,
        "store": False,
        "generation_config": {
            "thinking_level": slot.thinking_level,
        },
        "response_format": {
            "type": "text",
            "mime_type": "application/json",
            "schema": _AiStructuredOutput.model_json_schema(),
        },
    }


def _extract_http_status(exc: Exception) -> int | None:
    for attr in ("code", "status_code"):
        val = getattr(exc, attr, None)
        if isinstance(val, int):
            return val
    resp = getattr(exc, "response", None)
    if resp is not None:
        sc = getattr(resp, "status_code", None)
        if isinstance(sc, int):
            return sc
    return None


def _extract_output_text(interaction: Any) -> str:
    text = getattr(interaction, "output_text", None)
    if isinstance(text, str) and text.strip():
        return text.strip()
    steps = getattr(interaction, "steps", None) or []
    parts: list[str] = []
    for step in reversed(steps):
        if getattr(step, "type", None) != "model_output":
            continue
        for item in getattr(step, "content", None) or []:
            if getattr(item, "type", None) == "text" and getattr(item, "text", None):
                parts.append(str(item.text))
        if parts:
            break
    return "".join(parts).strip()


def _build_prompt(
    *,
    as_of_date: str,
    market_session: str,
    calendar_flags: list[str],
    market_regime: dict[str, Any],
    etfs: list[dict[str, Any]],
    news: list[dict[str, Any]],
) -> str:
    focus = select_focus_top8(etfs)
    top_anoms = select_home_top6(etfs)
    sectors = [e for e in etfs if e["category"] == "us_sectors" and e["ret"]["1d"] is not None]
    sectors.sort(key=lambda e: (-float(e["ret"]["1d"]), e["ticker"]))

    payload = {
        "as_of_date": as_of_date,
        "market_session": market_session,
        "calendar_flags": calendar_flags,
        "market_regime": {
            "label": market_regime["label"],
            "score": market_regime["score"],
            "spread_10y_3m_pct": market_regime["spread_10y_3m_pct"],
            "indices": [
                {
                    "ticker": i["ticker"],
                    "value": i["value"],
                    "chg_abs": i["chg_abs"],
                    "chg_bp": i["chg_bp"],
                    "chg_pct": i["chg_pct"],
                }
                for i in market_regime["indices"]
            ],
            "macro_series": [
                {
                    "id": m["id"],
                    "name_zh": m["name_zh"],
                    "value": m["value"],
                    "unit": m["unit"],
                    "chg_5d": m["chg_5d"],
                    "status": m["status"],
                }
                for m in market_regime["macro_series"]
            ],
        },
        "sectors_rank": [
            {"ticker": s["ticker"], "name_zh": s["name_zh"], "ret_1d": s["ret"]["1d"]}
            for s in (sectors[:3] + sectors[-3:])
        ],
        "top_anomalies": [
            {
                "ticker": a["ticker"],
                "name_zh": a["name_zh"],
                "ret_1d": a["ret"]["1d"],
                "rvol": a["volume_flow"]["rvol"],
                "anomaly_level": a["volume_flow"]["anomaly_level"],
                "volume_action": a["volume_flow"]["volume_action"],
            }
            for a in top_anoms
        ],
        "focus_etfs": [
            {
                "ticker": f["ticker"],
                "name_zh": f["name_zh"],
                "ret_1d": f["ret"]["1d"],
                "ret_5d": f["ret"]["5d"],
                "dd_52w": f["valuation"]["dd_52w"],
                "rsi_14": f["valuation"]["rsi_14"],
            }
            for f in focus
        ],
        "news": [
            {
                "id": n["id"],
                "tickers": n["tickers"],
                "source": n["source"],
                "title_en": n["title_en"],
            }
            for n in news[:20]
        ],
    }
    return (
        "请根据以下美股收盘结构化数据生成 JSON 简报（4条 market_bullets、2句 macro_commentary，"
        "以及对输入新闻的中文翻译）：\n"
        + json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    )


def _fmt_pct(v: float | None) -> str:
    if v is None:
        return "N/A"
    return f"{v:+.2f}%"


def _match_news_ids_for_tickers(news: list[dict[str, Any]], tickers: list[str], limit: int = 2) -> list[str]:
    tset = set(tickers)
    hits = [n["id"] for n in news if tset & set(n.get("tickers") or [])]
    if not hits and news:
        return [news[0]["id"]]
    return hits[:limit]


def build_deterministic_template(
    *,
    as_of_date: str,
    market_session: str,
    calendar_flags: list[str],
    market_regime: dict[str, Any],
    etfs: list[dict[str, Any]],
    news: list[dict[str, Any]],
) -> dict[str, Any]:
    """Generate 4 deterministic Chinese bullets + 2-sentence macro commentary (zero AI required)."""
    etf_map = {e["ticker"]: e for e in etfs}
    idx_map = {i["ticker"]: i for i in market_regime["indices"]}
    macro_map = {m["id"]: m for m in market_regime["macro_series"]}

    spy = etf_map.get("SPY")
    qqq = etf_map.get("QQQ")
    iwm = etf_map.get("IWM")
    vix = idx_map.get("^VIX")

    label_zh = {
        "risk_on": "偏风险偏好（Risk-On）",
        "risk_off": "偏避险防守（Risk-Off）",
        "cautious": "高波谨慎（Cautious）",
        "mixed": "结构分化（Mixed）",
    }.get(market_regime["label"], "结构分化")

    session_prefix = ""
    if "quad_witching" in calendar_flags:
        session_prefix = "四巫日期权交割日，"
    elif market_session == "early_close":
        session_prefix = "美股半日市交易时段，"

    vix_desc = (
        f"VIX 报 {vix['value']:.2f}" if (vix and vix.get("value") is not None) else "VIX 数据暂缺"
    )
    b1_text = (
        f"{session_prefix}{as_of_date} 收盘市场状态判定为{label_zh}（总分 {market_regime['score']['total']:+d}）："
        f"标普 SPY {_fmt_pct(spy['ret']['1d'] if spy else None)}、"
        f"纳指 QQQ {_fmt_pct(qqq['ret']['1d'] if qqq else None)}、"
        f"小盘 IWM {_fmt_pct(iwm['ret']['1d'] if iwm else None)}，{vix_desc}。"
    )
    b1_tickers = [t for t in ("SPY", "QQQ", "IWM") if t in etf_map]

    # Bullet 2: Sectors leader / laggard
    sectors = [
        e
        for e in etfs
        if e["category"] == "us_sectors"
        and "stale" not in e["flags"]
        and e["ret"]["1d"] is not None
    ]
    sectors.sort(key=lambda e: (-float(e["ret"]["1d"]), e["ticker"]))
    if len(sectors) >= 2:
        lead_s = sectors[:2]
        lag_s = sectors[-2:]
        b2_text = (
            f"11 大一级行业分化显著：{lead_s[0]['name_zh']} {lead_s[0]['ticker']}（{_fmt_pct(lead_s[0]['ret']['1d'])}）"
            f"与 {lead_s[1]['name_zh']} {lead_s[1]['ticker']}（{_fmt_pct(lead_s[1]['ret']['1d'])}）领涨，"
            f"{lag_s[-1]['name_zh']} {lag_s[-1]['ticker']}（{_fmt_pct(lag_s[-1]['ret']['1d'])}）"
            f"与 {lag_s[-2]['name_zh']} {lag_s[-2]['ticker']}（{_fmt_pct(lag_s[-2]['ret']['1d'])}）相对落后。"
        )
        b2_tickers = [s["ticker"] for s in (lead_s + lag_s)]
    else:
        b2_text = "一级行业板块整体窄幅波动，盘面维持轮动格局。"
        b2_tickers = ["SPY"]

    # Bullet 3: Volume/Price anomalies or top gainers
    top_anoms = select_home_top6(etfs)
    if top_anoms:
        a_parts = [
            f"{a['name_zh']} {a['ticker']}（{_fmt_pct(a['ret']['1d'])}，RVOL {a['volume_flow']['rvol']:.2f}x）"
            if a["volume_flow"]["rvol"] is not None
            else f"{a['name_zh']} {a['ticker']}（{_fmt_pct(a['ret']['1d'])}）"
            for a in top_anoms[:3]
        ]
        b3_text = f"量价异动雷达共触发显著信号，焦点集中于 {'、'.join(a_parts)}。"
        b3_tickers = [a["ticker"] for a in top_anoms[:3]]
        b3_tag: Literal["anomaly", "theme"] = "anomaly"
    else:
        fresh_core = [
            e
            for e in etfs
            if e["pool"] == "core" and "stale" not in e["flags"] and e["ret"]["1d"] is not None
        ]
        fresh_core.sort(key=lambda e: (-float(e["ret"]["1d"]), e["ticker"]))
        g3 = fresh_core[:3]
        g_parts = [f"{g['name_zh']} {g['ticker']}（{_fmt_pct(g['ret']['1d'])}）" for g in g3]
        b3_text = (
            f"当日全池未出现极端放量异动，领涨标的为 {'、'.join(g_parts)}。"
            if g_parts
            else "当日全池量价运行平稳，未触发显著放量异动信号。"
        )
        b3_tickers = [g["ticker"] for g in g3] or ["SPY"]
        b3_tag = "theme"

    # Bullet 4: Risk / worst decliners or oversold drawdown watch
    decliners = [
        e
        for e in etfs
        if e["pool"] == "core"
        and "stale" not in e["flags"]
        and e["ret"]["1d"] is not None
    ]
    decliners.sort(key=lambda e: (float(e["ret"]["1d"]), e["ticker"]))
    d3 = decliners[:3]
    if d3 and d3[0]["ret"]["1d"] < 0.0:
        d_parts = [f"{d['name_zh']} {d['ticker']}（{_fmt_pct(d['ret']['1d'])}）" for d in d3]
        b4_text = f"回撤与风险关注：{'、'.join(d_parts)} 当日跌幅靠前，需留意短线仓位波动与趋势承压。"
        b4_tickers = [d["ticker"] for d in d3]
    else:
        b4_text = "全池主要核心 ETF 普遍收平或收涨，短线回撤压力有限，仍需跟踪利率与波动率变化。"
        b4_tickers = ["TLT", "GLD"]

    # 2-sentence macro commentary
    tnx = idx_map.get("^TNX")
    irx = idx_map.get("^IRX")
    spread = market_regime.get("spread_10y_3m_pct")
    dgs10 = macro_map.get("dgs10")
    dgs2 = macro_map.get("dgs2")
    dfii10 = macro_map.get("dfii10")
    hy = macro_map.get("hy_oas")

    s1_bits: list[str] = []
    if tnx and tnx.get("value") is not None:
        bp_str = f"（日变 {tnx['chg_bp']:+.1f}bp）" if tnx.get("chg_bp") is not None else ""
        s1_bits.append(f"10Y 美债即期收益率报 {tnx['value']:.2f}%{bp_str}")
    if irx and irx.get("value") is not None:
        s1_bits.append(f"3M 收益率报 {irx['value']:.2f}%")
    if spread is not None:
        s1_bits.append(f"10Y-3M 利差为 {spread:+.2f}%")
    sent1 = ("利率端，" + "，".join(s1_bits) + "。") if s1_bits else "利率端数据暂处于同步更新窗口，整体曲线运行平稳。"

    s2_bits: list[str] = []
    if dgs10 and dgs10.get("value") is not None and dgs2 and dgs2.get("value") is not None:
        s2_bits.append(f"曲线锚 10Y/2Y 分别位于 {dgs10['value']:.2f}% / {dgs2['value']:.2f}%")
    if dfii10 and dfii10.get("value") is not None:
        s2_bits.append(f"10Y TIPS 实际利率为 {dfii10['value']:.2f}%")
    if hy and hy.get("value") is not None:
        if hy.get("is_proxy"):
            s2_bits.append(f"信用代理 HYG/IEF 比值报 {hy['value']:.4f}")
        else:
            s2_bits.append(f"高收益信用利差 HY OAS 报 {hy['value']:.2f}%")
    sent2 = (
        ("宏观估值锚方面，" + "，".join(s2_bits) + "。")
        if s2_bits
        else "实际利率与信用利差整体维持常态区间，跨资产定价环境保持中性。"
    )

    bullets = [
        {
            "tag": "regime",
            "text": _strip_emojis(b1_text),
            "tickers": b1_tickers,
            "evidence_news_ids": _match_news_ids_for_tickers(news, b1_tickers),
        },
        {
            "tag": "sector",
            "text": _strip_emojis(b2_text),
            "tickers": b2_tickers,
            "evidence_news_ids": _match_news_ids_for_tickers(news, b2_tickers),
        },
        {
            "tag": b3_tag,
            "text": _strip_emojis(b3_text),
            "tickers": b3_tickers,
            "evidence_news_ids": _match_news_ids_for_tickers(news, b3_tickers),
        },
        {
            "tag": "risk",
            "text": _strip_emojis(b4_text),
            "tickers": b4_tickers,
            "evidence_news_ids": _match_news_ids_for_tickers(news, b4_tickers),
        },
    ]

    brief = {
        "is_fallback": True,
        "market_bullets": bullets,
        "macro_commentary": _strip_emojis(f"{sent1}{sent2}"),
        "disclaimer": STANDARD_DISCLAIMER,
    }
    AiBrief.model_validate(brief)
    return brief


def _invoke_slot_with_retry(
    *,
    client: Any,
    slot: ModelSlotConfig,
    prompt: str,
    sleep_fn: Callable[[float], None],
) -> _AiStructuredOutput:
    """Call `client.interactions.create(...)` for one model slot with exact 400 / 429 / 503 policy."""
    kwargs = build_interaction_kwargs(slot, prompt)
    last_exc: Exception | None = None

    for attempt in range(2):
        try:
            interaction = client.interactions.create(**kwargs)
            raw_text = _extract_output_text(interaction)
            if not raw_text:
                raise ValueError(f"Empty output_text from model {slot.model}")
            return _AiStructuredOutput.model_validate_json(raw_text)
        except Exception as exc:
            last_exc = exc
            status_code = _extract_http_status(exc)
            # 400 => immediate degrade, NO retry
            if status_code == 400:
                logger.warning("Gemini %s returned HTTP 400; immediate fallback without retry", slot.model)
                raise
            # Only 429 / 503 retry once
            if status_code in (429, 503) and attempt == 0:
                logger.warning("Gemini %s returned HTTP %s; retrying once...", slot.model, status_code)
                sleep_fn(2.0)
                continue
            logger.warning("Gemini %s failed (status=%s): %s", slot.model, status_code, exc)
            raise

    assert last_exc is not None
    raise last_exc


def generate_ai_brief(
    *,
    as_of_date: str,
    market_session: str,
    calendar_flags: list[str],
    market_regime: dict[str, Any],
    etfs: list[dict[str, Any]],
    news: list[dict[str, Any]],
    api_key: str | None = None,
    skip_ai: bool = False,
    primary_model: str | None = None,
    fallback_model: str | None = None,
    client_factory: Callable[[str], Any] | None = None,
    sleep_fn: Callable[[float], None] = time.sleep,
) -> AiSummaryResult:
    """Generate AI daily briefing via Gemini Interactions API or deterministic template fallback."""
    enriched_news = [dict(n) for n in news]
    key = (api_key if api_key is not None else os.environ.get("GEMINI_API_KEY") or "").strip()

    if skip_ai or not key:
        template_brief = build_deterministic_template(
            as_of_date=as_of_date,
            market_session=market_session,
            calendar_flags=calendar_flags,
            market_regime=market_regime,
            etfs=etfs,
            news=enriched_news,
        )
        health = AiHealth(status="fallback_template_no_key", model="template").model_dump(mode="json")
        return AiSummaryResult(ai_brief=template_brief, ai_health=health, enriched_news=enriched_news)

    primary_slot, fallback_slot = build_model_slots(primary_model, fallback_model)
    prompt = _build_prompt(
        as_of_date=as_of_date,
        market_session=market_session,
        calendar_flags=calendar_flags,
        market_regime=market_regime,
        etfs=etfs,
        news=enriched_news,
    )

    if client_factory is None:
        from google import genai

        client = genai.Client(api_key=key)
    else:
        client = client_factory(key)

    parsed: _AiStructuredOutput | None = None
    used_slot: ModelSlotConfig | None = None

    for slot in (primary_slot, fallback_slot):
        try:
            parsed = _invoke_slot_with_retry(
                client=client,
                slot=slot,
                prompt=prompt,
                sleep_fn=sleep_fn,
            )
            used_slot = slot
            break
        except Exception as exc:
            logger.warning("Model slot %s (%s) exhausted: %s", slot.role, slot.model, exc)
            continue

    if parsed is None or used_slot is None:
        template_brief = build_deterministic_template(
            as_of_date=as_of_date,
            market_session=market_session,
            calendar_flags=calendar_flags,
            market_regime=market_regime,
            etfs=etfs,
            news=enriched_news,
        )
        health = AiHealth(status="fallback_template_error", model="template").model_dump(mode="json")
        return AiSummaryResult(ai_brief=template_brief, ai_health=health, enriched_news=enriched_news)

    # Ground AI output strictly against Python-owned news IDs & ETF tickers (never trust AI URLs)
    valid_news_ids = {n["id"] for n in enriched_news}
    valid_tickers = {e["ticker"] for e in etfs}

    bullets: list[dict[str, Any]] = []
    for b in parsed.market_bullets[:6]:
        clean_text = _strip_emojis(b.text)
        if not clean_text:
            continue
        bullets.append(
            {
                "tag": b.tag,
                "text": clean_text,
                "tickers": [t for t in b.tickers if t in valid_tickers][:6],
                "evidence_news_ids": [nid for nid in b.evidence_news_ids if nid in valid_news_ids][:4],
            }
        )

    if not bullets:
        template_brief = build_deterministic_template(
            as_of_date=as_of_date,
            market_session=market_session,
            calendar_flags=calendar_flags,
            market_regime=market_regime,
            etfs=etfs,
            news=enriched_news,
        )
        health = AiHealth(status="fallback_template_error", model="template").model_dump(mode="json")
        return AiSummaryResult(ai_brief=template_brief, ai_health=health, enriched_news=enriched_news)

    # Merge Chinese headline & summary translations back into Python-owned news items (URLs immutable)
    trans_by_id = {tr.id: tr for tr in parsed.news_translations}
    for n in enriched_news:
        tr = trans_by_id.get(n["id"])
        if tr is not None:
            t_zh = _strip_emojis(tr.title_zh)
            s_zh = _strip_emojis(tr.summary_zh)
            if t_zh:
                n["title_zh"] = t_zh
            if s_zh:
                n["summary_zh"] = s_zh
            n["confidence"] = tr.confidence

    ai_brief = {
        "is_fallback": False,
        "market_bullets": bullets,
        "macro_commentary": _strip_emojis(parsed.macro_commentary) or "宏观利率与信用利差整体维持常态运行。",
        "disclaimer": STANDARD_DISCLAIMER,
    }
    AiBrief.model_validate(ai_brief)

    ai_status = "ok" if used_slot.role == "primary" else "fallback_model"
    ai_health = AiHealth(status=ai_status, model=used_slot.model).model_dump(mode="json")
    return AiSummaryResult(ai_brief=ai_brief, ai_health=ai_health, enriched_news=enriched_news)
