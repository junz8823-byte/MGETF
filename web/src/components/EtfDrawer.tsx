import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Compass,
  ExternalLink,
  GlobeLock,
  RefreshCw,
  Star,
  X,
} from 'lucide-react';
import type {
  DailySnapshot,
  EtfSnapshot,
  HistoryGroup,
  Manifest,
  RrgGroupId,
} from '../types/dashboard';
import {
  CATEGORY_MAP,
  FLAG_BADGE_META,
  RETURN_HORIZONS,
  RRG_GROUP_MAP,
  RRG_QUADRANT_META,
} from '../lib/metadata';
import {
  formatDollarVol,
  formatPct,
  formatPrice,
  formatRvol,
  formatShortTime,
  getDirectionColorVar,
} from '../lib/format';
import { fetchHistoryGroup } from '../lib/dataClient';
import { useChartTheme } from '../hooks/useThemeTokens';
import { EChartBox } from './EChartBox';
import {
  PctText,
  QuadrantBadge,
  RangePositionBar,
  TrendBadge,
  VolumeActionBadge,
} from './Primitives';
import type { EChartsCoreOption } from '../lib/echarts';

interface EtfDrawerProps {
  etf: EtfSnapshot | null;
  manifest: Manifest | null;
  snapshot: DailySnapshot | null;
  isHistoricalView: boolean;
  isWatchlisted: boolean;
  onToggleWatchlist: (ticker: string) => void;
  onClose: () => void;
  onJumpToRrg: (group: RrgGroupId) => void;
}

