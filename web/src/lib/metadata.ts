import type {
  AiBulletTag,
  AnomalyLevel,
  CategoryId,
  DashboardTab,
  FlagType,
  IndexZone,
  MacroSeriesId,
  MacroSource,
  RegimeLabel,
  ReturnHorizon,
  RrgGroupId,
  RrgQuadrant,
  TrendState,
  VolumeAction,
} from '../types/dashboard';

export const SUPPORTED_SCHEMA_MAJOR = 2;

export const DEFAULT_WATCHLIST: readonly string[] = [
  'VOO',
  'QQQM',
  'SCHD',
  'SMH',
  'GLD',
  'TLT',
];

export const MAX_WATCHLIST_SIZE = 40;

export const DASHBOARD_TABS: ReadonlyArray<{
  id: DashboardTab;
  label: string;
  shortLabel: string;
}> = [
  { id: 'overview', label: '总览', shortLabel: '总览' },
  { id: 'macro', label: '宏观跨资产', shortLabel: '宏观' },
  { id: 'rotation', label: '轮动与异动', shortLabel: '轮动' },
  { id: 'valuation', label: '定投估值池', shortLabel: '估值' },
];

export const CATEGORIES: ReadonlyArray<{
  id: CategoryId;
  layer: string;
  name_zh: string;
  short_zh: string;
}> = [
  { id: 'us_broad', layer: 'L1', name_zh: '美股宽基与广度', short_zh: '美股宽基' },
  { id: 'us_sectors', layer: 'L2', name_zh: '11大一级行业', short_zh: '一级行业' },
  { id: 'factors_dividend', layer: 'L3', name_zh: '风格因子与红利', short_zh: '风格红利' },
  { id: 'fixed_income', layer: 'L4', name_zh: '债券利率与信用', short_zh: '债券利率' },
  { id: 'commodities_fx', layer: 'L5', name_zh: '大宗商品与外汇', short_zh: '商品外汇' },
  { id: 'global_intl', layer: 'L6', name_zh: '全球非美与国别', short_zh: '全球非美' },
  { id: 'us_subsectors', layer: 'L7', name_zh: '美股核心二级行业', short_zh: '二级行业' },
  { id: 'themes_crypto', layer: 'L8', name_zh: '前沿主题与数字资产', short_zh: '前沿主题' },
];

export const CATEGORY_MAP: Record<CategoryId, (typeof CATEGORIES)[number]> = CATEGORIES.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<CategoryId, (typeof CATEGORIES)[number]>,
);

export const CROSS_ASSET_CATEGORIES: readonly CategoryId[] = [
  'us_broad',
  'fixed_income',
  'commodities_fx',
  'global_intl',
];

export const RRG_GROUPS: ReadonlyArray<{
  id: RrgGroupId;
  name_zh: string;
  short_zh: string;
  is_default: boolean;
}> = [
  { id: 'sectors', name_zh: '11大一级行业', short_zh: '11大行业', is_default: true },
  { id: 'style_breadth', name_zh: '风格与市场广度', short_zh: '风格广度', is_default: false },
  { id: 'macro_assets', name_zh: '跨资产宏观大类', short_zh: '宏观大类', is_default: false },
  { id: 'global_intl', name_zh: '全球非美与国别', short_zh: '全球非美', is_default: false },
  { id: 'us_subsectors', name_zh: '美股核心二级行业', short_zh: '二级行业', is_default: false },
  { id: 'themes_crypto', name_zh: '前沿主题与加密', short_zh: '前沿主题', is_default: false },
];

export const RRG_GROUP_MAP: Record<RrgGroupId, (typeof RRG_GROUPS)[number]> = RRG_GROUPS.reduce(
  (acc, g) => {
    acc[g.id] = g;
    return acc;
  },
  {} as Record<RrgGroupId, (typeof RRG_GROUPS)[number]>,
);

export const MACRO_DESCRIPTIONS: Record<MacroSeriesId, string> = {
  dgs10: '全球无风险利率核心定价锚',
  dgs2: '美联储政策利率路径敏感锚',
  t10y2y: '经典衰退周期与陡峭化监测指标',
  dfii10: '成长股估值与黄金定价核心折现锚',
  t10yie: '债券市场隐含的长期通胀预期',
  hy_oas: '企业信用风险溢价；零 Key 切换为 HYG/IEF 比值代理',
  nfci: '周度广义金融松紧度；负值代表宽松、正值代表收紧',
};

export const MACRO_SOURCE_LABELS: Record<MacroSource, string> = {
  fred: 'FRED',
  us_treasury: '美国财政部',
  etf_proxy: 'HYG/IEF 代理',
  yahoo_proxy: 'Yahoo 代理',
  none: '未配置 Key',
};

