import type { ChartTimeframe, EtfSnapshot, OhlcvBar } from '../types/dashboard';
import { formatPct, formatRvol } from './format';
import { RRG_QUADRANT_META } from './metadata';

export type SignalCardKey = 'trend' | 'position' | 'flow' | 'rotation';
export type SignalTone = 'up' | 'down' | 'amber' | 'accent' | 'neutral';

export interface PlainSignalCard {
  key: SignalCardKey;
  title: string;
  badge: string;
  metric: string;
  summary: string;
  tone: SignalTone;
}

export interface WatchlistMicroTag {
  label: string;
  tone: SignalTone;
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

function parseUtcYmd(dateStr: string): { y: number; m: number; d: number } | null {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return null;
  const y = Number.parseInt(parts[0] ?? '', 10);
  const m = Number.parseInt(parts[1] ?? '', 10);
  const d = Number.parseInt(parts[2] ?? '', 10);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return { y, m, d };
}

function formatUtcDate(dt: Date): string {
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function daysInMonthUtc(year: number, month1To12: number): number {
  return new Date(Date.UTC(year, month1To12, 0)).getUTCDate();
}

function subtractMonthsClamped(dateStr: string, months: number): string {
  const parsed = parseUtcYmd(dateStr);
  if (!parsed) return dateStr;
  const totalMonths = parsed.y * 12 + (parsed.m - 1) - months;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  const clampedDay = Math.min(parsed.d, daysInMonthUtc(targetYear, targetMonth));
  const mm = String(targetMonth).padStart(2, '0');
  const dd = String(clampedDay).padStart(2, '0');
  return `${targetYear}-${mm}-${dd}`;
}

/**
 * Computes Monday YYYY-MM-DD key for ISO/trading week grouping.
 */
function getIsoMondayKey(dateStr: string): string {
  const parsed = parseUtcYmd(dateStr);
  if (!parsed) return dateStr;
  const dt = new Date(Date.UTC(parsed.y, parsed.m - 1, parsed.d));
  const dayFromMonday = (dt.getUTCDay() + 6) % 7; // Mon=0 .. Sun=6
  dt.setUTCDate(dt.getUTCDate() - dayFromMonday);
  return formatUtcDate(dt);
}

/**
 * Filters ascending OHLCV bars up to `asOfDate` (inclusive) for 60-day snapshot time-travel.
 */
export function filterBarsAsOf(bars: OhlcvBar[], asOfDate?: string | null): OhlcvBar[] {
  if (!asOfDate) return bars;
  if (bars.length === 0) return [];
  const last = bars[bars.length - 1];
  if (last && last.time <= asOfDate) return bars;
  return bars.filter((b) => b.time <= asOfDate);
}

/**
 * Resamples daily/hybrid OHLCV bars into weekly bars grouped by Monday–Sunday ISO trading week.
 * - Preserves already-weekly prior bars untouched without double-merging when only 1 bar exists in that week.
 * - Enforces `high >= max(open, close)` and `low <= min(open, close)` envelope invariants.
 */
export function resampleToWeeklyBars(bars: OhlcvBar[]): OhlcvBar[] {
  if (bars.length === 0) return [];

  const result: OhlcvBar[] = [];
  let currentKey = '';
  let bucket: OhlcvBar[] = [];

  const flushBucket = (group: OhlcvBar[]) => {
    if (group.length === 0) return;
    if (group.length === 1) {
      const single = group[0]!;
      result.push({
        time: single.time,
        open: single.open,
        high: Math.max(single.high, single.open, single.close),
        low: Math.min(single.low, single.open, single.close),
        close: single.close,
        volume: Math.max(0, Math.round(single.volume || 0)),
      });
      return;
    }

    const first = group[0]!;
    const last = group[group.length - 1]!;
    let high = Math.max(first.open, last.close);
    let low = Math.min(first.open, last.close);
    let volume = 0;

    for (const b of group) {
      if (b.high > high) high = b.high;
      if (b.low < low) low = b.low;
      volume += b.volume > 0 ? b.volume : 0;
    }

    result.push({
      time: last.time,
      open: round2(first.open),
      high: round2(Math.max(high, first.open, last.close)),
      low: round2(Math.min(low, first.open, last.close)),
      close: round2(last.close),
      volume: Math.round(volume),
    });
  };

  for (const bar of bars) {
    const wk = getIsoMondayKey(bar.time);
    if (wk !== currentKey) {
      flushBucket(bucket);
      currentKey = wk;
      bucket = [bar];
    } else {
      bucket.push(bar);
    }
  }
  flushBucket(bucket);

  return result;
}

export const resampleBarsToWeekly = resampleToWeeklyBars;

/**
 * Computes the inclusive start date (`YYYY-MM-DD`) for a given `ChartTimeframe` anchored to `lastDateStr`.
 */
export function getTimeframeStartDate(lastDateStr: string, timeframe: ChartTimeframe): string {
  const parsed = parseUtcYmd(lastDateStr);
  if (!parsed) return lastDateStr;

  switch (timeframe) {
    case '1M':
      return subtractMonthsClamped(lastDateStr, 1);
    case '3M':
      return subtractMonthsClamped(lastDateStr, 3);
    case '6M':
      return subtractMonthsClamped(lastDateStr, 6);
    case 'YTD':
      return `${parsed.y}-01-01`;
    case '1Y':
      return subtractMonthsClamped(lastDateStr, 12);
    case '2Y':
      return subtractMonthsClamped(lastDateStr, 24);
    case '5Y':
      return subtractMonthsClamped(lastDateStr, 60);
    case '10Y':
      return subtractMonthsClamped(lastDateStr, 120);
  }
}

/**
 * Computes `lightweight-charts` logical index range `{ from, to }` for `timeframe`
 * while keeping all preceding warmup bars loaded on the series so MA200 & RSI(14) never clip on the left!
 */
export function getVisibleLogicalRangeForTimeframe(
  bars: OhlcvBar[],
  timeframe: ChartTimeframe,
): { from: number; to: number } | null {
  if (bars.length === 0) return null;
  const lastIdx = bars.length - 1;
  const lastBar = bars[lastIdx]!;
  const startDate = getTimeframeStartDate(lastBar.time, timeframe);

  let firstIdx = bars.findIndex((b) => b.time >= startDate);
  if (firstIdx < 0) {
    firstIdx = lastIdx;
  }
  // Ensure early-January YTD still displays a comfortable minimum 5-bar viewport
  if (lastIdx - firstIdx < 4) {
    firstIdx = Math.max(0, lastIdx - 4);
  }

  return {
    from: Math.max(0, firstIdx - 0.5),
    to: lastIdx + 1.5,
  };
}

export function sliceBarsByTimeframe(
  bars: OhlcvBar[],
  timeframe: ChartTimeframe,
  asOfDate?: string | null,
): {
  allBars: OhlcvBar[];
  visibleBars: OhlcvBar[];
  startDate: string;
  startIndex: number;
  logicalRange: { from: number; to: number } | null;
} {
  const allBars = filterBarsAsOf(bars, asOfDate);
  if (allBars.length === 0) {
    return {
      allBars: [],
      visibleBars: [],
      startDate: asOfDate ?? '',
      startIndex: 0,
      logicalRange: null,
    };
  }
  const lastDate = allBars[allBars.length - 1]!.time;
  const startDate = getTimeframeStartDate(lastDate, timeframe);
  const rawIdx = allBars.findIndex((b) => b.time >= startDate);
  const startIndex = rawIdx >= 0 ? rawIdx : 0;
  return {
    allBars,
    visibleBars: allBars.slice(startIndex),
    startDate,
    startIndex,
    logicalRange: getVisibleLogicalRangeForTimeframe(allBars, timeframe),
  };
}

/**
 * Computes Simple Moving Average (`MA20`, `MA50`, `MA200`) in O(N).
 */
export function computeSma(
  bars: OhlcvBar[],
  period: number,
): Array<{ time: string; value: number }> {
  const p = Math.floor(period);
  if (p <= 0 || bars.length < p) return [];

  const out: Array<{ time: string; value: number }> = [];
  let windowSum = 0;

  for (let i = 0; i < bars.length; i += 1) {
    windowSum += bars[i]!.close;
    if (i >= p) {
      windowSum -= bars[i - p]!.close;
    }
    if (i >= p - 1) {
      // Periodically refresh windowSum every 256 steps to eliminate IEEE-754 drift
      if ((i - (p - 1)) % 256 === 255) {
        let exact = 0;
        for (let k = i - p + 1; k <= i; k += 1) {
          exact += bars[k]!.close;
        }
        windowSum = exact;
      }
      out.push({
        time: bars[i]!.time,
        value: round2(windowSum / p),
      });
    }
  }

  return out;
}

export const computeSmaSeries = computeSma;

/**
 * Computes Wilder's Relative Strength Index (`RSI`, default `period = 14`, smoothing `alpha = 1 / period`).
 */
export function computeWilderRsi(
  bars: OhlcvBar[],
  period = 14,
): Array<{ time: string; value: number }> {
  const p = Math.floor(period);
  if (p <= 0 || bars.length <= p) return [];

  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= p; i += 1) {
    const diff = bars[i]!.close - bars[i - 1]!.close;
    if (diff > 0) gainSum += diff;
    else if (diff < 0) lossSum -= diff;
  }

  let avgGain = gainSum / p;
  let avgLoss = lossSum / p;

  const toRsi = (g: number, l: number): number => {
    if (l === 0) return g === 0 ? 50 : 100;
    return round2(100 - 100 / (1 + g / l));
  };

  const out: Array<{ time: string; value: number }> = [
    { time: bars[p]!.time, value: toRsi(avgGain, avgLoss) },
  ];

  for (let i = p + 1; i < bars.length; i += 1) {
    const diff = bars[i]!.close - bars[i - 1]!.close;
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (p - 1) + gain) / p;
    avgLoss = (avgLoss * (p - 1) + loss) / p;
    out.push({
      time: bars[i]!.time,
      value: toRsi(avgGain, avgLoss),
    });
  }

