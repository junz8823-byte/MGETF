import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, ChevronUp, Info } from 'lucide-react';
import type {
  CategoryId,
  DailySnapshot,
  EtfSnapshot,
  ReturnHorizon,
} from '../types/dashboard';
import {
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
  formatSigned,
  formatUsdMillions,
  getDirectionColorVar,
  getHeatCellBg,
} from '../lib/format';
import { useChartTheme } from '../hooks/useThemeTokens';
import { EChartBox } from '../components/EChartBox';
import { SectionHeader, TickerPill } from '../components/Primitives';
import type { EChartsCoreOption } from '../lib/echarts';

interface MacroViewProps {
  snapshot: DailySnapshot;
  etfMap: Map<string, EtfSnapshot>;
  onOpenDrawer: (ticker: string) => void;
}

const REGIME_FACTORS: ReadonlyArray<{
  key: keyof DailySnapshot['market_regime']['score'];
  label: string;
}> = [
  { key: 'spy', label: 'SPY 趋势' },
  { key: 'qqq_vs_xlp', label: 'QQQ/XLP 进攻' },
  { key: 'iwm', label: 'IWM 小盘广度' },
  { key: 'vix', label: 'VIX 波动率' },
  { key: 'hyg_vs_ief', label: 'HYG/IEF 信用' },
];

