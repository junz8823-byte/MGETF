"""Pydantic v2 single-source-of-truth data contracts for MGETF (v2.0.1).

Defines:
- UniverseConfig: validates `config/etfs.json`
- Manifest: exported as `config/schemas/manifest.schema.json`
- DailySnapshot: exported as `config/schemas/latest.schema.json`
- HistoryGroup: exported as `config/schemas/history.schema.json`
"""

from __future__ import annotations

import math
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

DateStr = Annotated[str, Field(pattern=r"^\d{4}-\d{2}-\d{2}$")]
IsoDateTimeStr = Annotated[
    str,
    Field(pattern=r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$"),
]
SemVerStr = Annotated[str, Field(pattern=r"^\d+\.\d+\.\d+$")]
BuildHashStr = Annotated[str, Field(min_length=6, max_length=64, pattern=r"^[a-f0-9]+$")]

PoolType = Literal["core", "watchlist_extra", "index"]
EtfPoolType = Literal["core", "watchlist_extra"]
CategoryId = Literal[
    "us_broad",
    "us_sectors",
    "factors_dividend",
    "fixed_income",
    "commodities_fx",
    "global_intl",
    "us_subsectors",
    "themes_crypto",
]
RrgGroupId = Literal[
    "sectors",
    "style_breadth",
    "macro_assets",
    "global_intl",
    "us_subsectors",
    "themes_crypto",
]
HistoryGroupId = Literal[
    "us_broad",
    "us_sectors",
    "factors_dividend",
    "fixed_income",
    "commodities_fx",
    "global_intl",
    "us_subsectors",
    "themes_crypto",
    "watchlist_extra",
]
StaticFlagType = Literal[
    "benchmark",
    "high_dividend",
    "covered_call_income",
    "ultra_low_vol_cash",
    "credit_risk_anchor",
    "low_vol_credit",
    "commodity_futures",
    "fx_low_vol",
    "crypto_spot",
    "crypto_equity",
]
DynamicFlagType = Literal[
    "short_history",
    "stale",
    "delisted_or_suspended",
]
FlagType = Literal[
    "benchmark",
    "high_dividend",
    "covered_call_income",
    "ultra_low_vol_cash",
    "credit_risk_anchor",
    "low_vol_credit",
    "commodity_futures",
    "fx_low_vol",
    "crypto_spot",
    "crypto_equity",
    "short_history",
    "stale",
    "delisted_or_suspended",
]
MarketSession = Literal["regular", "early_close"]
CalendarFlag = Literal["early_close", "quad_witching"]
OverallHealth = Literal["healthy", "zero_key_ok", "degraded"]
RegimeLabel = Literal["risk_on", "risk_off", "cautious", "mixed"]
TrendState = Literal["bull", "bear", "neutral", "insufficient"]
RsiZone = Literal["overbought", "oversold", "normal"]
AnomalyLevel = Literal["strong_anomaly", "extreme_move", "heavy_turnover", "none"]
VolumeAction = Literal["breakout_buy", "fade_high", "heavy_sell", "dip_absorb", "neutral"]
RrgQuadrant = Literal["leading", "weakening", "lagging", "improving"]
IndexTicker = Literal["^VIX", "^TNX", "^IRX"]
IndexZone = Literal["calm", "normal", "elevated", "panic", "neutral"]
MacroSeriesId = Literal["dgs10", "dgs2", "t10y2y", "dfii10", "t10yie", "hy_oas", "nfci"]
MacroSource = Literal["fred", "us_treasury", "etf_proxy", "yahoo_proxy", "none"]
MacroItemStatus = Literal["ok", "stale", "unavailable_no_key", "unavailable"]
NewsConfidence = Literal["high", "medium", "none"]
NewsProvider = Literal["finnhub", "yahoo_news", "cnbc_rss", "google_news_rss"]

ALL_HISTORY_GROUPS: tuple[HistoryGroupId, ...] = (
    "us_broad",
    "us_sectors",
    "factors_dividend",
    "fixed_income",
    "commodities_fx",
    "global_intl",
    "us_subsectors",
    "themes_crypto",
    "watchlist_extra",
)
ALL_MACRO_IDS: tuple[MacroSeriesId, ...] = (
    "dgs10",
    "dgs2",
    "t10y2y",
    "dfii10",
    "t10yie",
    "hy_oas",
    "nfci",
)
ALL_INDEX_TICKERS: tuple[IndexTicker, ...] = ("^VIX", "^TNX", "^IRX")


class StrictModel(BaseModel):
    """Base model forbidding extra fields and non-finite floats (NaN/Inf)."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


# ---------------------------------------------------------------------------
# 1. Config SSOT models (`config/etfs.json`)
# ---------------------------------------------------------------------------


class CategoryMeta(StrictModel):
    id: CategoryId
    layer: str = Field(pattern=r"^L[1-8]$")
    name_zh: str = Field(min_length=1)
    short_zh: str = Field(min_length=1)


class RrgGroupMeta(StrictModel):
    id: RrgGroupId
    name_zh: str = Field(min_length=1)
    short_zh: str = Field(min_length=1)
    is_default: bool = False


class MacroSeriesMeta(StrictModel):
    id: MacroSeriesId
    fred_id: str = Field(min_length=1)
    name_zh: str = Field(min_length=1)
    unit: str = Field(min_length=1)
    freq: Literal["daily", "weekly"]
    zero_key_mode: str = Field(min_length=1)
    description_zh: str = Field(min_length=1)


class IndexConfigItem(StrictModel):
    ticker: IndexTicker
    name_zh: str = Field(min_length=1)
    asset_type: Literal["index"] = "index"
    pool: Literal["index"] = "index"
    unit: str = Field(min_length=1)
    display_change: Literal["abs", "bp"]
    treasury_col: str | None = None


class EtfConfigItem(StrictModel):
    ticker: str = Field(min_length=1, max_length=16, pattern=r"^[A-Z0-9.\-]+$")
    name_zh: str = Field(min_length=1)
    asset_type: Literal["etf"] = "etf"
    pool: EtfPoolType
    category: CategoryId
    rrg_group: RrgGroupId | None = None
    history_group: HistoryGroupId
    flags: list[StaticFlagType] = Field(default_factory=list)
    top_holdings: list[str] = Field(default_factory=list, max_length=5)
    news_keywords: list[str] = Field(min_length=2, max_length=5)

    @model_validator(mode="after")
    def validate_pool_invariants(self) -> EtfConfigItem:
        if self.pool == "core":
            if self.history_group != self.category:
                raise ValueError(
                    f"Core ETF {self.ticker}: history_group ({self.history_group}) must equal category ({self.category})"
                )
        else:
            if self.history_group != "watchlist_extra":
                raise ValueError(
                    f"Extra ETF {self.ticker}: history_group must be 'watchlist_extra'"
                )
            if self.rrg_group is not None:
                raise ValueError(f"Extra ETF {self.ticker}: rrg_group must be null")
        if len(set(self.flags)) != len(self.flags):
            raise ValueError(f"ETF {self.ticker}: duplicate flags found")
        return self


class UniverseConfig(StrictModel):
    version: SemVerStr
    benchmark: Literal["SPY"] = "SPY"
    default_watchlist: list[str] = Field(min_length=1, max_length=40)
    static_flags: list[StaticFlagType] = Field(min_length=10, max_length=10)
    categories: list[CategoryMeta] = Field(min_length=8, max_length=8)
    rrg_groups: list[RrgGroupMeta] = Field(min_length=6, max_length=6)
    history_groups: list[HistoryGroupId] = Field(min_length=9, max_length=9)
    macro_series: list[MacroSeriesMeta] = Field(min_length=7, max_length=7)
    indices: list[IndexConfigItem] = Field(min_length=3, max_length=3)
    etfs: list[EtfConfigItem] = Field(min_length=120, max_length=120)
    watchlist_extra: list[EtfConfigItem] = Field(min_length=8, max_length=8)

    @model_validator(mode="after")
    def validate_universe_counts_and_uniqueness(self) -> UniverseConfig:
        core_tickers = [e.ticker for e in self.etfs]
        extra_tickers = [e.ticker for e in self.watchlist_extra]
        idx_tickers = [i.ticker for i in self.indices]
        all_tickers = core_tickers + extra_tickers + idx_tickers
        if len(set(all_tickers)) != len(all_tickers):
            raise ValueError("Duplicate tickers detected across core / watchlist_extra / indices")
        if any(e.pool != "core" for e in self.etfs):
            raise ValueError("All entries in 'etfs' must have pool='core'")
        if any(e.pool != "watchlist_extra" for e in self.watchlist_extra):
            raise ValueError("All entries in 'watchlist_extra' must have pool='watchlist_extra'")
        valid_etf_tickers = set(core_tickers + extra_tickers)
        missing_wl = [t for t in self.default_watchlist if t not in valid_etf_tickers]
        if missing_wl:
            raise ValueError(f"default_watchlist contains unknown ETF tickers: {missing_wl}")
        rrg_covered = sum(1 for e in self.etfs if e.rrg_group is not None)
        if rrg_covered != 98:
            raise ValueError(f"Expected exactly 98 RRG-covered core ETFs, got {rrg_covered}")
        return self


# ---------------------------------------------------------------------------
# 2. Manifest contract (`config/schemas/manifest.schema.json`)
# ---------------------------------------------------------------------------


class Manifest(StrictModel):
    schema_version: SemVerStr = Field(description="SemVer contract version (e.g. 2.0.1)")
    build_hash: BuildHashStr = Field(description="Content fingerprint for cache busting")
    latest_date: DateStr = Field(description="Latest available US trade date (YYYY-MM-DD)")
    generated_at: IsoDateTimeStr = Field(description="UTC generation timestamp (ISO 8601)")
    available_dates: list[DateStr] = Field(
        min_length=1,
        max_length=60,
        description="Rolling <=60 available archive trade dates in descending order",
    )
    history_groups: list[HistoryGroupId] = Field(
        min_length=9,
        max_length=9,
        description="All 9 lazy-loadable 1Y history group identifiers",
    )

    @model_validator(mode="after")
    def validate_manifest_invariants(self) -> Manifest:
        if len(set(self.available_dates)) != len(self.available_dates):
            raise ValueError("available_dates must not contain duplicates")
        if self.available_dates != sorted(self.available_dates, reverse=True):
            raise ValueError("available_dates must be sorted in descending order")
        if self.available_dates[0] != self.latest_date:
            raise ValueError("available_dates[0] must equal latest_date")
        if set(self.history_groups) != set(ALL_HISTORY_GROUPS):
            raise ValueError("history_groups must contain all 9 canonical groups exactly once")
        return self


# ---------------------------------------------------------------------------
# 3. Daily snapshot contract (`config/schemas/latest.schema.json`)
# ---------------------------------------------------------------------------


class StaleTickerItem(StrictModel):
    ticker: str = Field(min_length=1, max_length=16)
    pool: PoolType
    as_of_date: DateStr
    stale_days: int = Field(ge=1)


class QuotesHealth(StrictModel):
    status: Literal["ok", "partial_stale"]
    coverage: str = Field(pattern=r"^\d+/\d+$")
    core_fresh: int = Field(ge=0, le=120)
    core_total: int = Field(default=120, ge=1)
    source: Literal["yfinance"] = "yfinance"


class MacroHealth(StrictModel):
    status: Literal["ok", "zero_key_treasury", "partial_proxy", "stale"]
    source: Literal["fred", "us_treasury", "yahoo_proxy", "mixed", "cache"]


class IciFlowHealth(StrictModel):
    status: Literal["ok", "stale", "unavailable"]
    week_ending: DateStr | None = None


class FarsideFlowHealth(StrictModel):
    status: Literal["ok", "stale", "unavailable"]
    flow_as_of_date: DateStr | None = None


class NewsHealth(StrictModel):
    status: Literal["ok", "zero_key_rss", "partial", "empty"]
    sources: list[str]
    count: int = Field(ge=0)


class AiHealth(StrictModel):
    status: Literal["ok", "fallback_model", "fallback_template_no_key", "fallback_template_error"]
    model: str = Field(min_length=1, description="Active Gemini model name or 'template'")


def compute_overall_health(
    quotes_status: str,
    macro_status: str,
    news_status: str,
    ai_status: str,
) -> OverallHealth:
    """Deterministic v2.0.1 overall health aggregation (aux flows excluded)."""
    if (
        quotes_status != "ok"
        or macro_status in ("partial_proxy", "stale")
        or ai_status == "fallback_template_error"
        or news_status in ("partial", "empty")
    ):
        return "degraded"
    if (
        macro_status == "zero_key_treasury"
        or news_status == "zero_key_rss"
        or ai_status == "fallback_template_no_key"
    ):
        return "zero_key_ok"
    return "healthy"


class DataHealth(StrictModel):
    overall: OverallHealth
    quotes: QuotesHealth
    macro: MacroHealth
    flows_ici: IciFlowHealth
    flows_farside: FarsideFlowHealth
    news: NewsHealth
    ai: AiHealth

    @model_validator(mode="after")
    def validate_overall_consistency(self) -> DataHealth:
        expected = compute_overall_health(
            quotes_status=self.quotes.status,
            macro_status=self.macro.status,
            news_status=self.news.status,
            ai_status=self.ai.status,
        )
        if self.overall != expected:
            raise ValueError(
                f"data_health.overall='{self.overall}' contradicts sub-statuses (expected '{expected}')"
            )
        return self


class SnapshotMeta(StrictModel):
    schema_version: SemVerStr
    as_of_date: DateStr
    generated_at: IsoDateTimeStr
    build_hash: BuildHashStr
    market_session: MarketSession
    calendar_flags: list[CalendarFlag]
    stale_tickers: list[StaleTickerItem]
    data_health: DataHealth

    @model_validator(mode="after")
    def validate_session_flags(self) -> SnapshotMeta:
        if len(set(self.calendar_flags)) != len(self.calendar_flags):
            raise ValueError("calendar_flags must not contain duplicates")
        if self.market_session == "early_close" and "early_close" not in self.calendar_flags:
            raise ValueError("market_session='early_close' requires 'early_close' in calendar_flags")
        return self


class RegimeScoreDetail(StrictModel):
    spy: Literal[-1, 0, 1]
    qqq_vs_xlp: Literal[-1, 0, 1]
    iwm: Literal[-1, 0, 1]
    vix: Literal[-1, 0, 1]
    hyg_vs_ief: Literal[-1, 0, 1]
    total: int = Field(ge=-5, le=5)

    @model_validator(mode="after")
    def validate_sum(self) -> RegimeScoreDetail:
        expected = self.spy + self.qqq_vs_xlp + self.iwm + self.vix + self.hyg_vs_ief
        if self.total != expected:
            raise ValueError(f"Regime score total ({self.total}) != sum of 5 items ({expected})")
        return self


class SpotIndexItem(StrictModel):
    ticker: IndexTicker
    name_zh: str = Field(min_length=1)
    asset_type: Literal["index"] = "index"
    value: float | None = Field(default=None, ge=0.0)
    chg_abs: float | None = None
    chg_bp: float | None = None
    chg_pct: float | None = None
    level_zone: IndexZone
    as_of_date: DateStr
    is_stale: bool = False


class MacroSeriesItem(StrictModel):
    id: MacroSeriesId
    fred_id: str = Field(min_length=1)
    name_zh: str = Field(min_length=1)
    value: float | None = None
    unit: str = Field(min_length=1)
    chg_5d: float | None = None
    chg_20d: float | None = None
    obs_date: DateStr | None = None
    source: MacroSource
    is_proxy: bool = False
    status: MacroItemStatus


class MarketRegime(StrictModel):
    label: RegimeLabel
    summary_tag: str = Field(min_length=1)
    score: RegimeScoreDetail
    spread_10y_3m_pct: float | None = None
    indices: list[SpotIndexItem] = Field(min_length=3, max_length=3)
    macro_series: list[MacroSeriesItem] = Field(min_length=7, max_length=7)

    @model_validator(mode="after")
    def validate_regime_consistency(self) -> MarketRegime:
        idx_map = {item.ticker: item for item in self.indices}
        if set(idx_map.keys()) != set(ALL_INDEX_TICKERS):
            raise ValueError("market_regime.indices must contain ^VIX, ^TNX, ^IRX exactly once")
        macro_ids = [item.id for item in self.macro_series]
        if set(macro_ids) != set(ALL_MACRO_IDS):
            raise ValueError("market_regime.macro_series must contain all 7 canonical series once")

        vix_item = idx_map["^VIX"]
        vix_val = None if vix_item.is_stale else vix_item.value
        total = self.score.total
        if total >= 2:
            expected_label: RegimeLabel = "risk_on"
        elif total <= -2:
            expected_label = "risk_off"
        elif vix_val is not None and vix_val >= 25.0:
            expected_label = "cautious"
        else:
            expected_label = "mixed"
        if self.label != expected_label:
            raise ValueError(
                f"market_regime.label='{self.label}' contradicts score={total}, vix={vix_val} (expected '{expected_label}')"
            )

        tnx = idx_map["^TNX"].value
        irx = idx_map["^IRX"].value
        if tnx is not None and irx is not None and self.spread_10y_3m_pct is not None:
            expected_spread = round(tnx - irx, 2)
            if abs(self.spread_10y_3m_pct - expected_spread) > 0.02:
                raise ValueError(
                    f"spread_10y_3m_pct={self.spread_10y_3m_pct} differs from round(tnx-irx, 2)={expected_spread}"
                )
        return self


class AiBullet(StrictModel):
    tag: Literal["regime", "sector", "theme", "macro", "anomaly", "risk"]
    text: str = Field(min_length=1)
    tickers: list[str]
    evidence_news_ids: list[str]


class AiBrief(StrictModel):
    is_fallback: bool
    market_bullets: list[AiBullet] = Field(min_length=1, max_length=6)
    macro_commentary: str = Field(min_length=1)
    disclaimer: str = Field(min_length=1)


class ReturnMetrics(BaseModel):
    """Multi-horizon percentage returns (e.g. 1.42 represents +1.42%), rounded to 2 decimals."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False, populate_by_name=True)

    d1: float | None = Field(alias="1d")
    d5: float | None = Field(alias="5d")
    m1: float | None = Field(alias="1m")
    m3: float | None = Field(alias="3m")
    ytd: float | None = Field(alias="ytd")
    y1: float | None = Field(alias="1y")


class ValuationMetrics(StrictModel):
    dd_52w: float | None = Field(
        le=0.0,
        description="52-week drawdown in percentage points (<= 0.0, e.g. -3.12 means -3.12%)",
    )
    is_partial_52w: bool
    pos_52w: float | None = Field(
        ge=0.0,
        le=1.0,
        description="Position within 52-week high/low range in [0.0, 1.0]",
    )
    ma200_dev: float | None = Field(
        description="Percentage deviation from 200-day SMA (e.g. 9.45 means +9.45%), null if <200d",
    )
    trend_state: TrendState
    rsi_14: float | None = Field(ge=0.0, le=100.0)
    rsi_zone: RsiZone | None

    @model_validator(mode="after")
    def validate_valuation_consistency(self) -> ValuationMetrics:
        if self.trend_state == "insufficient" and self.ma200_dev is not None:
            raise ValueError("trend_state='insufficient' requires ma200_dev to be null")
        if self.trend_state != "insufficient" and self.ma200_dev is None:
            raise ValueError(f"trend_state='{self.trend_state}' requires non-null ma200_dev")
        if self.rsi_14 is None:
            if self.rsi_zone is not None:
                raise ValueError("rsi_zone must be null when rsi_14 is null")
        else:
            expected_zone: RsiZone = (
                "overbought"
                if self.rsi_14 >= 70.0
                else ("oversold" if self.rsi_14 <= 30.0 else "normal")
            )
            if self.rsi_zone != expected_zone:
                raise ValueError(
                    f"rsi_zone='{self.rsi_zone}' contradicts rsi_14={self.rsi_14} (expected '{expected_zone}')"
                )
        return self


class VolumeFlowMetrics(StrictModel):
    dollar_vol: float | None = Field(ge=0.0)
    rvol: float | None = Field(ge=0.0)
    rel_rvol: float | None = Field(ge=0.0)
    clv_gap: float | None = Field(ge=-1.0, le=1.0)
    z_ret: float | None = Field(ge=0.0)
    anomaly_score: float | None = Field(ge=0.0)
    anomaly_level: AnomalyLevel
    volume_action: VolumeAction
    flow_5d: float | None = Field(ge=-1.0, le=1.0)


class RrgPoint(StrictModel):
    d: DateStr
    rs: float = Field(gt=0.0)
    mom: float = Field(gt=0.0)


class RrgData(StrictModel):
    rrg_eligible: bool
    is_partial_week: bool
    quadrant: RrgQuadrant | None
    prev_quadrant: RrgQuadrant | None
    tail: list[RrgPoint] = Field(max_length=8)

    @model_validator(mode="after")
    def validate_rrg_consistency(self) -> RrgData:
        if not self.rrg_eligible:
            if self.tail or self.quadrant is not None or self.prev_quadrant is not None:
                raise ValueError("rrg_eligible=False requires empty tail and null quadrants")
            return self
        if len(self.tail) < 2:
            raise ValueError("rrg_eligible=True requires at least 2 tail points")
        tail_dates = [pt.d for pt in self.tail]
        if tail_dates != sorted(tail_dates) or len(set(tail_dates)) != len(tail_dates):
            raise ValueError("rrg.tail dates must be strictly ascending")

        def _quad(rs: float, mom: float) -> RrgQuadrant:
            if rs >= 100.0 and mom >= 100.0:
                return "leading"
            if rs >= 100.0 and mom < 100.0:
                return "weakening"
            if rs < 100.0 and mom < 100.0:
                return "lagging"
            return "improving"

        expected_q = _quad(self.tail[-1].rs, self.tail[-1].mom)
        expected_prev = _quad(self.tail[-2].rs, self.tail[-2].mom)
        if self.quadrant != expected_q:
            raise ValueError(f"rrg.quadrant='{self.quadrant}' != tail[-1] quadrant '{expected_q}'")
        if self.prev_quadrant != expected_prev:
            raise ValueError(
                f"rrg.prev_quadrant='{self.prev_quadrant}' != tail[-2] quadrant '{expected_prev}'"
            )
        return self


class EtfSnapshot(StrictModel):
    ticker: str = Field(min_length=1, max_length=16)
    name_zh: str = Field(min_length=1)
    asset_type: Literal["etf"] = "etf"
    pool: EtfPoolType
    category: CategoryId
    rrg_group: RrgGroupId | None
    history_group: HistoryGroupId
    flags: list[FlagType]
    as_of_date: DateStr
    price: float = Field(gt=0.0)
    ret: ReturnMetrics
    valuation: ValuationMetrics
    volume_flow: VolumeFlowMetrics
    rrg: RrgData | None

    @model_validator(mode="after")
    def validate_etf_invariants(self) -> EtfSnapshot:
        if len(set(self.flags)) != len(self.flags):
            raise ValueError(f"{self.ticker}: duplicate flags")
        if self.pool == "watchlist_extra":
            if self.rrg_group is not None or self.rrg is not None:
                raise ValueError(f"{self.ticker}: watchlist_extra must have rrg_group=null and rrg=null")
            if self.history_group != "watchlist_extra":
                raise ValueError(f"{self.ticker}: watchlist_extra must have history_group='watchlist_extra'")
            if self.volume_flow.anomaly_level != "none":
                raise ValueError(f"{self.ticker}: watchlist_extra must have anomaly_level='none'")
        else:
            if self.history_group != self.category:
                raise ValueError(f"{self.ticker}: core ETF history_group must match category")

        if self.rrg_group is None and self.rrg is not None:
            raise ValueError(f"{self.ticker}: rrg must be null when rrg_group is null")
        if self.rrg_group is not None and self.rrg is None:
            raise ValueError(f"{self.ticker}: rrg must not be null when rrg_group is set")

        if (
            "ultra_low_vol_cash" in self.flags or "delisted_or_suspended" in self.flags
        ) and self.volume_flow.anomaly_level != "none":
            raise ValueError(
                f"{self.ticker}: ultra_low_vol_cash / delisted_or_suspended must have anomaly_level='none'"
            )
        if "short_history" in self.flags and self.valuation.trend_state != "insufficient":
            raise ValueError(f"{self.ticker}: short_history flag requires trend_state='insufficient'")
        return self


class IciFlowBreakdown(StrictModel):
    week_ending: DateStr
    equity_domestic: float | None
    equity_world: float | None
    bond_taxable: float | None
    bond_muni: float | None
    commodity: float | None
    hybrid: float | None
    total: float | None


class IciWeeklyFlow(StrictModel):
    status: Literal["ok", "stale", "unavailable"]
    week_ending: DateStr | None
    unit: Literal["USD_M"] = "USD_M"
    latest: IciFlowBreakdown | None
    history_4w: list[IciFlowBreakdown] = Field(max_length=8)


class FarsideFundItem(StrictModel):
    ticker: str = Field(min_length=1, max_length=16)
    flow_1d: float


class FarsideDailyPoint(StrictModel):
    date: DateStr
    total: float


class FarsideAssetFlow(StrictModel):
    flow_1d: float | None
    flow_5d: float | None
    top_funds: list[FarsideFundItem]
    series_10d: list[FarsideDailyPoint] = Field(max_length=15)


class FarsideFlow(StrictModel):
    status: Literal["ok", "stale", "unavailable"]
    flow_as_of_date: DateStr | None
    unit: Literal["USD_M"] = "USD_M"
    btc: FarsideAssetFlow | None
    eth: FarsideAssetFlow | None


class AuxFlows(StrictModel):
    ici_weekly: IciWeeklyFlow
    farside: FarsideFlow


class NewsItem(StrictModel):
    id: str = Field(pattern=r"^N\d+$")
    tickers: list[str]
    title_zh: str | None
    title_en: str = Field(min_length=1)
    summary_zh: str | None
    confidence: NewsConfidence
    source: str = Field(min_length=1)
    provider: NewsProvider
    requires_proxy: bool
    published_at: IsoDateTimeStr
    url: str = Field(pattern=r"^https?://.+")


class DailySnapshot(StrictModel):
    meta: SnapshotMeta
    market_regime: MarketRegime
    ai_brief: AiBrief
    etfs: list[EtfSnapshot] = Field(min_length=1, max_length=128)
    aux_flows: AuxFlows
    news: list[NewsItem]

    @model_validator(mode="after")
    def validate_snapshot_invariants(self) -> DailySnapshot:
        tickers = [e.ticker for e in self.etfs]
        if len(set(tickers)) != len(tickers):
            raise ValueError("Duplicate tickers in snapshot.etfs")
        news_ids = [n.id for n in self.news]
        if len(set(news_ids)) != len(news_ids):
            raise ValueError("Duplicate IDs in snapshot.news")
        valid_news_ids = set(news_ids)
        for bullet in self.ai_brief.market_bullets:
            unknown_refs = [nid for nid in bullet.evidence_news_ids if nid not in valid_news_ids]
            if unknown_refs:
                raise ValueError(f"ai_brief references unknown news IDs: {unknown_refs}")
        return self


# ---------------------------------------------------------------------------
# 4. History group contract (`config/schemas/history.schema.json`)
# ---------------------------------------------------------------------------


class HistorySeries(StrictModel):
    close: list[float | None]
    ma200: list[float | None]
    volume: list[int | None]
    high_52w: float | None = Field(gt=0.0)

    @model_validator(mode="after")
    def validate_series_values(self) -> HistorySeries:
        n = len(self.close)
        if len(self.ma200) != n or len(self.volume) != n:
            raise ValueError(
                f"HistorySeries arrays must have equal length: close={n}, ma200={len(self.ma200)}, volume={len(self.volume)}"
            )
        for val in self.close:
            if val is not None and (not math.isfinite(val) or val <= 0.0):
                raise ValueError(f"Invalid close price in HistorySeries: {val}")
        for val in self.ma200:
            if val is not None and (not math.isfinite(val) or val <= 0.0):
                raise ValueError(f"Invalid ma200 value in HistorySeries: {val}")
        for vol in self.volume:
            if vol is not None and vol < 0:
                raise ValueError(f"Negative volume in HistorySeries: {vol}")
        return self


class HistoryGroup(StrictModel):
    schema_version: SemVerStr
    group: HistoryGroupId
    as_of_date: DateStr
    dates: list[DateStr] = Field(min_length=1, max_length=252)
    series: dict[str, HistorySeries]

    @model_validator(mode="after")
    def validate_alignment(self) -> HistoryGroup:
        if len(set(self.dates)) != len(self.dates):
            raise ValueError("HistoryGroup.dates must not contain duplicates")
        if self.dates != sorted(self.dates):
            raise ValueError("HistoryGroup.dates must be sorted in ascending order")
        if self.dates[-1] > self.as_of_date:
            raise ValueError(
                f"HistoryGroup.dates[-1] ({self.dates[-1]}) cannot exceed as_of_date ({self.as_of_date})"
            )
        expected_len = len(self.dates)
        for ticker, ser in self.series.items():
            if len(ser.close) != expected_len:
                raise ValueError(
                    f"HistoryGroup[{self.group}].series[{ticker}] length {len(ser.close)} != len(dates) {expected_len}"
                )
        return self
