import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  Compass,
  LayoutGrid,
  Sparkles,
} from 'lucide-react';
import type {
  AnomalyLevel,
  CategoryId,
  DailySnapshot,
  EtfSnapshot,
  ReturnHorizon,
  RrgGroupId,
  RrgQuadrant,
} from '../types/dashboard';
import {
  ANOMALY_LEVEL_META,
  CATEGORIES,
  CATEGORY_MAP,
  RETURN_HORIZONS,
  RRG_GROUPS,
  RRG_QUADRANT_META,
} from '../lib/metadata';
import {
  formatPct,
  formatPrice,
  formatRvol,
  getDirectionColorVar,
  getHeatCellBg,
  selectTopAnomalies,
} from '../lib/format';
import { useChartTheme } from '../hooks/useThemeTokens';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { EChartBox, type EChartEventParams } from '../components/EChartBox';
import {
  PctText,
  QuadrantBadge,
  SectionHeader,
  VolumeActionBadge,
} from '../components/Primitives';
import type { EChartsCoreOption } from '../lib/echarts';

interface RotationViewProps {
  snapshot: DailySnapshot;
  initialRrgGroup?: RrgGroupId;
  onOpenDrawer: (ticker: string) => void;
}

const QUADRANTS_ORDER: readonly RrgQuadrant[] = [
  'leading',
  'improving',
  'weakening',
  'lagging',
];

function distanceFromCenter(etf: EtfSnapshot): number {
  const tail = etf.rrg?.tail;
  if (!tail || tail.length === 0) return 0;
  const last = tail[tail.length - 1];
  const dist = Math.hypot(last.rs - 100, last.mom - 100);
  const anomBoost = (etf.volume_flow.anomaly_score ?? 0) * 0.25;
  return dist + anomBoost;
}