export function MacroView({ snapshot, etfMap, onOpenDrawer }: MacroViewProps) {
  const chartTheme = useChartTheme();
  const [assetFilter, setAssetFilter] = useState<'all' | CategoryId>('all');
  const [expandCrossAsset, setExpandCrossAsset] = useState(false);
  const [sortHorizon, setSortHorizon] = useState<ReturnHorizon>('1d');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [mobileHorizon, setMobileHorizon] = useState<ReturnHorizon>('1m');
  const [cryptoAsset, setCryptoAsset] = useState<'btc' | 'eth'>('btc');

  const indexMap = useMemo(
    () => new Map(snapshot.market_regime.indices.map((idx) => [idx.ticker, idx])),
    [snapshot.market_regime.indices],
  );
  const vix = indexMap.get('^VIX');
  const tnx = indexMap.get('^TNX');
  const irx = indexMap.get('^IRX');
  const spread10y3m = snapshot.market_regime.spread_10y_3m_pct;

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

  // Aux flows visibility rules
  const ici = snapshot.aux_flows.ici_weekly;
  const farside = snapshot.aux_flows.farside;
  const showIci = ici.status !== 'unavailable' && Boolean(ici.latest);
  const showFarside = farside.status !== 'unavailable' && Boolean(farside.btc || farside.eth);
  const activeCrypto = cryptoAsset === 'btc' ? farside.btc ?? farside.eth : farside.eth ?? farside.btc;

  // ICI 4W ECharts option
  const iciChartOption = useMemo<EChartsCoreOption>(() => {
    const hist = ici.history_4w ?? [];
    const dates = hist.map((w) => w.week_ending.slice(5));
    const totals = hist.map((w) => w.total ?? 0);
    const equityDom = hist.map((w) => w.equity_domestic ?? 0);
    const bondTax = hist.map((w) => w.bond_taxable ?? 0);

    return {
      animationDuration: 260,
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: chartTheme.tooltipBg,
        borderColor: chartTheme.tooltipBorder,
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
      grid: { left: 52, right: 12, top: 32, bottom: 24 },
      xAxis: {
        type: 'category',
        data: dates,
        axisLine: { lineStyle: { color: chartTheme.axisLine } },
        axisLabel: { color: chartTheme.textSecondary, fontSize: 11 },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: chartTheme.gridLine } },
        axisLabel: {
          color: chartTheme.textMuted,
          fontSize: 11,
          formatter: (v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(0)}B` : `${v}M`),
        },
      },
      series: [
        {
          name: '总净流入',
          type: 'bar',
          barMaxWidth: 18,
          itemStyle: {
            borderRadius: [3, 3, 0, 0],
            color: (params: { value?: unknown }) =>
              Number(params.value ?? 0) >= 0 ? chartTheme.up : chartTheme.down,
          },
          data: totals,
        },
        {
          name: '美国股票',
          type: 'bar',
          barMaxWidth: 14,
          itemStyle: { borderRadius: [3, 3, 0, 0], color: chartTheme.accent },
          data: equityDom,
        },
        {
          name: '应税债券',
          type: 'bar',
          barMaxWidth: 14,
          itemStyle: { borderRadius: [3, 3, 0, 0], color: chartTheme.ma200 },
          data: bondTax,
        },
      ],
    };
  }, [ici.history_4w, chartTheme]);

  // Farside 10D ECharts option
  const farsideChartOption = useMemo<EChartsCoreOption>(() => {
    const pts = activeCrypto?.series_10d ?? [];
    return {
      animationDuration: 260,
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        axisPointer: { type: 'shadow' },
        backgroundColor: chartTheme.tooltipBg,
        borderColor: chartTheme.tooltipBorder,
        textStyle: { color: chartTheme.textPrimary, fontSize: 12 },
        valueFormatter: (v: unknown) =>
          typeof v === 'number' ? formatUsdMillions(v, true) : '—',
      },
      grid: { left: 48, right: 12, top: 18, bottom: 24 },
      xAxis: {
        type: 'category',
        data: pts.map((p) => p.date.slice(5)),
        axisLine: { lineStyle: { color: chartTheme.axisLine } },
        axisLabel: { color: chartTheme.textSecondary, fontSize: 11 },
      },
      yAxis: {
        type: 'value',
        splitLine: { lineStyle: { color: chartTheme.gridLine } },
        axisLabel: {
          color: chartTheme.textMuted,
          fontSize: 11,
          formatter: (v: number) => `${v}M`,
        },
      },
      series: [
        {
          name: `${cryptoAsset.toUpperCase()} 现货净流向`,
          type: 'bar',
          barMaxWidth: 22,
          data: pts.map((p) => ({
            value: p.total,
            itemStyle: {
              color: p.total >= 0 ? chartTheme.up : chartTheme.down,
              borderRadius: p.total >= 0 ? [3, 3, 0, 0] : [0, 0, 3, 3],
            },
          })),
        },
      ],
    };
  }, [activeCrypto, cryptoAsset, chartTheme]);

  const regimeMeta = REGIME_META[snapshot.market_regime.label];

  return (
    <div className="space-y-5">
      {/* 1. 3 Spot Indices + 10Y-3M Slope + 5-Factor Regime Breakdown */}
      <section className="space-y-2.5" aria-label="即期波动率与利率曲线">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {/* ^VIX */}
          <div className="terminal-panel p-3 sm:p-3.5">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-xs font-medium text-[var(--text-secondary)] truncate">
                <span className="sm:hidden">VIX 恐慌</span>
                <span className="hidden sm:inline">VIX 恐慌指数</span>{' '}
                <span className="font-mono-num text-[var(--text-muted)]">^VIX</span>
              </span>
              {vix && (
                <span
                  className="rounded px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap shrink-0"
                  style={
                    VIX_ZONE_META[vix.level_zone].tone === 'ok'
                      ? { backgroundColor: 'var(--ok-soft)', color: 'var(--ok)' }
                      : VIX_ZONE_META[vix.level_zone].tone === 'amber'
                        ? { backgroundColor: 'var(--amber-soft)', color: 'var(--amber-text)' }
                        : VIX_ZONE_META[vix.level_zone].tone === 'danger'
                          ? { backgroundColor: 'var(--danger-soft)', color: 'var(--danger)' }
                          : {
                              backgroundColor: 'var(--bg-elevated)',
                              color: 'var(--text-secondary)',
                            }
                  }
                >
                  {VIX_ZONE_META[vix.level_zone].label}
                </span>
              )}
            </div>
            <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
              <span className="font-mono-num text-lg sm:text-xl font-semibold text-[var(--text-primary)] whitespace-nowrap">
                {vix?.value !== null && vix?.value !== undefined ? vix.value.toFixed(2) : '—'}
              </span>
              <span
                className="font-mono-num text-[11px] sm:text-xs font-medium whitespace-nowrap"
                style={{ color: getDirectionColorVar(vix?.chg_abs) }}
              >
                {formatSigned(vix?.chg_abs, 2)} ({formatPct(vix?.chg_pct)})
              </span>
            </div>
          </div>

          {/* ^TNX */}
          <div className="terminal-panel p-3 sm:p-3.5">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-xs font-medium text-[var(--text-secondary)] truncate">
                <span className="sm:hidden">10Y 美债</span>
                <span className="hidden sm:inline">10Y 美债即期</span>{' '}
                <span className="font-mono-num text-[var(--text-muted)]">^TNX</span>
              </span>
              <span className="font-mono-num text-[11px] text-[var(--text-muted)] whitespace-nowrap shrink-0">
                <span className="sm:hidden">{tnx?.as_of_date?.slice(5)}</span>
                <span className="hidden sm:inline">{tnx?.as_of_date}</span>
              </span>
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <span className="font-mono-num text-lg sm:text-xl font-semibold text-[var(--text-primary)] whitespace-nowrap">
                {tnx?.value !== null && tnx?.value !== undefined ? `${tnx.value.toFixed(2)}%` : '—'}
              </span>
              <span
                className="font-mono-num text-xs font-medium whitespace-nowrap shrink-0"
                style={{ color: getDirectionColorVar(tnx?.chg_bp) }}
              >
                {formatBp(tnx?.chg_bp)}
              </span>
            </div>
          </div>

          {/* ^IRX */}
          <div className="terminal-panel p-3 sm:p-3.5">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-xs font-medium text-[var(--text-secondary)] truncate">
                <span className="sm:hidden">3M 美债</span>
                <span className="hidden sm:inline">3M 美债即期</span>{' '}
                <span className="font-mono-num text-[var(--text-muted)]">^IRX</span>
              </span>
              <span className="font-mono-num text-[11px] text-[var(--text-muted)] whitespace-nowrap shrink-0">
                <span className="sm:hidden">{irx?.as_of_date?.slice(5)}</span>
                <span className="hidden sm:inline">{irx?.as_of_date}</span>
              </span>
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <span className="font-mono-num text-lg sm:text-xl font-semibold text-[var(--text-primary)] whitespace-nowrap">
                {irx?.value !== null && irx?.value !== undefined ? `${irx.value.toFixed(2)}%` : '—'}
              </span>
              <span
                className="font-mono-num text-xs font-medium whitespace-nowrap shrink-0"
                style={{ color: getDirectionColorVar(irx?.chg_bp) }}
              >
                {formatBp(irx?.chg_bp)}
              </span>
            </div>
          </div>

          {/* 10Y-3M Slope */}
          <div className="terminal-panel p-3 sm:p-3.5">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-xs font-medium text-[var(--text-secondary)] truncate">
                10Y-3M 斜率
              </span>
              <span
                className="rounded px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap shrink-0"
                style={
                  spread10y3m !== null && spread10y3m < 0
                    ? { backgroundColor: 'var(--amber-soft)', color: 'var(--amber-text)' }
                    : { backgroundColor: 'var(--ok-soft)', color: 'var(--ok)' }
                }
              >
                {spread10y3m === null ? '—' : spread10y3m < 0 ? '曲线倒挂' : '正斜率'}
              </span>
            </div>
            <div className="mt-2 flex items-baseline justify-between gap-2">
              <span className="font-mono-num text-lg sm:text-xl font-semibold text-[var(--text-primary)] whitespace-nowrap">
                {spread10y3m !== null ? formatSigned(spread10y3m, 2, '%') : '—'}
              </span>
              <span className="text-[11px] text-[var(--text-muted)] whitespace-nowrap shrink-0">
                <span className="sm:hidden">长短端差</span>
                <span className="hidden sm:inline">长短端即期差</span>
              </span>
            </div>
          </div>
        </div>

        {/* Regime 5-Factor Score Strip */}
        <div className="terminal-panel px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-semibold text-[var(--text-primary)]">
              市场状态五维打分：{regimeMeta.enLabel} ({regimeMeta.label})
            </span>
            <span className="font-mono-num font-semibold text-[var(--accent)]">
              总分 {snapshot.market_regime.score.total > 0 ? `+${snapshot.market_regime.score.total}` : snapshot.market_regime.score.total}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {REGIME_FACTORS.map((f) => {
              const score = snapshot.market_regime.score[f.key];
              const sStyle =
                score > 0
                  ? { bg: 'var(--up-soft)', color: 'var(--up)' }
                  : score < 0
                    ? { bg: 'var(--down-soft)', color: 'var(--down)' }
                    : { bg: 'var(--bg-elevated)', color: 'var(--text-muted)' };
              return (
                <span
                  key={f.key}
                  className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium"
                  style={{ backgroundColor: sStyle.bg, color: sStyle.color }}
                >
                  {f.label}
                  <span className="font-mono-num font-semibold">
                    {score > 0 ? '+1' : String(score)}
                  </span>
                </span>
              );
            })}
          </div>
        </div>
      </section>

      {/* 2. 7 Core Macro Anchors + Macro Commentary (4x2 Bento Matrix) */}
      <section aria-label="核心宏观锚矩阵">
        <SectionHeader
          title="7 项核心宏观锚"
          subtitle="满血 FRED 与零 Key 美国财政部直连无缝切换，各自标注独立观测日"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {snapshot.market_regime.macro_series.map((item) => {
            const isUnavailable =
              item.status === 'unavailable_no_key' || item.status === 'unavailable';
            const isTreasury = item.source === 'us_treasury';
            const isProxy = item.is_proxy || item.source === 'etf_proxy';
            const desc = MACRO_DESCRIPTIONS[item.id];

            const sourceBadgeStyle = isUnavailable
              ? { bg: 'var(--bg-elevated)', color: 'var(--text-muted)' }
              : isProxy
                ? { bg: 'var(--amber-soft)', color: 'var(--amber-text)' }
                : isTreasury
                  ? { bg: 'var(--ok-soft)', color: 'var(--ok)' }
                  : { bg: 'var(--accent-soft)', color: 'var(--accent)' };

            return (
              <div
                key={item.id}
                className="terminal-panel p-3.5 flex flex-col justify-between gap-2.5 transition-opacity"
                style={{ opacity: isUnavailable ? 0.68 : 1 }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[var(--text-primary)] leading-snug">
                      {item.name_zh}
                    </div>
                    <div className="font-mono-num text-[10px] text-[var(--text-muted)] mt-0.5">
                      {item.fred_id}
                    </div>
                  </div>
                  <span
                    className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium"
                    style={{
                      backgroundColor: sourceBadgeStyle.bg,
                      color: sourceBadgeStyle.color,
                    }}
                  >
                    {MACRO_SOURCE_LABELS[item.source]}
                  </span>
                </div>

                {isUnavailable ? (
                  <div className="py-1.5 space-y-1">
                    <div className="font-mono-num text-lg font-semibold text-[var(--text-muted)]">
                      —
                    </div>
                    <p className="text-[11px] leading-relaxed text-[var(--text-muted)]">
                      {item.status === 'unavailable_no_key'
                        ? '零 Key 模式已折省 · 配置 FRED_API_KEY 后自动点亮'
                        : '暂未获取到有效观测值'}
                    </p>
                  </div>
                ) : (
                  <div>
                    <div className="flex items-baseline gap-1">
                      <span className="font-mono-num text-xl font-semibold text-[var(--text-primary)]">
                        {item.value !== null ? item.value.toFixed(2) : '—'}
                      </span>
                      <span className="font-mono-num text-xs text-[var(--text-muted)]">
                        {item.unit === 'index' || item.unit === 'ratio' ? '' : item.unit}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-3 font-mono-num text-[11px]">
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

                <div className="pt-2 border-t border-[var(--border-hairline)] flex items-center justify-between gap-2 text-[10px] text-[var(--text-muted)]">
                  <span className="truncate" title={desc}>
                    {isProxy ? '以 HYG/IEF 价格比值代理信用偏好' : desc}
                  </span>
                  <span className="shrink-0 font-mono-num">
                    {item.obs_date ?? '—'}
                  </span>
                </div>
              </div>
            );
          })}

          {/* 8th Bento Cell: Macro Commentary */}
          <div
            className="terminal-panel p-3.5 flex flex-col justify-between gap-2"
            style={{ backgroundColor: 'var(--bg-subtle)' }}
          >
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
              <Info className="h-3.5 w-3.5 text-[var(--accent)]" />
              宏观利率点评
            </div>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              {snapshot.ai_brief.macro_commentary}
            </p>
            <div className="pt-2 border-t border-[var(--border-hairline)] text-[10px] text-[var(--text-muted)] font-mono-num">
              口径：即期美债 + FRED/财政部日频曲线
            </div>
          </div>
        </div>
      </section>

      {/* 3. Cross-Asset Multi-Horizon Heatmap Matrix (L1/L4/L5/L6) */}
      <section className="terminal-panel p-4" aria-label="跨资产多周期热力矩阵">
        <SectionHeader
          title="跨资产多周期热力矩阵"
          subtitle="覆盖 L1 美股宽基 · L4 债券利率 · L5 商品外汇 · L6 全球非美（点击表头排序）"
        />

        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setAssetFilter('all')}
              className="rounded-md border px-2.5 py-1 text-xs font-medium transition-colors"
              style={
                assetFilter === 'all'
                  ? {
                      backgroundColor: 'var(--accent-soft)',
                      borderColor: 'var(--accent-border)',
                      color: 'var(--accent)',
                    }
                  : {
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }
              }
            >
              全部跨资产
            </button>
            {CROSS_ASSET_CATEGORIES.map((cid) => {
              const meta = CATEGORY_MAP[cid];
              const active = assetFilter === cid;
              return (
                <button
                  key={cid}
                  type="button"
                  onClick={() => setAssetFilter(cid)}
                  className="rounded-md border px-2.5 py-1 text-xs font-medium transition-colors"
                  style={
                    active
                      ? {
                          backgroundColor: 'var(--accent-soft)',
                          borderColor: 'var(--accent-border)',
                          color: 'var(--accent)',
                        }
                      : {
                          backgroundColor: 'var(--bg-subtle)',
                          borderColor: 'var(--border-subtle)',
                          color: 'var(--text-secondary)',
                        }
                  }
                >
                  {meta.layer} {meta.short_zh}
                </button>
              );
            })}
          </div>

          {/* Mobile secondary horizon switcher */}
          <div className="flex md:hidden items-center gap-1">
            {RETURN_HORIZONS.filter((h) => h.id !== '1d').map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => {
                  setMobileHorizon(h.id);
                  handleSort(h.id);
                }}
                className="rounded px-2 py-0.5 font-mono-num text-[11px] font-medium"
                style={
                  mobileHorizon === h.id
                    ? { backgroundColor: 'var(--bg-active)', color: 'var(--text-primary)' }
                    : { color: 'var(--text-muted)' }
                }
              >
                {h.label}
              </button>
            ))}
          </div>
        </div>

        {/* Desktop HTML/CSS Grid Heatmap Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                <th className="py-2 pr-3 text-left font-medium">标的</th>
                <th className="py-2 px-2 text-left font-medium">大类</th>
                <th className="py-2 px-2 text-right font-medium">现价</th>
                {RETURN_HORIZONS.map((h) => {
                  const isSorted = sortHorizon === h.id;
                  return (
                    <th key={h.id} className="py-2 px-1 text-right font-medium w-[86px]">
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
                  onClick={() => onOpenDrawer(etf.ticker)}
                  className="cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                >
                  <td className="py-1.5 pr-3 whitespace-nowrap">
                    <span className="font-mono-num font-semibold text-[var(--text-primary)] mr-2 inline-block w-11">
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
                          className="rounded px-2 py-1 font-mono-num text-[12px] font-medium"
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

        {/* Mobile 3-Column Zero-Horizontal-Scroll Heatmap */}
        <div className="md:hidden divide-y divide-[var(--border-hairline)]">
          <div className="grid grid-cols-[1fr_74px_74px] gap-1.5 pb-1.5 text-[11px] text-[var(--text-muted)]">
            <span>标的</span>
            <span className="text-right font-mono-num">1D</span>
            <span className="text-right font-mono-num">{mobileHorizon.toUpperCase()}</span>
          </div>
          {displayedCrossAsset.map((etf) => (
            <button
              key={etf.ticker}
              type="button"
              onClick={() => onOpenDrawer(etf.ticker)}
              className="w-full py-2 grid grid-cols-[1fr_74px_74px] items-center gap-1.5 text-left"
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
                className="rounded px-1.5 py-1 text-right font-mono-num text-xs font-medium"
                style={{
                  backgroundColor: getHeatCellBg(etf.ret['1d'], '1d'),
                  color: getDirectionColorVar(etf.ret['1d']),
                }}
              >
                {formatPct(etf.ret['1d'])}
              </div>
              <div
                className="rounded px-1.5 py-1 text-right font-mono-num text-xs font-medium"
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

        {/* Expand / Collapse toggle when showing All Cross-Assets */}
        {assetFilter === 'all' && crossAssetEtfs.length > 16 && (
          <div className="mt-3 pt-2.5 border-t border-[var(--border-hairline)] flex items-center justify-between gap-2">
            <span className="text-[11px] text-[var(--text-muted)] font-mono-num">
              当前展示 {displayedCrossAsset.length} / {crossAssetEtfs.length} 只跨资产 ETF
            </span>
            <button
              type="button"
              onClick={() => setExpandCrossAsset((prev) => !prev)}
              className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              {expandCrossAsset ? (
                <>
                  收起至 Top 16 <ChevronUp className="h-3.5 w-3.5" />
                </>
              ) : (
                <>
                  展开全部 {crossAssetEtfs.length} 只 <ChevronDown className="h-3.5 w-3.5" />
                </>
              )}
            </button>
          </div>
        )}
      </section>

      {/* 4. Auxiliary Capital Flows Dual Cards (Adaptive: 2-col / 1-col full / hidden) */}
      {(showIci || showFarside) && (
        <section aria-label="辅轨资金流向">
          <SectionHeader
            title="机构与现货 ETF 资金流向（辅轨监测）"
            subtitle="ICI 周度大类净申赎与 Farside 加密现货日流向 · 单位：百万美元 (USD M)"
          />

          <div
            className={`grid grid-cols-1 gap-4 ${
              showIci && showFarside ? 'lg:grid-cols-2' : ''
            }`}
          >
            {/* Left: ICI Weekly Broad ETF Flows */}
            {showIci && ici.latest && (
              <div className="terminal-panel p-4 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      ICI 美国 ETF 周度资金净流向
                    </h3>
                    <div className="text-[11px] text-[var(--text-muted)] font-mono-num mt-0.5">
                      截至周 {ici.week_ending ?? ici.latest.week_ending}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {ici.status === 'stale' && (
                      <span
                        className="rounded px-1.5 py-0.5 text-[10px] font-medium"
                        style={{
                          backgroundColor: 'var(--amber-soft)',
                          color: 'var(--amber-text)',
                        }}
                      >
                        滞后快照
                      </span>
                    )}
                    <span
                      className="font-mono-num text-base font-bold"
                      style={{ color: getDirectionColorVar(ici.latest.total) }}
                    >
                      {formatUsdMillions(ici.latest.total)}
                    </span>
                  </div>
                </div>

                {/* Category breakdown mini strip */}
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                  {[
                    { label: '美股', val: ici.latest.equity_domestic },
                    { label: '海外股', val: ici.latest.equity_world },
                    { label: '应税债', val: ici.latest.bond_taxable },
                    { label: '市政债', val: ici.latest.bond_muni },
                    { label: '商品', val: ici.latest.commodity },
                    { label: '混合', val: ici.latest.hybrid },
                  ].map((b) => (
                    <div
                      key={b.label}
                      className="rounded-md px-2 py-1.5"
                      style={{ backgroundColor: 'var(--bg-subtle)' }}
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

                <EChartBox option={iciChartOption} className="h-[220px] w-full" />
              </div>
            )}

            {/* Right: Farside BTC / ETH 10D Flows */}
            {showFarside && activeCrypto && (
              <div className="terminal-panel p-4 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      Farside 加密现货 ETF 近 10 日流向
                    </h3>
                    <div className="text-[11px] text-[var(--text-muted)] font-mono-num mt-0.5">
                      数据日 {farside.flow_as_of_date ?? '—'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 rounded-lg border p-0.5 border-[var(--border-subtle)] bg-[var(--bg-subtle)]">
                    {farside.btc && (
                      <button
                        type="button"
                        onClick={() => setCryptoAsset('btc')}
                        className="rounded-md px-2.5 py-1 font-mono-num text-xs font-semibold transition-colors"
                        style={
                          cryptoAsset === 'btc'
                            ? { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }
                            : { color: 'var(--text-muted)' }
                        }
                      >
                        BTC
                      </button>
                    )}
                    {farside.eth && (
                      <button
                        type="button"
                        onClick={() => setCryptoAsset('eth')}
                        className="rounded-md px-2.5 py-1 font-mono-num text-xs font-semibold transition-colors"
                        style={
                          cryptoAsset === 'eth'
                            ? { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }
                            : { color: 'var(--text-muted)' }
                        }
                      >
                        ETH
                      </button>
                    )}
                  </div>
                </div>

                {/* KPI & Top Funds */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md px-3 py-2 bg-[var(--bg-subtle)]">
                  <div className="flex items-center gap-4 text-xs">
                    <div>
                      <span className="text-[var(--text-muted)] mr-1.5">单日净流向</span>
                      <span
                        className="font-mono-num font-bold"
                        style={{ color: getDirectionColorVar(activeCrypto.flow_1d) }}
                      >
                        {formatUsdMillions(activeCrypto.flow_1d)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[var(--text-muted)] mr-1.5">近 5 日</span>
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
                          onClick={etfMap.has(fund.ticker) ? onOpenDrawer : undefined}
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

                <EChartBox option={farsideChartOption} className="h-[220px] w-full" />
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
