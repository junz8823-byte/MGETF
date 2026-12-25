import { useMemo, type CSSProperties, type JSX } from 'react';
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  ExternalLink,
  Layers,
  Newspaper,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import {
  formatDollarVol,
  formatPct,
  formatRvol,
  formatShortTime,
  getDirectionColorVar,
  getHeatCellBg,
} from '../lib/format';
import {
  translateEtfSignals,
  type PlainSignalCard,
  type SignalTone,
} from '../lib/indicators';
import {
  AI_BULLET_TAG_LABELS,
  CATEGORY_MAP,
  ETF_TOP_HOLDINGS,
  FLAG_BADGE_META,
  RETURN_HORIZONS,
  RRG_GROUP_MAP,
} from '../lib/metadata';
import type {
  CategoryId,
  DailySnapshot,
  DashboardTab,
  EtfSnapshot,
  NewsItem,
  RrgGroupId,
} from '../types/dashboard';

export interface TvSignalCockpitProps {
  etf: EtfSnapshot;
  snapshot: DailySnapshot;
  onSelectTicker: (ticker: string, jumpToTerminal?: boolean) => void;
  onNavigateTab: (tab: DashboardTab) => void;
  onJumpToRrg?: (group: RrgGroupId) => void;
}

/**
 * Exact static `top_holdings` map mirrored 1:1 from `config/etfs.json`
 * for all 28 sector, subsector, and thematic ETFs carrying explicit top-3 holdings.
 */
const TOP_HOLDINGS_MAP: Readonly<Record<string, readonly [string, string, string]>> = {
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
  SMH: ['NVDA', 'TSM', 'AVGO'],
  IGV: ['MSFT', 'ORCL', 'CRM'],
  FDN: ['AMZN', 'META', 'NFLX'],
  KRE: ['MTB', 'CFG', 'HBAN'],
  XBI: ['ALNY', 'BMRN', 'MRNA'],
  IHI: ['ABT', 'ISRG', 'BSX'],
  PPH: ['LLY', 'NVO', 'JNJ'],
  ITA: ['GE', 'RTX', 'LMT'],
  XHB: ['DHI', 'LEN', 'PHM'],
  XOP: ['EOG', 'FANG', 'DVN'],
  AIQ: ['NVDA', 'AVGO', 'PLTR'],
  BOTZ: ['NVDA', 'ISRG', 'ABB'],
  SKYY: ['AMZN', 'MSFT', 'GOOGL'],
  CIBR: ['CRWD', 'PANW', 'FTNT'],
  DTCR: ['EQIX', 'DLR', 'AMT'],
  TAN: ['FSLR', 'ENPH', 'NXT'],
  ARKK: ['TSLA', 'COIN', 'ROKU'],
};

const CATEGORY_STRUCTURE_DESC: Record<CategoryId, string> = {
  us_broad: '宽基指数广泛分散覆盖数百至数千只美股成分股，单一公司非系统性风险极低，适合长线底仓配置。',
  us_sectors: '标普 500 一级行业集中持仓，受行业景气周期与头部龙头财报驱动明显。',
  factors_dividend: '按量化选股因子（红利、现金流、动量、低波、质量）规则动态调仓，分散持有篮子股票。',
  fixed_income: '底层持有美国国债、机构 MBS 或企业信用债组合，核心受美联储利率路径、久期与信用利差驱动。',
  commodities_fx: '底层锚定实物贵金属信托、大宗商品期货合约、资源矿企或主权外汇头寸，提供抗通胀与跨资产对冲。',
  global_intl: '覆盖非美发达市场或新兴经济体主权股市，同时受当地企业盈利与美元汇率强弱双重影响。',
  us_subsectors: '聚焦美股高锐度细分产业链赛道，行业贝塔弹性高于宽基，适合顺周期波段与卫星仓配置。',
  themes_crypto: '锚定前沿科技主题或现货数字资产，高成长弹性伴随高波动特征，宜控制单一仓位占比。',
};

