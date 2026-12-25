import { useEffect, useMemo, useState, type JSX } from 'react';
import { Activity, Compass, Flame, Sparkles } from 'lucide-react';
import type {
  CategoryId,
  DailySnapshot,
  EtfSnapshot,
  ReturnHorizon,
  RrgGroupId,
  RrgQuadrant,
  VolumeAction,
} from '../types/dashboard';
import {
  ANOMALY_LEVEL_META,
  CATEGORIES,
  CATEGORY_MAP,
  RETURN_HORIZONS,
  RRG_GROUPS,
  RRG_QUADRANT_META,
  TREND_STATE_META,
} from '../lib/metadata';
import {
  formatDollarVol,
  formatPct,
  formatPrice,
  formatRvol,
  getTreemapCellColor,
  selectTopAnomalies,
} from '../lib/format';
import { useThemeTokens } from '../hooks/useThemeTokens';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { EChartBox, type EChartEventParams } from '../components/EChartBox';
import { PctText, VolumeActionBadge } from '../components/Primitives';
import type { EChartsCoreOption } from '../lib/echarts';

export interface RotationViewProps {
  snapshot: DailySnapshot;
  initialRrgGroup?: RrgGroupId;
  activeTicker?: string;
  onSelectTicker: (ticker: string, jumpToTerminal?: boolean) => void;
}

type AnomalyActionFilter = 'all' | Extract<VolumeAction, 'breakout_buy' | 'dip_absorb' | 'heavy_sell'>;

const QUADRANT_ACTION_CARDS: ReadonlyArray<{
  id: RrgQuadrant;
  title: string;
  subtitle: string;
  colorVar: string;
  bgVar: string;
}> = [
  {
    id: 'leading',
    title: '领涨强势 · 顺势持有',
    subtitle: '跑赢标普且动能向上',
    colorVar: 'var(--q-leading)',
    bgVar: 'var(--q-leading-bg)',
  },
  {
    id: 'improving',
    title: '底部回暖 · 左侧关注',
    subtitle: '低位动能拐头回升',
    colorVar: 'var(--q-improving)',
    bgVar: 'var(--q-improving-bg)',
  },
  {
    id: 'weakening',
    title: '高位转弱 · 注意止盈',
    subtitle: '仍强于大盘但冲力减速',
    colorVar: 'var(--q-weakening)',
    bgVar: 'var(--q-weakening-bg)',
  },
  {
    id: 'lagging',
    title: '弱势挨打 · 暂避锋芒',
    subtitle: '跑输大盘且动能承压',
    colorVar: 'var(--q-lagging)',
    bgVar: 'var(--q-lagging-bg)',
  },
];

const LEGEND_MAX_BY_HORIZON: Record<ReturnHorizon, number> = {
  '1d': 3,
  '5d': 5,
  '1m': 10,
  '3m': 15,
  ytd: 25,
  '1y': 30,
};

