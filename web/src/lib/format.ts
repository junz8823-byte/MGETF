import type { EtfSnapshot, NewsItem, ReturnHorizon } from '../types/dashboard';
import { ANOMALY_LEVEL_META } from './metadata';

export function formatPrice(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return val.toFixed(2);
}

export function formatPct(val: number | null | undefined, showSign = true): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const sign = showSign && val > 0 ? '+' : '';
  return `${sign}${val.toFixed(2)}%`;
}

export function formatSigned(val: number | null | undefined, digits = 2, suffix = ''): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(digits)}${suffix}`;
}

export function formatBp(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(1)}bp`;
}

export function formatRvol(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return `${val.toFixed(2)}x`;
}

export function formatVolume(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val) || val < 0) return '—';
  if (val >= 1e9) return `${(val / 1e9).toFixed(2)}B`;
  if (val >= 1e6) return `${(val / 1e6).toFixed(2)}M`;
  if (val >= 1e3) return `${(val / 1e3).toFixed(1)}K`;
  return `${Math.round(val)}`;
}

export function formatDollarVol(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  if (val >= 1e9) return `$${(val / 1e9).toFixed(2)}B`;
  if (val >= 1e6) return `$${(val / 1e6).toFixed(1)}M`;
  if (val >= 1e3) return `$${(val / 1e3).toFixed(0)}K`;
  return `$${val.toFixed(0)}`;
}

export function formatUsdMillions(val: number | null | undefined, showSign = true): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const sign = showSign && val > 0 ? '+' : val < 0 ? '-' : '';
  const abs = Math.abs(val);
  if (abs >= 1000) {
    return `${sign}$${(abs / 1000).toFixed(2)}B`;
  }
  return `${sign}$${abs.toFixed(1)}M`;
}

export function formatShortTime(isoStr: string): string {
  const dt = new Date(isoStr);
  if (Number.isNaN(dt.getTime())) return isoStr;
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  const hh = String(dt.getHours()).padStart(2, '0');
  const mi = String(dt.getMinutes()).padStart(2, '0');
  return `${mm}-${dd} ${hh}:${mi}`;
}

/**
 * Counts US weekdays strictly after `fromDate` up to `toDate` (YYYY-MM-DD).
 * Returns 0 if `toDate <= fromDate`.
 */