const NEWS_CONFIDENCE_WEIGHT: Record<NewsItem['confidence'], number> = {
  high: 3,
  medium: 2,
  none: 1,
};

function getToneBadgeStyles(tone: SignalTone): {
  dotColor: string;
  badgeStyle: CSSProperties;
} {
  switch (tone) {
    case 'up':
      return {
        dotColor: 'var(--up)',
        badgeStyle: {
          color: 'var(--up)',
          backgroundColor: 'var(--up-soft)',
          borderColor: 'var(--up-border)',
        },
      };
    case 'down':
      return {
        dotColor: 'var(--down)',
        badgeStyle: {
          color: 'var(--down)',
          backgroundColor: 'var(--down-soft)',
          borderColor: 'var(--down-border)',
        },
      };
    case 'amber':
      return {
        dotColor: 'var(--amber)',
        badgeStyle: {
          color: 'var(--amber)',
          backgroundColor: 'var(--amber-soft)',
          borderColor: 'var(--amber-border)',
        },
      };
    case 'accent':
      return {
        dotColor: 'var(--accent)',
        badgeStyle: {
          color: 'var(--accent)',
          backgroundColor: 'var(--accent-soft)',
          borderColor: 'var(--accent-border)',
        },
      };
    case 'neutral':
      return {
        dotColor: 'var(--text-muted)',
        badgeStyle: {
          color: 'var(--text-secondary)',
          backgroundColor: 'var(--bg-elevated)',
          borderColor: 'var(--border-subtle)',
        },
      };
  }
}

