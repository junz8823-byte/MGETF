/**
 * Strict TypeScript data contracts mirroring pipeline/src/models.py (v2.0.1).
 * Do not diverge from Pydantic SSOT schemas in config/schemas/*.schema.json.
 */

export type PoolType = 'core' | 'watchlist_extra' | 'index';
export type EtfPoolType = 'core' | 'watchlist_extra';

export type CategoryId =
  | 'us_broad'
  | 'us_sectors'
  | 'factors_dividend'
  | 'fixed_income'
  | 'commodities_fx'
  | 'global_intl'
  | 'us_subsectors'
  | 'themes_crypto';

export type RrgGroupId =
  | 'sectors'
  | 'style_breadth'
  | 'macro_assets'
  | 'global_intl'
  | 'us_subsectors'
  | 'themes_crypto';

export type HistoryGroupId =
  | 'us_broad'
  | 'us_sectors'
  | 'factors_dividend'
  | 'fixed_income'
  | 'commodities_fx'
  | 'global_intl'
  | 'us_subsectors'
  | 'themes_crypto'
  | 'watchlist_extra';

export type StaticFlagType =
  | 'benchmark'
  | 'high_dividend'
  | 'covered_call_income'
  | 'ultra_low_vol_cash'
  | 'credit_risk_anchor'
  | 'low_vol_credit'
  | 'commodity_futures'
  | 'fx_low_vol'
  | 'crypto_spot'
  | 'crypto_equity';

export type DynamicFlagType = 'short_history' | 'stale' | 'delisted_or_suspended';

export type FlagType = StaticFlagType | DynamicFlagType;

export type MarketSession = 'regular' | 'early_close';
export type CalendarFlag = 'early_close' | 'quad_witching';
export type OverallHealth = 'healthy' | 'zero_key_ok' | 'degraded';
export type RegimeLabel = 'risk_on' | 'risk_off' | 'cautious' | 'mixed';
export type TrendState = 'bull' | 'bear' | 'neutral' | 'insufficient';
export type RsiZone = 'overbought' | 'oversold' | 'normal';
export type AnomalyLevel = 'strong_anomaly' | 'extreme_move' | 'heavy_turnover' | 'none';
export type VolumeAction =
  | 'breakout_buy'
  | 'fade_high'
  | 'heavy_sell'
  | 'dip_absorb'
  | 'neutral';
export type RrgQuadrant = 'leading' | 'weakening' | 'lagging' | 'improving';
export type IndexTicker = '^VIX' | '^TNX' | '^IRX';
export type IndexZone = 'calm' | 'normal' | 'elevated' | 'panic' | 'neutral';
export type MacroSeriesId =
  | 'dgs10'
  | 'dgs2'
  | 't10y2y'
  | 'dfii10'
  | 't10yie'
  | 'hy_oas'
  | 'nfci';
export type MacroSource = 'fred' | 'us_treasury' | 'etf_proxy' | 'yahoo_proxy' | 'none';
export type MacroItemStatus = 'ok' | 'stale' | 'unavailable_no_key' | 'unavailable';
export type NewsConfidence = 'high' | 'medium' | 'none';
export type NewsProvider = 'finnhub' | 'yahoo_news' | 'cnbc_rss' | 'google_news_rss';
export type AiBulletTag = 'regime' | 'sector' | 'theme' | 'macro' | 'anomaly' | 'risk';

export type ReturnHorizon = '1d' | '5d' | '1m' | '3m' | 'ytd' | '1y';
export type DashboardTab = 'terminal' | 'heatmap' | 'valuation' | 'macro';
export type LegacyDashboardTab = DashboardTab | 'overview' | 'rotation' | 'holdings';