export function countWeekdaysBetween(fromDate: string, toDate: string): number {
  const start = new Date(`${fromDate}T12:00:00Z`);
  const end = new Date(`${toDate}T12:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
    return 0;
  }
  let count = 0;
  const cur = new Date(start.getTime());
  cur.setUTCDate(cur.getUTCDate() + 1);
  while (cur <= end && count <= 30) {
    const day = cur.getUTCDay();
    if (day !== 0 && day !== 6) {
      count += 1;
    }
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return count;
}

export function getTodayUtcDateStr(): string {
  const now = new Date();
  // Use US Eastern date approximation (UTC-5) to avoid prematurely flagging late-evening BJT as a new US trade day
  const et = new Date(now.getTime() - 5 * 60 * 60 * 1000);
  const y = et.getUTCFullYear();
  const m = String(et.getUTCMonth() + 1).padStart(2, '0');
  const d = String(et.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getDirectionColorVar(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val) || val === 0) {
    return 'var(--text-secondary)';
  }
  return val > 0 ? 'var(--up)' : 'var(--down)';
}

const HORIZON_SCALE_MAP: Record<ReturnHorizon, number> = {
  '1d': 3.5,
  '5d': 6.0,
  '1m': 10.0,
  '3m': 16.0,
  ytd: 28.0,
  '1y': 32.0,
};

/**
 * Returns subtle calibrated background tint for HTML/CSS Grid heatmap cells,
 * keeping text contrast crisp across both dark and light modes.
 */
export function getHeatCellBg(val: number | null | undefined, horizon: ReturnHorizon): string {
  if (val === null || val === undefined || !Number.isFinite(val) || Math.abs(val) < 0.05) {
    return 'transparent';
  }
  const ratio = Math.min(1, Math.abs(val) / HORIZON_SCALE_MAP[horizon]);
  const alpha = (0.06 + ratio * 0.22).toFixed(3);
  return val > 0 ? `rgba(var(--up-rgb), ${alpha})` : `rgba(var(--down-rgb), ${alpha})`;
}

/**
 * Computes authentic TradingView Pro solid fill hex/rgb color for ECharts Treemap tiles
 * supporting both dark/light themes and US/CN directional color conventions.
 */
export function getTreemapCellColor(
  val: number | null | undefined,
  horizon: ReturnHorizon,
  isDark = true,
  convention: 'us' | 'cn' = 'us',
): string {
  const neutralRgb = isDark ? [42, 46, 57] : [224, 227, 235];
  if (val === null || val === undefined || !Number.isFinite(val) || Math.abs(val) < 0.04) {
    return `rgb(${neutralRgb[0]}, ${neutralRgb[1]}, ${neutralRgb[2]})`;
  }

  const isPositive = val > 0;
  const useGreen = convention === 'us' ? isPositive : !isPositive;
  // TV Emerald #089981 vs TV Crimson #F23645
  const targetRgb = useGreen ? [8, 153, 129] : [242, 54, 69];
  const ratio = Math.min(1, Math.pow(Math.abs(val) / HORIZON_SCALE_MAP[horizon], 0.8));
  const weight = 0.24 + ratio * 0.76;

  const r = Math.round(neutralRgb[0] + (targetRgb[0] - neutralRgb[0]) * weight);
  const g = Math.round(neutralRgb[1] + (targetRgb[1] - neutralRgb[1]) * weight);
  const b = Math.round(neutralRgb[2] + (targetRgb[2] - neutralRgb[2]) * weight);
  return `rgb(${r}, ${g}, ${b})`;
}

/**
 * Selects top anomalies strictly following spec:
 * Priority: strong_anomaly > extreme_move > heavy_turnover, then anomaly_score desc.
 * Optional per-category cap (Overview uses max 2 per category, Top 6).
 */
export function selectTopAnomalies(
  etfs: EtfSnapshot[],
  limit: number,
  maxPerCategory?: number,
): EtfSnapshot[] {
  const candidates = etfs
    .filter((e) => e.volume_flow.anomaly_level !== 'none')
    .sort((a, b) => {
      const pa = ANOMALY_LEVEL_META[a.volume_flow.anomaly_level].priority;
      const pb = ANOMALY_LEVEL_META[b.volume_flow.anomaly_level].priority;
      if (pb !== pa) return pb - pa;
      return (b.volume_flow.anomaly_score ?? 0) - (a.volume_flow.anomaly_score ?? 0);
    });

  if (!maxPerCategory) {
    return candidates.slice(0, limit);
  }

  const counts = new Map<string, number>();
  const result: EtfSnapshot[] = [];
  for (const item of candidates) {
    const c = counts.get(item.category) ?? 0;
    if (c >= maxPerCategory) continue;
    counts.set(item.category, c + 1);
    result.push(item);
    if (result.length >= limit) break;
  }
  return result;
}

const CONFIDENCE_RANK: Record<NewsItem['confidence'], number> = {
  high: 3,
  medium: 2,
  none: 1,
};

/**
 * Sorts and caps attributed news per spec:
 * confidence -> max anomaly_score among tickers -> published_at desc,
 * max 2 items per primary ticker (tickers[0]).
 */
export function selectTopNews(
  news: NewsItem[],
  etfMap: Map<string, EtfSnapshot>,
  limit = 5,
  maxPerPrimaryTicker = 2,
): NewsItem[] {
  const scoreForItem = (item: NewsItem): number => {
    let best = 0;
    for (const t of item.tickers) {
      const e = etfMap.get(t);
      if (e && (e.volume_flow.anomaly_score ?? 0) > best) {
        best = e.volume_flow.anomaly_score ?? 0;
      }
    }
    return best;
  };

  const sorted = [...news].sort((a, b) => {
    const ca = CONFIDENCE_RANK[a.confidence];
    const cb = CONFIDENCE_RANK[b.confidence];
    if (cb !== ca) return cb - ca;
    const sa = scoreForItem(a);
    const sb = scoreForItem(b);
    if (sb !== sa) return sb - sa;
    return new Date(b.published_at).getTime() - new Date(a.published_at).getTime();
  });

  const primaryCounts = new Map<string, number>();
  const picked: NewsItem[] = [];
  for (const item of sorted) {
    const primary = item.tickers[0] ?? '__macro__';
    const cnt = primaryCounts.get(primary) ?? 0;
    if (cnt >= maxPerPrimaryTicker) continue;
    primaryCounts.set(primary, cnt + 1);
    picked.push(item);
    if (picked.length >= limit) break;
  }
  return picked;
}
