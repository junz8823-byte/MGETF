import type {
  DailySnapshot,
  HistoryGroup,
  HistoryGroupId,
  Manifest,
  OhlcvBar,
  RawTickerPoint,
  TickerHistoryPayload,
} from '../types/dashboard';
import { SUPPORTED_SCHEMA_MAJOR } from './metadata';

export class SchemaMismatchError extends Error {
  public readonly serverVersion: string;
  public readonly supportedMajor: number;

  constructor(serverVersion: string, supportedMajor: number) {
    super(`数据契约版本不兼容：服务端 v${serverVersion}，当前前端支持 v${supportedMajor}.x`);
    this.name = 'SchemaMismatchError';
    this.serverVersion = serverVersion;
    this.supportedMajor = supportedMajor;
  }
}

export class DataFetchError extends Error {
  public readonly status?: number;
  public readonly url: string;

  constructor(message: string, url: string, status?: number) {
    super(message);
    this.name = 'DataFetchError';
    this.url = url;
    this.status = status;
  }
}

function getDataBaseUrl(): string {
  const base = import.meta.env.BASE_URL || './';
  const normalized = base.endsWith('/') ? base : `${base}/`;
  return `${normalized}data/`;
}

function parseMajorVersion(semver: string): number {
  const major = Number.parseInt(semver.split('.')[0] ?? '', 10);
  return Number.isFinite(major) ? major : -1;
}

const snapshotCache = new Map<string, DailySnapshot>();
const snapshotInflight = new Map<string, Promise<DailySnapshot>>();

const historyCache = new Map<string, HistoryGroup>();
const historyInflight = new Map<string, Promise<HistoryGroup>>();

const tickerBarsCache = new Map<string, OhlcvBar[]>();
const tickerBarsInflight = new Map<string, Promise<OhlcvBar[]>>();

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

const BENCHMARK_GROUP_FALLBACK: Partial<Record<string, HistoryGroupId>> = {
  SPY: 'us_broad',
  QQQ: 'us_broad',
  IWM: 'us_broad',
  DIA: 'us_broad',
  VOO: 'watchlist_extra',
  QQQM: 'watchlist_extra',
};

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch (err) {
    const detail = err instanceof Error ? err.message : '网络请求异常';
    throw new DataFetchError(`无法加载静态数据（${detail}）`, url);
  }

  if (!res.ok) {
    throw new DataFetchError(`数据加载失败（HTTP ${res.status}）`, url, res.status);
  }

  try {
    return (await res.json()) as T;
  } catch {
    throw new DataFetchError('数据 JSON 解析失败，可能尚未完成同步', url, res.status);
  }
}

export async function fetchManifest(): Promise<Manifest> {
  const url = `${getDataBaseUrl()}manifest.json?v=${Date.now()}`;
  const manifest = await fetchJson<Manifest>(url, { cache: 'no-store' });

  if (!manifest || typeof manifest.schema_version !== 'string') {
    throw new DataFetchError('manifest.json 缺少有效的 schema_version 字段', url);
  }

  const major = parseMajorVersion(manifest.schema_version);
  if (major !== SUPPORTED_SCHEMA_MAJOR) {
    throw new SchemaMismatchError(manifest.schema_version, SUPPORTED_SCHEMA_MAJOR);
  }

  return manifest;
}

export async function fetchSnapshot(
  manifest: Manifest,
  date?: string | null,
): Promise<DailySnapshot> {
  const isLatest = !date || date === manifest.latest_date;
  const cacheKey = `${manifest.build_hash}:${isLatest ? 'latest' : date}`;

  const cached = snapshotCache.get(cacheKey);
  if (cached) return cached;

  const existing = snapshotInflight.get(cacheKey);
  if (existing) return existing;

  const path = isLatest ? 'latest.json' : `archive/${date}.json`;
  const url = `${getDataBaseUrl()}${path}?v=${encodeURIComponent(manifest.build_hash)}`;

  const req = fetchJson<DailySnapshot>(url)
    .then((data) => {
      if (data?.meta?.schema_version) {
        const major = parseMajorVersion(data.meta.schema_version);
        if (major !== SUPPORTED_SCHEMA_MAJOR) {
          throw new SchemaMismatchError(data.meta.schema_version, SUPPORTED_SCHEMA_MAJOR);
        }
      }
      snapshotCache.set(cacheKey, data);
      return data;
    })
    .finally(() => {
      snapshotInflight.delete(cacheKey);
    });

  snapshotInflight.set(cacheKey, req);
  return req;
}

export async function fetchHistoryGroup(
  manifest: Manifest,
  group: HistoryGroupId,
): Promise<HistoryGroup> {
  const cacheKey = `${manifest.build_hash}:${group}`;

  const cached = historyCache.get(cacheKey);
  if (cached) return cached;

  const existing = historyInflight.get(cacheKey);
  if (existing) return existing;

  const url = `${getDataBaseUrl()}history/${group}.json?v=${encodeURIComponent(manifest.build_hash)}`;

  const req = fetchJson<HistoryGroup>(url)
    .then((data) => {
      historyCache.set(cacheKey, data);
      return data;
    })
    .finally(() => {
      historyInflight.delete(cacheKey);
    });

  historyInflight.set(cacheKey, req);
  return req;
}