  return out;
}

export const computeWilderRsiSeries = computeWilderRsi;

/**
 * Computes trailing 52-week high & low prices from `bars` for horizontal reference lines.
 */
export function compute52WeekExtrema(
  bars: OhlcvBar[],
): { high52w: number; low52w: number; highDate: string; lowDate: string } | null {
  if (bars.length === 0) return null;
  const lastTime = bars[bars.length - 1]!.time;
  const cutoff = getTimeframeStartDate(lastTime, '1Y');

  let high52w = -Infinity;
  let low52w = Infinity;
  let highDate = lastTime;
  let lowDate = lastTime;

  for (let i = bars.length - 1; i >= 0; i -= 1) {
    const b = bars[i]!;
    if (b.time < cutoff && high52w > -Infinity) break;
    if (b.high > high52w) {
      high52w = b.high;
      highDate = b.time;
    }
    if (b.low < low52w) {
      low52w = b.low;
      lowDate = b.time;
    }
  }

  if (!Number.isFinite(high52w) || !Number.isFinite(low52w)) return null;
  return {
    high52w: round2(high52w),
    low52w: round2(low52w),
    highDate,
    lowDate,
  };
}

/**
 * Scales `benchBars` (`SPY` / `QQQ`) to match `mainBars` close at `anchorDate` (defaulting to the
 * first overlapping bar) so the benchmark curve overlays directly on the main price scale,
 * while computing exact relative excess percentage (`mainRet% - benchRet%`) for crosshair readouts.
 */