export interface OhlcvBar {
  time: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export type RawTickerPoint =
  | [string, number]
  | [string, number, number, number, number, number]
  | [string, number, number, number, number, number | null];

export interface TickerHistoryPayload {
  ticker: string;
  as_of: string;
  granularity: string;
  points: RawTickerPoint[];
}

export type ChartTimeframe = '1M' | '3M' | '6M' | 'YTD' | '1Y' | '2Y' | '5Y' | '10Y';
export type ChartStyleMode = 'candles' | 'weekly' | 'area';
export type ChartEngineMode = 'offline' | 'tv_live';
export type CompareSymbol = 'NONE' | 'SPY' | 'QQQ';
export type CompareBenchmark = CompareSymbol;

export interface ChartPrefs {
  timeframe: ChartTimeframe;
  styleMode: ChartStyleMode;
  engineMode: ChartEngineMode;
  showMa20: boolean;
  showMa50: boolean;
  showMa200: boolean;
  show52wLines: boolean;
  showRsi: boolean;
  showVolume: boolean;
  compareSymbol: CompareSymbol;
}

export interface Manifest {
  schema_version: string;
  build_hash: string;
  latest_date: string;
  generated_at: string;
  available_dates: string[];
  history_groups: HistoryGroupId[];
}

export interface StaleTickerItem {
  ticker: string;
  pool: PoolType;
  as_of_date: string;
  stale_days: number;
}

export interface QuotesHealth {
  status: 'ok' | 'partial_stale';
  coverage: string;
  core_fresh: number;
  core_total: number;
  source: 'yfinance';
}

export interface MacroHealth {
  status: 'ok' | 'zero_key_treasury' | 'partial_proxy' | 'stale';
  source: 'fred' | 'us_treasury' | 'yahoo_proxy' | 'mixed' | 'cache';
}

export interface IciFlowHealth {
  status: 'ok' | 'stale' | 'unavailable';
  week_ending: string | null;
}

export interface FarsideFlowHealth {
  status: 'ok' | 'stale' | 'unavailable';
  flow_as_of_date: string | null;
}

export interface NewsHealth {
  status: 'ok' | 'zero_key_rss' | 'partial' | 'empty';
  sources: string[];
  count: number;
}

export interface AiHealth {
  status: 'ok' | 'fallback_model' | 'fallback_template_no_key' | 'fallback_template_error';
  model: string;
}

export interface DataHealth {
  overall: OverallHealth;
  quotes: QuotesHealth;
  macro: MacroHealth;
  flows_ici: IciFlowHealth;
  flows_farside: FarsideFlowHealth;
  news: NewsHealth;
  ai: AiHealth;
}

export interface SnapshotMeta {
  schema_version: string;
  as_of_date: string;
  generated_at: string;
  build_hash: string;
  market_session: MarketSession;
  calendar_flags: CalendarFlag[];
  stale_tickers: StaleTickerItem[];
  data_health: DataHealth;
}

export interface RegimeScoreDetail {
  spy: -1 | 0 | 1;
  qqq_vs_xlp: -1 | 0 | 1;
  iwm: -1 | 0 | 1;
  vix: -1 | 0 | 1;
  hyg_vs_ief: -1 | 0 | 1;
  total: number;
}

export interface SpotIndexItem {
  ticker: IndexTicker;
  name_zh: string;
  asset_type: 'index';
  value: number | null;
  chg_abs: number | null;
  chg_bp: number | null;
  chg_pct: number | null;
  level_zone: IndexZone;
  as_of_date: string;
  is_stale: boolean;
}

export interface MacroSeriesItem {
  id: MacroSeriesId;
  fred_id: string;
  name_zh: string;
  value: number | null;
  unit: string;
  chg_5d: number | null;
  chg_20d: number | null;
  obs_date: string | null;
  source: MacroSource;
  is_proxy: boolean;
  status: MacroItemStatus;
}

export interface MarketRegime {
  label: RegimeLabel;
  summary_tag: string;
  score: RegimeScoreDetail;
  spread_10y_3m_pct: number | null;
  indices: SpotIndexItem[];
  macro_series: MacroSeriesItem[];
}

export interface AiBullet {
  tag: AiBulletTag;
  text: string;
  tickers: string[];
  evidence_news_ids: string[];
}

export interface AiBrief {
  is_fallback: boolean;
  market_bullets: AiBullet[];
  macro_commentary: string;
  disclaimer: string;
}

export interface ReturnMetrics {
  '1d': number | null;
  '5d': number | null;
  '1m': number | null;
  '3m': number | null;
  ytd: number | null;
  '1y': number | null;
}

export interface ValuationMetrics {
  dd_52w: number | null;
  is_partial_52w: boolean;
  pos_52w: number | null;
  ma200_dev: number | null;
  trend_state: TrendState;
  rsi_14: number | null;
  rsi_zone: RsiZone | null;
}

export interface VolumeFlowMetrics {
  dollar_vol: number | null;
  rvol: number | null;
  rel_rvol: number | null;
  clv_gap: number | null;
  z_ret: number | null;
  anomaly_score: number | null;
  anomaly_level: AnomalyLevel;
  volume_action: VolumeAction;
  flow_5d: number | null;
}

export interface RrgPoint {
  d: string;
  rs: number;
  mom: number;
}

export interface RrgData {
  rrg_eligible: boolean;
  is_partial_week: boolean;
  quadrant: RrgQuadrant | null;
  prev_quadrant: RrgQuadrant | null;
  tail: RrgPoint[];
}

export interface EtfSnapshot {
  ticker: string;
  name_zh: string;
  asset_type: 'etf';
  pool: EtfPoolType;
  category: CategoryId;
  rrg_group: RrgGroupId | null;
  history_group: HistoryGroupId;
  flags: FlagType[];
  as_of_date: string;
  price: number;
  ret: ReturnMetrics;
  valuation: ValuationMetrics;
  volume_flow: VolumeFlowMetrics;
  rrg: RrgData | null;
}

export interface IciFlowBreakdown {
  week_ending: string;
  equity_domestic: number | null;
  equity_world: number | null;
  bond_taxable: number | null;
  bond_muni: number | null;
  commodity: number | null;
  hybrid: number | null;
  total: number | null;
}

export interface IciWeeklyFlow {
  status: 'ok' | 'stale' | 'unavailable';
  week_ending: string | null;
  unit: 'USD_M';
  latest: IciFlowBreakdown | null;
  history_4w: IciFlowBreakdown[];
}

export interface FarsideFundItem {
  ticker: string;
  flow_1d: number;
}

export interface FarsideDailyPoint {
  date: string;
  total: number;
}

export interface FarsideAssetFlow {
  flow_1d: number | null;
  flow_5d: number | null;
  top_funds: FarsideFundItem[];
  series_10d: FarsideDailyPoint[];
}

export interface FarsideFlow {
  status: 'ok' | 'stale' | 'unavailable';
  flow_as_of_date: string | null;
  unit: 'USD_M';
  btc: FarsideAssetFlow | null;
  eth: FarsideAssetFlow | null;
}

export interface AuxFlows {
  ici_weekly: IciWeeklyFlow;
  farside: FarsideFlow;
}

export interface NewsItem {
  id: string;
  tickers: string[];
  title_zh: string | null;
  title_en: string;
  summary_zh: string | null;
  confidence: NewsConfidence;
  source: string;
  provider: NewsProvider;
  requires_proxy: boolean;
  published_at: string;
  url: string;
}

export interface DailySnapshot {
  meta: SnapshotMeta;
  market_regime: MarketRegime;
  ai_brief: AiBrief;
  etfs: EtfSnapshot[];
  aux_flows: AuxFlows;
  news: NewsItem[];
}

export interface HistorySeries {
  close: Array<number | null>;
  ma200: Array<number | null>;
  volume: Array<number | null>;
  high_52w: number | null;
}

export interface HistoryGroup {
  schema_version: string;
  group: HistoryGroupId;
  as_of_date: string;
  dates: string[];
  series: Record<string, HistorySeries>;
}