export function RotationView({
  snapshot,
  initialRrgGroup = 'sectors',
  onOpenDrawer,
}: RotationViewProps) {
  const chartTheme = useChartTheme();
  const isMobile = useMediaQuery('(max-width: 767px)');

  // Section A: RRG State
  const [rrgGroup, setRrgGroup] = useState<RrgGroupId>(initialRrgGroup);
  const [tailWeeks, setTailWeeks] = useState<4 | 8>(8);
  const [rrgMode, setRrgMode] = useState<'chart' | 'board'>('chart');
  const [hoveredTicker, setHoveredTicker] = useState<string | null>(null);
  const [mobileQuadrantFilter, setMobileQuadrantFilter] = useState<'top4' | 'all' | RrgQuadrant>(
    'top4',
  );
  const [mobileSelectedTicker, setMobileSelectedTicker] = useState<string | null>(null);

  useEffect(() => {
    setRrgGroup(initialRrgGroup);
  }, [initialRrgGroup]);

  // Section B: 8-Category HTML/CSS Grid Heatmap State
  const [heatmapCat, setHeatmapCat] = useState<CategoryId>('us_sectors');
  const [heatSortHorizon, setHeatSortHorizon] = useState<ReturnHorizon>('1d');
  const [heatSortDir, setHeatSortDir] = useState<'desc' | 'asc'>('desc');
  const [mobileHeatHorizon, setMobileHeatHorizon] = useState<ReturnHorizon>('1m');

  // Section C: Anomaly Radar Filters
  const [anomCat, setAnomCat] = useState<'all' | CategoryId>('all');
  const [anomLevel, setAnomLevel] = useState<'all' | Exclude<AnomalyLevel, 'none'>>('all');
  const [anomDir, setAnomDir] = useState<'all' | 'bull' | 'bear'>('all');

  const rrgGroupItems = useMemo(() => {
    return snapshot.etfs.filter(
      (e) => e.rrg_group === rrgGroup && e.rrg?.rrg_eligible && e.rrg.tail.length >= 2,
    );
  }, [snapshot.etfs, rrgGroup]);

  // Reset mobile selection when group changes
  useEffect(() => {
    setHoveredTicker(null);
    if (rrgGroupItems.length > 0) {
      const sorted = [...rrgGroupItems].sort(
        (a, b) => distanceFromCenter(b) - distanceFromCenter(a),
      );
      setMobileSelectedTicker(sorted[0].ticker);
    } else {
      setMobileSelectedTicker(null);
    }
  }, [rrgGroup, rrgGroupItems]);

  const partialWeekDate = useMemo(() => {
    for (const item of rrgGroupItems) {
      if (item.rrg?.is_partial_week && item.rrg.tail.length > 0) {
        return item.rrg.tail[item.rrg.tail.length - 1].d;
      }
    }
    return null;
  }, [rrgGroupItems]);

  const visibleRrgItems = useMemo(() => {
    if (!isMobile) return rrgGroupItems;
    if (mobileQuadrantFilter === 'all') return rrgGroupItems;
    if (mobileQuadrantFilter === 'top4') {
      return [...rrgGroupItems]
        .sort((a, b) => distanceFromCenter(b) - distanceFromCenter(a))
        .slice(0, 4);
    }
    return rrgGroupItems.filter((e) => e.rrg?.quadrant === mobileQuadrantFilter);
  }, [isMobile, rrgGroupItems, mobileQuadrantFilter]);

  const mobileSelectedEtf = useMemo(
    () => rrgGroupItems.find((e) => e.ticker === mobileSelectedTicker) ?? visibleRrgItems[0] ?? null,
    [rrgGroupItems, mobileSelectedTicker, visibleRrgItems],
  );

  // Build ECharts RRG option (dataZoom strictly omitted to prevent scroll hijacking)
  const rrgOption = useMemo<EChartsCoreOption>(() => {
    const items = visibleRrgItems;
    let maxDx = 2.2;
    let maxDy = 2.2;

    for (const item of items) {
      const pts = item.rrg!.tail.slice(-tailWeeks);
      for (const p of pts) {
        maxDx = Math.max(maxDx, Math.abs(p.rs - 100));
        maxDy = Math.max(maxDy, Math.abs(p.mom - 100));
      }
    }

    const spanX = Math.ceil((maxDx + 0.6) * 2) / 2;
    const spanY = Math.ceil((maxDy + 0.6) * 2) / 2;
    const minX = 100 - spanX;
    const maxX = 100 + spanX;
    const minY = 100 - spanY;
    const maxY = 100 + spanY;

    const activeFocus = isMobile ? mobileSelectedTicker : hoveredTicker;

    const getQuadColor = (q: RrgQuadrant | null) => {
      switch (q) {
        case 'leading':
          return chartTheme.quadrants.leading;
        case 'weakening':
          return chartTheme.quadrants.weakening;
        case 'lagging':
          return chartTheme.quadrants.lagging;
        case 'improving':
          return chartTheme.quadrants.improving;
        default:
          return chartTheme.accent;
      }
    };

    const series: Record<string, unknown>[] = [
      // Invisible base series solely carrying 4 quadrant background areas & (100,100) crosshair
      {
        name: '__quadrants__',
        type: 'scatter',
        silent: true,
        data: [],
        markLine: {
          silent: true,
          symbol: 'none',
          animation: false,
          lineStyle: {
            color: chartTheme.axisLine,
            width: 1.2,
            type: 'dashed',
          },
          label: { show: false },
          data: [{ xAxis: 100 }, { yAxis: 100 }],
        },
        markArea: {
          silent: true,
          animation: false,
          data: [
            [
              { coord: [100, 100], itemStyle: { color: chartTheme.quadrants.leadingBg } },
              { coord: [maxX, maxY] },
            ],
            [
              { coord: [100, minY], itemStyle: { color: chartTheme.quadrants.weakeningBg } },
              { coord: [maxX, 100] },
            ],
            [
              { coord: [minX, minY], itemStyle: { color: chartTheme.quadrants.laggingBg } },
              { coord: [100, 100] },
            ],
            [
              { coord: [minX, 100], itemStyle: { color: chartTheme.quadrants.improvingBg } },
              { coord: [100, maxY] },
            ],
          ],
        },
      },
    ];

    const headPoints: Record<string, unknown>[] = [];
    const labelBg = chartTheme.isDark
      ? 'rgba(11, 15, 23, 0.80)'
      : 'rgba(255, 255, 255, 0.88)';
    const labelBorder = chartTheme.isDark
      ? 'rgba(148, 163, 184, 0.22)'
      : 'rgba(15, 23, 42, 0.14)';

    for (const item of items) {
      const pts = item.rrg!.tail.slice(-tailWeeks);
      const qColor = getQuadColor(item.rrg!.quadrant);
      const isFocused = !activeFocus || activeFocus === item.ticker;
      const isStrongFocus = activeFocus === item.ticker;
      const opacity = isFocused ? 1 : isMobile ? 0.32 : 0.16;
      const lastPt = pts[pts.length - 1];

      // 1) Trajectory line (head dot & label rendered by merged scatter series below)
      series.push({
        name: item.ticker,
        type: 'line',
        smooth: 0.25,
        showSymbol: true,
        symbol: 'circle',
        symbolSize: (_val: unknown, params: { dataIndex: number }) =>
          params.dataIndex === pts.length - 1 ? 0 : 3.5,
        z: isStrongFocus ? 20 : 5,
        lineStyle: {
          color: qColor,
          width: isStrongFocus ? 2.8 : 1.75,
          opacity,
        },
        itemStyle: {
          color: qColor,
          opacity,
          borderColor: chartTheme.surface,
          borderWidth: 1,
        },
        label: { show: false },
        data: pts.map((pt) => ({
          value: [pt.rs, pt.mom],
          date: pt.d,
          ticker: item.ticker,
          nameZh: item.name_zh,
          quadrant: item.rrg!.quadrant,
          ret1d: item.ret['1d'],
        })),
      });

      // 2) Head point aggregated into unified scatter series for cross-ticker collision avoidance
      headPoints.push({
        name: item.ticker,
        value: [lastPt.rs, lastPt.mom],
        date: lastPt.d,
        ticker: item.ticker,
        nameZh: item.name_zh,
        quadrant: item.rrg!.quadrant,
        ret1d: item.ret['1d'],
        symbolSize: isStrongFocus ? 11.5 : 9,
        itemStyle: {
          color: qColor,
          opacity: isFocused ? 1 : isMobile ? 0.55 : 0.28,
          borderColor: chartTheme.surface,
          borderWidth: 1.5,
        },
        label: {
          show: true,
          position: 'top',
          distance: 6,
          formatter: item.ticker,
          color: isStrongFocus ? chartTheme.textPrimary : qColor,
          fontSize: isStrongFocus ? 12 : 11,
          fontWeight: isStrongFocus ? 700 : 600,
          fontFamily: "'JetBrains Mono', monospace",
          opacity: isFocused ? 1 : isMobile ? 0.5 : 0.28,
          backgroundColor: labelBg,
          borderColor: isStrongFocus ? qColor : labelBorder,
          borderWidth: isStrongFocus ? 1 : 0.5,
          borderRadius: 3,
          padding: [1, 4],
        },
      });
    }

    series.push({
      name: '__heads__',
      type: 'scatter',
      z: 30,
      labelLayout: { moveOverlap: 'shiftY' },
      data: headPoints,
    });

    return {
      animationDuration: 220,
      backgroundColor: 'transparent',
      tooltip: {
        trigger: 'item',
        confine: true,
        backgroundColor: chartTheme.tooltipBg,
        borderColor: chartTheme.tooltipBorder,
        textStyle: { color: chartTheme.textPrimary, fontSize: 12 },
        formatter: (params: unknown) => {
          const p = params as {
            data?: {
              ticker?: string;
              nameZh?: string;
              date?: string;
              value?: [number, number];
              quadrant?: RrgQuadrant;
              ret1d?: number | null;
            };
          };
          const d = p.data;
          if (!d?.ticker || !d.value) return '';
          const qLabel = d.quadrant ? RRG_QUADRANT_META[d.quadrant].label : '—';
          return [
            `<div style="font-weight:600;margin-bottom:4px;">${d.ticker} · ${d.nameZh ?? ''}</div>`,
            `<div style="font-size:11px;opacity:0.85;">周节点：${d.date ?? ''} (${qLabel})</div>`,
            `<div style="font-family:monospace;font-size:11px;margin-top:3px;">RS-Ratio: <b>${d.value[0].toFixed(2)}</b> &nbsp; RS-Mom: <b>${d.value[1].toFixed(2)}</b></div>`,
            `<div style="font-family:monospace;font-size:11px;">当日涨跌: ${formatPct(d.ret1d)}</div>`,
          ].join('');
        },
      },
      grid: { left: 48, right: 18, top: 26, bottom: 38 },
      xAxis: {
        type: 'value',
        name: 'RS-Ratio',
        nameLocation: 'middle',
        nameGap: 22,
        nameTextStyle: { color: chartTheme.textMuted, fontSize: 11 },
        min: minX,
        max: maxX,
        axisLine: { lineStyle: { color: chartTheme.axisLine } },
        splitLine: { lineStyle: { color: chartTheme.gridLine } },
        axisLabel: { color: chartTheme.textMuted, fontSize: 10 },
      },
      yAxis: {
        type: 'value',
        name: 'RS-Mom',
        nameLocation: 'middle',
        nameGap: 34,
        nameTextStyle: { color: chartTheme.textMuted, fontSize: 11 },
        min: minY,
        max: maxY,
        axisLine: { lineStyle: { color: chartTheme.axisLine } },
        splitLine: { lineStyle: { color: chartTheme.gridLine } },
        axisLabel: { color: chartTheme.textMuted, fontSize: 10 },
      },
      series,
    };
  }, [visibleRrgItems, tailWeeks, chartTheme, hoveredTicker, mobileSelectedTicker, isMobile]);

  const extractTickerFromEvent = (params: EChartEventParams): string | null => {
    const dataTicker =
      params.data && typeof params.data === 'object' && 'ticker' in params.data
        ? String((params.data as { ticker?: unknown }).ticker ?? '')
        : '';
    if (dataTicker) return dataTicker;
    if (params.seriesName && params.seriesName !== '__quadrants__' && params.seriesName !== '__heads__') {
      return params.seriesName;
    }
    return null;
  };

  const handleRrgClick = (params: EChartEventParams) => {
    const ticker = extractTickerFromEvent(params);
    if (!ticker) return;
    if (isMobile) {
      setMobileSelectedTicker(ticker);
    } else {
      onOpenDrawer(ticker);
    }
  };

  const handleRrgMouseOver = (params: EChartEventParams) => {
    if (isMobile) return;
    const ticker = extractTickerFromEvent(params);
    if (ticker) {
      setHoveredTicker(ticker);
    }
  };

  // Grouped by quadrant for Quadrant Board
  const quadrantGroups = useMemo(() => {
    const map: Record<RrgQuadrant, EtfSnapshot[]> = {
      leading: [],
      improving: [],
      weakening: [],
      lagging: [],
    };
    for (const item of rrgGroupItems) {
      const q = item.rrg?.quadrant;
      if (q) map[q].push(item);
    }
    for (const q of QUADRANTS_ORDER) {
      map[q].sort((a, b) => {
        const rsa = a.rrg?.tail[a.rrg.tail.length - 1]?.rs ?? 0;
        const rsb = b.rrg?.tail[b.rrg.tail.length - 1]?.rs ?? 0;
        return rsb - rsa;
      });
    }
    return map;
  }, [rrgGroupItems]);

  // Section B: 8-Category HTML/CSS Heatmap Rows
  const heatmapRows = useMemo(() => {
    return snapshot.etfs
      .filter((e) => e.pool === 'core' && e.category === heatmapCat)
      .sort((a, b) => {
        const va = a.ret[heatSortHorizon] ?? -9999;
        const vb = b.ret[heatSortHorizon] ?? -9999;
        return heatSortDir === 'desc' ? vb - va : va - vb;
      });
  }, [snapshot.etfs, heatmapCat, heatSortHorizon, heatSortDir]);

  const toggleHeatSort = (h: ReturnHorizon) => {
    if (heatSortHorizon === h) {
      setHeatSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setHeatSortHorizon(h);
      setHeatSortDir('desc');
    }
  };

  // Section C: Full-Pool Anomaly Radar Top 25
  const anomalyRows = useMemo(() => {
    const base = selectTopAnomalies(snapshot.etfs, 128);
    return base
      .filter((e) => {
        if (anomCat !== 'all' && e.category !== anomCat) return false;
        if (anomLevel !== 'all' && e.volume_flow.anomaly_level !== anomLevel) return false;
        if (anomDir === 'bull' && (e.ret['1d'] ?? 0) < 0) return false;
        if (anomDir === 'bear' && (e.ret['1d'] ?? 0) >= 0) return false;
        return true;
      })
      .slice(0, 25);
  }, [snapshot.etfs, anomCat, anomLevel, anomDir]);

  return (
    <div className="space-y-5">
      {/* Section A: Full 6-Group RRG */}
      <section className="terminal-panel p-4" aria-label="6 组 RRG 相对轮动图">
        <SectionHeader
          title="RRG 相对轮动图（基准 SPY）"
          subtitle="周线双平滑 RS-Ratio / RS-Momentum · 悬停高亮单轨"
          right={
            <div className="flex items-center gap-1.5">
              {/* Tail Weeks Toggle */}
              <div className="inline-flex rounded-lg border p-0.5 border-[var(--border-subtle)] bg-[var(--bg-subtle)]">
                {([4, 8] as const).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setTailWeeks(w)}
                    className="rounded-md px-2 py-1 font-mono-num text-[11px] font-medium transition-colors"
                    style={
                      tailWeeks === w
                        ? { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }
                        : { color: 'var(--text-muted)' }
                    }
                  >
                    {w}周
                  </button>
                ))}
              </div>

              {/* Chart / Quadrant Board Toggle */}
              <div className="inline-flex rounded-lg border p-0.5 border-[var(--border-subtle)] bg-[var(--bg-subtle)]">
                <button
                  type="button"
                  onClick={() => setRrgMode('chart')}
                  aria-label="切换至 RRG 轨迹图"
                  aria-pressed={rrgMode === 'chart'}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap"
                  style={
                    rrgMode === 'chart'
                      ? { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }
                      : { color: 'var(--text-muted)' }
                  }
                >
                  <Compass className="h-3.5 w-3.5 shrink-0" />
                  <span className="sm:hidden">轨迹</span>
                  <span className="hidden sm:inline">轨迹图</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRrgMode('board')}
                  aria-label="切换至四象限卡片榜"
                  aria-pressed={rrgMode === 'board'}
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap"
                  style={
                    rrgMode === 'board'
                      ? { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }
                      : { color: 'var(--text-muted)' }
                  }
                >
                  <LayoutGrid className="h-3.5 w-3.5 shrink-0" />
                  <span>象限榜</span>
                </button>
              </div>
            </div>
          }
        />

        {/* 6 RRG Group Pills */}
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {RRG_GROUPS.map((g) => {
              const active = rrgGroup === g.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setRrgGroup(g.id)}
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
                  {g.short_zh}
                </button>
              );
            })}
          </div>

          {partialWeekDate && (
            <span
              className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px]"
              style={{
                backgroundColor: 'var(--amber-soft)',
                color: 'var(--amber-text)',
              }}
            >
              <Sparkles className="h-3 w-3" />
              本周交易未满 · 末点截至 <span className="font-mono-num">{partialWeekDate}</span>
            </span>
          )}
        </div>

        {rrgMode === 'chart' ? (
          <>
            {/* Mobile Quadrant Filter Pills */}
            {isMobile && (
              <div className="flex flex-wrap items-center gap-1.5 mb-2.5">
                {(
                  [
                    { id: 'top4', label: '精选 Top 4' },
                    { id: 'leading', label: '领涨' },
                    { id: 'improving', label: '改善' },
                    { id: 'weakening', label: '转弱' },
                    { id: 'lagging', label: '落后' },
                    { id: 'all', label: `全部 (${rrgGroupItems.length})` },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMobileQuadrantFilter(opt.id)}
                    className="rounded-md border px-2 py-1 text-[11px] font-medium"
                    style={
                      mobileQuadrantFilter === opt.id
                        ? {
                            backgroundColor: 'var(--bg-active)',
                            borderColor: 'var(--border-strong)',
                            color: 'var(--text-primary)',
                          }
                        : {
                            backgroundColor: 'var(--bg-subtle)',
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-secondary)',
                          }
                    }
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              {/* Chart Canvas */}
              <div className="lg:col-span-8 relative rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1">
                {/* Crisp Quadrant Corner Labels */}
                <span
                  className="pointer-events-none absolute top-3 left-14 z-10 text-[10px] font-semibold tracking-wide"
                  style={{ color: 'var(--q-improving)' }}
                >
                  改善 Improving
                </span>
                <span
                  className="pointer-events-none absolute top-3 right-5 z-10 text-[10px] font-semibold tracking-wide"
                  style={{ color: 'var(--q-leading)' }}
                >
                  领涨 Leading
                </span>
                <span
                  className="pointer-events-none absolute bottom-10 left-14 z-10 text-[10px] font-semibold tracking-wide"
                  style={{ color: 'var(--q-lagging)' }}
                >
                  落后 Lagging
                </span>
                <span
                  className="pointer-events-none absolute bottom-10 right-5 z-10 text-[10px] font-semibold tracking-wide"
                  style={{ color: 'var(--q-weakening)' }}
                >
                  转弱 Weakening
                </span>

                <EChartBox
                  option={rrgOption}
                  className="h-[340px] sm:h-[400px] w-full"
                  onClick={handleRrgClick}
                  onMouseOver={handleRrgMouseOver}
                  onGlobalOut={() => !isMobile && setHoveredTicker(null)}
                />
              </div>

              {/* Desktop Interactive Legend Rail */}
              <div className="hidden lg:flex lg:col-span-4 flex-col rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] overflow-hidden">
                <div className="px-3 py-2 border-b border-[var(--border-subtle)] flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                  <span>悬停聚焦轨迹 · 点击展开详情</span>
                  <span className="font-mono-num">{rrgGroupItems.length} 只</span>
                </div>
                <div className="flex-1 max-h-[372px] overflow-y-auto divide-y divide-[var(--border-hairline)]">
                  {rrgGroupItems.map((etf) => {
                    const lastPt = etf.rrg!.tail[etf.rrg!.tail.length - 1];
                    const isHovered = hoveredTicker === etf.ticker;
                    const transitioned =
                      etf.rrg!.quadrant &&
                      etf.rrg!.prev_quadrant &&
                      etf.rrg!.quadrant !== etf.rrg!.prev_quadrant;
                    return (
                      <button
                        key={etf.ticker}
                        type="button"
                        onMouseEnter={() => setHoveredTicker(etf.ticker)}
                        onMouseLeave={() => setHoveredTicker(null)}
                        onClick={() => onOpenDrawer(etf.ticker)}
                        className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left transition-colors"
                        style={{
                          backgroundColor: isHovered ? 'var(--bg-hover)' : 'transparent',
                        }}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono-num text-xs font-bold text-[var(--text-primary)]">
                              {etf.ticker}
                            </span>
                            <span className="text-xs text-[var(--text-secondary)] truncate">
                              {etf.name_zh}
                            </span>
                            {transitioned && (
                              <span
                                className="rounded px-1 py-0.2 text-[10px]"
                                style={{
                                  backgroundColor: 'var(--amber-soft)',
                                  color: 'var(--amber-text)',
                                }}
                              >
                                跃迁
                              </span>
                            )}
                          </div>
                          <div className="font-mono-num text-[10px] text-[var(--text-muted)] mt-0.5">
                            RS {lastPt.rs.toFixed(1)} · Mom {lastPt.mom.toFixed(1)}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {etf.rrg?.quadrant && <QuadrantBadge quadrant={etf.rrg.quadrant} compact />}
                          <PctText value={etf.ret['1d']} className="text-xs font-medium w-13 text-right" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Mobile Pinned Selected Node Detail Strip */}
            {isMobile && mobileSelectedEtf && mobileSelectedEtf.rrg && (
              <div
                className="mt-2.5 rounded-lg border p-3 flex items-center justify-between gap-2"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-strong)',
                }}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono-num text-sm font-bold text-[var(--text-primary)]">
                      {mobileSelectedEtf.ticker}
                    </span>
                    <span className="text-xs text-[var(--text-secondary)] truncate">
                      {mobileSelectedEtf.name_zh}
                    </span>
                    {mobileSelectedEtf.rrg.quadrant && (
                      <QuadrantBadge quadrant={mobileSelectedEtf.rrg.quadrant} compact />
                    )}
                  </div>
                  <div className="mt-1 flex items-center gap-3 font-mono-num text-[11px] text-[var(--text-muted)]">
                    <span>
                      RS {mobileSelectedEtf.rrg.tail[mobileSelectedEtf.rrg.tail.length - 1].rs.toFixed(1)}
                    </span>
                    <span>
                      Mom {mobileSelectedEtf.rrg.tail[mobileSelectedEtf.rrg.tail.length - 1].mom.toFixed(1)}
                    </span>
                    <PctText value={mobileSelectedEtf.ret['1d']} className="font-semibold" />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenDrawer(mobileSelectedEtf.ticker)}
                  className="shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold"
                  style={{ backgroundColor: 'var(--accent)', color: 'var(--text-inverse)' }}
                >
                  看详情
                </button>
              </div>
            )}
          </>
        ) : (
          /* Four-Quadrant Card Board View */
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {QUADRANTS_ORDER.map((q) => {
              const items = quadrantGroups[q];
              const qMeta = RRG_QUADRANT_META[q];
              return (
                <div
                  key={q}
                  className="rounded-lg border p-3"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <div className="flex items-center justify-between pb-2 mb-2 border-b border-[var(--border-subtle)]">
                    <div className="flex items-center gap-2">
                      <QuadrantBadge quadrant={q} />
                      <span className="text-[11px] text-[var(--text-muted)]">{qMeta.desc}</span>
                    </div>
                    <span className="font-mono-num text-xs text-[var(--text-muted)]">
                      {items.length}
                    </span>
                  </div>

                  {items.length === 0 ? (
                    <div className="py-4 text-center text-xs text-[var(--text-muted)]">
                      当前无标的落入该象限
                    </div>
                  ) : (
                    <div className="divide-y divide-[var(--border-hairline)]">
                      {items.map((etf) => {
                        const lastPt = etf.rrg!.tail[etf.rrg!.tail.length - 1];
                        const transitioned =
                          etf.rrg!.prev_quadrant && etf.rrg!.prev_quadrant !== etf.rrg!.quadrant;
                        return (
                          <button
                            key={etf.ticker}
                            type="button"
                            onClick={() => onOpenDrawer(etf.ticker)}
                            className="w-full py-2 px-1 -mx-1 rounded flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-2 text-left hover:bg-[var(--bg-hover)] transition-colors"
                          >
                            {/* Mobile Row 1 / Desktop Left */}
                            <div className="flex items-center justify-between sm:justify-start gap-2 min-w-0">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="font-mono-num text-xs font-bold text-[var(--text-primary)] w-11 shrink-0">
                                  {etf.ticker}
                                </span>
                                <span className="text-xs text-[var(--text-primary)] sm:text-[var(--text-secondary)] truncate">
                                  {etf.name_zh}
                                </span>
                              </div>
                              <PctText
                                value={etf.ret['1d']}
                                className="sm:hidden font-medium text-xs shrink-0"
                              />
                              {transitioned && etf.rrg!.prev_quadrant && (
                                <span
                                  className="hidden sm:inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] whitespace-nowrap shrink-0"
                                  style={{
                                    backgroundColor: 'var(--amber-soft)',
                                    color: 'var(--amber-text)',
                                  }}
                                >
                                  {RRG_QUADRANT_META[etf.rrg!.prev_quadrant].label}
                                  <ArrowRight className="h-2.5 w-2.5" />
                                  {qMeta.label}
                                </span>
                              )}
                            </div>
                            {/* Mobile Row 2 / Desktop Right */}
                            <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0 font-mono-num text-xs">
                              <span className="text-[11px] text-[var(--text-muted)]">
                                <span className="sm:hidden">
                                  RS {lastPt.rs.toFixed(1)} · Mom {lastPt.mom.toFixed(1)}
                                </span>
                                <span className="hidden sm:inline">
                                  {lastPt.rs.toFixed(1)}/{lastPt.mom.toFixed(1)}
                                </span>
                              </span>
                              {transitioned && etf.rrg!.prev_quadrant && (
                                <span
                                  className="sm:hidden inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] whitespace-nowrap shrink-0"
                                  style={{
                                    backgroundColor: 'var(--amber-soft)',
                                    color: 'var(--amber-text)',
                                  }}
                                >
                                  {RRG_QUADRANT_META[etf.rrg!.prev_quadrant].label}
                                  <ArrowRight className="h-2.5 w-2.5" />
                                  {qMeta.label}
                                </span>
                              )}
                              <PctText
                                value={etf.ret['1d']}
                                className="hidden sm:inline-block font-medium w-14 text-right"
                              />
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Section B: 8-Category HTML/CSS Grid Heatmap Matrix (Strictly no Canvas) */}
      <section className="terminal-panel p-4" aria-label="8 类分组多周期热力矩阵">
        <SectionHeader
          title="8 类分组收益热力矩阵"
          subtitle="每次展示单类 10~20 行 · 原生 HTML 网格高对比渲染"
        />

        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {CATEGORIES.map((cat) => {
              const active = heatmapCat === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setHeatmapCat(cat.id)}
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
                  {cat.layer} {cat.short_zh}
                </button>
              );
            })}
          </div>

          <div className="flex md:hidden items-center gap-1">
            {RETURN_HORIZONS.filter((h) => h.id !== '1d').map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => {
                  setMobileHeatHorizon(h.id);
                  toggleHeatSort(h.id);
                }}
                className="rounded px-2 py-0.5 font-mono-num text-[11px] font-medium"
                style={
                  mobileHeatHorizon === h.id
                    ? { backgroundColor: 'var(--bg-active)', color: 'var(--text-primary)' }
                    : { color: 'var(--text-muted)' }
                }
              >
                {h.label}
              </button>
            ))}
          </div>
        </div>

        {/* Desktop HTML/CSS Grid Matrix */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                <th className="py-2 pr-3 text-left font-medium">标的</th>
                <th className="py-2 px-2 text-right font-medium">现价</th>
                <th className="py-2 px-2 text-right font-medium">量比</th>
                {RETURN_HORIZONS.map((h) => {
                  const isSorted = heatSortHorizon === h.id;
                  return (
                    <th key={h.id} className="py-2 px-1 text-right font-medium w-[88px]">
                      <button
                        type="button"
                        onClick={() => toggleHeatSort(h.id)}
                        className="inline-flex items-center justify-end gap-0.5 w-full hover:text-[var(--text-primary)] font-mono-num"
                        style={{ color: isSorted ? 'var(--accent)' : undefined }}
                      >
                        {h.label}
                        {isSorted &&
                          (heatSortDir === 'desc' ? (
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
              {heatmapRows.map((etf) => (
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
                  <td className="py-1.5 px-2 text-right font-mono-num text-[var(--text-primary)]">
                    ${formatPrice(etf.price)}
                  </td>
                  <td className="py-1.5 px-2 text-right font-mono-num text-[var(--text-secondary)]">
                    {formatRvol(etf.volume_flow.rvol)}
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

        {/* Mobile 3-Column Zero-Overflow Grid */}
        <div className="md:hidden divide-y divide-[var(--border-hairline)]">
          <div className="grid grid-cols-[1fr_74px_74px] gap-1.5 pb-1.5 text-[11px] text-[var(--text-muted)]">
            <span>标的</span>
            <span className="text-right font-mono-num">1D</span>
            <span className="text-right font-mono-num">{mobileHeatHorizon.toUpperCase()}</span>
          </div>
          {heatmapRows.map((etf) => (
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
                  ${formatPrice(etf.price)} · 量比 {formatRvol(etf.volume_flow.rvol)}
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
                  backgroundColor: getHeatCellBg(etf.ret[mobileHeatHorizon], mobileHeatHorizon),
                  color: getDirectionColorVar(etf.ret[mobileHeatHorizon]),
                }}
              >
                {formatPct(etf.ret[mobileHeatHorizon])}
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Section C: Full-Pool Anomaly Radar Top 25 */}
      <section className="terminal-panel p-4" aria-label="全池量价异动雷达">
        <SectionHeader
          title={`全池量价异动雷达 (${anomalyRows.length})`}
          subtitle="过滤现金与停牌标的 · 最多呈现 Top 25"
        />

        {/* Filter Bar */}
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <div className="relative inline-flex items-center">
            <select
              aria-label="按分类筛选异动"
              value={anomCat}
              onChange={(e) => setAnomCat(e.target.value as 'all' | CategoryId)}
              className="h-8 appearance-none rounded-lg border pl-2.5 pr-7 text-xs text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <option value="all" style={{ backgroundColor: 'var(--bg-surface)' }}>
                全部 8 大分类
              </option>
              {CATEGORIES.map((c) => (
                <option key={c.id} value={c.id} style={{ backgroundColor: 'var(--bg-surface)' }}>
                  {c.layer} {c.name_zh}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-[var(--text-muted)]"
              strokeWidth={2}
            />
          </div>

          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                { id: 'all', label: '全部级别' },
                { id: 'strong_anomaly', label: '强异动' },
                { id: 'extreme_move', label: '极端波动' },
                { id: 'heavy_turnover', label: '巨量换手' },
              ] as const
            ).map((lvl) => (
              <button
                key={lvl.id}
                type="button"
                onClick={() => setAnomLevel(lvl.id)}
                className="rounded-md border px-2 py-1 text-xs font-medium transition-colors"
                style={
                  anomLevel === lvl.id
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
                {lvl.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            {(
              [
                { id: 'all', label: '全方向' },
                { id: 'bull', label: '收涨' },
                { id: 'bear', label: '收跌' },
              ] as const
            ).map((d) => (
              <button
                key={d.id}
                type="button"
                onClick={() => setAnomDir(d.id)}
                className="rounded-md border px-2 py-1 text-xs font-medium transition-colors"
                style={
                  anomDir === d.id
                    ? {
                        backgroundColor: 'var(--bg-active)',
                        borderColor: 'var(--border-strong)',
                        color: 'var(--text-primary)',
                      }
                    : {
                        backgroundColor: 'var(--bg-subtle)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-secondary)',
                      }
                }
              >
                {d.label}
              </button>
            ))}
          </div>
        </div>

        {anomalyRows.length === 0 ? (
          <div className="py-10 text-center text-xs text-[var(--text-muted)]">
            当前筛选条件下暂无符合阈值的量价异动标的。
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-hairline)]">
            {anomalyRows.map((etf) => {
              const cat = CATEGORY_MAP[etf.category];
              const lvl = ANOMALY_LEVEL_META[etf.volume_flow.anomaly_level];
              return (
                <button
                  key={etf.ticker}
                  type="button"
                  onClick={() => onOpenDrawer(etf.ticker)}
                  className="w-full py-2.5 px-1.5 -mx-1.5 rounded-md flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 text-left transition-colors hover:bg-[var(--bg-hover)]"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="font-mono-num text-xs font-bold text-[var(--text-primary)] w-11 shrink-0">
                      {etf.ticker}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                          {etf.name_zh}
                        </span>
                        <span
                          className="rounded px-1.5 py-0.5 text-[10px] shrink-0"
                          style={{
                            backgroundColor: 'var(--bg-elevated)',
                            color: 'var(--text-muted)',
                          }}
                        >
                          {cat.short_zh}
                        </span>
                        <span
                          className="hidden sm:inline rounded px-1.5 py-0.5 text-[10px] shrink-0"
                          style={{
                            backgroundColor:
                              etf.volume_flow.anomaly_level === 'strong_anomaly'
                                ? 'var(--amber-soft)'
                                : 'var(--bg-elevated)',
                            color:
                              etf.volume_flow.anomaly_level === 'strong_anomaly'
                                ? 'var(--amber-text)'
                                : 'var(--text-secondary)',
                          }}
                        >
                          {lvl.label}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-2.5 font-mono-num text-[11px] text-[var(--text-muted)]">
                        <span>量比 {formatRvol(etf.volume_flow.rvol)}</span>
                        <span>
                          波动{' '}
                          {etf.volume_flow.z_ret !== null
                            ? `${etf.volume_flow.z_ret.toFixed(1)}x`
                            : '—'}
                        </span>
                        {etf.volume_flow.flow_5d !== null && (
                          <span className="hidden sm:inline">
                            5日资金倾向{' '}
                            <span style={{ color: getDirectionColorVar(etf.volume_flow.flow_5d) }}>
                              {etf.volume_flow.flow_5d > 0 ? '净买' : '净卖'}{' '}
                              {Math.abs(Math.round(etf.volume_flow.flow_5d * 100))}%
                            </span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0 ml-auto">
                    <span className="hidden md:inline font-mono-num text-xs text-[var(--text-secondary)]">
                      ${formatPrice(etf.price)}
                    </span>
                    <PctText
                      value={etf.ret['1d']}
                      className="text-xs font-semibold w-15 text-right"
                    />
                    <VolumeActionBadge action={etf.volume_flow.volume_action} />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
