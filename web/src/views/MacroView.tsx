import { useMemo, useState, type JSX } from 'react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  BarChart3,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Gauge,
  Globe,
  GlobeLock,
  Landmark,
  Newspaper,
  Sparkles,
} from 'lucide-react';
import type {
  AiBulletTag,
  CategoryId,
  DailySnapshot,
  EtfSnapshot,
  ReturnHorizon,
} from '../types/dashboard';
import {
  AI_BULLET_TAG_LABELS,
  CATEGORY_MAP,
  CROSS_ASSET_CATEGORIES,
  MACRO_DESCRIPTIONS,
  MACRO_SOURCE_LABELS,
  REGIME_META,
  RETURN_HORIZONS,
  VIX_ZONE_META,
} from '../lib/metadata';
import {
  formatBp,
  formatPct,
  formatPrice,
  formatShortTime,
  formatSigned,
  formatUsdMillions,
  getDirectionColorVar,
  getHeatCellBg,
  selectTopNews,
} from '../lib/format';
import { useChartTheme } from '../hooks/useThemeTokens';
import { EChartBox } from '../components/EChartBox';
import { TickerPill } from '../components/Primitives';
import type { EChartsCoreOption } from '../lib/echarts';

export interface MacroViewProps {
  snapshot: DailySnapshot;
  etfMap: Map<string, EtfSnapshot>;
  onSelectTicker: (ticker: string, jumpToTerminal?: boolean) => void;
}

const REGIME_FACTORS: ReadonlyArray<{
  key: Exclude<keyof DailySnapshot['market_regime']['score'], 'total'>;
  label: string;
  desc: string;
  linkedTicker?: string;
}> = [
  { key: 'spy', label: 'SPY 大盘趋势', desc: '标普 500 年线与动量', linkedTicker: 'SPY' },
  { key: 'qqq_vs_xlp', label: 'QQQ/XLP 进攻比', desc: '纳指成长相对必选防御', linkedTicker: 'QQQ' },
  { key: 'iwm', label: 'IWM 小盘广度', desc: '罗素 2000 内生赚钱效应', linkedTicker: 'IWM' },
  { key: 'vix', label: 'VIX 恐慌隐波', desc: '期权隐含波动率压力锚' },
  { key: 'hyg_vs_ief', label: 'HYG/IEF 信用偏好', desc: '高收益债相对国债利差', linkedTicker: 'HYG' },
];

function getBulletTagStyle(tag: AiBulletTag): { bg: string; color: string; border: string } {
  switch (tag) {
    case 'regime':
      return { bg: 'var(--accent-soft)', color: 'var(--accent)', border: 'var(--accent-border)' };
    case 'theme':
      return { bg: 'var(--up-soft)', color: 'var(--up)', border: 'var(--up-border)' };
    case 'sector':
      return { bg: 'var(--cyan-soft)', color: 'var(--cyan)', border: 'var(--cyan-border)' };
    case 'macro':
      return { bg: 'var(--amber-soft)', color: 'var(--amber-text)', border: 'var(--amber-border)' };
    case 'anomaly':
      return { bg: 'var(--amber-soft)', color: 'var(--amber-text)', border: 'var(--amber-border)' };
    case 'risk':
      return { bg: 'var(--down-soft)', color: 'var(--down)', border: 'var(--down-border)' };
  }
}