/**
 * Normalizes both v2.1 6-tuple `[date, open, high, low, close, volume]` and
 * legacy v2.0 2-tuple `[date, close]` points into sorted, deduplicated `OhlcvBar[]`.
 */
export function parseRawPointsToBars(points: RawTickerPoint[]): OhlcvBar[] {
  if (!Array.isArray(points) || points.length === 0) return [];

  const byDate = new Map<string, OhlcvBar>();
  for (const pt of points) {
    if (!Array.isArray(pt) || pt.length < 2) continue;
    const rawTime = pt[0];
    if (typeof rawTime !== 'string' || !DATE_KEY_RE.test(rawTime)) continue;

    if (pt.length >= 5) {
      const o = Number(pt[1]);
      const h = Number(pt[2]);
      const l = Number(pt[3]);
      const c = Number(pt[4]);
      const rawVol = pt.length >= 6 && pt[5] !== null && pt[5] !== undefined ? Number(pt[5]) : 0;
      if (
        !Number.isFinite(o) ||
        !Number.isFinite(h) ||
        !Number.isFinite(l) ||
        !Number.isFinite(c) ||
        o <= 0 ||
        h <= 0 ||
        l <= 0 ||
        c <= 0
      ) {
        continue;
      }
      const high = Math.max(h, o, c);
      const low = Math.min(l, o, c);
      const volume = Number.isFinite(rawVol) && rawVol >= 0 ? Math.round(rawVol) : 0;
      byDate.set(rawTime, {
        time: rawTime,
        open: o,
        high,
        low,
        close: c,
        volume,
      });
    } else {
      const c = Number(pt[1]);
      if (!Number.isFinite(c) || c <= 0) continue;
      byDate.set(rawTime, {
        time: rawTime,
        open: c,
        high: c,
        low: c,
        close: c,
        volume: 0,
      });
    }
  }

  return Array.from(byDate.values()).sort((a, b) => a.time.localeCompare(b.time));
}

/**
 * Fallback converter constructing `OhlcvBar[]` from a 252-day `HistoryGroup` bundle.
 */
export function extractBarsFromHistoryGroup(
  groupData: HistoryGroup,
  ticker: string,
): OhlcvBar[] {
  const series = groupData?.series?.[ticker];
  const dates = groupData?.dates;
  if (!series || !Array.isArray(dates) || !Array.isArray(series.close)) {
    return [];
  }

  const byDate = new Map<string, OhlcvBar>();
  const closes = series.close;
  const vols = Array.isArray(series.volume) ? series.volume : [];
  const len = Math.min(dates.length, closes.length);

  for (let i = 0; i < len; i += 1) {
    const d = dates[i];
    const c = closes[i];
    if (typeof d !== 'string' || !DATE_KEY_RE.test(d)) continue;
    if (typeof c !== 'number' || !Number.isFinite(c) || c <= 0) continue;
    const rawV = vols[i];
    const volume = typeof rawV === 'number' && Number.isFinite(rawV) && rawV >= 0 ? Math.round(rawV) : 0;
    byDate.set(d, {
      time: d,
      open: c,
      high: c,
      low: c,
      close: c,
      volume,
    });
  }

  return Array.from(byDate.values()).sort((a, b) => a.time.localeCompare(b.time));
}

/**
 * Loads hybrid 10Y OHLCV bars from `history/tickers/${ticker}.json` (supporting both 6-tuple
 * and legacy 2-tuple formats), seamlessly degrading to `fetchHistoryGroup` on 404 or error.
 */
export async function fetchTickerBars(
  manifest: Manifest,
  ticker: string,
  fallbackGroup?: HistoryGroupId,
): Promise<OhlcvBar[]> {
  const cleanTicker = ticker.trim().toUpperCase();
  if (!cleanTicker || cleanTicker.startsWith('^')) {
    return [];
  }

  const cacheKey = `${manifest.build_hash}:${cleanTicker}`;
  const cached = tickerBarsCache.get(cacheKey);
  if (cached) return cached;

  const existing = tickerBarsInflight.get(cacheKey);
  if (existing) return existing;

  const effectiveFallback = fallbackGroup ?? BENCHMARK_GROUP_FALLBACK[cleanTicker];
  const url = `${getDataBaseUrl()}history/tickers/${encodeURIComponent(cleanTicker)}.json?v=${encodeURIComponent(manifest.build_hash)}`;

  const req = (async (): Promise<OhlcvBar[]> => {
    try {
      const payload = await fetchJson<TickerHistoryPayload>(url);
      const bars = parseRawPointsToBars(payload?.points ?? []);
      if (bars.length > 0) {
        tickerBarsCache.set(cacheKey, bars);
        return bars;
      }
    } catch (err) {
      if (!effectiveFallback) {
        throw err;
      }
    }

    if (effectiveFallback) {
      const groupData = await fetchHistoryGroup(manifest, effectiveFallback);
      const fallbackBars = extractBarsFromHistoryGroup(groupData, cleanTicker);
      tickerBarsCache.set(cacheKey, fallbackBars);
      return fallbackBars;
    }

    return [];
  })().finally(() => {
    tickerBarsInflight.delete(cacheKey);
  });

  tickerBarsInflight.set(cacheKey, req);
  return req;
}

export function clearClientCaches(): void {
  snapshotCache.clear();
  historyCache.clear();
  tickerBarsCache.clear();
}