export function EtfDrawer({
  etf,
  manifest,
  snapshot,
  isHistoricalView,
  isWatchlisted,
  onToggleWatchlist,
  onClose,
  onJumpToRrg,
}: EtfDrawerProps) {
  const chartTheme = useChartTheme();
  const [historyGroup, setHistoryGroup] = useState<HistoryGroup | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  // Close on Escape and lock body scroll cleanly
  useEffect(() => {
    if (!etf) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [etf, onClose]);

  // Lazy-load 1Y history by history_group (0 duplicate requests via Map cache)
  useEffect(() => {
    if (!etf || !manifest) {
      setHistoryGroup(null);
      setHistoryError(null);
      setHistoryLoading(false);
      return;
    }

    let cancelled = false;
    setHistoryLoading(true);
    setHistoryError(null);

    fetchHistoryGroup(manifest, etf.history_group)
      .then((groupData) => {
        if (!cancelled) {
          setHistoryGroup(groupData);
          setHistoryLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          const msg = err instanceof Error ? err.message : '历史曲线加载失败';
          setHistoryError(msg);
          setHistoryLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [etf, manifest, retryToken]);

  const series = useMemo(() => {
    if (!etf || !historyGroup) return null;
    return historyGroup.series[etf.ticker] ?? null;
  }, [etf, historyGroup]);

  // Find target index for historical vertical markLine
  const historicalMarkerDate = useMemo(() => {
    if (!isHistoricalView || !snapshot || !historyGroup || historyGroup.dates.length === 0) {
      return null;
    }
    const target = snapshot.meta.as_of_date;
    if (historyGroup.dates.includes(target)) return target;
    // Fallback to nearest date <= target
    let best: string | null = null;
    for (const d of historyGroup.dates) {
      if (d <= target) best = d;
    }
    return best;
  }, [isHistoricalView, snapshot, historyGroup]);

  // Build Dual-Pane 1Y ECharts option
  const chartOption = useMemo<EChartsCoreOption | null>(() => {
    if (!etf || !historyGroup || !series) return null;

    const dates = historyGroup.dates;
    const closes = series.close;
    const ma200 = series.ma200;
    const volumes = series.volume;

    // Color volume bars subtly by day-over-day close movement
    const volumeData = volumes.map((v, i) => {
      if (v === null) return null;
      const cur = closes[i];
      const prev = i > 0 ? closes[i - 1] : null;
      const isUp = cur !== null && prev !== null ? cur >= prev : true;
      return {
        value: v,
        itemStyle: {
          color: isUp ? chartTheme.upSoft : chartTheme.downSoft,
        },
      };
    });

    // MarkLine rules:
    // - Latest mode: show horizontal high_52w reference line
    // - Historical replay mode: HIDE high_52w line, show vertical as_of_date dashed line
    const markLineData: Record<string, unknown>[] = [];
    if (!isHistoricalView && series.high_52w !== null) {
      markLineData.push({
        yAxis: series.high_52w,
        name: '52W高点',
        lineStyle: {
          color: chartTheme.high52w,
          type: 'dashed',
          width: 1,
        },
        label: {
          show: true,
          position: 'insideEndTop',
          formatter: `52W 高点 $${series.high_52w.toFixed(2)}`,
          color: chartTheme.textSecondary,
          fontSize: 10,
          fontFamily: "'JetBrains Mono', monospace",
        },
      });
    }

    if (isHistoricalView && historicalMarkerDate) {
      markLineData.push({
        xAxis: historicalMarkerDate,
        name: '回看日期',
        lineStyle: {
          color: chartTheme.asOfLine,
          type: 'dashed',
          width: 1.4,
        },
        label: {
          show: true,
          position: 'insideStartTop',
          formatter: historicalMarkerDate,
          color: chartTheme.asOfLine,
          fontSize: 10,
          fontFamily: "'JetBrains Mono', monospace",
        },
      });
    }

    return {
      animationDuration: 240,
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'axis',
        axisPointer: {
          type: 'cross',
          lineStyle: { color: chartTheme.axisLine, width: 1 },
          crossStyle: { color: chartTheme.axisLine, width: 1 },
        },
        backgroundColor: chartTheme.tooltipBg,
        borderColor: chartTheme.tooltipBorder,
        textStyle: { color: chartTheme.textPrimary, fontSize: 11 },
        formatter: (params: unknown) => {
          const list = Array.isArray(params) ? params : [];
          if (list.length === 0) return '';
          const dateLabel = (list[0] as { axisValueLabel?: string })?.axisValueLabel ?? '';
          const lines = [`<div style="font-family:monospace;font-weight:600;margin-bottom:3px;">${dateLabel}</div>`];
          for (const item of list as Array<{
            seriesName?: string;
            value?: unknown;
            color?: string;
          }>) {
            const raw =
              typeof item.value === 'object' && item.value !== null && 'value' in item.value
                ? (item.value as { value: unknown }).value
                : item.value;
            if (raw === null || raw === undefined) continue;
            const num = Number(raw);
            if (!Number.isFinite(num)) continue;
            let formatted = num.toFixed(2);
            if (item.seriesName === '成交量') {
              formatted =
                num >= 1e6
                  ? `${(num / 1e6).toFixed(2)}M`
                  : num >= 1e3
                    ? `${(num / 1e3).toFixed(1)}K`
                    : String(Math.round(num));
            } else {
              formatted = `$${num.toFixed(2)}`;
            }
            lines.push(
              `<div style="display:flex;justify-content:space-between;gap:12px;font-family:monospace;"><span>${item.seriesName}</span><b>${formatted}</b></div>`,
            );
          }
          return lines.join('');
        },
      },
      axisPointer: {
        link: [{ xAxisIndex: 'all' }],
      },
      grid: [
        { left: 48, right: 12, top: 24, height: '58%' },
        { left: 48, right: 12, top: '75%', height: '18%' },
      ],
      xAxis: [
        {
          type: 'category',
          gridIndex: 0,
          data: dates,
          boundaryGap: false,
          axisLine: { lineStyle: { color: chartTheme.axisLine } },
          axisTick: { show: false },
          axisLabel: { show: false },
        },
        {
          type: 'category',
          gridIndex: 1,
          data: dates,
          boundaryGap: false,
          axisLine: { lineStyle: { color: chartTheme.axisLine } },
          axisLabel: {
            color: chartTheme.textMuted,
            fontSize: 10,
            formatter: (v: string) => v.slice(5),
          },
        },
      ],
      yAxis: [
        {
          type: 'value',
          gridIndex: 0,
          scale: true,
          splitNumber: 4,
          splitLine: { lineStyle: { color: chartTheme.gridLine } },
          axisLabel: {
            color: chartTheme.textMuted,
            fontSize: 10,
            formatter: (v: number) => `$${v.toFixed(0)}`,
          },
        },
        {
          type: 'value',
          gridIndex: 1,
          splitNumber: 2,
          splitLine: { show: false },
          axisLabel: { show: false },
        },
      ],
      series: [
        {
          name: '收盘价',
          type: 'line',
          xAxisIndex: 0,
          yAxisIndex: 0,
          data: closes,
          showSymbol: false,
          smooth: false,
          lineStyle: { color: chartTheme.accent, width: 1.8 },
          areaStyle: {
            color: {
              type: 'linear',
              x: 0,
              y: 0,
              x2: 0,
              y2: 1,
              colorStops: [
                { offset: 0, color: chartTheme.accentSoft },
                { offset: 1, color: 'rgba(0,0,0,0)' },
              ],
            },
          },
          markLine:
            markLineData.length > 0
              ? {
                  symbol: 'none',
                  silent: true,
                  animation: false,
                  data: markLineData,
                }
              : undefined,
        },
        {
          name: '200MA',
          type: 'line',
          xAxisIndex: 0,
          yAxisIndex: 0,
          data: ma200,
          showSymbol: false,
          lineStyle: { color: chartTheme.ma200, width: 1.3, type: 'dashed' },
        },
        {
          name: '成交量',
          type: 'bar',
          xAxisIndex: 1,
          yAxisIndex: 1,
          data: volumeData,
          barMaxWidth: 5,
        },
      ],
    };
  }, [etf, historyGroup, series, chartTheme, isHistoricalView, historicalMarkerDate]);

  const relatedNews = useMemo(() => {
    if (!etf || !snapshot) return [];
    return snapshot.news.filter((n) => n.tickers.includes(etf.ticker));
  }, [etf, snapshot]);

  if (!etf) return null;

  const cat = CATEGORY_MAP[etf.category];
  const rrg = etf.rrg;
  const rrgLast = rrg?.tail[rrg.tail.length - 1];
  const rrgTransitioned =
    Boolean(rrg?.quadrant && rrg?.prev_quadrant && rrg.quadrant !== rrg.prev_quadrant);

  const flagNotes = etf.flags
    .map((f) => ({ key: f, meta: FLAG_BADGE_META[f] }))
    .filter((x): x is { key: (typeof etf.flags)[number]; meta: NonNullable<(typeof FLAG_BADGE_META)[(typeof etf.flags)[number]]> } =>
      Boolean(x.meta),
    );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-stretch md:justify-end animate-fade-in"
      style={{ backgroundColor: 'var(--bg-overlay)' }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${etf.ticker} ${etf.name_zh} 详情抽屉`}
    >
      <div
        className="w-full h-[88vh] md:h-full md:w-[480px] rounded-t-2xl md:rounded-none md:border-l border-t md:border-t-0 flex flex-col overflow-hidden animate-sheet-up md:animate-drawer-right"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
          boxShadow: 'var(--shadow-drawer)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile grab handle */}
        <div className="md:hidden flex justify-center pt-2 pb-1">
          <div className="h-1 w-10 rounded-full bg-[var(--border-strong)]" />
        </div>

        {/* Sticky Drawer Header */}
        <div
          className="px-4 py-3 border-b flex items-start justify-between gap-3 shrink-0"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono-num text-lg font-bold tracking-tight text-[var(--text-primary)]">
                {etf.ticker}
              </span>
              <span className="text-sm font-semibold text-[var(--text-primary)] truncate">
                {etf.name_zh}
              </span>
              <span
                className="rounded px-1.5 py-0.5 text-[10px] font-medium"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  color: 'var(--text-secondary)',
                }}
              >
                {cat.layer} {cat.short_zh}
              </span>
              {etf.pool === 'watchlist_extra' && (
                <span
                  className="rounded px-1.5 py-0.5 text-[10px] font-medium"
                  style={{
                    backgroundColor: 'var(--accent-soft)',
                    color: 'var(--accent)',
                  }}
                >
                  扩展池
                </span>
              )}
            </div>
            <div className="mt-1 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
              <span className="font-mono-num text-xl font-bold text-[var(--text-primary)] whitespace-nowrap">
                ${formatPrice(etf.price)}
              </span>
              <PctText value={etf.ret['1d']} className="text-sm font-semibold whitespace-nowrap" />
              <span className="font-mono-num text-[11px] text-[var(--text-muted)] whitespace-nowrap shrink-0">
                收盘 {etf.as_of_date}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onToggleWatchlist(etf.ticker)}
              className="flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors hover:bg-[var(--bg-hover)]"
              style={
                isWatchlisted
                  ? {
                      backgroundColor: 'var(--amber-soft)',
                      borderColor: 'var(--amber-border)',
                      color: 'var(--amber-text)',
                    }
                  : {
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }
              }
              aria-label={isWatchlisted ? '移出自选' : '加入自选'}
            >
              <Star
                className="h-3.5 w-3.5"
                style={{
                  fill: isWatchlisted ? 'var(--amber)' : 'transparent',
                  color: isWatchlisted ? 'var(--amber)' : 'currentColor',
                }}
              />
              {isWatchlisted ? '已自选' : '自选'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-lg border text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-subtle)',
              }}
              aria-label="关闭详情抽屉"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Flag Notes if any */}
          {flagNotes.length > 0 && (
            <div className="space-y-1.5">
              {flagNotes.map((f) => (
                <div
                  key={f.key}
                  className="rounded-lg border px-2.5 py-1.5 text-[11px] leading-relaxed"
                  style={{
                    backgroundColor: 'var(--amber-soft)',
                    borderColor: 'var(--amber-border)',
                    color: 'var(--amber-text)',
                  }}
                >
                  <strong className="mr-1.5">{f.meta.label}：</strong>
                  {f.meta.tooltip}
                </div>
              ))}
            </div>
          )}

          {/* 1Y Dual-Pane Lazy ECharts */}
          <div
            className="rounded-xl border p-3"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <div className="flex items-center gap-3 text-[11px] text-[var(--text-secondary)]">
                <span className="inline-flex items-center gap-1">
                  <span
                    className="h-0.5 w-3 rounded-full"
                    style={{ backgroundColor: 'var(--accent)' }}
                  />
                  收盘价
                </span>
                <span className="inline-flex items-center gap-1">
                  <span
                    className="h-0.5 w-3 border-b border-dashed"
                    style={{ borderColor: chartTheme.ma200 }}
                  />
                  200MA
                </span>
                <span className="text-[var(--text-muted)]">下栏：成交量</span>
              </div>
              {isHistoricalView && (
                <span
                  className="rounded px-1.5 py-0.5 text-[10px] font-medium"
                  style={{
                    backgroundColor: 'var(--amber-soft)',
                    color: 'var(--amber-text)',
                  }}
                >
                  历史视角 · 复权后近1年曲线
                </span>
              )}
            </div>

            {historyLoading ? (
              <div className="h-[268px] flex flex-col justify-between py-2" aria-busy="true">
                <div className="skeleton-box h-[178px] w-full" />
                <div className="skeleton-box h-[54px] w-full" />
              </div>
            ) : historyError ? (
              <div className="h-[268px] flex flex-col items-center justify-center gap-2 text-center">
                <p className="text-xs text-[var(--text-secondary)]">{historyError}</p>
                <button
                  type="button"
                  onClick={() => setRetryToken((t) => t + 1)}
                  className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                  style={{ borderColor: 'var(--border-strong)' }}
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  重试加载曲线
                </button>
              </div>
            ) : chartOption ? (
              <EChartBox option={chartOption} className="h-[268px] w-full" />
            ) : (
              <div className="h-[268px] flex items-center justify-center text-xs text-[var(--text-muted)]">
                暂未找到该标的近 1 年历史序列
              </div>
            )}
          </div>

          {/* 6-Horizon Returns Strip */}
          <div
            className="grid grid-cols-6 divide-x rounded-xl border overflow-hidden"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            {RETURN_HORIZONS.map((h) => (
              <div
                key={h.id}
                className="py-2 px-1 text-center"
                style={{ borderColor: 'var(--border-hairline)' }}
              >
                <div className="font-mono-num text-[10px] text-[var(--text-muted)]">
                  {h.label}
                </div>
                <PctText
                  value={etf.ret[h.id]}
                  className="text-[11px] sm:text-xs font-semibold block mt-0.5"
                />
              </div>
            ))}
          </div>

          {/* Valuation & Volume KPI Grid */}
          <div className="grid grid-cols-2 gap-2">
            <div className="rounded-lg border p-2.5 bg-[var(--bg-subtle)] border-[var(--border-subtle)]">
              <div className="text-[11px] text-[var(--text-muted)]">52W 回撤 / 区间水位</div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span
                  className="font-mono-num text-sm font-semibold"
                  style={{
                    color:
                      (etf.valuation.dd_52w ?? 0) <= -10
                        ? 'var(--down)'
                        : 'var(--text-primary)',
                  }}
                >
                  {formatPct(etf.valuation.dd_52w, false)}
                </span>
                <RangePositionBar value={etf.valuation.pos_52w} widthClass="w-11" />
              </div>
            </div>

            <div className="rounded-lg border p-2.5 bg-[var(--bg-subtle)] border-[var(--border-subtle)]">
              <div className="text-[11px] text-[var(--text-muted)]">200MA 偏离 / 趋势</div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span
                  className="font-mono-num text-sm font-semibold"
                  style={{ color: getDirectionColorVar(etf.valuation.ma200_dev) }}
                >
                  {formatPct(etf.valuation.ma200_dev, true)}
                </span>
                <TrendBadge state={etf.valuation.trend_state} />
              </div>
            </div>

            <div className="rounded-lg border p-2.5 bg-[var(--bg-subtle)] border-[var(--border-subtle)]">
              <div className="text-[11px] text-[var(--text-muted)]">Wilder RSI(14)</div>
              <div className="mt-1 flex items-center justify-between gap-2">
                <span className="font-mono-num text-sm font-semibold text-[var(--text-primary)]">
                  {etf.valuation.rsi_14 !== null ? etf.valuation.rsi_14.toFixed(1) : '—'}
                </span>
                <span className="text-[11px] text-[var(--text-secondary)]">
                  {etf.valuation.rsi_zone === 'overbought'
                    ? '过热区'
                    : etf.valuation.rsi_zone === 'oversold'
                      ? '超卖区'
                      : '常态区'}
                </span>
              </div>
            </div>

            <div className="rounded-lg border p-2.5 bg-[var(--bg-subtle)] border-[var(--border-subtle)]">
              <div className="text-[11px] text-[var(--text-muted)]">量价动作 / 相对量比</div>
              <div className="mt-1 flex items-center justify-between gap-1.5">
                <VolumeActionBadge action={etf.volume_flow.volume_action} />
                <span className="font-mono-num text-xs font-medium text-[var(--text-secondary)]">
                  {formatRvol(etf.volume_flow.rvol)}
                </span>
              </div>
            </div>

            <div className="rounded-lg border p-2.5 bg-[var(--bg-subtle)] border-[var(--border-subtle)]">
              <div className="text-[11px] text-[var(--text-muted)]">日成交额</div>
              <div className="mt-1 font-mono-num text-sm font-semibold text-[var(--text-primary)]">
                {formatDollarVol(etf.volume_flow.dollar_vol)}
              </div>
            </div>

            <div className="rounded-lg border p-2.5 bg-[var(--bg-subtle)] border-[var(--border-subtle)]">
              <div className="text-[11px] text-[var(--text-muted)]">当日波动倍数 / 5日流向</div>
              <div className="mt-1 flex items-center justify-between font-mono-num text-xs">
                <span className="font-semibold text-[var(--text-primary)]">
                  {etf.volume_flow.z_ret !== null ? `${etf.volume_flow.z_ret.toFixed(2)}x` : '—'}
                </span>
                <span style={{ color: getDirectionColorVar(etf.volume_flow.flow_5d) }}>
                  {etf.volume_flow.flow_5d !== null
                    ? `${etf.volume_flow.flow_5d > 0 ? '+' : ''}${Math.round(etf.volume_flow.flow_5d * 100)}%`
                    : '—'}
                </span>
              </div>
            </div>
          </div>

          {/* RRG Position Card */}
          {etf.rrg_group && rrg?.rrg_eligible && rrg.quadrant && rrgLast && (
            <div
              className="rounded-xl border p-3 space-y-2"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                  <Compass className="h-3.5 w-3.5 text-[var(--accent)]" />
                  RRG 轮动位置 ({RRG_GROUP_MAP[etf.rrg_group].short_zh})
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onJumpToRrg(etf.rrg_group!);
                    onClose();
                  }}
                  className="inline-flex items-center gap-0.5 text-[11px] font-medium hover:underline"
                  style={{ color: 'var(--accent)' }}
                >
                  在轮动图查看
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <QuadrantBadge quadrant={rrg.quadrant} />
                  {rrgTransitioned && rrg.prev_quadrant && (
                    <span
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px]"
                      style={{
                        backgroundColor: 'var(--amber-soft)',
                        color: 'var(--amber-text)',
                      }}
                    >
                      上期 {RRG_QUADRANT_META[rrg.prev_quadrant].label}
                      <ArrowRight className="h-3 w-3" />
                      {RRG_QUADRANT_META[rrg.quadrant].label}
                    </span>
                  )}
                </div>
                <div className="font-mono-num text-xs text-[var(--text-secondary)]">
                  RS <strong className="text-[var(--text-primary)]">{rrgLast.rs.toFixed(2)}</strong>
                  {' · '}
                  Mom <strong className="text-[var(--text-primary)]">{rrgLast.mom.toFixed(2)}</strong>
                </div>
              </div>
            </div>
          )}

          {/* Related News */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-[var(--text-primary)]">
              关联归因新闻 ({relatedNews.length})
            </h3>
            {relatedNews.length === 0 ? (
              <div
                className="rounded-lg border px-3 py-4 text-center text-xs text-[var(--text-muted)]"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                当日快照暂无直接关联 ${etf.ticker} 的归因新闻。
              </div>
            ) : (
              <div className="space-y-2">
                {relatedNews.map((item) => (
                  <a
                    key={item.id}
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="block rounded-lg border p-2.5 transition-colors hover:bg-[var(--bg-hover)]"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-xs font-medium leading-snug text-[var(--text-primary)]">
                        {item.title_zh ?? item.title_en}
                      </span>
                      <ExternalLink className="h-3 w-3 shrink-0 mt-0.5 text-[var(--text-muted)]" />
                    </div>
                    {item.summary_zh && (
                      <p className="mt-1 text-[11px] leading-relaxed text-[var(--text-secondary)]">
                        {item.summary_zh}
                      </p>
                    )}
                    <div className="mt-1.5 flex items-center gap-2 text-[10px] text-[var(--text-muted)] font-mono-num">
                      <span>{item.source}</span>
                      <span>{formatShortTime(item.published_at)}</span>
                      {item.requires_proxy && (
                        <span className="inline-flex items-center gap-0.5">
                          <GlobeLock className="h-2.5 w-2.5" />
                          需代理
                        </span>
                      )}
                    </div>
                  </a>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