export const RETURN_HORIZONS: ReadonlyArray<{ id: ReturnHorizon; label: string }> = [
  { id: '1d', label: '1D' },
  { id: '5d', label: '5D' },
  { id: '1m', label: '1M' },
  { id: '3m', label: '3M' },
  { id: 'ytd', label: 'YTD' },
  { id: '1y', label: '1Y' },
];

export const REGIME_META: Record<
  RegimeLabel,
  { label: string; enLabel: string; tone: 'up' | 'down' | 'amber' | 'neutral' }
> = {
  risk_on: { label: '风险偏好', enLabel: 'Risk-On', tone: 'up' },
  risk_off: { label: '避险防御', enLabel: 'Risk-Off', tone: 'down' },
  cautious: { label: '谨慎波动', enLabel: 'Cautious', tone: 'amber' },
  mixed: { label: '震荡分化', enLabel: 'Mixed', tone: 'neutral' },
};

export const VIX_ZONE_META: Record<
  IndexZone,
  { label: string; tone: 'ok' | 'neutral' | 'amber' | 'danger' }
> = {
  calm: { label: '平静', tone: 'ok' },
  normal: { label: '正常', tone: 'neutral' },
  elevated: { label: '偏高', tone: 'amber' },
  panic: { label: '恐慌', tone: 'danger' },
  neutral: { label: '中性', tone: 'neutral' },
};

export const VOLUME_ACTION_META: Record<
  VolumeAction,
  { label: string; tone: 'up' | 'down' | 'amber' | 'accent' | 'neutral' }
> = {
  breakout_buy: { label: '放量强攻', tone: 'up' },
  fade_high: { label: '冲高回落', tone: 'amber' },
  heavy_sell: { label: '放量下杀', tone: 'down' },
  dip_absorb: { label: '探底承接', tone: 'accent' },
  neutral: { label: '量价中性', tone: 'neutral' },
};

export const ANOMALY_LEVEL_META: Record<
  AnomalyLevel,
  { label: string; priority: number }
> = {
  strong_anomaly: { label: '强异动', priority: 3 },
  extreme_move: { label: '极端波动', priority: 2 },
  heavy_turnover: { label: '巨量换手', priority: 1 },
  none: { label: '常规', priority: 0 },
};

export const RRG_QUADRANT_META: Record<
  RrgQuadrant,
  { label: string; enLabel: string; desc: string }
> = {
  leading: { label: '领涨', enLabel: 'Leading', desc: '强于基准且动能向上' },
  weakening: { label: '转弱', enLabel: 'Weakening', desc: '仍强于基准但动能回落' },
  lagging: { label: '落后', enLabel: 'Lagging', desc: '弱于基准且动能承压' },
  improving: { label: '改善', enLabel: 'Improving', desc: '弱于基准但动能回升' },
};

export const TREND_STATE_META: Record<
  TrendState,
  { label: string; tone: 'up' | 'down' | 'neutral' | 'muted' }
> = {
  bull: { label: '多头', tone: 'up' },
  bear: { label: '空头', tone: 'down' },
  neutral: { label: '震荡', tone: 'neutral' },
  insufficient: { label: '短历史', tone: 'muted' },
};

export const AI_BULLET_TAG_LABELS: Record<AiBulletTag, string> = {
  regime: '市场状态',
  sector: '板块轮动',
  theme: '主线催化',
  macro: '宏观利率',
  anomaly: '异动警示',
  risk: '风险提示',
};

export const FLAG_BADGE_META: Partial<Record<FlagType, { label: string; tooltip: string }>> = {
  commodity_futures: {
    label: '期货展期',
    tooltip: '期货合约展期可能带来升贴水损耗，长线定投需留意跟踪偏离',
  },
  short_history: {
    label: '短历史',
    tooltip: '有效交易日不足 200 天，200MA 与部分长周期指标暂缺',
  },
  stale: {
    label: '数据滞后',
    tooltip: '最新收盘报价暂未同步，沿用近期有效收盘快照',
  },
  delisted_or_suspended: {
    label: '长期停牌',
    tooltip: '连续超过 5 个交易日无新报价，已自动排除异动榜',
  },
  covered_call_income: {
    label: '备兑收益',
    tooltip: '含期权备兑派息策略，净值涨幅受行权上限约束',
  },
  ultra_low_vol_cash: {
    label: '现金管理',
    tooltip: '超短久期/现金类极低波动资产，不参与量价异动排名',
  },
  crypto_spot: {
    label: '加密现货',
    tooltip: '现货数字资产 ETF，高波动特征',
  },
};