export function computeRelativeOverlay(
  mainBars: OhlcvBar[],
  benchBars: OhlcvBar[],
  anchorDate?: string,
): {
  scaledPriceSeries: Array<{ time: string; value: number }>;
  excessPctByTime: Map<string, number>;
} {
  const excessPctByTime = new Map<string, number>();
  if (mainBars.length === 0 || benchBars.length === 0) {
    return { scaledPriceSeries: [], excessPctByTime };
  }

  // Align each mainBar to exact or latest prior benchmark close via O(N + M) two-pointer scan
  const paired: Array<{ time: string; mainClose: number; benchClose: number }> = [];
  let j = 0;
  for (const mb of mainBars) {
    while (j + 1 < benchBars.length && benchBars[j + 1]!.time <= mb.time) {
      j += 1;
    }
    const bb = benchBars[j];
    if (bb && bb.time <= mb.time && bb.close > 0 && mb.close > 0) {
      paired.push({
        time: mb.time,
        mainClose: mb.close,
        benchClose: bb.close,
      });
    }
  }

  if (paired.length === 0) {
    return { scaledPriceSeries: [], excessPctByTime };
  }

  let anchor = paired[0]!;
  if (anchorDate) {
    const found = paired.find((p) => p.time >= anchorDate);
    anchor = found ?? paired[paired.length - 1]!;
  }

  const scaleFactor = anchor.mainClose / anchor.benchClose;
  const scaledPriceSeries: Array<{ time: string; value: number }> = [];

  for (const p of paired) {
    const scaledVal = round2(p.benchClose * scaleFactor);
    const mainRetPct = (p.mainClose / anchor.mainClose - 1) * 100;
    const benchRetPct = (p.benchClose / anchor.benchClose - 1) * 100;
    const excessPct = round2(mainRetPct - benchRetPct);

    scaledPriceSeries.push({ time: p.time, value: scaledVal });
    excessPctByTime.set(p.time, excessPct);
  }

  return { scaledPriceSeries, excessPctByTime };
}