export function MacroView(props: MacroViewProps): JSX.Element {
  const { snapshot, etfMap, onSelectTicker } = props;
  const chartTheme = useChartTheme();

  const [assetFilter, setAssetFilter] = useState<'all' | CategoryId>('all');
  const [expandCrossAsset, setExpandCrossAsset] = useState(false);
  const [sortHorizon, setSortHorizon] = useState<ReturnHorizon>('1d');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [mobileHorizon, setMobileHorizon] = useState<ReturnHorizon>('1m');
  const [cryptoAsset, setCryptoAsset] = useState<'btc' | 'eth'>('btc');
  const [showAllNews, setShowAllNews] = useState(false);

  const handleJumpTicker = (ticker: string) => {
    onSelectTicker(ticker, true);
  };

  const indexMap = useMemo(
    () => new Map(snapshot.market_regime.indices.map((idx) => [idx.ticker, idx])),
    [snapshot.market_regime.indices],
  );
  const vix = indexMap.get('^VIX');
  const tnx = indexMap.get('^TNX');
  const irx = indexMap.get('^IRX');
  const spread10y3m = snapshot.market_regime.spread_10y_3m_pct;

  const regimeMeta = REGIME_META[snapshot.market_regime.label];
  const regimeToneStyles: Record<
    typeof regimeMeta.tone,
    { bg: string; color: string; border: string }
  > = {
    up: { bg: 'var(--up-soft)', color: 'var(--up)', border: 'var(--up-border)' },
    down: { bg: 'var(--down-soft)', color: 'var(--down)', border: 'var(--down-border)' },
    amber: { bg: 'var(--amber-soft)', color: 'var(--amber-text)', border: 'var(--amber-border)' },
    neutral: {
      bg: 'var(--bg-elevated)',
      color: 'var(--text-secondary)',
      border: 'var(--border-subtle)',
    },
  };
  const regimeStyle = regimeToneStyles[regimeMeta.tone];

  // Score meter normalized from [-5, +5] -> [0%, 100%]
  const totalScore = snapshot.market_regime.score.total;
  const meterPct = Math.max(0, Math.min(100, ((totalScore + 5) / 10) * 100));

  // AI brief & News lookups
  const newsMap = useMemo(
    () => new Map(snapshot.news.map((n) => [n.id, n])),
    [snapshot.news],
  );
  const topNews = useMemo(
    () => selectTopNews(snapshot.news, etfMap, 6, 2),
    [snapshot.news, etfMap],
  );
  const displayedNews = showAllNews ? snapshot.news : topNews;

  const aiStatus = snapshot.meta.data_health.ai.status;
  const aiBadgeLabel =
    aiStatus === 'fallback_template_no_key'
      ? '零 Key 规则简报'
      : aiStatus === 'fallback_template_error'
        ? '规则降级简报'
        : snapshot.meta.data_health.ai.model;

  // Cross-asset matrix
  const crossAssetEtfs = useMemo(() => {
    const allowed = new Set<CategoryId>(CROSS_ASSET_CATEGORIES);
    const list = snapshot.etfs.filter((e) => {
      if (e.pool !== 'core') return false;
      if (assetFilter === 'all') return allowed.has(e.category);
      return e.category === assetFilter;
    });
    return list.sort((a, b) => {
      const va = a.ret[sortHorizon] ?? -9999;
      const vb = b.ret[sortHorizon] ?? -9999;
      return sortDir === 'desc' ? vb - va : va - vb;
    });
  }, [snapshot.etfs, assetFilter, sortHorizon, sortDir]);

  const displayedCrossAsset = useMemo(() => {
    if (assetFilter !== 'all' || expandCrossAsset) return crossAssetEtfs;
    return crossAssetEtfs.slice(0, 16);
  }, [crossAssetEtfs, assetFilter, expandCrossAsset]);

  const handleSort = (h: ReturnHorizon) => {
    if (sortHorizon === h) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortHorizon(h);
      setSortDir('desc');
    }
  };

  // Aux flows
  const ici = snapshot.aux_flows.ici_weekly;
  const farside = snapshot.aux_flows.farside;
  const showIci = ici.status !== 'unavailable' && Boolean(ici.latest);
  const showFarside = farside.status !== 'unavailable' && Boolean(farside.btc || farside.eth);
  const activeCrypto =
    cryptoAsset === 'btc' ? farside.btc ?? farside.eth : farside.eth ?? farside.btc;

  const iciChartOption = useMemo<EChartsCoreOption>(() => {
    const hist = ici.history_4w ?? [];
    const dates = hist.map((w) => w.week_ending.slice(5));
    const totals = hist.map((w) => w.total ?? 0);
    const equityDom = hist.map((w) => w.equity_domestic ?? 0);
    const bondTax = hist.map((w) => w.bond_taxable ?? 0);

    return {
      animationDuration: 220,
      backgroundColor: 'transparent',
      color: [chartTheme.up, chartTheme.accent, chartTheme.ma200],
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: chartTheme.tooltipBg,
        borderColor: chartTheme.tooltipBorder,
        borderWidth: 1,
        textStyle: { color: chartTheme.textPrimary, fontSize: 12 },
        valueFormatter: (v: unknown) =>
          typeof v === 'number' ? formatUsdMillions(v, true) : '—',
      },
      legend: {
        top: 0,
        right: 0,
        itemWidth: 10,
        itemHeight: 8,
        textStyle: { color: chartTheme.textSecondary, fontSize: 11 },
      },
      grid: { left: 48, right: 12, top: 30, bottom: 22 },
      xAxis: {
        type: 'category',
        data: dates,
        axisLine: { lineStyle: { color: chartTheme.axisLine } },
        axisLabel: {
          color: chartTheme.textSecondary,
          fontSize: 11,
          fontFamily: "'JetBrains Mono', ui-monospace, monospace",
        },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: chartTheme.gridLine } },
        axisLabel: {
          color: chartTheme.textMuted,
          fontSize: 10.5,
          fontFamily: "'JetBrains Mono', ui-monospace, monospace",
          formatter: (v: number) =>
            Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(0)}B` : `${v}M`,
        },
      },
      series: [
        {
          name: '总净流入',
          type: 'bar',
          barMaxWidth: 16,
          itemStyle: {
            borderRadius: [2, 2, 0, 0],
            color: (params: { value?: unknown }) =>
              Number(params.value ?? 0) >= 0 ? chartTheme.up : chartTheme.down,
          },
          data: totals,
        },
        {
          name: '美国股票',
          type: 'bar',
          barMaxWidth: 13,
          itemStyle: { borderRadius: [2, 2, 0, 0], color: chartTheme.accent },
          data: equityDom,
        },
        {
          name: '应税债券',
          type: 'bar',
          barMaxWidth: 13,
          itemStyle: { borderRadius: [2, 2, 0, 0], color: chartTheme.ma200 },
          data: bondTax,
        },
      ],
    };
  }, [ici.history_4w, chartTheme]);

  const farsideChartOption = useMemo<EChartsCoreOption>(() => {
    const pts = activeCrypto?.series_10d ?? [];
    return {
      animationDuration: 220,
      backgroundColor: 'transparent',
      color: [chartTheme.up, chartTheme.down],
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: chartTheme.tooltipBg,
        borderColor: chartTheme.tooltipBorder,
        borderWidth: 1,
        textStyle: { color: chartTheme.textPrimary, fontSize: 12 },
        valueFormatter: (v: unknown) =>
          typeof v === 'number' ? formatUsdMillions(v, true) : '—',
      },
      grid: { left: 46, right: 12, top: 14, bottom: 22 },
      xAxis: {
        type: 'category',
        data: pts.map((p) => p.date.slice(5)),
        axisLine: { lineStyle: { color: chartTheme.axisLine } },
        axisLabel: {
          color: chartTheme.textSecondary,
          fontSize: 10.5,
          fontFamily: "'JetBrains Mono', ui-monospace, monospace",
        },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: chartTheme.gridLine } },
        axisLabel: {
          color: chartTheme.textMuted,
          fontSize: 10.5,
          fontFamily: "'JetBrains Mono', ui-monospace, monospace",
          formatter: (v: number) => `${v}M`,
        },
      },
      series: [
        {
          name: `${cryptoAsset.toUpperCase()} 现货净流向`,
          type: 'bar',
          barMaxWidth: 20,
          data: pts.map((p) => ({
            value: p.total,
            itemStyle: {
              color: p.total >= 0 ? chartTheme.up : chartTheme.down,
              borderRadius: p.total >= 0 ? [2, 2, 0, 0] : [0, 0, 2, 2],
            },
          })),
        },
      ],
    };
  }, [activeCrypto, cryptoAsset, chartTheme]);

  return (
    <div className="space-y-3 p-2.5 sm:p-3">
      {/* 1. 5-FACTOR MARKET REGIME DASHBOARD + SPOT INDICES */}
      <section className="space-y-3" aria-label="五维市场环境温度计与即期指数">
        {/* 5-Factor Market Regime Dashboard */}
        <div className="tv-pane overflow-hidden">
          <div className="px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Gauge className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
              <h2 className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                五维市场风险温度计
              </h2>
              <span
                className="inline-flex items-center rounded-[2px] border px-1.5 py-0.5 font-mono-num text-[11px] font-bold"
                style={{
                  backgroundColor: regimeStyle.bg,
                  borderColor: regimeStyle.border,
                  color: regimeStyle.color,
                }}
              >
                {regimeMeta.enLabel} · {regimeMeta.label}
              </span>
              <span className="hidden md:inline text-xs text-[var(--text-secondary)] truncate">
                {snapshot.market_regime.summary_tag}
              </span>
            </div>

            {/* Score Meter (-5 .. +5) */}
            <div className="flex items-center gap-2 shrink-0">
              <span className="text-[11px] text-[var(--text-muted)]">综合评分</span>
              <div className="w-24 h-2 rounded-[2px] bg-[var(--bg-canvas)] border border-[var(--border-subtle)] overflow-hidden">
                <div
                  className="h-full transition-[width] duration-200"
                  style={{
                    width: `${meterPct}%`,
                    backgroundColor: regimeStyle.color,
                  }}
                />
              </div>
              <span
                className="font-mono-num text-xs font-bold"
                style={{ color: regimeStyle.color }}
              >
                {totalScore > 0 ? `+${totalScore}` : totalScore} / 5
              </span>
            </div>
          </div>

          {/* 5 Factor Tiles */}
          <div className="p-2.5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
            {REGIME_FACTORS.map((f) => {
              const val = snapshot.market_regime.score[f.key];
              const tone =
                val > 0
                  ? { bg: 'var(--up-soft)', border: 'var(--up-border)', color: 'var(--up)', tag: '偏多 +1' }
                  : val < 0
                    ? { bg: 'var(--down-soft)', border: 'var(--down-border)', color: 'var(--down)', tag: '偏空 -1' }
                    : { bg: 'var(--bg-elevated)', border: 'var(--border-subtle)', color: 'var(--text-secondary)', tag: '中性 0' };
              const canJump = Boolean(f.linkedTicker && etfMap.has(f.linkedTicker));

              const content = (
                <>
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                      {f.label}
                    </span>
                    <span
                      className="shrink-0 rounded-[2px] border px-1.5 py-0.5 font-mono-num text-[10px] font-bold leading-none"
                      style={{
                        backgroundColor: tone.bg,
                        borderColor: tone.border,
                        color: tone.color,
                      }}
                    >
                      {tone.tag}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between gap-1 text-[10px] text-[var(--text-muted)]">
                    <span className="truncate">{f.desc}</span>
                    {canJump && (
                      <span className="font-mono-num text-[var(--accent)] shrink-0">
                        {f.linkedTicker} →
                      </span>
                    )}
                  </div>
                </>
              );

              return canJump ? (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => handleJumpTicker(f.linkedTicker!)}
                  className="rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-2.5 text-left transition-colors hover:bg-[var(--bg-hover)] hover:border-[var(--border-strong)]"
                >
                  {content}
                </button>
              ) : (
                <div
                  key={f.key}
                  className="rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-2.5"
                >
                  {content}
                </div>
              );
            })}
          </div>
        </div>

        {/* 4 Spot Indices & 10Y-3M Inversion Spread */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {/* ^VIX */}
          <div className="tv-pane p-3">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-xs font-medium text-[var(--text-secondary)] truncate">
                VIX 恐慌锚 <span className="font-mono-num text-[var(--text-muted)]">^VIX</span>
              </span>
              {vix && (
                <span
                  className="rounded-[2px] border px-1.5 py-0.5 text-[10px] font-semibold leading-none shrink-0"
                  style={
                    VIX_ZONE_META[vix.level_zone].tone === 'ok'
                      ? { backgroundColor: 'var(--ok-soft)', borderColor: 'var(--ok-border)', color: 'var(--ok)' }
                      : VIX_ZONE_META[vix.level_zone].tone === 'amber'
                        ? { backgroundColor: 'var(--amber-soft)', borderColor: 'var(--amber-border)', color: 'var(--amber-text)' }
                        : VIX_ZONE_META[vix.level_zone].tone === 'danger'
                          ? { backgroundColor: 'var(--danger-soft)', borderColor: 'var(--danger-border)', color: 'var(--danger)' }
                          : { backgroundColor: 'var(--bg-elevated)', borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }
                  }
                >
                  {VIX_ZONE_META[vix.level_zone].label}
                </span>
              )}
            </div>
            <div className="mt-2 flex flex-wrap items-baseline justify-between gap-1">
              <span className="font-mono-num text-lg sm:text-xl font-bold text-[var(--text-primary)]">
                {vix?.value !== null && vix?.value !== undefined ? vix.value.toFixed(2) : '—'}
              </span>
              <span
                className="font-mono-num text-[11px] font-medium"
                style={{ color: getDirectionColorVar(vix?.chg_abs) }}
              >
                {formatSigned(vix?.chg_abs, 2)} ({formatPct(vix?.chg_pct)})
              </span>
            </div>
          </div>

          {/* ^TNX */}
          <div className="tv-pane p-3">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-xs font-medium text-[var(--text-secondary)] truncate">
                10Y 美债即期 <span className="font-mono-num text-[var(--text-muted)]">^TNX</span>
              </span>
              {etfMap.has('IEF') && (
                <TickerPill ticker="IEF" size="xs" onClick={handleJumpTicker} />
              )}
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-1">
              <span className="font-mono-num text-lg sm:text-xl font-bold text-[var(--text-primary)]">
                {tnx?.value !== null && tnx?.value !== undefined ? `${tnx.value.toFixed(2)}%` : '—'}
              </span>
              <span
                className="font-mono-num text-xs font-medium"
                style={{ color: getDirectionColorVar(tnx?.chg_bp) }}
              >
                {formatBp(tnx?.chg_bp)}
              </span>
            </div>
          </div>

          {/* ^IRX */}
          <div className="tv-pane p-3">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-xs font-medium text-[var(--text-secondary)] truncate">
                3M 美债即期 <span className="font-mono-num text-[var(--text-muted)]">^IRX</span>
              </span>
              {etfMap.has('SGOV') && (
                <TickerPill ticker="SGOV" size="xs" onClick={handleJumpTicker} />
              )}
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-1">
              <span className="font-mono-num text-lg sm:text-xl font-bold text-[var(--text-primary)]">
                {irx?.value !== null && irx?.value !== undefined ? `${irx.value.toFixed(2)}%` : '—'}
              </span>
              <span
                className="font-mono-num text-xs font-medium"
                style={{ color: getDirectionColorVar(irx?.chg_bp) }}
              >
                {formatBp(irx?.chg_bp)}
              </span>
            </div>
          </div>

          {/* 10Y - 3M Inversion Spread */}
          <div className="tv-pane p-3">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-xs font-medium text-[var(--text-secondary)] truncate">
                10Y-3M 利差斜率
              </span>
              <span
                className="rounded-[2px] border px-1.5 py-0.5 text-[10px] font-semibold leading-none shrink-0"
                style={
                  spread10y3m !== null && spread10y3m < 0
                    ? {
                        backgroundColor: 'var(--amber-soft)',
                        borderColor: 'var(--amber-border)',
                        color: 'var(--amber-text)',
                      }
                    : {
                        backgroundColor: 'var(--ok-soft)',
                        borderColor: 'var(--ok-border)',
                        color: 'var(--ok)',
                      }
                }
              >
                {spread10y3m === null ? '—' : spread10y3m < 0 ? '收益率倒挂' : '正斜率正常'}
              </span>
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-1">
              <span className="font-mono-num text-lg sm:text-xl font-bold text-[var(--text-primary)]">
                {spread10y3m !== null ? formatSigned(spread10y3m, 2, '%') : '—'}
              </span>
              {etfMap.has('TLT') && (
                <TickerPill ticker="TLT" size="xs" onClick={handleJumpTicker} />
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 2. DAILY STRUCTURED MARKET BRIEFING + 7 FRED / TREASURY MACRO ANCHORS */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
        {/* Left 5 Cols: Daily AI / Rule Market Briefing */}
        <div className="tv-pane lg:col-span-5 flex flex-col overflow-hidden" aria-label="每日结构化市场早报">
          <div className="px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
              <h2 className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                每日结构化收盘早报
              </h2>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span
                className="rounded-[2px] border px-1.5 py-0.5 font-mono-num text-[10px]"
                style={{
                  backgroundColor: snapshot.ai_brief.is_fallback
                    ? 'var(--bg-elevated)'
                    : 'var(--accent-soft)',
                  borderColor: snapshot.ai_brief.is_fallback
                    ? 'var(--border-subtle)'
                    : 'var(--accent-border)',
                  color: snapshot.ai_brief.is_fallback
                    ? 'var(--text-secondary)'
                    : 'var(--accent)',
                }}
              >
                {aiBadgeLabel}
              </span>
              <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
                {snapshot.meta.as_of_date}
              </span>
            </div>
          </div>

          <div className="p-3 flex-1 divide-y divide-[var(--border-hairline)]">
            {snapshot.ai_brief.market_bullets.map((bullet, idx) => {
              const tStyle = getBulletTagStyle(bullet.tag);
              return (
                <div key={idx} className="py-2.5 first:pt-0 last:pb-0 space-y-1.5">
                  <div className="flex items-start gap-2">
                    <span
                      className="mt-0.5 shrink-0 rounded-[2px] border px-1.5 py-0.5 text-[10px] font-semibold leading-none"
                      style={{
                        backgroundColor: tStyle.bg,
                        borderColor: tStyle.border,
                        color: tStyle.color,
                      }}
                    >
                      {AI_BULLET_TAG_LABELS[bullet.tag]}
                    </span>
                    <p className="text-xs leading-relaxed text-[var(--text-primary)]">
                      {bullet.text}
                    </p>
                  </div>

                  {(bullet.tickers.length > 0 || bullet.evidence_news_ids.length > 0) && (
                    <div className="flex flex-wrap items-center gap-1.5 pl-0 sm:pl-14">
                      {bullet.tickers.map((t) => (
                        <TickerPill
                          key={t}
                          ticker={t}
                          size="xs"
                          onClick={etfMap.has(t) ? handleJumpTicker : undefined}
                        />
                      ))}
                      {bullet.evidence_news_ids.map((nid) => {
                        const n = newsMap.get(nid);
                        if (!n) return null;
                        return (
                          <a
                            key={nid}
                            href={n.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={`${n.source}: ${n.title_zh ?? n.title_en}`}
                            className="inline-flex items-center gap-0.5 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono-num text-[10px] text-[var(--text-muted)] hover:border-[var(--accent)] hover:text-[var(--text-primary)] transition-colors"
                          >
                            [{nid} {n.source}]
                            <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Macro Commentary & Disclaimer Footer */}
          <div className="px-3 py-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)] space-y-1.5">
            <div className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
              <span className="font-semibold text-[var(--text-primary)]">宏观利率综述：</span>
              {snapshot.ai_brief.macro_commentary}
            </div>
            <div className="text-[10px] text-[var(--text-muted)]">
              {snapshot.ai_brief.disclaimer}
            </div>
          </div>
        </div>

        {/* Right 7 Cols: 7 FRED / US Treasury Macro Anchors */}
        <div className="tv-pane lg:col-span-7 flex flex-col overflow-hidden" aria-label="7 项核心宏观利率与信用锚">
          <div className="px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Landmark className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
              <h2 className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                7 项 FRED / 美国财政部核心宏观锚
              </h2>
            </div>
            <span className="text-[11px] text-[var(--text-muted)]">
              支持 FRED 满血直连与零 Key 财政部/ETF 代理无缝降级
            </span>
          </div>

          <div className="p-2.5 flex-1 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2">
            {snapshot.market_regime.macro_series.map((item) => {
              const isUnavailable =
                item.status === 'unavailable_no_key' || item.status === 'unavailable';
              const isTreasury = item.source === 'us_treasury';
              const isProxy = item.is_proxy || item.source === 'etf_proxy';
              const desc = MACRO_DESCRIPTIONS[item.id];

              const badgeStyle = isUnavailable
                ? { bg: 'var(--bg-elevated)', border: 'var(--border-subtle)', color: 'var(--text-muted)' }
                : isProxy
                  ? { bg: 'var(--amber-soft)', border: 'var(--amber-border)', color: 'var(--amber-text)' }
                  : isTreasury
                    ? { bg: 'var(--ok-soft)', border: 'var(--ok-border)', color: 'var(--ok)' }
                    : { bg: 'var(--accent-soft)', border: 'var(--accent-border)', color: 'var(--accent)' };

              return (
                <div
                  key={item.id}
                  className="rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-2.5 flex flex-col justify-between gap-2"
                  style={{ opacity: isUnavailable ? 0.68 : 1 }}
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--text-primary)] leading-snug">
                        {item.name_zh}
                      </div>
                      <div className="font-mono-num text-[10px] text-[var(--text-muted)] mt-0.5">
                        {item.fred_id}
                      </div>
                    </div>
                    <span
                      className="shrink-0 rounded-[2px] border px-1 py-0.5 text-[10px] font-medium leading-none"
                      style={{
                        backgroundColor: badgeStyle.bg,
                        borderColor: badgeStyle.border,
                        color: badgeStyle.color,
                      }}
                    >
                      {MACRO_SOURCE_LABELS[item.source]}
                    </span>
                  </div>

                  {isUnavailable ? (
                    <div className="py-1 space-y-1">
                      <div className="font-mono-num text-base font-semibold text-[var(--text-muted)]">
                        —
                      </div>
                      <p className="text-[10px] leading-relaxed text-[var(--text-muted)]">
                        {item.status === 'unavailable_no_key'
                          ? '零 Key 折省 · 配置 FRED_API_KEY 点亮'
                          : '暂无有效观测'}
                      </p>
                    </div>
                  ) : (
                    <div>
                      <div className="flex items-baseline gap-1">
                        <span className="font-mono-num text-lg font-bold text-[var(--text-primary)]">
                          {item.value !== null ? item.value.toFixed(2) : '—'}
                        </span>
                        <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
                          {item.unit === 'index' || item.unit === 'ratio' ? '' : item.unit}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center gap-2.5 font-mono-num text-[10.5px]">
                        <span className="text-[var(--text-muted)]">
                          5D{' '}
                          <span style={{ color: getDirectionColorVar(item.chg_5d) }}>
                            {formatSigned(item.chg_5d, 2)}
                          </span>
                        </span>
                        <span className="text-[var(--text-muted)]">
                          20D{' '}
                          <span style={{ color: getDirectionColorVar(item.chg_20d) }}>
                            {formatSigned(item.chg_20d, 2)}
                          </span>
                        </span>
                      </div>
                    </div>
                  )}

                  <div className="pt-1.5 border-t border-[var(--border-hairline)] flex items-center justify-between gap-1.5 text-[10px] text-[var(--text-muted)]">
                    <span className="truncate" title={desc}>
                      {isProxy ? 'HYG/IEF 比值代理信用偏好' : desc}
                    </span>
                    <span className="shrink-0 font-mono-num">{item.obs_date ?? '—'}</span>
                  </div>
                </div>
              );
            })}

            {/* 8th Grid Cell: Quick Rate & Credit ETF Anchors */}
            <div className="rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 flex flex-col justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                  <Activity className="h-3.5 w-3.5 text-[var(--accent)]" />
                  利率与信用关联 ETF
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  点击下方宏观对标 ETF 胶囊，一键回看盘台检视长短久期国债、通胀债与信用债 K 线走势。
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {(['SGOV', 'IEF', 'TLT', 'TIP', 'LQD', 'HYG', 'GLD', 'UUP'] as const)
                  .filter((t) => etfMap.has(t))
                  .map((t) => (
                    <TickerPill key={t} ticker={t} size="xs" onClick={handleJumpTicker} />
                  ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3. ICI WEEKLY & FARSIDE BTC/ETH ETF DAILY FLOWS */}
      {(showIci || showFarside) && (
        <section
          className={`grid grid-cols-1 gap-3 ${showIci && showFarside ? 'lg:grid-cols-2' : ''}`}
          aria-label="机构与加密现货 ETF 资金流向"
        >
          {/* ICI Weekly Broad ETF Flows */}
          {showIci && ici.latest && (
            <div className="tv-pane overflow-hidden flex flex-col">
              <div className="px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <BarChart3 className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
                  <h3 className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                    ICI 美国 ETF 周度大类净申赎
                  </h3>
                  <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
                    截至 {ici.week_ending ?? ici.latest.week_ending}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {ici.status === 'stale' && (
                    <span
                      className="rounded-[2px] border px-1.5 py-0.5 text-[10px]"
                      style={{
                        backgroundColor: 'var(--amber-soft)',
                        borderColor: 'var(--amber-border)',
                        color: 'var(--amber-text)',
                      }}
                    >
                      滞后周报
                    </span>
                  )}
                  <span
                    className="font-mono-num text-sm font-bold"
                    style={{ color: getDirectionColorVar(ici.latest.total) }}
                  >
                    {formatUsdMillions(ici.latest.total)}
                  </span>
                </div>
              </div>

              <div className="p-3 space-y-2.5 flex-1 flex flex-col justify-between">
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                  {[
                    { label: '美股', val: ici.latest.equity_domestic },
                    { label: '非美股', val: ici.latest.equity_world },
                    { label: '应税债', val: ici.latest.bond_taxable },
                    { label: '市政债', val: ici.latest.bond_muni },
                    { label: '商品', val: ici.latest.commodity },
                    { label: '混合', val: ici.latest.hybrid },
                  ].map((b) => (
                    <div
                      key={b.label}
                      className="rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2 py-1.5"
                    >
                      <div className="text-[10px] text-[var(--text-muted)]">{b.label}</div>
                      <div
                        className="font-mono-num text-xs font-semibold mt-0.5"
                        style={{ color: getDirectionColorVar(b.val) }}
                      >
                        {formatUsdMillions(b.val)}
                      </div>
                    </div>
                  ))}
                </div>

                <EChartBox option={iciChartOption} className="h-[210px] w-full" />
              </div>
            </div>
          )}

          {/* Farside BTC / ETH Daily ETF Flows */}
          {showFarside && activeCrypto && (
            <div className="tv-pane overflow-hidden flex flex-col">
              <div className="px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <BarChart3 className="h-3.5 w-3.5 shrink-0 text-[var(--cyan)]" />
                  <h3 className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                    Farside 加密现货 ETF 近 10 日净流向
                  </h3>
                  <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
                    {farside.flow_as_of_date ?? '—'}
                  </span>
                </div>

                <div className="inline-flex rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5 shrink-0">
                  {farside.btc && (
                    <button
                      type="button"
                      onClick={() => setCryptoAsset('btc')}
                      className="px-2 py-0.5 rounded-[2px] font-mono-num text-[11px] font-semibold transition-colors"
                      style={
                        cryptoAsset === 'btc'
                          ? { backgroundColor: 'var(--accent)', color: 'var(--text-inverse)' }
                          : { color: 'var(--text-secondary)' }
                      }
                    >
                      BTC
                    </button>
                  )}
                  {farside.eth && (
                    <button
                      type="button"
                      onClick={() => setCryptoAsset('eth')}
                      className="px-2 py-0.5 rounded-[2px] font-mono-num text-[11px] font-semibold transition-colors"
                      style={
                        cryptoAsset === 'eth'
                          ? { backgroundColor: 'var(--accent)', color: 'var(--text-inverse)' }
                          : { color: 'var(--text-secondary)' }
                      }
                    >
                      ETH
                    </button>
                  )}
                </div>
              </div>

              <div className="p-3 space-y-2.5 flex-1 flex flex-col justify-between">
                <div className="rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3 text-xs">
                    <div>
                      <span className="text-[var(--text-muted)] mr-1">单日</span>
                      <span
                        className="font-mono-num font-bold"
                        style={{ color: getDirectionColorVar(activeCrypto.flow_1d) }}
                      >
                        {formatUsdMillions(activeCrypto.flow_1d)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[var(--text-muted)] mr-1">近5日</span>
                      <span
                        className="font-mono-num font-semibold"
                        style={{ color: getDirectionColorVar(activeCrypto.flow_5d) }}
                      >
                        {formatUsdMillions(activeCrypto.flow_5d)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {activeCrypto.top_funds.map((fund) => (
                      <div key={fund.ticker} className="inline-flex items-center gap-1 text-[11px]">
                        <TickerPill
                          ticker={fund.ticker}
                          size="xs"
                          onClick={etfMap.has(fund.ticker) ? handleJumpTicker : undefined}
                        />
                        <span
                          className="font-mono-num"
                          style={{ color: getDirectionColorVar(fund.flow_1d) }}
                        >
                          {formatUsdMillions(fund.flow_1d)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <EChartBox option={farsideChartOption} className="h-[210px] w-full" />
              </div>
            </div>
          )}
        </section>
      )}

      {/* 4. CROSS-ASSET MULTI-HORIZON MATRIX (L1 / L4 / L5 / L6) */}
      <section className="tv-pane overflow-hidden" aria-label="跨资产多周期收益矩阵">
        <div className="px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Globe className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
            <h2 className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
              跨资产多周期收益矩阵
            </h2>
            <span className="hidden sm:inline text-[11px] text-[var(--text-muted)]">
              L1 宽基 · L4 债券 · L5 商品外汇 · L6 全球非美
            </span>
          </div>

          {/* Mobile Secondary Horizon Switcher */}
          <div className="flex md:hidden items-center gap-1">
            {RETURN_HORIZONS.filter((h) => h.id !== '1d').map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => {
                  setMobileHorizon(h.id);
                  handleSort(h.id);
                }}
                className="px-1.5 py-0.5 rounded-[2px] font-mono-num text-[11px] font-semibold"
                style={
                  mobileHorizon === h.id
                    ? { backgroundColor: 'var(--accent)', color: 'var(--text-inverse)' }
                    : { color: 'var(--text-muted)' }
                }
              >
                {h.label}
              </button>
            ))}
          </div>
        </div>

        {/* Filter Pills */}
        <div className="px-3 py-1.5 border-b border-[var(--border-subtle)] flex items-center gap-1 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setAssetFilter('all')}
            data-active={assetFilter === 'all'}
            className="tv-pill shrink-0"
          >
            全部跨资产 ({crossAssetEtfs.length})
          </button>
          {CROSS_ASSET_CATEGORIES.map((cid) => {
            const meta = CATEGORY_MAP[cid];
            return (
              <button
                key={cid}
                type="button"
                onClick={() => setAssetFilter((prev) => (prev === cid ? 'all' : cid))}
                data-active={assetFilter === cid}
                className="tv-pill shrink-0"
              >
                <span className="font-mono-num opacity-75">{meta.layer}</span>
                <span>{meta.short_zh}</span>
              </button>
            );
          })}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-muted)]">
                <th className="py-2 pl-3 pr-2 text-left font-medium">代码 / 简称</th>
                <th className="py-2 px-2 text-left font-medium">大类</th>
                <th className="py-2 px-2 text-right font-medium">现价</th>
                {RETURN_HORIZONS.map((h) => {
                  const isSorted = sortHorizon === h.id;
                  return (
                    <th key={h.id} className="py-2 px-1.5 text-right font-medium w-[86px]">
                      <button
                        type="button"
                        onClick={() => handleSort(h.id)}
                        className="inline-flex items-center justify-end gap-0.5 w-full hover:text-[var(--text-primary)] font-mono-num"
                        style={{ color: isSorted ? 'var(--accent)' : undefined }}
                      >
                        {h.label}
                        {isSorted &&
                          (sortDir === 'desc' ? (
                            <ArrowDown className="h-3 w-3" />
                          ) : (
                            <ArrowUp className="h-3 w-3" />
                          ))}
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {displayedCrossAsset.map((etf) => (
                <tr
                  key={etf.ticker}
                  onClick={() => handleJumpTicker(etf.ticker)}
                  className="cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                >
                  <td className="py-1.5 pl-3 pr-2 whitespace-nowrap">
                    <span className="font-mono-num font-bold text-[var(--text-primary)] mr-2 inline-block w-11">
                      {etf.ticker}
                    </span>
                    <span className="text-[var(--text-secondary)]">{etf.name_zh}</span>
                  </td>
                  <td className="py-1.5 px-2 whitespace-nowrap text-[11px] text-[var(--text-muted)]">
                    {CATEGORY_MAP[etf.category].short_zh}
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono-num text-[var(--text-primary)]">
                    ${formatPrice(etf.price)}
                  </td>
                  {RETURN_HORIZONS.map((h) => {
                    const val = etf.ret[h.id];
                    return (
                      <td key={h.id} className="py-1 px-1 text-right">
                        <div
                          className="rounded-[2px] px-2 py-1 font-mono-num text-xs font-medium"
                          style={{
                            backgroundColor: getHeatCellBg(val, h.id),
                            color: getDirectionColorVar(val),
                          }}
                        >
                          {formatPct(val)}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile 3-Col Table */}
        <div className="md:hidden divide-y divide-[var(--border-hairline)]">
          <div className="px-3 py-1.5 bg-[var(--bg-subtle)] grid grid-cols-[1fr_74px_74px] gap-1.5 text-[10.5px] text-[var(--text-muted)]">
            <span>代码 / 名称</span>
            <span className="text-right font-mono-num">1D</span>
            <span className="text-right font-mono-num">{mobileHorizon.toUpperCase()}</span>
          </div>
          {displayedCrossAsset.map((etf) => (
            <button
              key={etf.ticker}
              type="button"
              onClick={() => handleJumpTicker(etf.ticker)}
              className="w-full px-3 py-2 grid grid-cols-[1fr_74px_74px] items-center gap-1.5 text-left hover:bg-[var(--bg-hover)]"
            >
              <div className="min-w-0">
                <div className="flex items-baseline gap-1.5">
                  <span className="font-mono-num text-xs font-bold text-[var(--text-primary)]">
                    {etf.ticker}
                  </span>
                  <span className="text-xs text-[var(--text-secondary)] truncate">
                    {etf.name_zh}
                  </span>
                </div>
                <div className="text-[10px] text-[var(--text-muted)] font-mono-num">
                  ${formatPrice(etf.price)} · {CATEGORY_MAP[etf.category].short_zh}
                </div>
              </div>
              <div
                className="rounded-[2px] px-1.5 py-1 text-right font-mono-num text-xs font-medium"
                style={{
                  backgroundColor: getHeatCellBg(etf.ret['1d'], '1d'),
                  color: getDirectionColorVar(etf.ret['1d']),
                }}
              >
                {formatPct(etf.ret['1d'])}
              </div>
              <div
                className="rounded-[2px] px-1.5 py-1 text-right font-mono-num text-xs font-medium"
                style={{
                  backgroundColor: getHeatCellBg(etf.ret[mobileHorizon], mobileHorizon),
                  color: getDirectionColorVar(etf.ret[mobileHorizon]),
                }}
              >
                {formatPct(etf.ret[mobileHorizon])}
              </div>
            </button>
          ))}
        </div>

        {assetFilter === 'all' && crossAssetEtfs.length > 16 && (
          <div className="px-3 py-2 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)] flex items-center justify-between gap-2">
            <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
              当前展示 {displayedCrossAsset.length} / {crossAssetEtfs.length} 只跨资产 ETF
            </span>
            <button
              type="button"
              onClick={() => setExpandCrossAsset((prev) => !prev)}
              className="tv-btn border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
            >
              {expandCrossAsset ? (
                <>
                  <span>收起至 Top 16</span>
                  <ChevronUp className="h-3.5 w-3.5" />
                </>
              ) : (
                <>
                  <span>展开全部 {crossAssetEtfs.length} 只</span>
                  <ChevronDown className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          </div>
        )}
      </section>

      {/* 5. ATTRIBUTED NEWS STREAM */}
      <section className="tv-pane overflow-hidden" aria-label="归因快讯流">
        <div className="px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Newspaper className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
            <h2 className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
              {showAllNews ? `全市场归因快讯流 (${snapshot.news.length})` : '核心归因快讯精选'}
            </h2>
            <span className="hidden sm:inline text-[11px] text-[var(--text-muted)]">
              点击任意 $ETF 胶囊直达 K 线主图
            </span>
          </div>

          {snapshot.news.length > topNews.length && (
            <button
              type="button"
              onClick={() => setShowAllNews((prev) => !prev)}
              className="tv-btn border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
            >
              {showAllNews ? (
                <>
                  <span>收起至精选 ({topNews.length})</span>
                  <ChevronUp className="h-3.5 w-3.5" />
                </>
              ) : (
                <>
                  <span>展开全部 ({snapshot.news.length})</span>
                  <ChevronDown className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          )}
        </div>

        {displayedNews.length === 0 ? (
          <div className="py-10 text-center text-xs text-[var(--text-muted)]">
            当日暂无归因快讯数据。
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-hairline)]">
            {displayedNews.map((item) => (
              <article key={item.id} className="px-3 py-2.5 space-y-1.5 hover:bg-[var(--bg-subtle)] transition-colors">
                <div className="flex items-start justify-between gap-3">
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group text-xs sm:text-[13px] font-medium leading-snug text-[var(--text-primary)] hover:text-[var(--accent)] transition-colors"
                  >
                    <span className="font-mono-num text-[11px] text-[var(--text-muted)] mr-1.5">
                      [{item.id}]
                    </span>
                    <span>{item.title_zh ?? item.title_en}</span>
                    <ExternalLink className="inline-block ml-1 h-3 w-3 opacity-50 group-hover:opacity-100 align-middle" />
                  </a>
                  <span className="shrink-0 font-mono-num text-[11px] text-[var(--text-muted)]">
                    {formatShortTime(item.published_at)}
                  </span>
                </div>

                {item.summary_zh && (
                  <p className="text-xs leading-relaxed text-[var(--text-secondary)] max-w-[88ch]">
                    {item.summary_zh}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {item.tickers.map((t) => (
                    <TickerPill
                      key={t}
                      ticker={t}
                      size="xs"
                      onClick={etfMap.has(t) ? handleJumpTicker : undefined}
                    />
                  ))}
                  <span className="text-[11px] text-[var(--text-muted)] ml-1">{item.source}</span>
                  {item.confidence === 'high' && (
                    <span
                      className="rounded-[2px] border px-1 py-0.2 text-[10px]"
                      style={{
                        backgroundColor: 'var(--ok-soft)',
                        borderColor: 'var(--ok-border)',
                        color: 'var(--ok)',
                      }}
                    >
                      高置信归因
                    </span>
                  )}
                  {item.requires_proxy && (
                    <span
                      className="inline-flex items-center gap-1 rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1.5 py-0.2 text-[10px] text-[var(--text-muted)]"
                      title="外网新闻源，部分网络环境可能需要代理访问"
                    >
                      <GlobeLock className="h-2.5 w-2.5" />
                      需代理
                    </span>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
