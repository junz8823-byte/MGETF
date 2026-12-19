"""Offline tests for modern Gemini Interactions API compliance, thinking_level separation, 400/429/503 policy, and fallback."""

from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Any

from src.ai_summary import (
    DEFAULT_FALLBACK_MODEL,
    DEFAULT_PRIMARY_MODEL,
    build_interaction_kwargs,
    build_model_slots,
    generate_ai_brief,
)
from src.export_schemas import REPO_ROOT
from src.exporter import load_strict_json
from src.models import AiBrief, DailySnapshot, compute_overall_health


class _MockApiError(Exception):
    def __init__(self, code: int, msg: str = "api error") -> None:
        super().__init__(msg)
        self.code = code


@dataclass
class _MockInteraction:
    output_text: str


class _RecordingInteractions:
    def __init__(self, handler: Any) -> None:
        self.handler = handler
        self.calls: list[dict[str, Any]] = []

    def create(self, **kwargs: Any) -> Any:
        self.calls.append(kwargs)
        return self.handler(kwargs, len(self.calls))


class _MockClient:
    def __init__(self, handler: Any) -> None:
        self.interactions = _RecordingInteractions(handler)


def _sample_inputs() -> tuple[dict[str, Any], list[dict[str, Any]], list[dict[str, Any]]]:
    snap = load_strict_json(REPO_ROOT / "web" / "mock-data" / "latest.json")
    return snap["market_regime"], snap["etfs"], snap["news"]


def _valid_ai_json(news_id: str = "N1") -> str:
    return json.dumps(
        {
            "market_bullets": [
                {"tag": "regime", "text": "美股整体延续风险偏好走强。", "tickers": ["SPY", "FAKE99"], "evidence_news_ids": [news_id, "N999"]},
                {"tag": "sector", "text": "科技板块领跑一级行业。", "tickers": ["XLK"], "evidence_news_ids": [news_id]},
                {"tag": "theme", "text": "半导体放量突破。", "tickers": ["SMH"], "evidence_news_ids": [news_id]},
                {"tag": "risk", "text": "能源与长债承压需控制敞口。", "tickers": ["XLE", "TLT"], "evidence_news_ids": []},
            ],
            "macro_commentary": "10Y 美债小幅上行 5bp，利差保持正陡峭。高收益信用利差收窄支撑权益估值。",
            "news_translations": [
                {"id": news_id, "title_zh": "AI翻译后的中文标题", "summary_zh": "一句话中文摘要。", "confidence": "high"}
            ],
        },
        ensure_ascii=False,
    )


def test_interactions_kwargs_forbid_deprecated_params_and_separate_thinking_levels() -> None:
    primary, fallback = build_model_slots()
    assert primary.model == DEFAULT_PRIMARY_MODEL
    assert primary.thinking_level == "minimal"
    assert fallback.model == DEFAULT_FALLBACK_MODEL
    assert fallback.thinking_level == "low"

    for slot in (primary, fallback):
        kw = build_interaction_kwargs(slot, "test prompt")
        assert kw["store"] is False
        assert kw["model"] == slot.model
        assert kw["generation_config"] == {"thinking_level": slot.thinking_level}
        # Strictly forbid deprecated sampling params & prefilled turns
        for forbidden in ("temperature", "top_p", "top_k", "thinking_budget"):
            assert forbidden not in kw
            assert forbidden not in kw["generation_config"]
        assert isinstance(kw["input"], str)
        assert kw["response_format"]["type"] == "text"
        assert kw["response_format"]["mime_type"] == "application/json"
        assert "properties" in kw["response_format"]["schema"]


