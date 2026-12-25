import type {
  AiBulletTag,
  AnomalyLevel,
  CategoryId,
  ChartTimeframe,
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

export const CHART_TIMEFRAMES: readonly ChartTimeframe[] = [
  '1M',
  '3M',
  '6M',
  'YTD',
  '1Y',
  '2Y',
  '5Y',
  '10Y',
];

export const DASHBOARD_TABS: ReadonlyArray<{
  id: DashboardTab;
  label: string;
  shortLabel: string;
}> = [
  { id: 'terminal', label: '看盘工作台', shortLabel: '看盘台' },
  { id: 'heatmap', label: '全景热力与轮动', shortLabel: '热力' },
  { id: 'valuation', label: '定投估值与持仓', shortLabel: '定投' },
  { id: 'macro', label: '宏观温度与早报', shortLabel: '宏观' },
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
  { label: string; enLabel: string; plainLabel: string; desc: string }
> = {
  leading: {
    label: '领涨',
    enLabel: 'Leading',
    plainLabel: '领涨强势（顺势持有）',
    desc: '强于基准且动能向上',
  },
  weakening: {
    label: '转弱',
    enLabel: 'Weakening',
    plainLabel: '高位转弱（注意止盈）',
    desc: '仍强于基准但动能回落',
  },
  lagging: {
    label: '落后',
    enLabel: 'Lagging',
    plainLabel: '弱势挨打（暂避锋芒）',
    desc: '弱于基准且动能承压',
  },
  improving: {
    label: '改善',
    enLabel: 'Improving',
    plainLabel: '底部回暖（左侧关注）',
    desc: '弱于基准但动能回升',
  },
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
  benchmark: {
    label: '核心基准锚',
    tooltip: '标普 500 全市场核心基准锚（相对强弱 RS=100 原点）',
  },
  high_dividend: {
    label: '高股息红利',
    tooltip: '聚焦高分红与现金流质量，适合长期现金流与防御底仓配置',
  },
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
    tooltip: '含期权备兑派息策略，按月高频分红但净值暴涨弹性受行权上限约束',
  },
  ultra_low_vol_cash: {
    label: '现金管理',
    tooltip: '超短久期/现金类极低波动资产，不参与量价异动排名',
  },
  credit_risk_anchor: {
    label: '信用利差锚',
    tooltip: '高收益企业债风险温度计，对企业违约预期与流动性高度敏感',
  },
  low_vol_credit: {
    label: '浮息信贷',
    tooltip: '浮动利率贷款资产，利率久期极短但含企业信用敞口',
  },
  fx_low_vol: {
    label: '汇率锚',
    tooltip: '主权货币汇率跟踪工具，波动率低于股票，反映宏观利差与避险流向',
  },
  crypto_spot: {
    label: '加密现货',
    tooltip: '现货数字资产 ETF，高弹性高波动特征，请注意仓位控险',
  },
  crypto_equity: {
    label: '加密股票',
    tooltip: '数字资产矿企与交易生态股票组合，弹性通常放大现货波动',
  },
};

/**
 * Curated top-3 core holdings / underlying exposures for the Signal Cockpit.
 */
export const ETF_TOP_HOLDINGS: Readonly<Record<string, readonly string[]>> = {
  SPY: ['AAPL', 'NVDA', 'MSFT'],
  VOO: ['AAPL', 'NVDA', 'MSFT'],
  VTI: ['AAPL', 'NVDA', 'MSFT'],
  XLG: ['AAPL', 'NVDA', 'MSFT'],
  QQQ: ['AAPL', 'NVDA', 'MSFT'],
  QQQM: ['AAPL', 'NVDA', 'MSFT'],
  DIA: ['GS', 'UNH', 'MSFT'],
  IWM: ['FTAI', 'SFM', 'INSM'],
  XLK: ['AAPL', 'NVDA', 'MSFT'],
  XLF: ['BRK.B', 'JPM', 'V'],
  XLV: ['LLY', 'UNH', 'JNJ'],
  XLE: ['XOM', 'CVX', 'COP'],
  XLY: ['AMZN', 'TSLA', 'HD'],
  XLP: ['COST', 'PG', 'WMT'],
  XLI: ['GE', 'CAT', 'RTX'],
  XLB: ['LIN', 'SHW', 'FCX'],
  XLU: ['NEE', 'SO', 'DUK'],
  XLRE: ['PLD', 'AMT', 'EQIX'],
  XLC: ['META', 'GOOGL', 'NFLX'],
  VUG: ['AAPL', 'NVDA', 'MSFT'],
  VTV: ['BRK.B', 'JPM', 'XOM'],
  SCHD: ['CSCO', 'VZ', 'KO'],
  VIG: ['AAPL', 'MSFT', 'JPM'],
  MTUM: ['NVDA', 'META', 'AVGO'],
  QUAL: ['MSFT', 'AAPL', 'NVDA'],
  USMV: ['BRK.B', 'WMT', 'RSG'],
  COWZ: ['QUALCOMM', 'VLO', 'COP'],
  MOAT: ['GOOGL', 'DIS', 'GILD'],
  JEPI: ['MSFT', 'AMZN', 'V'],
  JEPQ: ['NVDA', 'AAPL', 'MSFT'],
  SMH: ['NVDA', 'TSM', 'AVGO'],
  SOXX: ['NVDA', 'AVGO', 'AMD'],
  IGV: ['MSFT', 'ORCL', 'CRM'],
  FDN: ['AMZN', 'META', 'NFLX'],
  KRE: ['MTB', 'CFG', 'HBAN'],
  IAI: ['GS', 'MS', 'SCHW'],
  KIE: ['PGR', 'CB', 'TRV'],
  XBI: ['ALNY', 'BMRN', 'MRNA'],
  IHI: ['ABT', 'ISRG', 'BSX'],
  PPH: ['LLY', 'NVO', 'JNJ'],
  ITA: ['GE', 'RTX', 'LMT'],
  IYT: ['UNP', 'UBER', 'UPS'],
  PAVE: ['ETN', 'TT', 'PWR'],
  XHB: ['DHI', 'LEN', 'PHM'],
  XRT: ['CVNA', 'WMT', 'TGT'],
  JETS: ['DAL', 'UAL', 'LUV'],
  XOP: ['EOG', 'FANG', 'DVN'],
  OIH: ['SLB', 'BKR', 'HAL'],
  XME: ['AA', 'HL', 'MP'],
  MOO: ['DE', 'ZTS', 'CTVA'],
  AMLP: ['MPLX', 'WES', 'EPD'],
  AIQ: ['NVDA', 'AVGO', 'PLTR'],
  BOTZ: ['NVDA', 'ISRG', 'ABB'],
  SKYY: ['AMZN', 'MSFT', 'GOOGL'],
  CIBR: ['CRWD', 'PANW', 'FTNT'],
  QTUM: ['IONQ', 'NVDA', 'GOOGL'],
  DTCR: ['EQIX', 'DLR', 'AMT'],
  GRID: ['ABB', 'ETN', 'SCHNEIDER'],
  TAN: ['FSLR', 'ENPH', 'NXT'],
  ICLN: ['FSLR', 'IBDRY', 'VWS'],
  LIT: ['ALB', 'CATL', 'TSLA'],
  DRIV: ['TSLA', 'NVDA', 'TOYOTA'],
  ARKF: ['SHOP', 'COIN', 'SQ'],
  ARKK: ['TSLA', 'COIN', 'ROKU'],
  ARKX: ['KTOS', 'RKLB', 'TRMB'],
  BLOK: ['COIN', 'MSTR', 'MARA'],
  GDX: ['NEM', 'AEM', 'GOLD'],
  SIL: ['WPM', 'PAAS', 'AG'],
  COPX: ['FCX', 'TECK', 'BHP'],
  URA: ['CCJ', 'KAP', 'NXE'],
  KWEB: ['BABA', 'TCEHY', 'PDD'],
  FXI: ['BABA', 'TCEHY', 'MEITUAN'],
  EWT: ['TSM', 'HON HAI', 'MEDIATEK'],
  EWY: ['SAMSUNG', 'SK HYNIX', 'KB'],
  EWJ: ['TOYOTA', 'MUFG', 'SONY'],
  INDA: ['HDFC', 'RELIANCE', 'ICICI'],
  VGK: ['ASML', 'NVO', 'SAP'],
};

export function getEtfTopHoldings(ticker: string): readonly string[] {
  return ETF_TOP_HOLDINGS[ticker.trim().toUpperCase()] ?? [];
}
