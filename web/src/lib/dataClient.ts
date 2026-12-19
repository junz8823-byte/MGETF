import type { DailySnapshot, HistoryGroup, HistoryGroupId, Manifest } from '../types/dashboard';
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

export function clearClientCaches(): void {
  snapshotCache.clear();
  historyCache.clear();
}