def test_http_400_immediate_fallback_and_url_id_grounding() -> None:
    regime, etfs, news = _sample_inputs()
    orig_n1_url = news[0]["url"]

    def _handler(kwargs: dict[str, Any], call_num: int) -> Any:
        if kwargs["model"] == DEFAULT_PRIMARY_MODEL:
            raise _MockApiError(400, "INVALID_ARGUMENT")
        return _MockInteraction(output_text=_valid_ai_json("N1"))

    client = _MockClient(_handler)
    res = generate_ai_brief(
        as_of_date="2026-12-18",
        market_session="regular",
        calendar_flags=["quad_witching"],
        market_regime=regime,
        etfs=etfs,
        news=news,
        api_key="test-key",
        client_factory=lambda _k: client,
        sleep_fn=lambda _s: None,
    )

    # HTTP 400 on primary MUST NOT retry -> exactly 2 calls total (primary 1x + fallback 1x)
    assert len(client.interactions.calls) == 2
    assert client.interactions.calls[0]["model"] == DEFAULT_PRIMARY_MODEL
    assert client.interactions.calls[0]["generation_config"] == {"thinking_level": "minimal"}
    assert client.interactions.calls[1]["model"] == DEFAULT_FALLBACK_MODEL
    assert client.interactions.calls[1]["generation_config"] == {"thinking_level": "low"}

    assert res.ai_health == {"status": "fallback_model", "model": DEFAULT_FALLBACK_MODEL}
    assert res.ai_brief["is_fallback"] is False
    # Hallucinated N999 & FAKE99 stripped; real URL preserved untouched
    b0 = res.ai_brief["market_bullets"][0]
    assert b0["evidence_news_ids"] == ["N1"]
    assert b0["tickers"] == ["SPY"]
    assert res.enriched_news[0]["url"] == orig_n1_url
    assert res.enriched_news[0]["title_zh"] == "AI翻译后的中文标题"
    AiBrief.model_validate(res.ai_brief)


def test_http_429_retries_once_then_falls_back_to_template_error() -> None:
    regime, etfs, news = _sample_inputs()
    sleeps: list[float] = []

    def _always_429(kwargs: dict[str, Any], call_num: int) -> Any:
        raise _MockApiError(429, "RESOURCE_EXHAUSTED")

    client = _MockClient(_always_429)
    res = generate_ai_brief(
        as_of_date="2026-12-18",
        market_session="regular",
        calendar_flags=["quad_witching"],
        market_regime=regime,
        etfs=etfs,
        news=news,
        api_key="test-key",
        client_factory=lambda _k: client,
        sleep_fn=sleeps.append,
    )
    # 2 calls on primary (1 initial + 1 retry) + 2 calls on fallback (1 initial + 1 retry) = 4
    assert len(client.interactions.calls) == 4
    assert len(sleeps) == 2
    assert res.ai_health == {"status": "fallback_template_error", "model": "template"}
    assert res.ai_brief["is_fallback"] is True
    assert len(res.ai_brief["market_bullets"]) == 4
    assert compute_overall_health("ok", "ok", "ok", res.ai_health["status"]) == "degraded"


def test_http_503_retries_once_and_recovers_on_primary() -> None:
    regime, etfs, news = _sample_inputs()
    sleeps: list[float] = []

    def _flaky_503(kwargs: dict[str, Any], call_num: int) -> Any:
        if call_num == 1:
            raise _MockApiError(503, "UNAVAILABLE")
        return _MockInteraction(output_text=_valid_ai_json("N1"))

    client = _MockClient(_flaky_503)
    res = generate_ai_brief(
        as_of_date="2026-12-18",
        market_session="regular",
        calendar_flags=["quad_witching"],
        market_regime=regime,
        etfs=etfs,
        news=news,
        api_key="test-key",
        client_factory=lambda _k: client,
        sleep_fn=sleeps.append,
    )
    assert len(client.interactions.calls) == 2
    assert len(sleeps) == 1
    assert res.ai_health == {"status": "ok", "model": DEFAULT_PRIMARY_MODEL}
    assert res.ai_brief["is_fallback"] is False


def test_zero_key_deterministic_template_and_zero_key_ok() -> None:
    regime, etfs, news = _sample_inputs()
    res = generate_ai_brief(
        as_of_date="2026-12-18",
        market_session="regular",
        calendar_flags=["quad_witching"],
        market_regime=regime,
        etfs=etfs,
        news=news,
        api_key="",
    )
    assert res.ai_health == {"status": "fallback_template_no_key", "model": "template"}
    assert res.ai_brief["is_fallback"] is True
    assert len(res.ai_brief["market_bullets"]) == 4
    assert len(res.ai_brief["macro_commentary"]) > 20
    AiBrief.model_validate(res.ai_brief)
    assert (
        compute_overall_health("ok", "zero_key_treasury", "zero_key_rss", res.ai_health["status"])
        == "zero_key_ok"
    )

    # Verify full snapshot validation with template output
    snap = load_strict_json(REPO_ROOT / "web" / "mock-data" / "latest.json")
    snap["ai_brief"] = res.ai_brief
    snap["meta"]["data_health"]["ai"] = res.ai_health
    snap["meta"]["data_health"]["overall"] = "zero_key_ok"
    DailySnapshot.model_validate(snap)