/**
 * Translates an `EtfSnapshot`'s quantitative metrics into 4 plain-Chinese beginner signal cards:
 * `trend` (趋势与年线), `position` (52周水位与定投区), `flow` (量价资金异动), `rotation` (板块轮动象限).
 */
export function translateEtfSignals(etf: EtfSnapshot): PlainSignalCard[] {
  const { valuation, volume_flow: vf, rrg, flags } = etf;

  // 1. Trend & 200MA
  let trendCard: PlainSignalCard;
  const ma200Metric =
    valuation.ma200_dev !== null ? `200MA ${formatPct(valuation.ma200_dev)}` : '200MA 暂缺';
  if (valuation.trend_state === 'insufficient' || valuation.ma200_dev === null) {
    trendCard = {
      key: 'trend',
      title: '趋势与年线',
      badge: '未满年线周期',
      metric: ma200Metric,
      summary: '上市有效交易日不足 200 天，长线牛熊分界线尚未生成，建议结合 20/50 日均线观察。',
      tone: 'neutral',
    };
  } else if (valuation.trend_state === 'bull') {
    const overheated = valuation.ma200_dev >= 18;
    trendCard = {
      key: 'trend',
      title: '趋势与年线',
      badge: overheated ? '多头偏离偏高' : '站稳年线 · 多头',
      metric: ma200Metric,
      summary: overheated
        ? '股价稳居 200 日年线上方但正乖离较大，长线趋势强劲，短线追涨需防回踩消化。'
        : '股价运行在 200 日牛熊分界线上方，中长期上升趋势健康，顺势持有为主。',
      tone: overheated ? 'amber' : 'up',
    };
  } else if (valuation.trend_state === 'bear') {
    trendCard = {
      key: 'trend',
      title: '趋势与年线',
      badge: '跌破年线 · 承压',
      metric: ma200Metric,
      summary: '股价位于 200 日年线下方，中期趋势偏空；适合长线分批定投，不宜重仓短炒。',
      tone: 'down',
    };
  } else {
    trendCard = {
      key: 'trend',
      title: '趋势与年线',
      badge: '年线附近拉锯',
      metric: ma200Metric,
      summary: '股价围绕 200 日年线上下窄幅震荡，多空方向尚未决出，等待放量突破确认。',
      tone: 'neutral',
    };
  }

  // 2. 52-Week Position & DCA Zone
  let positionCard: PlainSignalCard;
  const posPct = valuation.pos_52w !== null ? Math.round(valuation.pos_52w * 100) : null;
  const ddText = valuation.dd_52w !== null ? `回撤 ${formatPct(valuation.dd_52w, false)}` : '回撤 —';
  const posMetric = posPct !== null ? `水位 ${posPct}% · ${ddText}` : ddText;
  const isCash = flags.includes('ultra_low_vol_cash');
  const isGoldenPit =
    !isCash &&
    valuation.dd_52w !== null &&
    valuation.dd_52w <= -10 &&
    (valuation.rsi_14 === null || valuation.rsi_14 <= 42);

  if (isCash) {
    positionCard = {
      key: 'position',
      title: '52周水位与定投区',
      badge: '美元现金停泊锚',
      metric: posMetric,
      summary: '超短债现金管理工具，净值每月随除息呈微幅锯齿波动，适合闲置资金稳健吃息。',
      tone: 'accent',
    };
  } else if (isGoldenPit) {
    positionCard = {
      key: 'position',
      title: '52周水位与定投区',
      badge: '定投黄金坑区',
      metric: posMetric,
      summary: '较 52 周高点回撤超 10% 且抛压动能趋缓，赔率性价比突出，适合长线定投分批攒筹码。',
      tone: 'accent',
    };
  } else if ((posPct !== null && posPct <= 30) || (valuation.dd_52w !== null && valuation.dd_52w <= -12)) {
    positionCard = {
      key: 'position',
      title: '52周水位与定投区',
      badge: '年度低位区间',
      metric: posMetric,
      summary: '处于近一年价格区间下沿，位置风险已大幅释放，可纳入左侧定投观察池。',
      tone: 'accent',
    };
  } else if (posPct !== null && posPct >= 85 && valuation.rsi_14 !== null && valuation.rsi_14 >= 70) {
    positionCard = {
      key: 'position',
      title: '52周水位与定投区',
      badge: '高位超买预警',
      metric: posMetric,
      summary: '逼近一年最高点且 RSI≥70 进入超买区，短线情绪偏热，新增定投宜放缓追高节奏。',
      tone: 'amber',
    };
  } else if (posPct !== null && posPct >= 80) {
    positionCard = {
      key: 'position',
      title: '52周水位与定投区',
      badge: '年度高位强势',
      metric: posMetric,
      summary: '运行在近 52 周价格区间上沿，上方套牢盘极轻，持有者可设好移动止盈让利润奔跑。',
      tone: 'up',
    };
  } else {
    positionCard = {
      key: 'position',
      title: '52周水位与定投区',
      badge: '年度中枢位置',
      metric: posMetric,
      summary: '处于近一年高低点中段区间，位置与情绪相对均衡，按常规标准定投节奏执行即可。',
      tone: 'neutral',
    };
  }

  // 3. Volume & Flow Action
  let flowCard: PlainSignalCard;
  const rvolText = vf.rvol !== null ? `量比 ${formatRvol(vf.rvol)}` : '量比 —';
  const rsiText = valuation.rsi_14 !== null ? `RSI ${valuation.rsi_14.toFixed(0)}` : 'RSI —';
  const flowMetric = `${rvolText} · ${rsiText}`;

  if (vf.volume_action === 'breakout_buy') {
    flowCard = {
      key: 'flow',
      title: '量价资金异动',
      badge: '放量强攻买入',
      metric: flowMetric,
      summary: '成交量较平日显著放大且收于日内高位，场外真金白银主动抢筹，短线动能积极。',
      tone: 'up',
    };
  } else if (vf.volume_action === 'dip_absorb') {
    flowCard = {
      key: 'flow',
      title: '量价资金异动',
      badge: '探底资金承接',
      metric: flowMetric,
      summary: '盘中回调时涌现买盘托底拉升，下方承接力较强，短线恐慌抛压正被资金吸纳。',
      tone: 'accent',
    };
  } else if (vf.volume_action === 'fade_high') {
    flowCard = {
      key: 'flow',
      title: '量价资金异动',
      badge: '放量冲高回落',
      metric: flowMetric,
      summary: '盘中拉高遭遇上方获利盘抛售压制，留有上影压力，短线多空分歧加大勿盲目追高。',
      tone: 'amber',
    };
  } else if (vf.volume_action === 'heavy_sell') {
    flowCard = {
      key: 'flow',
      title: '量价资金异动',
      badge: '放量下杀出逃',
      metric: flowMetric,
      summary: '伴随异常放量收在日内低点附近，短线资金集中减仓宣泄，右侧抄底需等缩量企稳。',
      tone: 'down',
    };
  } else if (valuation.rsi_14 !== null && valuation.rsi_14 <= 30) {
    flowCard = {
      key: 'flow',
      title: '量价资金异动',
      badge: '缩量超卖钝化',
      metric: flowMetric,
      summary: 'RSI 跌入 30 以下超卖区间且换手趋于平静，急跌动能衰竭，随时可能酝酿技术反弹。',
      tone: 'accent',
    };
  } else {
    flowCard = {
      key: 'flow',
      title: '量价资金异动',
      badge: '量价常态运行',
      metric: flowMetric,
      summary: '今日换手率与日内波幅均处于历史常态区间，无明显异常机构抢筹或砸盘信号。',
      tone: 'neutral',
    };
  }

  // 4. RRG Sector Rotation Quadrant
  let rotationCard: PlainSignalCard;
  if (!rrg || !rrg.rrg_eligible || !rrg.quadrant) {
    const isBenchmark = etf.ticker === 'SPY' || flags.includes('benchmark');
    rotationCard = isBenchmark
      ? {
          key: 'rotation',
          title: '板块轮动象限',
          badge: '全市场基准原点',
          metric: 'RS 100.0 · Mom 100.0',
          summary: '标普 500 是全市场所有行业板块相对强弱比价的基准锚（坐标原点 100）。',
          tone: 'accent',
        }
      : {
          key: 'rotation',
          title: '板块轮动象限',
          badge: '独立定价标的',
          metric: '不参与行业 RRG',
          summary: '该标的受利率久期或独立资产属性驱动，不纳入美股行业轮动四象限横向比价。',
          tone: 'neutral',
        };
  } else {
    const q = rrg.quadrant;
    const pq = rrg.prev_quadrant;
    const transitioned = Boolean(pq && pq !== q);
    const lastPt = rrg.tail[rrg.tail.length - 1];
    const rrgMetric = lastPt
      ? `RS ${lastPt.rs.toFixed(1)} · 动能 ${lastPt.mom.toFixed(1)}`
      : '周度 RRG';
    const jumpPrefix =
      transitioned && pq
        ? `本周由「${RRG_QUADRANT_META[pq].label}」切换至「${RRG_QUADRANT_META[q].label}」：`
        : '';

    if (q === 'leading') {
      rotationCard = {
        key: 'rotation',
        title: '板块轮动象限',
        badge: '领涨强势 · 顺势持有',
        metric: rrgMetric,
        summary: `${jumpPrefix}持续跑赢标普大盘且上行动能充沛，属于当前资金主攻领头羊板块。`,
        tone: 'up',
      };
    } else if (q === 'improving') {
      rotationCard = {
        key: 'rotation',
        title: '板块轮动象限',
        badge: '底部回暖 · 左侧关注',
        metric: rrgMetric,
        summary: `${jumpPrefix}虽前期涨幅落后大盘，但相对动能正拐头回升，往往是轮动启动前兆。`,
        tone: 'accent',
      };
    } else if (q === 'weakening') {
      rotationCard = {
        key: 'rotation',
        title: '板块轮动象限',
        badge: '高位转弱 · 注意止盈',
        metric: rrgMetric,
        summary: `${jumpPrefix}累计表现仍强于大盘，但上涨冲力开始放缓，需留意资金高低切换回吐。`,
        tone: 'amber',
      };
    } else {
      rotationCard = {
        key: 'rotation',
        title: '板块轮动象限',
        badge: '弱势挨打 · 暂避锋芒',
        metric: rrgMetric,
        summary: `${jumpPrefix}跑输标普大盘且相对动能向下，市场资金关注度偏低，右侧宜多看少动。`,
        tone: 'down',
      };
    }
  }

  return [trendCard, positionCard, flowCard, rotationCard];
}

