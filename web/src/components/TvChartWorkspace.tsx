import { useCallback, useEffect, useMemo, useRef, useState, type JSX } from 'react';
import {
  AreaSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  type AreaData,
  type AutoscaleInfo,
  type CandlestickData,
  type HistogramData,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type LineData,
  type MouseEventParams,
  type SeriesType,
  type Time,
  type WhitespaceData,
} from 'lightweight-charts';
import { AlertCircle, Clock, Maximize2, Minimize2, RotateCcw, Star } from 'lucide-react';
import { useChartTheme, type ChartThemeTokens } from '../hooks/useThemeTokens';
import { fetchTickerBars } from '../lib/dataClient';
import {
  formatPct,
  formatPrice,
  formatVolume,
  getDirectionColorVar,
} from '../lib/format';
import {
  compute52WeekExtrema,
  computeRelativeOverlay,
  computeSma,
  computeWilderRsi,
  filterBarsAsOf,
  getTimeframeStartDate,
  getVisibleLogicalRangeForTimeframe,
  resampleToWeeklyBars,
} from '../lib/indicators';
import { CATEGORY_MAP, CHART_TIMEFRAMES } from '../lib/metadata';
import type {
  ChartPrefs,
  ChartStyleMode,
  CompareSymbol,
  DailySnapshot,
  EtfSnapshot,
  Manifest,
  OhlcvBar,
} from '../types/dashboard';
import { TvLiveWidget } from './TvLiveWidget';

export interface TvChartWorkspaceProps {
  etf: EtfSnapshot;
  manifest: Manifest;
  snapshot: DailySnapshot;
  isHistoricalView: boolean;
  isWatchlisted: boolean;
  onToggleWatchlist: (ticker: string) => void;
  chartPrefs: ChartPrefs;
  onUpdateChartPrefs: (patch: Partial<ChartPrefs>) => void;
  isMobileFullscreen?: boolean;
  onToggleMobileFullscreen?: () => void;
  compactMobile?: boolean;
}

const CHART_FONT_FAMILY =
  "'JetBrains Mono', 'Inter', 'Noto Sans SC', -apple-system, BlinkMacSystemFont, sans-serif";

const STYLE_MODES: ReadonlyArray<{ id: ChartStyleMode; label: string }> = [
  { id: 'candles', label: '日K' },
  { id: 'weekly', label: '周K' },
  { id: 'area', label: '面积' },
];

const COMPARE_OPTIONS: ReadonlyArray<{ id: CompareSymbol; label: string }> = [
  { id: 'NONE', label: '无' },
  { id: 'SPY', label: '+SPY' },
  { id: 'QQQ', label: '+QQQ' },
];

interface AttachedPriceLine {
  series: ISeriesApi<SeriesType, Time>;
  line: IPriceLine;
}

interface MainSeriesBundle {
  candles: ISeriesApi<'Candlestick', Time>;
  area: ISeriesApi<'Area', Time>;
  volume: ISeriesApi<'Histogram', Time>;
  ma20: ISeriesApi<'Line', Time>;
  ma50: ISeriesApi<'Line', Time>;
  ma200: ISeriesApi<'Line', Time>;
  compare: ISeriesApi<'Line', Time>;
}

interface LookupSnapshot {
  displayBars: OhlcvBar[];
  barIndexByTime: Map<string, number>;
  ma20ByTime: Map<string, number>;
  ma50ByTime: Map<string, number>;
  ma200ByTime: Map<string, number>;
  rsiByTime: Map<string, number>;
  excessByTime: Map<string, number>;
  chartPrefs: ChartPrefs;
  chartTheme: ChartThemeTokens;
  isWeeklyAggregated: boolean;
  etf: EtfSnapshot;
  asOfDate: string;
}

function buildSharedChartOptions(theme: ChartThemeTokens, showTimeAxis: boolean) {
  return {
    autoSize: false,
    layout: {
      background: { type: ColorType.Solid, color: theme.surface },
      textColor: theme.textSecondary,
      fontFamily: CHART_FONT_FAMILY,
      fontSize: 11,
      attributionLogo: false,
    },
    localization: {
      locale: 'zh-CN',
      dateFormat: 'yyyy-MM-dd',
    },
    grid: {
      vertLines: { color: theme.gridLine, style: LineStyle.Solid, visible: true },
      horzLines: { color: theme.gridLine, style: LineStyle.Solid, visible: true },
    },
    crosshair: {
      mode: CrosshairMode.Normal,
      doNotSnapToHiddenSeriesIndices: true,
      vertLine: {
        color: theme.crosshairLine,
        width: 1 as const,
        style: LineStyle.Dashed,
        visible: true,
        labelVisible: showTimeAxis,
        labelBackgroundColor: theme.crosshairLabelBg,
      },
      horzLine: {
        color: theme.crosshairLine,
        width: 1 as const,
        style: LineStyle.Dashed,
        visible: true,
        labelVisible: true,
        labelBackgroundColor: theme.crosshairLabelBg,
      },
    },
    leftPriceScale: {
      visible: false,
    },
    rightPriceScale: {
      visible: true,
      minimumWidth: 64,
      borderVisible: true,
      borderColor: theme.borderSubtle,
      ticksVisible: false,
    },
    timeScale: {
      visible: showTimeAxis,
      borderVisible: true,
      borderColor: theme.borderSubtle,
      rightOffset: 3,
      minBarSpacing: 1.2,
      fixLeftEdge: true,
      lockVisibleTimeRangeOnResize: true,
      timeVisible: false,
    },
  };
}