export function TvSignalCockpit(props: TvSignalCockpitProps): JSX.Element {
  const { etf, snapshot, onSelectTicker, onNavigateTab, onJumpToRrg } = props;

  const signalCards = useMemo(() => translateEtfSignals(etf), [etf]);

  const validEtfSet = useMemo(
    () => new Set(snapshot.etfs.map((item) => item.ticker)),
    [snapshot.etfs],
  );

  // Col 2: Exact config/etfs.json top_holdings + curated reference weights + flags
  const exactTopHoldings = TOP_HOLDINGS_MAP[etf.ticker];
  const referenceHoldings = useMemo(() => {
    if (exactTopHoldings) return [];
    return ETF_TOP_HOLDINGS[etf.ticker] ?? [];
  }, [etf.ticker, exactTopHoldings]);

  const activeFlagBadges = useMemo(() => {
    return etf.flags
      .map((flag) => {
        const meta = FLAG_BADGE_META[flag];
        return meta ? { flag, label: meta.label, tooltip: meta.tooltip } : null;
      })
      .filter((item): item is { flag: EtfSnapshot['flags'][number]; label: string; tooltip: string } =>
        Boolean(item),
      );
  }, [etf.flags]);

  // Col 3: Attributed News & AI Brief bullets matching etf.ticker, with macro AI fallback
  const intelFeed = useMemo(() => {
    const matchedNews = snapshot.news
      .filter((n) => n.tickers.includes(etf.ticker))
      .sort((a, b) => {
        const cw = NEWS_CONFIDENCE_WEIGHT[b.confidence] - NEWS_CONFIDENCE_WEIGHT[a.confidence];
        if (cw !== 0) return cw;
        return new Date(b.published_at).getTime() - new Date(a.published_at).getTime();
      })
      .slice(0, 3);

    const matchedBullets = snapshot.ai_brief.market_bullets
      .filter((b) => b.tickers.includes(etf.ticker))
      .slice(0, 2);

    const hasDirectMatch = matchedNews.length > 0 || matchedBullets.length > 0;

    if (hasDirectMatch) {
      return {
        isMacroFallback: false,
        newsItems: matchedNews,
        aiBullets: matchedBullets,
      };
    }

    // Fallback: latest macro/regime AI brief bullets
    const macroPriority = snapshot.ai_brief.market_bullets.filter(
      (b) => b.tag === 'macro' || b.tag === 'regime',
    );
    const fallbackBullets = (
      macroPriority.length > 0 ? macroPriority : snapshot.ai_brief.market_bullets
    ).slice(0, 2);

    return {
      isMacroFallback: true,
      newsItems: [] as NewsItem[],
      aiBullets: fallbackBullets,
    };
  }, [etf.ticker, snapshot.news, snapshot.ai_brief.market_bullets]);

  const catMeta = CATEGORY_MAP[etf.category];
  const rrgGroupMeta = etf.rrg_group ? RRG_GROUP_MAP[etf.rrg_group] : null;
  const pos52wPct =
    etf.valuation.pos_52w !== null
      ? Math.max(0, Math.min(100, Math.round(etf.valuation.pos_52w * 100)))
      : null;

  const rsiVal = etf.valuation.rsi_14;
  const rsiZoneLabel =
    rsiVal === null ? '暂缺' : rsiVal >= 70 ? '超买' : rsiVal <= 30 ? '超卖' : '常态';
  const rsiZoneColor =
    rsiVal === null
      ? 'var(--text-muted)'
      : rsiVal >= 70
        ? 'var(--amber)'
        : rsiVal <= 30
          ? 'var(--accent)'
          : 'var(--text-secondary)';

  const handleRotationCardClick = () => {
    if (!etf.rrg_group) return;
    if (onJumpToRrg) {
      onJumpToRrg(etf.rrg_group);
    } else {
      onNavigateTab('heatmap');
    }
  };

  const renderSignalCard = (card: PlainSignalCard) => {
    const { dotColor, badgeStyle } = getToneBadgeStyles(card.tone);
    const isClickableRotation = card.key === 'rotation' && etf.rrg_group !== null;

    const innerContent = (
      <>
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: dotColor }}
            />
            <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
              {card.title}
            </span>
          </div>

          <span
            className="inline-flex shrink-0 items-center gap-0.5 rounded-[3px] border px-1.5 py-0.5 text-[10px] font-semibold leading-none"
            style={badgeStyle}
          >
            <span>{card.badge}</span>
            {isClickableRotation ? <ArrowUpRight className="h-2.5 w-2.5 shrink-0" /> : null}
          </span>
        </div>

        <div className="mt-1.5 flex items-center justify-between gap-2">
          <span className="font-mono-num text-[12px] font-semibold text-[var(--text-primary)]">
            {card.metric}
          </span>
          {isClickableRotation && rrgGroupMeta ? (
            <span className="text-[10px] font-medium text-[var(--accent)]">
              {rrgGroupMeta.short_zh} RRG ↗
            </span>
          ) : null}
        </div>

        <p className="mt-1 text-[11px] leading-[1.45] text-[var(--text-secondary)]">
          {card.summary}
        </p>
      </>
    );

    if (isClickableRotation) {
      return (
        <button
          key={card.key}
          type="button"
          onClick={handleRotationCardClick}
          className="flex w-full flex-col bg-[var(--bg-surface)] p-3 text-left transition-colors hover:bg-[var(--bg-hover)]"
          title={`点击跳转至「${rrgGroupMeta?.name_zh ?? '板块轮动'}」四象限 RRG 图`}
        >
          {innerContent}
        </button>
      );
    }

    return (
      <div key={card.key} className="flex flex-col bg-[var(--bg-surface)] p-3">
        {innerContent}
      </div>
    );
  };

  return (
    <section className="flex w-full flex-col gap-2" aria-label={`${etf.ticker} 小白看盘信号驾驶舱`}>
      {/* Row 1: 4 Crisp Docked Beginner Plain-Chinese Signal Cards */}
      <div className="grid grid-cols-1 gap-px overflow-hidden rounded-[4px] border border-[var(--border-subtle)] bg-[var(--border-subtle)] sm:grid-cols-2 xl:grid-cols-4">
        {signalCards.map(renderSignalCard)}
      </div>

      {/* Row 2: 3-Column TradingView Detail Cockpit Grid */}
      <div className="grid grid-cols-1 gap-px overflow-hidden rounded-[4px] border border-[var(--border-subtle)] bg-[var(--border-subtle)] lg:grid-cols-3">
        {/* Column 1: Multi-Horizon Performance Matrix + 52W/Turnover/RVOL/RSI */}
        <div className="flex flex-col justify-between bg-[var(--bg-surface)] p-3">
          <div>
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                <BarChart3 className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>多周期涨跌与量价指标</span>
              </div>
              <span className="font-mono-num text-[10px] text-[var(--text-muted)]">
                截至 {etf.as_of_date}
              </span>
            </div>

            {/* 1D / 5D / 1M / 3M / YTD / 1Y Matrix */}
            <div className="grid grid-cols-3 gap-1.5">
              {RETURN_HORIZONS.map((h) => {
                const val = etf.ret[h.id];
                return (
                  <div
                    key={h.id}
                    className="flex flex-col rounded-[3px] border border-[var(--border-subtle)] px-2 py-1.5"
                    style={{ backgroundColor: getHeatCellBg(val, h.id) }}
                  >
                    <span className="font-mono-num text-[10px] font-medium text-[var(--text-muted)]">
                      {h.label}
                    </span>
                    <span
                      className="font-mono-num mt-0.5 text-xs font-semibold"
                      style={{ color: getDirectionColorVar(val) }}
                    >
                      {formatPct(val)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 52W水位 / 成交额 / 量比 / RSI(14) */}
          <div className="mt-3 space-y-2 border-t border-[var(--border-subtle)] pt-2.5">
            <div>
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-[var(--text-muted)]">52W水位</span>
                <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                  {pos52wPct !== null ? `${pos52wPct}%` : '—'}
                  {etf.valuation.dd_52w !== null ? (
                    <span className="ml-1.5 font-normal text-[var(--text-secondary)]">
                      (回撤 {formatPct(etf.valuation.dd_52w, false)})
                    </span>
                  ) : null}
                </span>
              </div>
              <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                <div
                  className="h-full rounded-full transition-all"
                  style={{
                    width: `${pos52wPct ?? 0}%`,
                    backgroundColor:
                      pos52wPct !== null && pos52wPct <= 30
                        ? 'var(--accent)'
                        : pos52wPct !== null && pos52wPct >= 85
                          ? 'var(--up)'
                          : 'var(--cyan)',
                  }}
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-0.5 text-[11px]">
              <div className="flex flex-col">
                <span className="text-[10px] text-[var(--text-muted)]">成交额</span>
                <span className="font-mono-num mt-0.5 font-semibold text-[var(--text-primary)]">
                  {formatDollarVol(etf.volume_flow.dollar_vol)}
                </span>
              </div>

              <div className="flex flex-col">
                <span className="text-[10px] text-[var(--text-muted)]">量比 (RVOL)</span>
                <span
                  className="font-mono-num mt-0.5 font-semibold"
                  style={{
                    color:
                      (etf.volume_flow.rvol ?? 0) >= 1.5
                        ? 'var(--amber)'
                        : 'var(--text-primary)',
                  }}
                >
                  {formatRvol(etf.volume_flow.rvol)}
                </span>
              </div>

              <div className="flex flex-col">
                <span className="text-[10px] text-[var(--text-muted)]">RSI(14)</span>
                <div className="mt-0.5 flex items-center gap-1">
                  <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                    {rsiVal !== null ? rsiVal.toFixed(1) : '—'}
                  </span>
                  <span className="text-[10px] font-medium" style={{ color: rsiZoneColor }}>
                    {rsiZoneLabel}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Column 2: Top 3 Core Holdings + Special Characteristic Flag Badges + Category/Pool Profile */}
        <div className="flex flex-col justify-between bg-[var(--bg-surface)] p-3">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                <Layers className="h-3.5 w-3.5 text-[var(--cyan)]" />
                <span>前 3 大重仓与底层属性</span>
              </div>
              <span className="rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]">
                {etf.pool === 'core' ? '核心120池' : '扩展观察池'}
              </span>
            </div>

            {/* Category & RRG Group Classification Strip */}
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {catMeta ? (
                <span className="inline-flex items-center gap-1 rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-medium text-[var(--text-primary)]">
                  <span className="font-mono-num text-[10px] text-[var(--accent)]">
                    {catMeta.layer}
                  </span>
                  <span>{catMeta.name_zh}</span>
                </span>
              ) : null}

              {rrgGroupMeta ? (
                <button
                  type="button"
                  onClick={handleRotationCardClick}
                  className="tv-pill h-[22px] px-1.5 text-[10px]"
                  title="跳转查看所属板块轮动轨迹"
                >
                  <span>轮动组: {rrgGroupMeta.short_zh}</span>
                  <ArrowUpRight className="h-2.5 w-2.5 shrink-0" />
                </button>
              ) : null}
            </div>

            {/* Exact Top 3 Holdings from config/etfs.json OR Broad/Bond/Commodity Underlying Description */}
            {exactTopHoldings ? (
              <div className="space-y-1.5">
                <span className="text-[10px] font-medium text-[var(--text-muted)]">
                  前三大核心重仓成分股（SSOT 披露锚）
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {exactTopHoldings.map((holding, index) => (
                    <div
                      key={holding}
                      className="flex items-center justify-between rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2 py-1.5"
                    >
                      <span className="font-mono-num text-[10px] text-[var(--text-muted)]">
                        #{index + 1}
                      </span>
                      <span className="font-mono-num text-xs font-bold text-[var(--text-primary)]">
                        {holding}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-1.5 rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-2">
                <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  {CATEGORY_STRUCTURE_DESC[etf.category]}
                </p>
                {referenceHoldings.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1 pt-0.5">
                    <span className="text-[10px] text-[var(--text-muted)]">代表权重参考:</span>
                    {referenceHoldings.map((sym) => (
                      <span
                        key={sym}
                        className="font-mono-num rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--text-primary)]"
                      >
                        {sym}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            )}
          </div>

          {/* Special Characteristic Flag Badges & Risk Notices */}
          <div className="mt-3 border-t border-[var(--border-subtle)] pt-2.5">
            {activeFlagBadges.length > 0 ? (
              <div className="space-y-1.5">
                {activeFlagBadges.map((item) => (
                  <div
                    key={item.flag}
                    className="flex items-start gap-1.5 rounded-[3px] border border-[var(--amber-border)] bg-[var(--amber-soft)] px-2 py-1.5"
                  >
                    <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--amber)]" />
                    <div className="min-w-0 text-[11px] leading-snug">
                      <span className="font-semibold text-[var(--amber)]">{item.label}：</span>
                      <span className="text-[var(--text-secondary)]">{item.tooltip}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                <Activity className="h-3.5 w-3.5 shrink-0 text-[var(--ok)]" />
                <span>标准现货/指数复制型 ETF · 无期货展期或期权封顶损耗标记</span>
              </div>
            )}
          </div>
        </div>

        {/* Column 3: Attributed News & AI Brief Bullets */}
        <div className="flex flex-col justify-between bg-[var(--bg-surface)] p-3">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                <Newspaper className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>关联快讯与早报解读</span>
              </div>

              <span
                className="rounded-[3px] border px-1.5 py-0.5 text-[10px] font-medium"
                style={
                  intelFeed.isMacroFallback
                    ? {
                        color: 'var(--text-secondary)',
                        backgroundColor: 'var(--bg-subtle)',
                        borderColor: 'var(--border-subtle)',
                      }
                    : {
                        color: 'var(--accent)',
                        backgroundColor: 'var(--accent-soft)',
                        borderColor: 'var(--accent-border)',
                      }
                }
              >
                {intelFeed.isMacroFallback ? '宏观早报联动' : `${etf.ticker} 专属归因`}
              </span>
            </div>

            <div className="space-y-2">
              {/* Matched or Fallback AI Brief Bullets */}
              {intelFeed.aiBullets.map((bullet, idx) => (
                <div
                  key={`${bullet.tag}-${idx}`}
                  className="rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-2"
                >
                  <div className="mb-1 flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--accent-border)] bg-[var(--accent-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent)]">
                      <Sparkles className="h-2.5 w-2.5 shrink-0" />
                      <span>{AI_BULLET_TAG_LABELS[bullet.tag]}</span>
                    </span>

                    {bullet.tickers
                      .filter((t) => validEtfSet.has(t))
                      .slice(0, 5)
                      .map((t) => (
                        <button
                          key={t}
                          type="button"
                          data-active={t === etf.ticker}
                          onClick={() => onSelectTicker(t, true)}
                          className="tv-pill font-mono-num h-[18px] px-1.5 text-[10px]"
                        >
                          {t}
                        </button>
                      ))}
                  </div>
                  <p className="text-[11px] leading-relaxed text-[var(--text-primary)]">
                    {bullet.text}
                  </p>
                </div>
              ))}

              {/* Attributed News Items with External Links & Ticker Chips */}
              {intelFeed.newsItems.map((news) => (
                <div
                  key={news.id}
                  className="rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-2"
                >
                  <a
                    href={news.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex items-start justify-between gap-1.5 text-[11px] font-medium leading-snug text-[var(--text-primary)] transition-colors hover:text-[var(--accent)] no-underline"
                  >
                    <span className="line-clamp-2">{news.title_zh || news.title_en}</span>
                    <ExternalLink className="mt-0.5 h-3 w-3 shrink-0 text-[var(--text-muted)] transition-colors group-hover:text-[var(--accent)]" />
                  </a>

                  {news.summary_zh ? (
                    <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                      {news.summary_zh}
                    </p>
                  ) : null}

                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-1.5">
                    <div className="flex flex-wrap items-center gap-1">
                      {news.tickers
                        .filter((t) => validEtfSet.has(t))
                        .slice(0, 4)
                        .map((t) => (
                          <button
                            key={t}
                            type="button"
                            data-active={t === etf.ticker}
                            onClick={() => onSelectTicker(t, true)}
                            className="tv-pill font-mono-num h-[18px] px-1.5 text-[10px]"
                          >
                            {t}
                          </button>
                        ))}
                    </div>

                    <span className="font-mono-num text-[10px] text-[var(--text-muted)]">
                      {news.source} · {formatShortTime(news.published_at)}
                    </span>
                  </div>
                </div>
              ))}

              {/* Ultimate fallback if both news & market_bullets happen to be empty */}
              {intelFeed.aiBullets.length === 0 && intelFeed.newsItems.length === 0 ? (
                <div className="rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-2.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  {snapshot.ai_brief.macro_commentary ||
                    '今日暂无该标的单独归因快讯，市场整体按宏观流动性与基准趋势常态运行。'}
                </div>
              ) : null}
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-[var(--border-subtle)] pt-2">
            <span className="text-[10px] text-[var(--text-muted)]">
              点击代码胶囊可原地切换上方 K 线
            </span>
            <button
              type="button"
              onClick={() => onNavigateTab('macro')}
              className="inline-flex items-center gap-0.5 text-[11px] font-medium text-[var(--accent)] transition-colors hover:text-[var(--text-primary)]"
            >
              <span>完整宏观早报</span>
              <ArrowUpRight className="h-3 w-3 shrink-0" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