/**
 * Produces a high-signal micro tag for dense watchlist rows (returning `null` when normal).
 */
export function getWatchlistMicroTag(etf: EtfSnapshot): WatchlistMicroTag | null {
  const { volume_flow: vf, valuation, rrg, flags } = etf;
  if (flags.includes('ultra_low_vol_cash')) {
    return null;
  }

  if (vf.anomaly_level === 'strong_anomaly') {
    return {
      label: '强异动',
      tone: vf.volume_action === 'heavy_sell' ? 'down' : vf.volume_action === 'breakout_buy' ? 'up' : 'amber',
    };
  }
  if (vf.volume_action === 'breakout_buy' && (vf.rvol ?? 0) >= 1.5) {
    return { label: '放量突破', tone: 'up' };
  }
  if (vf.volume_action === 'heavy_sell' && (vf.rvol ?? 0) >= 1.5) {
    return { label: '放量杀跌', tone: 'down' };
  }
  if ((valuation.dd_52w ?? 0) <= -10 && (valuation.rsi_14 ?? 50) <= 42) {
    return { label: '黄金坑', tone: 'accent' };
  }
  if (valuation.rsi_14 !== null && valuation.rsi_14 <= 30) {
    return { label: '超卖', tone: 'accent' };
  }
  if (valuation.rsi_14 !== null && valuation.rsi_14 >= 72) {
    return { label: '超买', tone: 'amber' };
  }
  if (rrg?.quadrant === 'leading' && rrg.prev_quadrant && rrg.prev_quadrant !== 'leading') {
    return { label: '新领涨', tone: 'up' };
  }
  if (rrg?.quadrant === 'improving' && rrg.prev_quadrant === 'lagging') {
    return { label: '回暖', tone: 'accent' };
  }

  return null;
}