export function TvChartWorkspace(props: TvChartWorkspaceProps): JSX.Element {
  const {
    etf,
    manifest,
    snapshot,
    isHistoricalView,
    isWatchlisted,
    onToggleWatchlist,
    chartPrefs,
    onUpdateChartPrefs,
    isMobileFullscreen = false,
    onToggleMobileFullscreen,
    compactMobile = false,
  } = props;

  const chartTheme = useChartTheme();
  const isOfflineMode = chartPrefs.engineMode === 'offline';
  const showRsiPane = isOfflineMode && chartPrefs.showRsi;

  // Data loading states keyed by ticker/symbol to prevent stale cross-ticker flashes
  const [loadedPrimary, setLoadedPrimary] = useState<{
    key: string;
    bars: OhlcvBar[];
  }>({ key: '', bars: [] });
  const [isLoadingBars, setIsLoadingBars] = useState<boolean>(true);
  const [barsError, setBarsError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState<number>(0);

  const [loadedBench, setLoadedBench] = useState<{
    key: string;
    bars: OhlcvBar[];
  }>({ key: '', bars: [] });

  const [mainChartReadyEpoch, setMainChartReadyEpoch] = useState<number>(0);
  const [rsiChartReadyEpoch, setRsiChartReadyEpoch] = useState<number>(0);

  // Chart container & API refs
  const mainContainerRef = useRef<HTMLDivElement | null>(null);
  const rsiContainerRef = useRef<HTMLDivElement | null>(null);

  const mainChartRef = useRef<IChartApi | null>(null);
  const mainSeriesRef = useRef<MainSeriesBundle | null>(null);
  const activePriceSeriesRef = useRef<ISeriesApi<SeriesType, Time> | null>(null);
  const priceLines52wRef = useRef<AttachedPriceLine[]>([]);

  const rsiChartRef = useRef<IChartApi | null>(null);
  const rsiSeriesRef = useRef<ISeriesApi<'Line', Time> | null>(null);
  const rsiRefLinesRef = useRef<{ overbought: IPriceLine; oversold: IPriceLine } | null>(null);

  // Guard flags for zero-loop two-way synchronization
  const isSyncingRangeRef = useRef<boolean>(false);
  const isSyncingCrosshairRef = useRef<boolean>(false);
  const lastViewportKeyRef = useRef<string>('');
  const hoveredTimeRef = useRef<string | null>(null);

  // 60fps imperative DOM refs for Floating TV Crosshair Legend
  const legendDateRef = useRef<HTMLSpanElement | null>(null);
  const legendGranularityRef = useRef<HTMLSpanElement | null>(null);
  const legendOpenRef = useRef<HTMLSpanElement | null>(null);
  const legendHighRef = useRef<HTMLSpanElement | null>(null);
  const legendLowRef = useRef<HTMLSpanElement | null>(null);
  const legendCloseRef = useRef<HTMLSpanElement | null>(null);
  const legendChgRef = useRef<HTMLSpanElement | null>(null);
  const legendVolRef = useRef<HTMLSpanElement | null>(null);

  const legendMa20WrapRef = useRef<HTMLSpanElement | null>(null);
  const legendMa20ValRef = useRef<HTMLSpanElement | null>(null);
  const legendMa50WrapRef = useRef<HTMLSpanElement | null>(null);
  const legendMa50ValRef = useRef<HTMLSpanElement | null>(null);
  const legendMa200WrapRef = useRef<HTMLSpanElement | null>(null);
  const legendMa200ValRef = useRef<HTMLSpanElement | null>(null);
  const legendCompareWrapRef = useRef<HTMLSpanElement | null>(null);
  const legendCompareLabelRef = useRef<HTMLSpanElement | null>(null);
  const legendCompareValRef = useRef<HTMLSpanElement | null>(null);
  const legendRsiValRef = useRef<HTMLSpanElement | null>(null);

  const primaryLoadKey = `${manifest.build_hash}:${etf.ticker}`;

  // 1. Fetch primary ETF OHLCV bars
  useEffect(() => {
    let cancelled = false;
    setBarsError(null);

    const shimmerTimer = window.setTimeout(() => {
      if (!cancelled) {
        setIsLoadingBars(true);
      }
    }, 60);

    fetchTickerBars(manifest, etf.ticker, etf.history_group)
      .then((bars) => {
        if (cancelled) return;
        window.clearTimeout(shimmerTimer);
        setLoadedPrimary({ key: primaryLoadKey, bars });
        setIsLoadingBars(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        window.clearTimeout(shimmerTimer);
        const msg = err instanceof Error ? err.message : '历史 K 线数据加载失败';
        setBarsError(msg);
        setLoadedPrimary({ key: primaryLoadKey, bars: [] });
        setIsLoadingBars(false);
      });

    return () => {
      cancelled = true;
      window.clearTimeout(shimmerTimer);
    };
  }, [manifest, etf.ticker, etf.history_group, primaryLoadKey, retryNonce]);

  // 2. Fetch optional SPY / QQQ benchmark bars when compareSymbol !== 'NONE'
  useEffect(() => {
    const sym = chartPrefs.compareSymbol;
    if (sym === 'NONE') {
      setLoadedBench({ key: 'NONE', bars: [] });
      return;
    }

    let cancelled = false;
    const benchKey = `${manifest.build_hash}:${sym}`;

    fetchTickerBars(manifest, sym)
      .then((bars) => {
        if (cancelled) return;
        setLoadedBench({ key: benchKey, bars });
      })
      .catch(() => {
        if (cancelled) return;
        setLoadedBench({ key: benchKey, bars: [] });
      });

    return () => {
      cancelled = true;
    };
  }, [manifest, chartPrefs.compareSymbol]);

  // 3. Slice as-of snapshot date & aggregate weekly when styleMode === 'weekly' or 5Y/10Y
  const isPrimaryCurrent = loadedPrimary.key === primaryLoadKey;

  const asOfBars = useMemo(() => {
    if (!isPrimaryCurrent) return [];
    return filterBarsAsOf(loadedPrimary.bars, snapshot.meta.as_of_date);
  }, [isPrimaryCurrent, loadedPrimary.bars, snapshot.meta.as_of_date]);

  const isWeeklyAggregated =
    chartPrefs.styleMode === 'weekly' ||
    chartPrefs.timeframe === '5Y' ||
    chartPrefs.timeframe === '10Y';

  const displayBars = useMemo(() => {
    if (asOfBars.length === 0) return [];
    return isWeeklyAggregated ? resampleToWeeklyBars(asOfBars) : asOfBars;
  }, [asOfBars, isWeeklyAggregated]);

  const extrema52w = useMemo(() => compute52WeekExtrema(asOfBars), [asOfBars]);

  const ma20Data = useMemo(() => computeSma(displayBars, 20), [displayBars]);
  const ma50Data = useMemo(() => computeSma(displayBars, 50), [displayBars]);
  const ma200Data = useMemo(() => computeSma(displayBars, 200), [displayBars]);
  const rsiRawData = useMemo(() => computeWilderRsi(displayBars, 14), [displayBars]);

  const anchorStartDate = useMemo(() => {
    if (displayBars.length === 0) return undefined;
    const lastTime = displayBars[displayBars.length - 1]!.time;
    return getTimeframeStartDate(lastTime, chartPrefs.timeframe);
  }, [displayBars, chartPrefs.timeframe]);

  const compareOverlay = useMemo(() => {
    const sym = chartPrefs.compareSymbol;
    const expectedKey = `${manifest.build_hash}:${sym}`;
    if (sym === 'NONE' || loadedBench.key !== expectedKey || displayBars.length === 0) {
      return {
        scaledPriceSeries: [] as Array<{ time: string; value: number }>,
        excessPctByTime: new Map<string, number>(),
      };
    }
    const benchAsOf = filterBarsAsOf(loadedBench.bars, snapshot.meta.as_of_date);
    const benchDisplay = isWeeklyAggregated ? resampleToWeeklyBars(benchAsOf) : benchAsOf;
    return computeRelativeOverlay(displayBars, benchDisplay, anchorStartDate);
  }, [
    chartPrefs.compareSymbol,
    manifest.build_hash,
    loadedBench,
    displayBars,
    snapshot.meta.as_of_date,
    isWeeklyAggregated,
    anchorStartDate,
  ]);

  // Precompute O(1) time-indexed lookup maps for 60fps crosshair readouts
  const barIndexByTime = useMemo(() => {
    const map = new Map<string, number>();
    for (let i = 0; i < displayBars.length; i += 1) {
      map.set(displayBars[i]!.time, i);
    }
    return map;
  }, [displayBars]);

  const ma20ByTime = useMemo(
    () => new Map(ma20Data.map((pt) => [pt.time, pt.value])),
    [ma20Data],
  );
  const ma50ByTime = useMemo(
    () => new Map(ma50Data.map((pt) => [pt.time, pt.value])),
    [ma50Data],
  );
  const ma200ByTime = useMemo(
    () => new Map(ma200Data.map((pt) => [pt.time, pt.value])),
    [ma200Data],
  );
  const rsiByTime = useMemo(
    () => new Map(rsiRawData.map((pt) => [pt.time, pt.value])),
    [rsiRawData],
  );

  // Build logical-index-aligned RSI series data (padding warmup bars as WhitespaceData so logical indices 0..N-1 match mainChart 1:1)
  const alignedRsiSeriesData = useMemo<Array<LineData<Time> | WhitespaceData<Time>>>(() => {
    return displayBars.map((b) => {
      const val = rsiByTime.get(b.time);
      return val !== undefined
        ? { time: b.time as Time, value: val }
        : { time: b.time as Time };
    });
  }, [displayBars, rsiByTime]);

  const lookupRef = useRef<LookupSnapshot>({
    displayBars,
    barIndexByTime,
    ma20ByTime,
    ma50ByTime,
    ma200ByTime,
    rsiByTime,
    excessByTime: compareOverlay.excessPctByTime,
    chartPrefs,
    chartTheme,
    isWeeklyAggregated,
    etf,
    asOfDate: snapshot.meta.as_of_date,
  });

  lookupRef.current = {
    displayBars,
    barIndexByTime,
    ma20ByTime,
    ma50ByTime,
    ma200ByTime,
    rsiByTime,
    excessByTime: compareOverlay.excessPctByTime,
    chartPrefs,
    chartTheme,
    isWeeklyAggregated,
    etf,
    asOfDate: snapshot.meta.as_of_date,
  };

  // Imperative 60fps floating legend updater (0 React re-renders during pointer move)
  const syncFloatingLegendDom = useCallback((targetTime?: string | null) => {
    const snap = lookupRef.current;
    const bars = snap.displayBars;
    const theme = snap.chartTheme;
    const prefs = snap.chartPrefs;
    const curEtf = snap.etf;

    if (bars.length === 0) {
      if (legendDateRef.current) legendDateRef.current.textContent = snap.asOfDate;
      if (legendGranularityRef.current) {
        legendGranularityRef.current.textContent = snap.isWeeklyAggregated ? '周K' : '日K';
      }
      if (legendOpenRef.current) legendOpenRef.current.textContent = '—';
      if (legendHighRef.current) legendHighRef.current.textContent = '—';
      if (legendLowRef.current) legendLowRef.current.textContent = '—';
      if (legendCloseRef.current) legendCloseRef.current.textContent = formatPrice(curEtf.price);
      if (legendChgRef.current) legendChgRef.current.textContent = formatPct(curEtf.ret['1d']);
      if (legendVolRef.current) legendVolRef.current.textContent = '—';
      if (legendRsiValRef.current) {
        legendRsiValRef.current.textContent =
          curEtf.valuation.rsi_14 !== null ? curEtf.valuation.rsi_14.toFixed(1) : '—';
      }
      return;
    }

    let idx = bars.length - 1;
    if (targetTime) {
      const found = snap.barIndexByTime.get(targetTime);
      if (found !== undefined) {
        idx = found;
      }
    }

    const bar = bars[idx]!;
    const prevBar = idx > 0 ? bars[idx - 1] : null;
    const refBase = prevBar && prevBar.close > 0 ? prevBar.close : bar.open;
    const chgPct = refBase > 0 ? ((bar.close - refBase) / refBase) * 100 : 0;
    const isUpBar = bar.close >= bar.open;
    const barToneColor = isUpBar ? theme.up : theme.down;
    const chgToneColor =
      chgPct > 0.004 ? theme.up : chgPct < -0.004 ? theme.down : theme.textSecondary;

    if (legendDateRef.current) {
      legendDateRef.current.textContent = bar.time;
    }
    if (legendGranularityRef.current) {
      legendGranularityRef.current.textContent = snap.isWeeklyAggregated ? '周K' : '日K';
    }
    if (legendOpenRef.current) {
      legendOpenRef.current.textContent = formatPrice(bar.open);
      legendOpenRef.current.style.color = barToneColor;
    }
    if (legendHighRef.current) {
      legendHighRef.current.textContent = formatPrice(bar.high);
      legendHighRef.current.style.color = barToneColor;
    }
    if (legendLowRef.current) {
      legendLowRef.current.textContent = formatPrice(bar.low);
      legendLowRef.current.style.color = barToneColor;
    }
    if (legendCloseRef.current) {
      legendCloseRef.current.textContent = formatPrice(bar.close);
      legendCloseRef.current.style.color = barToneColor;
    }
    if (legendChgRef.current) {
      legendChgRef.current.textContent = formatPct(chgPct);
      legendChgRef.current.style.color = chgToneColor;
    }
    if (legendVolRef.current) {
      legendVolRef.current.textContent = formatVolume(bar.volume);
    }

    // MA20 / MA50 / MA200
    if (legendMa20WrapRef.current && legendMa20ValRef.current) {
      legendMa20WrapRef.current.style.display = prefs.showMa20 ? 'inline-flex' : 'none';
      if (prefs.showMa20) {
        const v = snap.ma20ByTime.get(bar.time);
        legendMa20ValRef.current.textContent = formatPrice(v);
        legendMa20ValRef.current.style.color = theme.ma20;
      }
    }
    if (legendMa50WrapRef.current && legendMa50ValRef.current) {
      legendMa50WrapRef.current.style.display = prefs.showMa50 ? 'inline-flex' : 'none';
      if (prefs.showMa50) {
        const v = snap.ma50ByTime.get(bar.time);
        legendMa50ValRef.current.textContent = formatPrice(v);
        legendMa50ValRef.current.style.color = theme.ma50;
      }
    }
    if (legendMa200WrapRef.current && legendMa200ValRef.current) {
      legendMa200WrapRef.current.style.display = prefs.showMa200 ? 'inline-flex' : 'none';
      if (prefs.showMa200) {
        const v = snap.ma200ByTime.get(bar.time);
        legendMa200ValRef.current.textContent = formatPrice(v);
        legendMa200ValRef.current.style.color = theme.ma200;
      }
    }

    // Benchmark relative excess %
    if (
      legendCompareWrapRef.current &&
      legendCompareLabelRef.current &&
      legendCompareValRef.current
    ) {
      const showCmp = prefs.compareSymbol !== 'NONE';
      legendCompareWrapRef.current.style.display = showCmp ? 'inline-flex' : 'none';
      if (showCmp) {
        const excess = snap.excessByTime.get(bar.time);
        legendCompareLabelRef.current.textContent = `vs ${prefs.compareSymbol} 超额`;
        legendCompareLabelRef.current.style.color =
          prefs.compareSymbol === 'QQQ' ? theme.compareQqq : theme.compareSpy;
        legendCompareValRef.current.textContent =
          excess !== undefined ? formatPct(excess) : '—';
        legendCompareValRef.current.style.color =
          excess === undefined || Math.abs(excess) < 0.005
            ? theme.textSecondary
            : excess > 0
              ? theme.up
              : theme.down;
      }
    }

    // RSI(14) readout in sub-pane overlay
    if (legendRsiValRef.current) {
      const rv = snap.rsiByTime.get(bar.time);
      legendRsiValRef.current.textContent = rv !== undefined ? rv.toFixed(1) : '—';
      legendRsiValRef.current.style.color =
        rv === undefined
          ? theme.textMuted
          : rv >= 70
            ? theme.asOfLine
            : rv <= 30
              ? theme.accent
              : theme.rsiLine;
    }
  }, []);

  // 4. Mount & dispose Main Lightweight-Charts instance when in 'offline' mode
  useEffect(() => {
    if (!isOfflineMode) return;
    const container = mainContainerRef.current;
    if (!container) return;

    const initTheme = lookupRef.current.chartTheme;
    const initShowRsi = lookupRef.current.chartPrefs.showRsi;
    const mainRect = container.getBoundingClientRect();

    const chart = createChart(container, {
      ...buildSharedChartOptions(initTheme, !initShowRsi),
      width: Math.max(100, Math.floor(mainRect.width || container.clientWidth)),
      height: Math.max(64, Math.floor(mainRect.height || container.clientHeight)),
    });

    chart.priceScale('right').applyOptions({
      scaleMargins: {
        top: 0.08,
        bottom: lookupRef.current.chartPrefs.showVolume ? 0.22 : 0.08,
      },
    });

    const candles = chart.addSeries(CandlestickSeries, {
      upColor: initTheme.up,
      downColor: initTheme.down,
      borderVisible: false,
      borderUpColor: initTheme.up,
      borderDownColor: initTheme.down,
      wickUpColor: initTheme.up,
      wickDownColor: initTheme.down,
      priceLineVisible: true,
      lastValueVisible: true,
      priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
    });

    const area = chart.addSeries(AreaSeries, {
      lineColor: initTheme.accent,
      topColor: initTheme.accentSoft,
      bottomColor: 'rgba(41, 98, 255, 0.01)',
      lineWidth: 2,
      priceLineVisible: true,
      lastValueVisible: true,
      crosshairMarkerVisible: true,
      crosshairMarkerRadius: 4,
      visible: false,
      priceFormat: { type: 'price', precision: 2, minMove: 0.01 },
    });

    const volume = chart.addSeries(HistogramSeries, {
      priceScaleId: 'vol',
      priceFormat: { type: 'volume' },
      priceLineVisible: false,
      lastValueVisible: false,
    });
    chart.priceScale('vol').applyOptions({
      scaleMargins: { top: 0.78, bottom: 0 },
    });

    const ma20 = chart.addSeries(LineSeries, {
      color: initTheme.ma20,
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    });

    const ma50 = chart.addSeries(LineSeries, {
      color: initTheme.ma50,
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    });

    const ma200 = chart.addSeries(LineSeries, {
      color: initTheme.ma200,
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    });

    const compare = chart.addSeries(LineSeries, {
      color: initTheme.compareSpy,
      lineWidth: 2,
      lineStyle: LineStyle.Dashed,
      priceLineVisible: false,
      lastValueVisible: true,
      crosshairMarkerVisible: true,
      crosshairMarkerRadius: 3,
      visible: false,
    });

    mainChartRef.current = chart;
    mainSeriesRef.current = { candles, area, volume, ma20, ma50, ma200, compare };
    activePriceSeriesRef.current = candles;
    lastViewportKeyRef.current = '';

    const handleLogicalRangeChange = (range: { from: number; to: number } | null) => {
      if (isSyncingRangeRef.current || !range) return;
      const peer = rsiChartRef.current;
      if (!peer) return;
      isSyncingRangeRef.current = true;
      try {
        peer.timeScale().setVisibleLogicalRange(range);
      } finally {
        isSyncingRangeRef.current = false;
      }
    };

    const handleCrosshairMove = (param: MouseEventParams<Time>) => {
      const hasValidHover =
        Boolean(param.time) &&
        Boolean(param.point) &&
        (param.point?.x ?? -1) >= 0 &&
        (param.point?.y ?? -1) >= 0;

      const timeStr = hasValidHover && param.time ? String(param.time) : null;
      hoveredTimeRef.current = timeStr;
      syncFloatingLegendDom(timeStr);

      if (isSyncingCrosshairRef.current) return;
      const peerChart = rsiChartRef.current;
      const peerSeries = rsiSeriesRef.current;
      if (!peerChart || !peerSeries) return;

      isSyncingCrosshairRef.current = true;
      try {
        if (timeStr && param.time) {
          const rsiVal = lookupRef.current.rsiByTime.get(timeStr);
          if (rsiVal !== undefined && Number.isFinite(rsiVal)) {
            peerChart.setCrosshairPosition(rsiVal, param.time, peerSeries);
          } else {
            peerChart.clearCrosshairPosition();
          }
        } else {
          peerChart.clearCrosshairPosition();
        }
      } catch {
        // Ignore transient unmounted/empty series state during rapid switches
      } finally {
        isSyncingCrosshairRef.current = false;
      }
    };

    chart.timeScale().subscribeVisibleLogicalRangeChange(handleLogicalRangeChange);
    chart.subscribeCrosshairMove(handleCrosshairMove);

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.floor(entry.contentRect.width);
      const h = Math.floor(entry.contentRect.height);
      if (w > 0 && h > 0) {
        chart.resize(w, h);
      }
    });
    resizeObserver.observe(container);

    setMainChartReadyEpoch((n) => n + 1);

    return () => {
      resizeObserver.disconnect();
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(handleLogicalRangeChange);
      chart.unsubscribeCrosshairMove(handleCrosshairMove);
      priceLines52wRef.current = [];
      activePriceSeriesRef.current = null;
      mainSeriesRef.current = null;
      mainChartRef.current = null;
      lastViewportKeyRef.current = '';
      chart.remove();
    };
  }, [isOfflineMode, syncFloatingLegendDom]);

  // 5. Mount & dispose Synchronized RSI(14) Sub-Chart when showRsiPane is true
  useEffect(() => {
    if (!showRsiPane) return;
    const container = rsiContainerRef.current;
    if (!container) return;

    const initTheme = lookupRef.current.chartTheme;
    const rsiRect = container.getBoundingClientRect();

    const rsiChart = createChart(container, {
      ...buildSharedChartOptions(initTheme, true),
      width: Math.max(100, Math.floor(rsiRect.width || container.clientWidth)),
      height: Math.max(64, Math.floor(rsiRect.height || container.clientHeight) || 96),
    });

    rsiChart.priceScale('right').applyOptions({
      minimumWidth: 64,
      scaleMargins: { top: 0.15, bottom: 0.1 },
    });

    const rsiSeries = rsiChart.addSeries(LineSeries, {
      color: initTheme.rsiLine,
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: true,
      crosshairMarkerVisible: true,
      crosshairMarkerRadius: 3,
      priceFormat: { type: 'price', precision: 1, minMove: 0.1 },
      autoscaleInfoProvider: (original: () => AutoscaleInfo | null): AutoscaleInfo | null => {
        const res = original();
        if (!res || !res.priceRange) {
          return { priceRange: { minValue: 22, maxValue: 78 } };
        }
        return {
          ...res,
          priceRange: {
            minValue: Math.min(res.priceRange.minValue, 25),
            maxValue: Math.max(res.priceRange.maxValue, 75),
          },
        };
      },
    });

    const overbought = rsiSeries.createPriceLine({
      price: 70,
      color: initTheme.isDark ? 'rgba(245, 158, 11, 0.58)' : 'rgba(217, 119, 6, 0.55)',
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: true,
      title: '',
    });

    const oversold = rsiSeries.createPriceLine({
      price: 30,
      color: initTheme.isDark ? 'rgba(41, 98, 255, 0.58)' : 'rgba(41, 98, 255, 0.55)',
      lineWidth: 1,
      lineStyle: LineStyle.Dashed,
      axisLabelVisible: true,
      title: '',
    });

    rsiChartRef.current = rsiChart;
    rsiSeriesRef.current = rsiSeries;
    rsiRefLinesRef.current = { overbought, oversold };

    const handleRsiLogicalRangeChange = (range: { from: number; to: number } | null) => {
      if (isSyncingRangeRef.current || !range) return;
      const main = mainChartRef.current;
      if (!main) return;
      isSyncingRangeRef.current = true;
      try {
        main.timeScale().setVisibleLogicalRange(range);
      } finally {
        isSyncingRangeRef.current = false;
      }
    };

    const handleRsiCrosshairMove = (param: MouseEventParams<Time>) => {
      const hasValidHover =
        Boolean(param.time) &&
        Boolean(param.point) &&
        (param.point?.x ?? -1) >= 0 &&
        (param.point?.y ?? -1) >= 0;

      const timeStr = hasValidHover && param.time ? String(param.time) : null;
      hoveredTimeRef.current = timeStr;
      syncFloatingLegendDom(timeStr);

      if (isSyncingCrosshairRef.current) return;
      const mainChart = mainChartRef.current;
      const mainPriceSeries = activePriceSeriesRef.current;
      if (!mainChart || !mainPriceSeries) return;

      isSyncingCrosshairRef.current = true;
      try {
        if (timeStr && param.time) {
          const idx = lookupRef.current.barIndexByTime.get(timeStr);
          const bar = idx !== undefined ? lookupRef.current.displayBars[idx] : undefined;
          if (bar && Number.isFinite(bar.close)) {
            mainChart.setCrosshairPosition(bar.close, param.time, mainPriceSeries);
          } else {
            mainChart.clearCrosshairPosition();
          }
        } else {
          mainChart.clearCrosshairPosition();
        }
      } catch {
        // Ignore transient series state during rapid switches
      } finally {
        isSyncingCrosshairRef.current = false;
      }
    };

    rsiChart.timeScale().subscribeVisibleLogicalRangeChange(handleRsiLogicalRangeChange);
    rsiChart.subscribeCrosshairMove(handleRsiCrosshairMove);

    const resizeObserver = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const w = Math.floor(entry.contentRect.width);
      const h = Math.floor(entry.contentRect.height);
      if (w > 0 && h > 0) {
        rsiChart.resize(w, h);
      }
    });
    resizeObserver.observe(container);

    setRsiChartReadyEpoch((n) => n + 1);

    return () => {
      resizeObserver.disconnect();
      rsiChart.timeScale().unsubscribeVisibleLogicalRangeChange(handleRsiLogicalRangeChange);
      rsiChart.unsubscribeCrosshairMove(handleRsiCrosshairMove);
      rsiRefLinesRef.current = null;
      rsiSeriesRef.current = null;
      rsiChartRef.current = null;
      rsiChart.remove();
    };
  }, [showRsiPane, syncFloatingLegendDom]);

  // Toggle main chart bottom time axis visibility seamlessly when RSI sub-pane opens/closes
  useEffect(() => {
    const mainChart = mainChartRef.current;
    if (!mainChart) return;
    mainChart.applyOptions({
      timeScale: { visible: !showRsiPane },
      crosshair: {
        vertLine: { labelVisible: !showRsiPane },
      },
    });
  }, [showRsiPane, mainChartReadyEpoch]);

  // 6. Reactive Theme & US/CN Color Convention instant switch (preserving current zoom range!)
  useEffect(() => {
    const mainChart = mainChartRef.current;
    const bundle = mainSeriesRef.current;
    if (mainChart && bundle) {
      mainChart.applyOptions(buildSharedChartOptions(chartTheme, !showRsiPane));
      mainChart.priceScale('right').applyOptions({
        minimumWidth: 64,
        borderColor: chartTheme.borderSubtle,
        scaleMargins: {
          top: 0.08,
          bottom: chartPrefs.showVolume ? 0.22 : 0.08,
        },
      });

      bundle.candles.applyOptions({
        upColor: chartTheme.up,
        downColor: chartTheme.down,
        borderUpColor: chartTheme.up,
        borderDownColor: chartTheme.down,
        wickUpColor: chartTheme.up,
        wickDownColor: chartTheme.down,
      });

      bundle.ma20.applyOptions({ color: chartTheme.ma20 });
      bundle.ma50.applyOptions({ color: chartTheme.ma50 });
      bundle.ma200.applyOptions({ color: chartTheme.ma200 });
      bundle.compare.applyOptions({
        color:
          chartPrefs.compareSymbol === 'QQQ'
            ? chartTheme.compareQqq
            : chartTheme.compareSpy,
      });
    }

    const rsiChart = rsiChartRef.current;
    const rsiSeries = rsiSeriesRef.current;
    if (rsiChart && rsiSeries) {
      rsiChart.applyOptions(buildSharedChartOptions(chartTheme, true));
      rsiChart.priceScale('right').applyOptions({
        minimumWidth: 64,
        borderColor: chartTheme.borderSubtle,
      });
      rsiSeries.applyOptions({ color: chartTheme.rsiLine });
      if (rsiRefLinesRef.current) {
        rsiRefLinesRef.current.overbought.applyOptions({
          color: chartTheme.isDark ? 'rgba(245, 158, 11, 0.58)' : 'rgba(217, 119, 6, 0.55)',
        });
        rsiRefLinesRef.current.oversold.applyOptions({
          color: chartTheme.isDark ? 'rgba(41, 98, 255, 0.58)' : 'rgba(41, 98, 255, 0.55)',
        });
      }
    }

    syncFloatingLegendDom(hoveredTimeRef.current);
  }, [
    chartTheme,
    showRsiPane,
    chartPrefs.showVolume,
    chartPrefs.compareSymbol,
    mainChartReadyEpoch,
    rsiChartReadyEpoch,
    syncFloatingLegendDom,
  ]);

  // 7. Populate & synchronize Main Chart Series Data, Overlays, 52W Price Lines & Viewport Range
  useEffect(() => {
    const mainChart = mainChartRef.current;
    const bundle = mainSeriesRef.current;
    if (!mainChart || !bundle || !isOfflineMode || !isPrimaryCurrent) return;

    const savedRange = mainChart.timeScale().getVisibleLogicalRange();
    const isArea = chartPrefs.styleMode === 'area';

    // Determine directional tint for Area chart over the selected timeframe
    let isWindowPositive = (etf.ret['1d'] ?? 0) >= 0;
    if (displayBars.length >= 2) {
      const startDate = anchorStartDate ?? displayBars[0]!.time;
      const anchorBar = displayBars.find((b) => b.time >= startDate) ?? displayBars[0]!;
      const lastBar = displayBars[displayBars.length - 1]!;
      isWindowPositive = lastBar.close >= anchorBar.close;
    }

    if (isArea) {
      const lineCol = isWindowPositive ? chartTheme.up : chartTheme.down;
      const topCol = isWindowPositive ? chartTheme.upSoft : chartTheme.downSoft;
      const bottomCol =
        lineCol === '#089981' ? 'rgba(8, 153, 129, 0.01)' : 'rgba(242, 54, 69, 0.01)';
      const areaPts: AreaData<Time>[] = displayBars.map((b) => ({
        time: b.time as Time,
        value: b.close,
      }));
      bundle.candles.applyOptions({ visible: false });
      bundle.area.applyOptions({
        visible: true,
        lineColor: lineCol,
        topColor: topCol,
        bottomColor: bottomCol,
      });
      bundle.area.setData(areaPts);
      // Keep candle series timeline aligned or empty so logical indices stay 1:1 with displayBars
      bundle.candles.setData([]);
      activePriceSeriesRef.current = bundle.area;
    } else {
      const candlePts: CandlestickData<Time>[] = displayBars.map((b) => ({
        time: b.time as Time,
        open: b.open,
        high: b.high,
        low: b.low,
        close: b.close,
      }));
      bundle.area.applyOptions({ visible: false });
      bundle.area.setData([]);
      bundle.candles.applyOptions({ visible: true });
      bundle.candles.setData(candlePts);
      activePriceSeriesRef.current = bundle.candles;
    }

    // Bottom-docked Volume histogram
    if (chartPrefs.showVolume && displayBars.length > 0) {
      const volPts: HistogramData<Time>[] = displayBars.map((b) => ({
        time: b.time as Time,
        value: b.volume,
        color: b.close >= b.open ? chartTheme.upVolume : chartTheme.downVolume,
      }));
      bundle.volume.applyOptions({ visible: true });
      bundle.volume.setData(volPts);
    } else {
      bundle.volume.applyOptions({ visible: false });
      bundle.volume.setData([]);
    }

    // Moving Averages (MA20 / MA50 / MA200)
    if (chartPrefs.showMa20 && ma20Data.length > 0) {
      bundle.ma20.applyOptions({ visible: true, color: chartTheme.ma20 });
      bundle.ma20.setData(ma20Data.map((pt) => ({ time: pt.time as Time, value: pt.value })));
    } else {
      bundle.ma20.applyOptions({ visible: false });
      bundle.ma20.setData([]);
    }

    if (chartPrefs.showMa50 && ma50Data.length > 0) {
      bundle.ma50.applyOptions({ visible: true, color: chartTheme.ma50 });
      bundle.ma50.setData(ma50Data.map((pt) => ({ time: pt.time as Time, value: pt.value })));
    } else {
      bundle.ma50.applyOptions({ visible: false });
      bundle.ma50.setData([]);
    }

    if (chartPrefs.showMa200 && ma200Data.length > 0) {
      bundle.ma200.applyOptions({ visible: true, color: chartTheme.ma200 });
      bundle.ma200.setData(ma200Data.map((pt) => ({ time: pt.time as Time, value: pt.value })));
    } else {
      bundle.ma200.applyOptions({ visible: false });
      bundle.ma200.setData([]);
    }

    // Optional SPY / QQQ relative price overlay
    if (
      chartPrefs.compareSymbol !== 'NONE' &&
      compareOverlay.scaledPriceSeries.length > 0
    ) {
      const cmpColor =
        chartPrefs.compareSymbol === 'QQQ'
          ? chartTheme.compareQqq
          : chartTheme.compareSpy;
      bundle.compare.applyOptions({
        visible: true,
        color: cmpColor,
        title: chartPrefs.compareSymbol,
      });
      bundle.compare.setData(
        compareOverlay.scaledPriceSeries.map((pt) => ({
          time: pt.time as Time,
          value: pt.value,
        })),
      );
    } else {
      bundle.compare.applyOptions({ visible: false, title: '' });
      bundle.compare.setData([]);
    }

    // Clear old 52W High/Low price lines from whichever series previously owned them
    for (const attached of priceLines52wRef.current) {
      try {
        attached.series.removePriceLine(attached.line);
      } catch {
        // Ignore if series was reset
      }
    }
    priceLines52wRef.current = [];

    const targetPrimary = activePriceSeriesRef.current;
    if (chartPrefs.show52wLines && extrema52w && targetPrimary && displayBars.length > 0) {
      const highLine = targetPrimary.createPriceLine({
        price: extrema52w.high52w,
        color: chartTheme.high52w,
        lineWidth: 1,
        lineStyle: LineStyle.Dashed,
        axisLabelVisible: true,
        title: '52W高',
      });
      priceLines52wRef.current.push({ series: targetPrimary, line: highLine });

      if (Math.abs(extrema52w.high52w - extrema52w.low52w) >= 0.01) {
        const lowLine = targetPrimary.createPriceLine({
          price: extrema52w.low52w,
          color: chartTheme.low52w,
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: '52W低',
        });
        priceLines52wRef.current.push({ series: targetPrimary, line: lowLine });
      }
    }

    // Apply timeframe logical viewport ONLY when ticker / asOf / timeframe / styleMode changes;
    // otherwise restore the user's current zoom & pan logical range!
    const nextViewportKey = `${etf.ticker}|${snapshot.meta.as_of_date}|${chartPrefs.timeframe}|${chartPrefs.styleMode}|${displayBars.length}`;
    if (displayBars.length > 0) {
      if (lastViewportKeyRef.current !== nextViewportKey) {
        const targetRange = getVisibleLogicalRangeForTimeframe(
          displayBars,
          chartPrefs.timeframe,
        );
        if (targetRange) {
          isSyncingRangeRef.current = true;
          try {
            mainChart.timeScale().setVisibleLogicalRange(targetRange);
            if (rsiChartRef.current) {
              rsiChartRef.current.timeScale().setVisibleLogicalRange(targetRange);
            }
          } finally {
            isSyncingRangeRef.current = false;
          }
        }
        lastViewportKeyRef.current = nextViewportKey;
      } else if (savedRange) {
        isSyncingRangeRef.current = true;
        try {
          mainChart.timeScale().setVisibleLogicalRange(savedRange);
          if (rsiChartRef.current) {
            rsiChartRef.current.timeScale().setVisibleLogicalRange(savedRange);
          }
        } finally {
          isSyncingRangeRef.current = false;
        }
      }
    }

    syncFloatingLegendDom(hoveredTimeRef.current);
  }, [
    isOfflineMode,
    isPrimaryCurrent,
    displayBars,
    ma20Data,
    ma50Data,
    ma200Data,
    compareOverlay,
    extrema52w,
    anchorStartDate,
    etf.ticker,
    etf.ret,
    snapshot.meta.as_of_date,
    chartPrefs.timeframe,
    chartPrefs.styleMode,
    chartPrefs.showVolume,
    chartPrefs.showMa20,
    chartPrefs.showMa50,
    chartPrefs.showMa200,
    chartPrefs.show52wLines,
    chartPrefs.compareSymbol,
    chartTheme,
    mainChartReadyEpoch,
    syncFloatingLegendDom,
  ]);

  // 8. Populate & synchronize RSI(14) Sub-Pane Series Data while locking onto mainChart's logical range
  useEffect(() => {
    const rsiChart = rsiChartRef.current;
    const rsiSeries = rsiSeriesRef.current;
    if (!showRsiPane || !rsiChart || !rsiSeries || !isPrimaryCurrent) return;

    rsiSeries.setData(alignedRsiSeriesData);

    const currentMainRange =
      mainChartRef.current?.timeScale().getVisibleLogicalRange() ??
      getVisibleLogicalRangeForTimeframe(displayBars, chartPrefs.timeframe);

    if (currentMainRange && displayBars.length > 0) {
      isSyncingRangeRef.current = true;
      try {
        rsiChart.timeScale().setVisibleLogicalRange(currentMainRange);
      } finally {
        isSyncingRangeRef.current = false;
      }
    }

    syncFloatingLegendDom(hoveredTimeRef.current);
  }, [
    showRsiPane,
    isPrimaryCurrent,
    alignedRsiSeriesData,
    displayBars,
    chartPrefs.timeframe,
    rsiChartReadyEpoch,
    syncFloatingLegendDom,
  ]);

  const handleResetZoom = useCallback(() => {
    if (displayBars.length === 0) return;
    const targetRange = getVisibleLogicalRangeForTimeframe(displayBars, chartPrefs.timeframe);
    if (!targetRange) return;
    isSyncingRangeRef.current = true;
    try {
      mainChartRef.current?.timeScale().setVisibleLogicalRange(targetRange);
      rsiChartRef.current?.timeScale().setVisibleLogicalRange(targetRange);
    } finally {
      isSyncingRangeRef.current = false;
    }
  }, [displayBars, chartPrefs.timeframe]);

  const updateOfflinePref = useCallback(
    (patch: Partial<ChartPrefs>) => {
      if (chartPrefs.engineMode !== 'offline') {
        onUpdateChartPrefs({ ...patch, engineMode: 'offline' });
      } else {
        onUpdateChartPrefs(patch);
      }
    },
    [chartPrefs.engineMode, onUpdateChartPrefs],
  );

  const catMeta = CATEGORY_MAP[etf.category];
  const ret1d = etf.ret['1d'];
  const ret1dToneStyle =
    ret1d !== null && ret1d > 0
      ? {
          color: 'var(--up)',
          backgroundColor: 'var(--up-soft)',
          borderColor: 'var(--up-border)',
        }
      : ret1d !== null && ret1d < 0
        ? {
            color: 'var(--down)',
            backgroundColor: 'var(--down-soft)',
            borderColor: 'var(--down-border)',
          }
        : {
            color: getDirectionColorVar(ret1d),
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-subtle)',
          };

  const mainStageMinHeightClass =
    compactMobile && !isMobileFullscreen ? 'min-h-[76px]' : 'min-h-[140px]';
  const rsiPaneSizeClass =
    compactMobile && !isMobileFullscreen
      ? 'flex-[1.35] min-h-[82px] max-h-[104px]'
      : 'flex-[1.05] min-h-[104px] max-h-[136px]';

  return (
    <section
      className="tv-pane flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden"
      aria-label={`${etf.ticker} ${etf.name_zh} 专业看盘图表`}
    >
      {/* Toolbar Row 1: Symbol Header + Price + 1D% + Star + Mobile Fullscreen + Dual-Mode Engine Switch */}
      <div className="flex min-h-[38px] shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1">
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          <span className="font-mono-num text-[15px] font-bold tracking-tight text-[var(--text-primary)] sm:text-base">
            {etf.ticker}
          </span>
          <span className="max-w-[112px] truncate text-xs font-medium text-[var(--text-secondary)] sm:max-w-[180px] sm:text-[13px]">
            {etf.name_zh}
          </span>
          {catMeta ? (
            <span
              className="hidden items-center rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-muted)] sm:inline-flex"
              title={catMeta.name_zh}
            >
              {catMeta.layer} · {catMeta.short_zh}
            </span>
          ) : null}

          <span className="mx-0.5 h-3.5 w-px shrink-0 bg-[var(--border-subtle)]" />

          <span className="font-mono-num text-sm font-semibold text-[var(--text-primary)] sm:text-[15px]">
            {formatPrice(etf.price)}
          </span>
          <span
            className="font-mono-num inline-flex items-center rounded-[3px] border px-1.5 py-0.5 text-[11px] font-semibold leading-none"
            style={ret1dToneStyle}
          >
            {formatPct(ret1d)}
          </span>

          {isHistoricalView ? (
            <span
              className="hidden items-center gap-1 rounded-[3px] border border-[var(--amber-border)] bg-[var(--amber-soft)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--amber)] md:inline-flex"
              title={`当前处于历史快照复盘模式（截止 ${snapshot.meta.as_of_date}）`}
            >
              <Clock className="h-2.5 w-2.5 shrink-0" />
              <span className="font-mono-num">复盘 {snapshot.meta.as_of_date}</span>
            </span>
          ) : null}

          <button
            type="button"
            onClick={() => onToggleWatchlist(etf.ticker)}
            aria-pressed={isWatchlisted}
            aria-label={isWatchlisted ? `将 ${etf.ticker} 移出自选` : `将 ${etf.ticker} 加入自选`}
            title={isWatchlisted ? '移出自选池' : '加入自选池'}
            className="tv-btn h-6 w-6 px-0"
          >
            <Star
              className="h-3.5 w-3.5 transition-colors"
              style={{
                color: isWatchlisted ? 'var(--amber)' : 'var(--text-muted)',
                fill: isWatchlisted ? 'var(--amber)' : 'none',
              }}
            />
          </button>
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          {onToggleMobileFullscreen ? (
            <button
              type="button"
              onClick={onToggleMobileFullscreen}
              className="tv-pill h-6 px-2"
              aria-label={isMobileFullscreen ? '退出全屏图表' : '展开全屏图表'}
              title={isMobileFullscreen ? '退出全屏看图' : '一键全屏横看'}
            >
              {isMobileFullscreen ? (
                <>
                  <Minimize2 className="h-3 w-3 shrink-0" />
                  <span>收起</span>
                </>
              ) : (
                <>
                  <Maximize2 className="h-3 w-3 shrink-0" />
                  <span>全屏</span>
                </>
              )}
            </button>
          ) : null}

          {/* Dual-Mode Switch: [本地量化图 | TV实时盘面] */}
          <div
            role="group"
            aria-label="图表引擎模式切换"
            className="inline-flex items-center rounded-[4px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-0.5"
          >
            <button
              type="button"
              data-active={chartPrefs.engineMode === 'offline'}
              onClick={() => onUpdateChartPrefs({ engineMode: 'offline' })}
              className="rounded-[3px] px-2 py-1 text-[11px] font-medium leading-none transition-colors"
              style={
                chartPrefs.engineMode === 'offline'
                  ? {
                      backgroundColor: 'var(--accent)',
                      color: '#FFFFFF',
                      fontWeight: 600,
                    }
                  : {
                      color: 'var(--text-secondary)',
                    }
              }
            >
              本地量化图
            </button>
            <button
              type="button"
              data-active={chartPrefs.engineMode === 'tv_live'}
              onClick={() => onUpdateChartPrefs({ engineMode: 'tv_live' })}
              className="rounded-[3px] px-2 py-1 text-[11px] font-medium leading-none transition-colors"
              style={
                chartPrefs.engineMode === 'tv_live'
                  ? {
                      backgroundColor: 'var(--accent)',
                      color: '#FFFFFF',
                      fontWeight: 600,
                    }
                  : {
                      color: 'var(--text-secondary)',
                    }
              }
            >
              TV实时盘面
            </button>
          </div>
        </div>
      </div>

      {/* Toolbar Row 2: Timeframes | Chart Style | Indicators | Benchmark Compare */}
      <div className="no-scrollbar flex h-[34px] shrink-0 items-center gap-1 overflow-x-auto border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2">
        {/* Timeframe Pills */}
        <div className="flex shrink-0 items-center gap-0.5" role="group" aria-label="图表时间周期">
          {CHART_TIMEFRAMES.map((tf) => {
            const active = isOfflineMode && chartPrefs.timeframe === tf;
            return (
              <button
                key={tf}
                type="button"
                data-active={active}
                onClick={() => updateOfflinePref({ timeframe: tf })}
                className="tv-pill font-mono-num h-[22px] px-1.5 text-[11px]"
              >
                {tf}
              </button>
            );
          })}
        </div>

        <span className="mx-1 h-3.5 w-px shrink-0 bg-[var(--border-subtle)]" />

        {/* Chart Style (日K / 周K / 面积) */}
        <div className="flex shrink-0 items-center gap-0.5" role="group" aria-label="K线形态">
          {STYLE_MODES.map((mode) => {
            const active = isOfflineMode && chartPrefs.styleMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                data-active={active}
                onClick={() => updateOfflinePref({ styleMode: mode.id })}
                className="tv-pill h-[22px] px-1.5 text-[11px]"
              >
                {mode.label}
              </button>
            );
          })}
        </div>

        <span className="mx-1 h-3.5 w-px shrink-0 bg-[var(--border-subtle)]" />

        {/* Indicator Toggles (MA20, MA50, MA200, 52W线, RSI) */}
        <div className="flex shrink-0 items-center gap-0.5" role="group" aria-label="技术指标开关">
          <button
            type="button"
            data-active={isOfflineMode && chartPrefs.showMa20}
            onClick={() => updateOfflinePref({ showMa20: !chartPrefs.showMa20 })}
            className="tv-pill font-mono-num h-[22px] px-1.5 text-[11px]"
            title="20周期简单移动平均线"
          >
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full"
              style={{ backgroundColor: chartTheme.ma20 }}
            />
            <span>MA20</span>
          </button>

          <button
            type="button"
            data-active={isOfflineMode && chartPrefs.showMa50}
            onClick={() => updateOfflinePref({ showMa50: !chartPrefs.showMa50 })}
            className="tv-pill font-mono-num h-[22px] px-1.5 text-[11px]"
            title="50周期简单移动平均线"
          >
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full"
              style={{ backgroundColor: chartTheme.ma50 }}
            />
            <span>MA50</span>
          </button>

          <button
            type="button"
            data-active={isOfflineMode && chartPrefs.showMa200}
            onClick={() => updateOfflinePref({ showMa200: !chartPrefs.showMa200 })}
            className="tv-pill font-mono-num h-[22px] px-1.5 text-[11px]"
            title="200周期牛熊分界年线"
          >
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full"
              style={{ backgroundColor: chartTheme.ma200 }}
            />
            <span>MA200</span>
          </button>

          <button
            type="button"
            data-active={isOfflineMode && chartPrefs.show52wLines}
            onClick={() => updateOfflinePref({ show52wLines: !chartPrefs.show52wLines })}
            className="tv-pill h-[22px] px-1.5 text-[11px]"
            title="近52周最高价与最低价水平虚线"
          >
            52W线
          </button>

          <button
            type="button"
            data-active={isOfflineMode && chartPrefs.showRsi}
            onClick={() => updateOfflinePref({ showRsi: !chartPrefs.showRsi })}
            className="tv-pill font-mono-num h-[22px] px-1.5 text-[11px]"
            title="Wilder RSI(14) 相对强弱联动副图"
          >
            RSI
          </button>
        </div>

        <span className="mx-1 h-3.5 w-px shrink-0 bg-[var(--border-subtle)]" />

        {/* Benchmark Relative Compare (对比: 无 | +SPY | +QQQ) */}
        <div className="flex shrink-0 items-center gap-0.5" role="group" aria-label="基准叠加比价">
          <span className="px-1 text-[11px] text-[var(--text-muted)] select-none">对比:</span>
          {COMPARE_OPTIONS.map((opt) => {
            const active = isOfflineMode && chartPrefs.compareSymbol === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                data-active={active}
                onClick={() => updateOfflinePref({ compareSymbol: opt.id })}
                className="tv-pill font-mono-num h-[22px] px-1.5 text-[11px]"
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {isOfflineMode && displayBars.length > 0 ? (
          <button
            type="button"
            onClick={handleResetZoom}
            className="tv-btn ml-auto h-[22px] shrink-0 px-1.5 text-[11px] text-[var(--text-muted)]"
            title="重置当前周期缩放视野"
            aria-label="重置图表缩放视野"
          >
            <RotateCcw className="h-3 w-3 shrink-0" />
          </button>
        ) : null}
      </div>

      {/* Main Chart Stage: Offline Quant Canvas OR Official TradingView Live Widget */}
      {isOfflineMode ? (
        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--bg-surface)]">
          {/* Primary Candlestick / Area + Volume + MA + Compare Pane */}
          <div className={`relative min-h-0 w-full flex-[3] overflow-hidden ${mainStageMinHeightClass}`}>
            <div ref={mainContainerRef} className="absolute inset-0" />

            {/* 60fps Floating TV Crosshair Legend (Imperative DOM Ref Updates) */}
            <div
              className="pointer-events-none absolute top-1.5 left-2 right-[70px] z-10 flex flex-col gap-0.5 select-none"
              aria-hidden="true"
            >
              <div className="inline-flex max-w-full flex-wrap items-center gap-x-2 gap-y-0.5 rounded-[3px] bg-[var(--bg-surface)]/82 px-1.5 py-0.5 text-[11px] backdrop-blur-[2px]">
                <span
                  ref={legendDateRef}
                  className="font-mono-num font-semibold text-[var(--text-primary)]"
                >
                  {snapshot.meta.as_of_date}
                </span>
                <span
                  ref={legendGranularityRef}
                  className="rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-1 py-0 text-[10px] text-[var(--text-muted)]"
                >
                  {isWeeklyAggregated ? '周K' : '日K'}
                </span>

                <span className="inline-flex items-center gap-0.5 text-[var(--text-muted)]">
                  <span>开</span>
                  <span ref={legendOpenRef} className="font-mono-num font-medium">
                    —
                  </span>
                </span>
                <span className="inline-flex items-center gap-0.5 text-[var(--text-muted)]">
                  <span>高</span>
                  <span ref={legendHighRef} className="font-mono-num font-medium">
                    —
                  </span>
                </span>
                <span className="inline-flex items-center gap-0.5 text-[var(--text-muted)]">
                  <span>低</span>
                  <span ref={legendLowRef} className="font-mono-num font-medium">
                    —
                  </span>
                </span>
                <span className="inline-flex items-center gap-0.5 text-[var(--text-muted)]">
                  <span>收</span>
                  <span ref={legendCloseRef} className="font-mono-num font-semibold">
                    {formatPrice(etf.price)}
                  </span>
                </span>
                <span ref={legendChgRef} className="font-mono-num font-semibold">
                  {formatPct(ret1d)}
                </span>
                <span className="inline-flex items-center gap-0.5 text-[var(--text-muted)]">
                  <span>量</span>
                  <span
                    ref={legendVolRef}
                    className="font-mono-num text-[var(--text-secondary)]"
                  >
                    —
                  </span>
                </span>
              </div>

              {/* Second Legend Row: Active Moving Averages & Benchmark Excess Return */}
              <div className="inline-flex max-w-full flex-wrap items-center gap-x-2.5 gap-y-0.5 px-1.5 text-[11px]">
                <span
                  ref={legendMa20WrapRef}
                  className="items-center gap-1 rounded-[2px] bg-[var(--bg-surface)]/78 px-1"
                  style={{ display: chartPrefs.showMa20 ? 'inline-flex' : 'none' }}
                >
                  <span className="text-[10px]" style={{ color: chartTheme.ma20 }}>
                    MA20
                  </span>
                  <span ref={legendMa20ValRef} className="font-mono-num font-medium">
                    —
                  </span>
                </span>

                <span
                  ref={legendMa50WrapRef}
                  className="items-center gap-1 rounded-[2px] bg-[var(--bg-surface)]/78 px-1"
                  style={{ display: chartPrefs.showMa50 ? 'inline-flex' : 'none' }}
                >
                  <span className="text-[10px]" style={{ color: chartTheme.ma50 }}>
                    MA50
                  </span>
                  <span ref={legendMa50ValRef} className="font-mono-num font-medium">
                    —
                  </span>
                </span>

                <span
                  ref={legendMa200WrapRef}
                  className="items-center gap-1 rounded-[2px] bg-[var(--bg-surface)]/78 px-1"
                  style={{ display: chartPrefs.showMa200 ? 'inline-flex' : 'none' }}
                >
                  <span className="text-[10px]" style={{ color: chartTheme.ma200 }}>
                    MA200
                  </span>
                  <span ref={legendMa200ValRef} className="font-mono-num font-medium">
                    —
                  </span>
                </span>

                <span
                  ref={legendCompareWrapRef}
                  className="items-center gap-1 rounded-[2px] bg-[var(--bg-surface)]/82 px-1"
                  style={{
                    display: chartPrefs.compareSymbol !== 'NONE' ? 'inline-flex' : 'none',
                  }}
                >
                  <span ref={legendCompareLabelRef} className="text-[10px] font-medium">
                    vs {chartPrefs.compareSymbol} 超额
                  </span>
                  <span ref={legendCompareValRef} className="font-mono-num font-semibold">
                    —
                  </span>
                </span>
              </div>
            </div>

            {/* Loading Shimmer Overlay */}
            {isLoadingBars && displayBars.length === 0 ? (
              <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-[var(--bg-surface)]/85">
                <div className="skeleton-box h-5 w-36" />
                <span className="text-[11px] text-[var(--text-muted)]">
                  正在载入 {etf.ticker} 历史 K 线…
                </span>
              </div>
            ) : null}

            {/* Error or Empty Fallback Overlay */}
            {!isLoadingBars && (barsError || (isPrimaryCurrent && displayBars.length === 0)) ? (
              <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2.5 bg-[var(--bg-surface)] px-4 text-center">
                <AlertCircle className="h-5 w-5 text-[var(--amber)]" />
                <p className="text-xs font-medium text-[var(--text-primary)]">
                  {barsError ?? `${etf.ticker} 暂无截至 ${snapshot.meta.as_of_date} 的本地历史序列`}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setRetryNonce((n) => n + 1)}
                    className="tv-pill px-2.5"
                  >
                    重新加载
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateChartPrefs({ engineMode: 'tv_live' })}
                    className="tv-pill active px-2.5"
                  >
                    切换 TV 实时盘面
                  </button>
                </div>
              </div>
            ) : null}
          </div>

          {/* Synchronized RSI(14) Sub-Pane separated by 1px var(--border-subtle) hairline */}
          {showRsiPane ? (
            <div
              className={`relative w-full overflow-hidden border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] ${rsiPaneSizeClass}`}
            >
              <div ref={rsiContainerRef} className="absolute inset-0" />
              <div
                className="pointer-events-none absolute top-1 left-2 z-10 inline-flex items-center gap-1.5 rounded-[2px] bg-[var(--bg-surface)]/80 px-1.5 py-0.5 text-[10px] select-none"
                aria-hidden="true"
              >
                <span className="font-semibold text-[var(--text-muted)]">RSI(14)</span>
                <span
                  ref={legendRsiValRef}
                  className="font-mono-num font-semibold"
                  style={{ color: chartTheme.rsiLine }}
                >
                  {etf.valuation.rsi_14 !== null ? etf.valuation.rsi_14.toFixed(1) : '—'}
                </span>
                <span className="hidden text-[var(--text-muted)] sm:inline">70超买 / 30超卖</span>
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <div
          className={`relative min-h-0 flex-1 w-full overflow-hidden ${
            compactMobile && !isMobileFullscreen ? 'min-h-[150px]' : 'min-h-[220px]'
          }`}
        >
          <TvLiveWidget ticker={etf.ticker} nameZh={etf.name_zh} />
        </div>
      )}
    </section>
  );
}