function getReadableTextOnRgb(
  rgbStr: string,
  fallbackDark = true,
): { primary: string; secondary: string; shadow: string } {
  const match = /rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/.exec(rgbStr);
  if (!match) {
    return fallbackDark
      ? { primary: '#FFFFFF', secondary: 'rgba(255, 255, 255, 0.84)', shadow: 'rgba(0, 0, 0, 0.45)' }
      : { primary: '#131722', secondary: 'rgba(19, 23, 34, 0.76)', shadow: 'transparent' };
  }
  const r = Number(match[1]);
  const g = Number(match[2]);
  const b = Number(match[3]);
  const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
  if (luminance > 168) {
    return {
      primary: '#131722',
      secondary: 'rgba(19, 23, 34, 0.78)',
      shadow: 'rgba(255, 255, 255, 0.2)',
    };
  }
  return {
    primary: '#FFFFFF',
    secondary: 'rgba(255, 255, 255, 0.86)',
    shadow: 'rgba(0, 0, 0, 0.42)',
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function distanceFromCenter(etf: EtfSnapshot): number {
  const tail = etf.rrg?.tail;
  if (!tail || tail.length === 0) return 0;
  const last = tail[tail.length - 1];
  const dist = Math.hypot(last.rs - 100, last.mom - 100);
  const anomBoost = (etf.volume_flow.anomaly_score ?? 0) * 0.25;
  return dist + anomBoost;
}

export function RotationView(props: RotationViewProps): JSX.Element {
  const { snapshot, initialRrgGroup = 'sectors', activeTicker, onSelectTicker } = props;
  const { chartTheme, colorConvention } = useThemeTokens();
  const isMobile = useMediaQuery('(max-width: 767px)');

  // 1. Hero Left: 120-ETF Treemap Heatmap State
  const [horizon, setHorizon] = useState<ReturnHorizon>('1d');
  const [catScope, setCatScope] = useState<'all' | CategoryId>('all');

  // 2. Hero Right: Volume Anomaly Radar Filter
  const [anomFilter, setAnomFilter] = useState<AnomalyActionFilter>('all');

  // 3. Bottom Section: 4-Quadrant Action Matrix & RRG Trail Chart
  const [rrgGroup, setRrgGroup] = useState<RrgGroupId>(initialRrgGroup);
  const [tailWeeks, setTailWeeks] = useState<4 | 8>(8);
  const [hoveredRrgTicker, setHoveredRrgTicker] = useState<string | null>(null);
  const [mobileRrgScope, setMobileRrgScope] = useState<'all' | 'top6'>('all');

  useEffect(() => {
    setRrgGroup(initialRrgGroup);
  }, [initialRrgGroup]);

  useEffect(() => {
    setHoveredRrgTicker(null);
  }, [rrgGroup]);

  const coreEtfs = useMemo(
    () => snapshot.etfs.filter((e) => e.pool === 'core'),
    [snapshot.etfs],
  );

  const scopedTreemapEtfs = useMemo(
    () => (catScope === 'all' ? coreEtfs : coreEtfs.filter((e) => e.category === catScope)),
    [coreEtfs, catScope],
  );

  const treemapBreadth = useMemo(() => {
    let up = 0;
    let down = 0;
    let flat = 0;
    for (const e of scopedTreemapEtfs) {
      const v = e.ret[horizon];
      if (v === null || v === undefined || Math.abs(v) < 0.04) flat += 1;
      else if (v > 0) up += 1;
      else down += 1;
    }
    return { up, down, flat };
  }, [scopedTreemapEtfs, horizon]);

  const legendScaleSteps = useMemo(() => {
    const maxAbs = LEGEND_MAX_BY_HORIZON[horizon];
    const half = Math.round((maxAbs / 2) * 10) / 10;
    const raw = [-maxAbs, -half, 0, half, maxAbs];
    return raw.map((val, idx) => {
      const label =
        idx === 0
          ? `-${maxAbs}%+`
          : idx === raw.length - 1
            ? `+${maxAbs}%+`
            : val === 0
              ? '0%'
              : `${val > 0 ? '+' : ''}${val}%`;
      return {
        val,
        label,
        bg: getTreemapCellColor(val, horizon, chartTheme.isDark, colorConvention),
      };
    });
  }, [horizon, chartTheme.isDark, colorConvention]);

  const treemapOption = useMemo<EChartsCoreOption>(() => {
    const categoriesToRender =
      catScope === 'all' ? CATEGORIES : CATEGORIES.filter((c) => c.id === catScope);
    const frameBorder = chartTheme.isDark ? '#131722' : '#E0E3EB';

    const treeData = categoriesToRender
      .map((cat) => {
        const groupEtfs = coreEtfs
          .filter((e) => e.category === cat.id)
          .sort((a, b) => (b.volume_flow.dollar_vol ?? 0) - (a.volume_flow.dollar_vol ?? 0));
        if (groupEtfs.length === 0) return null;

        const children = groupEtfs.map((etf) => {
          const retVal = etf.ret[horizon];
          const weight = Math.max(
            20,
            Math.min(240, Math.sqrt((etf.volume_flow.dollar_vol ?? 5e7) / 1e6)),
          );
          const fill = getTreemapCellColor(retVal, horizon, chartTheme.isDark, colorConvention);
          const textColors = getReadableTextOnRgb(fill, chartTheme.isDark);
          const isSelected = activeTicker === etf.ticker;
          const showPct = catScope !== 'all' || weight >= 52;
          const showZhName = catScope !== 'all' || weight >= 78;

          return {
            name: etf.ticker,
            value: Math.round(weight * 100) / 100,
            ticker: etf.ticker,
            nameZh: etf.name_zh,
            categoryId: cat.id,
            categoryLabel: `${cat.layer} ${cat.short_zh}`,
            price: etf.price,
            retVal,
            rvol: etf.volume_flow.rvol,
            dollarVol: etf.volume_flow.dollar_vol,
            ma200Dev: etf.valuation.ma200_dev,
            trendLabel: TREND_STATE_META[etf.valuation.trend_state].label,
            rsi14: etf.valuation.rsi_14,
            itemStyle: {
              color: fill,
              borderColor: isSelected ? chartTheme.accent : frameBorder,
              borderWidth: isSelected ? 2 : 0.75,
            },
            label: {
              show: true,
              position: 'inside',
              align: 'center',
              verticalAlign: 'middle',
              overflow: 'truncate',
              ellipsis: '',
              formatter: () => {
                if (!showPct) {
                  return `{ticker|${etf.ticker}}`;
                }
                const pctStr = formatPct(retVal);
                if (showZhName) {
                  return `{ticker|${etf.ticker}}\n{zh|${etf.name_zh}}\n{pct|${pctStr}}`;
                }
                return `{ticker|${etf.ticker}}\n{pct|${pctStr}}`;
              },
              rich: {
                ticker: {
                  color: textColors.primary,
                  fontSize: catScope !== 'all' ? 13 : weight >= 95 ? 13 : weight >= 52 ? 11 : 10,
                  fontWeight: 700,
                  fontFamily: "'JetBrains Mono', ui-monospace, monospace",
                  lineHeight: catScope !== 'all' ? 17 : weight >= 52 ? 15 : 13,
                  textShadowColor: textColors.shadow,
                  textShadowBlur: 2,
                },
                zh: {
                  color: textColors.secondary,
                  fontSize: catScope !== 'all' ? 11 : 10,
                  fontWeight: 500,
                  lineHeight: 14,
                  textShadowColor: textColors.shadow,
                  textShadowBlur: 2,
                },
                pct: {
                  color: textColors.primary,
                  fontSize: catScope !== 'all' ? 12 : weight >= 95 ? 11 : 10,
                  fontWeight: 600,
                  fontFamily: "'JetBrains Mono', ui-monospace, monospace",
                  lineHeight: 14,
                  textShadowColor: textColors.shadow,
                  textShadowBlur: 2,
                },
              },
            },
          };
        });

        return {
          name: `${cat.layer} ${cat.short_zh}`,
          categoryId: cat.id,
          children,
        };
      })
      .filter((node): node is NonNullable<typeof node> => Boolean(node));

    return {
      animationDurationUpdate: 200,
      backgroundColor: 'transparent',
      color: [chartTheme.accent, chartTheme.up, chartTheme.ma200, '#00BCD4', chartTheme.down],
      tooltip: {
        trigger: 'item',
        confine: true,
        backgroundColor: chartTheme.tooltipBg,
        borderColor: chartTheme.tooltipBorder,
        borderWidth: 1,
        padding: [8, 10],
        textStyle: { color: chartTheme.textPrimary, fontSize: 12 },
        formatter: (params: unknown) => {
          const p = params as {
            data?: {
              ticker?: string;
              nameZh?: string;
              categoryLabel?: string;
              price?: number;
              retVal?: number | null;
              rvol?: number | null;
              dollarVol?: number | null;
              ma200Dev?: number | null;
              trendLabel?: string;
              rsi14?: number | null;
              children?: unknown[];
              name?: string;
            };
          };
          const d = p.data;
          if (!d) return '';
          if (!d.ticker) {
            const count = Array.isArray(d.children) ? d.children.length : 0;
            return `<div style="font-weight:600;">${escapeHtml(d.name ?? '')} (${count} 只)</div>`;
          }
          const retColor =
            d.retVal === null || d.retVal === undefined || d.retVal === 0
              ? chartTheme.textSecondary
              : d.retVal > 0
                ? chartTheme.up
                : chartTheme.down;
          const horizonUpper = horizon.toUpperCase();
          return [
            `<div style="display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:4px;">`,
            `<span style="font-family:'JetBrains Mono',monospace;font-weight:700;font-size:13px;">${escapeHtml(d.ticker)} · ${escapeHtml(d.nameZh ?? '')}</span>`,
            `<span style="font-size:10px;padding:1px 5px;border-radius:2px;background:${chartTheme.elevated};color:${chartTheme.textSecondary};">${escapeHtml(d.categoryLabel ?? '')}</span>`,
            `</div>`,
            `<div style="font-family:'JetBrains Mono',monospace;font-size:12px;margin-bottom:4px;">`,
            `现价 <b>$${formatPrice(d.price)}</b> &nbsp; ${horizonUpper} <b style="color:${retColor};">${formatPct(d.retVal)}</b>`,
            `</div>`,
            `<div style="font-family:'JetBrains Mono',monospace;font-size:11px;color:${chartTheme.textSecondary};">`,
            `成交额 ${formatDollarVol(d.dollarVol)} · 量比 ${formatRvol(d.rvol)}`,
            `</div>`,
            `<div style="font-family:'JetBrains Mono',monospace;font-size:11px;color:${chartTheme.textSecondary};margin-top:2px;">`,
            `200MA ${formatPct(d.ma200Dev)} (${escapeHtml(d.trendLabel ?? '—')}) · RSI ${d.rsi14 !== null && d.rsi14 !== undefined ? d.rsi14.toFixed(1) : '—'}`,
            `</div>`,
            `<div style="font-size:10px;color:${chartTheme.accent};margin-top:5px;">点击打开 K 线主图 →</div>`,
          ].join('');
        },
      },
      series: [
        {
          name: 'MGETF-Treemap',
          type: 'treemap',
          left: 0,
          right: 0,
          top: 0,
          bottom: 0,
          width: '100%',
          height: '100%',
          roam: false,
          nodeClick: false,
          breadcrumb: { show: false },
          squareRatio: 0.5 * (1 + Math.sqrt(5)),
          visibleMin: 120,
          childrenVisibleMin: 80,
          upperLabel: {
            show: false,
          },
          levels: [
            {
              upperLabel: { show: false },
              itemStyle: {
                borderColor: frameBorder,
                borderWidth: 0,
                gapWidth: 2,
              },
            },
            {
              upperLabel: {
                show: true,
                height: 20,
                color: chartTheme.textSecondary,
                backgroundColor: chartTheme.isDark ? '#171B26' : '#F0F3FA',
                fontSize: 11,
                fontWeight: 600,
                padding: [0, 6],
              },
              itemStyle: {
                borderColor: frameBorder,
                borderWidth: catScope === 'all' ? 2 : 1,
                gapWidth: 1,
              },
            },
            {
              upperLabel: { show: false },
              itemStyle: {
                gapWidth: 1,
              },
            },
          ],
          data: treeData,
        },
      ],
    };
  }, [coreEtfs, catScope, horizon, chartTheme, colorConvention, activeTicker]);

  const handleTreemapClick = (params: EChartEventParams) => {
    if (!params.data || typeof params.data !== 'object') return;
    const d = params.data as { ticker?: string; categoryId?: CategoryId };
    if (d.ticker) {
      onSelectTicker(d.ticker, true);
      return;
    }
    if (d.categoryId) {
      setCatScope((prev) => (prev === d.categoryId ? 'all' : d.categoryId!));
    }
  };

  // Top 20 Volume Anomalies Radar
  const topAnomaliesBase = useMemo(
    () => selectTopAnomalies(snapshot.etfs, 20),
    [snapshot.etfs],
  );

  const fallbackActiveWatch = useMemo(() => {
    if (topAnomaliesBase.length > 0) return [];
    return coreEtfs
      .filter(
        (e) =>
          !e.flags.includes('ultra_low_vol_cash') &&
          !e.flags.includes('delisted_or_suspended') &&
          e.volume_flow.rvol !== null,
      )
      .sort((a, b) => (b.volume_flow.rvol ?? 0) - (a.volume_flow.rvol ?? 0))
      .slice(0, 12);
  }, [topAnomaliesBase.length, coreEtfs]);

  const anomalySourceRows = topAnomaliesBase.length > 0 ? topAnomaliesBase : fallbackActiveWatch;

  const filteredAnomalyRows = useMemo(() => {
    if (anomFilter === 'all') return anomalySourceRows;
    return anomalySourceRows.filter((e) => e.volume_flow.volume_action === anomFilter);
  }, [anomalySourceRows, anomFilter]);

  const anomActionCounts = useMemo(() => {
    const counts: Record<AnomalyActionFilter, number> = {
      all: anomalySourceRows.length,
      breakout_buy: 0,
      dip_absorb: 0,
      heavy_sell: 0,
    };
    for (const e of anomalySourceRows) {
      const act = e.volume_flow.volume_action;
      if (act === 'breakout_buy' || act === 'dip_absorb' || act === 'heavy_sell') {
        counts[act] += 1;
      }
    }
    return counts;
  }, [anomalySourceRows]);

  // Bottom Section: RRG Group Items & 4-Quadrant Action Matrix
  const rrgGroupItems = useMemo(() => {
    return snapshot.etfs.filter(
      (e) => e.rrg_group === rrgGroup && e.rrg?.rrg_eligible && e.rrg.tail.length >= 2,
    );
  }, [snapshot.etfs, rrgGroup]);

  const partialWeekDate = useMemo(() => {
    for (const item of rrgGroupItems) {
      if (item.rrg?.is_partial_week && item.rrg.tail.length > 0) {
        return item.rrg.tail[item.rrg.tail.length - 1].d;
      }
    }
    return null;
  }, [rrgGroupItems]);

  const quadrantBuckets = useMemo(() => {
    const buckets: Record<RrgQuadrant, EtfSnapshot[]> = {
      leading: [],
      improving: [],
      weakening: [],
      lagging: [],
    };
    for (const e of rrgGroupItems) {
      const q = e.rrg?.quadrant;
      if (q) buckets[q].push(e);
    }
    for (const q of Object.keys(buckets) as RrgQuadrant[]) {
      buckets[q].sort((a, b) => {
        const transA = a.rrg?.prev_quadrant && a.rrg.prev_quadrant !== a.rrg.quadrant ? 1 : 0;
        const transB = b.rrg?.prev_quadrant && b.rrg.prev_quadrant !== b.rrg.quadrant ? 1 : 0;
        if (transB !== transA) return transB - transA;
        const rsa = a.rrg?.tail[a.rrg.tail.length - 1]?.rs ?? 0;
        const rsb = b.rrg?.tail[b.rrg.tail.length - 1]?.rs ?? 0;
        return rsb - rsa;
      });
    }
    return buckets;
  }, [rrgGroupItems]);

  const visibleRrgChartItems = useMemo(() => {
    if (!isMobile || mobileRrgScope === 'all') return rrgGroupItems;
    return [...rrgGroupItems]
      .sort((a, b) => distanceFromCenter(b) - distanceFromCenter(a))
      .slice(0, 6);
  }, [isMobile, mobileRrgScope, rrgGroupItems]);

  const rrgOption = useMemo<EChartsCoreOption>(() => {
    const items = visibleRrgChartItems;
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

    const focusTicker = hoveredRrgTicker ?? null;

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
            color: chartTheme.borderStrong,
            width: 1,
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
      ? 'rgba(19, 23, 34, 0.86)'
      : 'rgba(255, 255, 255, 0.92)';
    const labelBorder = chartTheme.isDark ? '#363A45' : '#CBD0DC';

    for (const item of items) {
      const pts = item.rrg!.tail.slice(-tailWeeks);
      const qColor = getQuadColor(item.rrg!.quadrant);
      const isFocused = !focusTicker || focusTicker === item.ticker;
      const isStrongFocus = focusTicker === item.ticker || activeTicker === item.ticker;
      const opacity = isFocused ? 1 : 0.16;
      const lastPt = pts[pts.length - 1];

      series.push({
        name: item.ticker,
        type: 'line',
        smooth: 0.22,
        showSymbol: true,
        symbol: 'circle',
        symbolSize: (_val: unknown, params: { dataIndex: number }) =>
          params.dataIndex === pts.length - 1 ? 0 : 3.5,
        z: isStrongFocus ? 22 : 5,
        lineStyle: {
          color: qColor,
          width: isStrongFocus ? 2.6 : 1.65,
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
          prevQuadrant: item.rrg!.prev_quadrant,
          ret1d: item.ret['1d'],
        })),
      });

      headPoints.push({
        name: item.ticker,
        value: [lastPt.rs, lastPt.mom],
        date: lastPt.d,
        ticker: item.ticker,
        nameZh: item.name_zh,
        quadrant: item.rrg!.quadrant,
        prevQuadrant: item.rrg!.prev_quadrant,
        ret1d: item.ret['1d'],
        symbolSize: isStrongFocus ? 11 : 8.5,
        itemStyle: {
          color: qColor,
          opacity: isFocused ? 1 : 0.25,
          borderColor: chartTheme.surface,
          borderWidth: 1.5,
        },
        label: {
          show: true,
          position: 'top',
          distance: 5,
          formatter: item.ticker,
          color: isStrongFocus ? chartTheme.textPrimary : qColor,
          fontSize: isStrongFocus ? 11.5 : 10.5,
          fontWeight: isStrongFocus ? 700 : 600,
          fontFamily: "'JetBrains Mono', ui-monospace, monospace",
          opacity: isFocused ? 1 : 0.25,
          backgroundColor: labelBg,
          borderColor: isStrongFocus ? qColor : labelBorder,
          borderWidth: isStrongFocus ? 1 : 0.5,
          borderRadius: 2,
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
      animationDuration: 200,
      backgroundColor: 'transparent',
      color: [chartTheme.accent, chartTheme.up, chartTheme.ma200, '#00BCD4', chartTheme.down],
      tooltip: {
        trigger: 'item',
        confine: true,
        backgroundColor: chartTheme.tooltipBg,
        borderColor: chartTheme.tooltipBorder,
        borderWidth: 1,
        textStyle: { color: chartTheme.textPrimary, fontSize: 12 },
        formatter: (params: unknown) => {
          const p = params as {
            data?: {
              ticker?: string;
              nameZh?: string;
              date?: string;
              value?: [number, number];
              quadrant?: RrgQuadrant;
              prevQuadrant?: RrgQuadrant | null;
              ret1d?: number | null;
            };
          };
          const d = p.data;
          if (!d?.ticker || !d.value) return '';
          const qMeta = d.quadrant ? RRG_QUADRANT_META[d.quadrant] : null;
          const jumped = Boolean(d.prevQuadrant && d.quadrant && d.prevQuadrant !== d.quadrant);
          return [
            `<div style="font-family:'JetBrains Mono',monospace;font-weight:700;margin-bottom:3px;">${escapeHtml(d.ticker)} · ${escapeHtml(d.nameZh ?? '')}</div>`,
            `<div style="font-size:11px;color:${chartTheme.textSecondary};">周节点 ${escapeHtml(d.date ?? '')} · ${qMeta ? escapeHtml(qMeta.plainLabel) : '—'}${jumped ? ' (本周新切入)' : ''}</div>`,
            `<div style="font-family:'JetBrains Mono',monospace;font-size:11px;margin-top:3px;">RS-Ratio <b>${d.value[0].toFixed(2)}</b> · RS-Mom <b>${d.value[1].toFixed(2)}</b></div>`,
            `<div style="font-family:'JetBrains Mono',monospace;font-size:11px;">1D 涨跌 <b>${formatPct(d.ret1d)}</b></div>`,
            `<div style="font-size:10px;color:${chartTheme.accent};margin-top:4px;">点击直达 K 线主图 →</div>`,
          ].join('');
        },
      },
      grid: { left: 44, right: 16, top: 24, bottom: 34 },
      xAxis: {
        type: 'value',
        name: 'RS-Ratio (相对强弱)',
        nameLocation: 'middle',
        nameGap: 20,
        nameTextStyle: { color: chartTheme.textMuted, fontSize: 10.5 },
        min: minX,
        max: maxX,
        axisLine: { lineStyle: { color: chartTheme.axisLine } },
        splitLine: { lineStyle: { color: chartTheme.gridLine } },
        axisLabel: {
          color: chartTheme.textMuted,
          fontSize: 10,
          fontFamily: "'JetBrains Mono', ui-monospace, monospace",
        },
      },
      yAxis: {
        type: 'value',
        name: 'RS-Momentum (相对动能)',
        nameLocation: 'middle',
        nameGap: 32,
        nameTextStyle: { color: chartTheme.textMuted, fontSize: 10.5 },
        min: minY,
        max: maxY,
        axisLine: { lineStyle: { color: chartTheme.axisLine } },
        splitLine: { lineStyle: { color: chartTheme.gridLine } },
        axisLabel: {
          color: chartTheme.textMuted,
          fontSize: 10,
          fontFamily: "'JetBrains Mono', ui-monospace, monospace",
        },
      },
      series,
    };
  }, [visibleRrgChartItems, tailWeeks, chartTheme, hoveredRrgTicker, activeTicker]);

  const extractRrgTicker = (params: EChartEventParams): string | null => {
    const dataTicker =
      params.data && typeof params.data === 'object' && 'ticker' in params.data
        ? String((params.data as { ticker?: unknown }).ticker ?? '')
        : '';
    if (dataTicker) return dataTicker;
    if (
      params.seriesName &&
      params.seriesName !== '__quadrants__' &&
      params.seriesName !== '__heads__'
    ) {
      return params.seriesName;
    }
    return null;
  };

  const handleRrgClick = (params: EChartEventParams) => {
    const ticker = extractRrgTicker(params);
    if (!ticker) return;
    onSelectTicker(ticker, true);
  };

  const handleRrgHover = (params: EChartEventParams) => {
    if (isMobile) return;
    const ticker = extractRrgTicker(params);
    if (ticker) setHoveredRrgTicker(ticker);
  };

  return (
    <div className="space-y-3 p-2.5 sm:p-3">
      {/* HERO SECTION: 8-Col 120-ETF Treemap Heatmap + 4-Col Volume Anomaly Radar */}
      <section
        className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch"
        aria-label="全市场面积热力图与放量异动雷达"
      >
        {/* Left 8 Cols: 120-ETF Market Treemap Heatmap */}
        <div className="tv-pane lg:col-span-8 flex flex-col overflow-hidden">
          {/* Docked TV Toolbar */}
          <div className="px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Flame className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
              <h2 className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                全市场 120-ETF 面积热力图
              </h2>
              <div className="hidden sm:inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap font-mono-num text-[11px]">
                <span className="text-[var(--up)]">涨 {treemapBreadth.up}</span>
                <span className="text-[var(--text-muted)]">/</span>
                <span className="text-[var(--down)]">跌 {treemapBreadth.down}</span>
                {treemapBreadth.flat > 0 && (
                  <>
                    <span className="text-[var(--text-muted)]">/</span>
                    <span className="text-[var(--text-muted)]">平 {treemapBreadth.flat}</span>
                  </>
                )}
              </div>
            </div>

            {/* Return Horizon Switcher: 1D | 5D | 1M | 3M | YTD | 1Y */}
            <div
              className="inline-flex shrink-0 items-center rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5"
              role="group"
              aria-label="热力图收益周期"
            >
              {RETURN_HORIZONS.map((h) => {
                const active = horizon === h.id;
                return (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => setHorizon(h.id)}
                    className="whitespace-nowrap px-2 py-0.5 rounded-[2px] font-mono-num text-[11px] font-semibold transition-colors"
                    style={
                      active
                        ? {
                            backgroundColor: 'var(--accent)',
                            color: 'var(--text-inverse)',
                          }
                        : {
                            color: 'var(--text-secondary)',
                          }
                    }
                  >
                    {h.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Category Scope Zoom Pills: 全市场 120 只 | L1..L8 */}
          <div className="px-3 py-1.5 border-b border-[var(--border-subtle)] flex items-center gap-1 overflow-x-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setCatScope('all')}
              data-active={catScope === 'all'}
              className="tv-pill shrink-0 whitespace-nowrap"
            >
              全市场 {coreEtfs.length} 只
            </button>
            {CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCatScope((prev) => (prev === cat.id ? 'all' : cat.id))}
                data-active={catScope === cat.id}
                className="tv-pill shrink-0 whitespace-nowrap"
              >
                <span className="font-mono-num opacity-75">{cat.layer}</span>
                <span>{cat.short_zh}</span>
              </button>
            ))}
          </div>

          {/* ECharts Treemap Canvas */}
          <div className="relative flex-1 min-h-[340px] sm:min-h-[450px] lg:min-h-[480px] p-1 bg-[var(--bg-canvas)]">
            <EChartBox
              option={treemapOption}
              className="h-[340px] sm:h-[450px] lg:h-[480px] w-full"
              onClick={handleTreemapClick}
            />
          </div>

          {/* Compact Color-Scale Legend Bar */}
          <div className="px-3 py-1.5 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)] flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="text-[var(--text-muted)] truncate">
              面积权重 = √成交额流动性 · 点击任意色块直达 K 线主图
            </span>
            <div className="flex items-center gap-1 shrink-0" aria-label="涨跌色阶图例">
              {legendScaleSteps.map((step) => {
                const txt = getReadableTextOnRgb(step.bg, chartTheme.isDark);
                return (
                  <span
                    key={step.label}
                    className="inline-flex items-center justify-center whitespace-nowrap rounded-[2px] px-1.5 py-0.5 font-mono-num text-[10px] font-semibold leading-none"
                    style={{
                      backgroundColor: step.bg,
                      color: txt.primary,
                    }}
                  >
                    {step.label}
                  </span>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right 4 Cols: 今日放量异动雷达榜 */}
        <div className="tv-pane lg:col-span-4 flex flex-col overflow-hidden">
          <div className="px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Activity className="h-3.5 w-3.5 shrink-0 text-[var(--amber)]" />
              <h2 className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
                今日放量异动雷达榜
              </h2>
            </div>
            <span className="font-mono-num text-[11px] text-[var(--text-muted)] shrink-0 whitespace-nowrap">
              {topAnomaliesBase.length > 0 ? `Top ${filteredAnomalyRows.length}` : '活跃量能观察'}
            </span>
          </div>

          {/* Action Filter Pills: 全部 / 放量强攻 / 探底承接 / 放量下杀 */}
          <div className="px-2.5 py-1.5 border-b border-[var(--border-subtle)] flex items-center gap-1 overflow-x-auto no-scrollbar">
            {(
              [
                { id: 'all', label: '全部' },
                { id: 'breakout_buy', label: '放量强攻' },
                { id: 'dip_absorb', label: '探底承接' },
                { id: 'heavy_sell', label: '放量下杀' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setAnomFilter(tab.id)}
                data-active={anomFilter === tab.id}
                className="tv-pill shrink-0"
              >
                <span>{tab.label}</span>
                <span className="font-mono-num opacity-75">{anomActionCounts[tab.id]}</span>
              </button>
            ))}
          </div>

          {/* Column Header */}
          <div className="px-2.5 py-1 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] grid grid-cols-[minmax(0,1fr)_auto_44px_56px] items-center gap-1.5 text-[10px] text-[var(--text-muted)]">
            <span className="whitespace-nowrap">代码 / 名称</span>
            <span className="text-right whitespace-nowrap">异动信号</span>
            <span className="text-right font-mono-num whitespace-nowrap">量比</span>
            <span className="text-right font-mono-num whitespace-nowrap">1D%</span>
          </div>

          {/* Dense Scrollable Rows */}
          <div className="flex-1 max-h-[380px] lg:max-h-[476px] overflow-y-auto divide-y divide-[var(--border-hairline)]">
            {filteredAnomalyRows.length === 0 ? (
              <div className="py-12 px-4 text-center text-xs text-[var(--text-muted)]">
                当前信号分类下暂无异动标的，可切换至「全部」查看。
              </div>
            ) : (
              filteredAnomalyRows.map((etf) => {
                const isSelected = activeTicker === etf.ticker;
                const anomMeta = ANOMALY_LEVEL_META[etf.volume_flow.anomaly_level];
                return (
                  <button
                    key={etf.ticker}
                    type="button"
                    onClick={() => onSelectTicker(etf.ticker, true)}
                    className="w-full px-2.5 py-2 grid grid-cols-[minmax(0,1fr)_auto_44px_56px] items-center gap-1.5 text-left transition-colors hover:bg-[var(--bg-hover)]"
                    style={
                      isSelected
                        ? {
                            backgroundColor: 'var(--accent-soft)',
                            boxShadow: 'inset 2px 0 0 var(--accent)',
                          }
                        : undefined
                    }
                  >
                    <div className="min-w-0 overflow-hidden">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="font-mono-num text-xs font-bold text-[var(--text-primary)] shrink-0 whitespace-nowrap">
                          {etf.ticker}
                        </span>
                        <span className="text-xs text-[var(--text-secondary)] truncate">
                          {etf.name_zh}
                        </span>
                      </div>
                      <div className="mt-0.5 truncate whitespace-nowrap text-[10px] text-[var(--text-muted)]">
                        <span className="whitespace-nowrap">{CATEGORY_MAP[etf.category].short_zh}</span>
                        <span className="mx-1">·</span>
                        <span className="font-mono-num whitespace-nowrap">
                          {formatDollarVol(etf.volume_flow.dollar_vol)}
                        </span>
                        {etf.volume_flow.anomaly_level !== 'none' && (
                          <span className="ml-1 text-[var(--amber-text)] whitespace-nowrap">
                            · {anomMeta.label}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="justify-self-end shrink-0">
                      <VolumeActionBadge action={etf.volume_flow.volume_action} />
                    </div>

                    <span
                      className="text-right font-mono-num text-xs font-medium whitespace-nowrap"
                      style={{
                        color:
                          (etf.volume_flow.rvol ?? 0) >= 2
                            ? 'var(--amber-text)'
                            : 'var(--text-primary)',
                      }}
                    >
                      {formatRvol(etf.volume_flow.rvol)}
                    </span>

                    <PctText
                      value={etf.ret['1d']}
                      className="text-right text-xs font-semibold whitespace-nowrap"
                    />
                  </button>
                );
              })
            )}
          </div>
        </div>
      </section>

      {/* BOTTOM SECTION: 大白话四象限轮动矩阵 + RRG 周度轨迹图 */}
      <section className="tv-pane overflow-hidden" aria-label="大白话四象限轮动矩阵与 RRG 轨迹图">
        {/* Header & Group Switcher */}
        <div className="px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Compass className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
            <h2 className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
              大白话四象限轮动矩阵 &amp; RRG 相对强弱轨迹（基准 SPY = 100）
            </h2>
            {partialWeekDate && (
              <span
                className="hidden sm:inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-[2px] border px-1.5 py-0.5 text-[10px]"
                style={{
                  backgroundColor: 'var(--amber-soft)',
                  borderColor: 'var(--amber-border)',
                  color: 'var(--amber-text)',
                }}
              >
                <Sparkles className="h-2.5 w-2.5 shrink-0" />
                未满周截至 <span className="font-mono-num">{partialWeekDate}</span>
              </span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {isMobile && (
              <div className="inline-flex rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5">
                {(
                  [
                    { id: 'all', label: '全轨' },
                    { id: 'top6', label: 'Top6' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setMobileRrgScope(m.id)}
                    className="whitespace-nowrap px-2 py-0.5 rounded-[2px] text-[11px] font-medium"
                    style={
                      mobileRrgScope === m.id
                        ? { backgroundColor: 'var(--accent)', color: 'var(--text-inverse)' }
                        : { color: 'var(--text-secondary)' }
                    }
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            )}

            <div
              className="inline-flex rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5"
              role="group"
              aria-label="RRG 拖尾周数"
            >
              {([4, 8] as const).map((w) => (
                <button
                  key={w}
                  type="button"
                  onClick={() => setTailWeeks(w)}
                  className="whitespace-nowrap px-2 py-0.5 rounded-[2px] font-mono-num text-[11px] font-semibold transition-colors"
                  style={
                    tailWeeks === w
                      ? { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }
                      : { color: 'var(--text-muted)' }
                  }
                >
                  {w}周轨迹
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 6 RRG Group Pills */}
        <div className="px-3 py-1.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-1">
            {RRG_GROUPS.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setRrgGroup(g.id)}
                data-active={rrgGroup === g.id}
                className="tv-pill shrink-0 whitespace-nowrap"
              >
                {g.name_zh}
              </button>
            ))}
          </div>
          <span className="hidden md:inline font-mono-num text-[11px] text-[var(--text-muted)] shrink-0 whitespace-nowrap">
            悬停左侧标签联动高亮右侧轨迹 · 点击任意标的直达 K 线
          </span>
        </div>

        {/* Side-by-Side: Left 6 Cols 4-Quadrant Action Matrix + Right 6 Cols Interactive RRG Chart */}
        <div className="p-3 grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
          {/* Left 6 Cols: Beginner-Friendly 4-Quadrant Action Matrix */}
          <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {QUADRANT_ACTION_CARDS.map((qCard) => {
              const items = quadrantBuckets[qCard.id];
              return (
                <div
                  key={qCard.id}
                  className="rounded-[4px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] flex flex-col overflow-hidden"
                >
                  <div
                    className="px-2.5 py-2 border-b border-[var(--border-subtle)] flex items-start justify-between gap-2"
                    style={{ backgroundColor: qCard.bgVar }}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="h-2 w-2 rounded-full shrink-0"
                          style={{ backgroundColor: qCard.colorVar }}
                        />
                        <span
                          className="truncate whitespace-nowrap text-xs font-bold leading-tight"
                          style={{ color: qCard.colorVar }}
                        >
                          {qCard.title}
                        </span>
                      </div>
                      <div className="truncate whitespace-nowrap text-[11px] text-[var(--text-secondary)] mt-0.5">
                        {qCard.subtitle}
                      </div>
                    </div>
                    <span className="font-mono-num text-[11px] font-semibold text-[var(--text-secondary)] shrink-0 whitespace-nowrap">
                      {items.length} 只
                    </span>
                  </div>

                  <div className="p-2 flex-1 max-h-[210px] overflow-y-auto">
                    {items.length === 0 ? (
                      <div className="h-full min-h-[68px] flex items-center justify-center whitespace-nowrap text-[11px] text-[var(--text-muted)]">
                        当前分组无标的处于该象限
                      </div>
                    ) : (
                      <div className="flex flex-col gap-1.5">
                        {items.map((etf) => {
                          const prevQ = etf.rrg?.prev_quadrant;
                          const isNewlyEntered = Boolean(prevQ && prevQ !== etf.rrg?.quadrant);
                          const isFocused =
                            hoveredRrgTicker === etf.ticker || activeTicker === etf.ticker;
                          return (
                            <button
                              key={etf.ticker}
                              type="button"
                              onMouseEnter={() => !isMobile && setHoveredRrgTicker(etf.ticker)}
                              onMouseLeave={() => !isMobile && setHoveredRrgTicker(null)}
                              onClick={() => onSelectTicker(etf.ticker, true)}
                              className="w-full px-2 py-1.5 rounded-[3px] border text-left flex items-center justify-between gap-1.5 transition-colors hover:bg-[var(--bg-hover)]"
                              style={{
                                backgroundColor: isFocused
                                  ? 'var(--bg-elevated)'
                                  : 'var(--bg-surface)',
                                borderColor: isFocused
                                  ? qCard.colorVar
                                  : 'var(--border-subtle)',
                              }}
                            >
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="font-mono-num text-xs font-bold text-[var(--text-primary)] shrink-0 whitespace-nowrap">
                                  {etf.ticker}
                                </span>
                                <span className="text-xs text-[var(--text-secondary)] truncate">
                                  {etf.name_zh}
                                </span>
                                {isNewlyEntered && prevQ && (
                                  <span
                                    title={`上周位于「${RRG_QUADRANT_META[prevQ].label}」象限`}
                                    className="shrink-0 whitespace-nowrap rounded-[2px] border px-1 py-0.5 text-[10px] font-semibold leading-none"
                                    style={{
                                      backgroundColor: 'var(--amber-soft)',
                                      borderColor: 'var(--amber-border)',
                                      color: 'var(--amber-text)',
                                    }}
                                  >
                                    本周新切入
                                  </span>
                                )}
                              </div>
                              <PctText
                                value={etf.ret['1d']}
                                className="text-xs font-semibold shrink-0 whitespace-nowrap"
                              />
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right 6 Cols: Interactive ECharts RRG Scatter + 8-Week Trail */}
          <div className="lg:col-span-6 relative rounded-[4px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1 min-h-[340px] sm:min-h-[410px]">
            <span
              className="pointer-events-none absolute top-2.5 left-12 z-10 whitespace-nowrap text-[10px] font-semibold"
              style={{ color: 'var(--q-improving)' }}
            >
              底部回暖 Improving
            </span>
            <span
              className="pointer-events-none absolute top-2.5 right-4 z-10 whitespace-nowrap text-[10px] font-semibold"
              style={{ color: 'var(--q-leading)' }}
            >
              领涨强势 Leading
            </span>
            <span
              className="pointer-events-none absolute bottom-9 left-12 z-10 whitespace-nowrap text-[10px] font-semibold"
              style={{ color: 'var(--q-lagging)' }}
            >
              弱势挨打 Lagging
            </span>
            <span
              className="pointer-events-none absolute bottom-9 right-4 z-10 whitespace-nowrap text-[10px] font-semibold"
              style={{ color: 'var(--q-weakening)' }}
            >
              高位转弱 Weakening
            </span>

            <EChartBox
              option={rrgOption}
              className="h-[340px] sm:h-[420px] w-full"
              onClick={handleRrgClick}
              onMouseOver={handleRrgHover}
              onGlobalOut={() => !isMobile && setHoveredRrgTicker(null)}
            />
          </div>
        </div>
      </section>
    </div>
  );
}
