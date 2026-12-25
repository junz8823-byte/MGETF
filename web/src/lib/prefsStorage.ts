import type {
  ChartEngineMode,
  ChartPrefs,
  ChartStyleMode,
  ChartTimeframe,
  CompareSymbol,
} from '../types/dashboard';
import { DEFAULT_WATCHLIST, MAX_WATCHLIST_SIZE } from './metadata';

export const PREFS_STORAGE_KEY = 'mgetf_prefs_v1';

export type ThemeMode = 'dark' | 'light';
export type ColorConvention = 'us' | 'cn';

export const DEFAULT_CHART_PREFS: ChartPrefs = {
  timeframe: '1Y',
  styleMode: 'candles',
  engineMode: 'offline',
  showMa20: true,
  showMa50: true,
  showMa200: true,
  show52wLines: true,
  showRsi: true,
  showVolume: true,
  compareSymbol: 'NONE',
};

export interface UserPrefs {
  version: 1;
  watchlist: string[];
  weights: Record<string, number>;
  theme: ThemeMode;
  colorConvention: ColorConvention;
  chartPrefs: ChartPrefs;
}

export type WatchlistImportResult =
  | {
      ok: true;
      watchlist: string[];
      weights?: Record<string, number>;
      ignoredTickers: string[];
      truncatedCount: number;
    }
  | {
      ok: false;
      error: string;
    };

const VALID_TIMEFRAMES = new Set<ChartTimeframe>([
  '1M',
  '3M',
  '6M',
  'YTD',
  '1Y',
  '2Y',
  '5Y',
  '10Y',
]);
const VALID_STYLE_MODES = new Set<ChartStyleMode>(['candles', 'weekly', 'area']);
const VALID_ENGINE_MODES = new Set<ChartEngineMode>(['offline', 'tv_live']);
const VALID_COMPARE_SYMBOLS = new Set<CompareSymbol>(['NONE', 'SPY', 'QQQ']);

export function normalizeTickerSymbol(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toUpperCase();
  if (!cleaned || cleaned.startsWith('^') || !/^[A-Z0-9.\-]{1,16}$/.test(cleaned)) {
    return null;
  }
  return cleaned;
}

export function sanitizeWeights(
  raw: unknown,
  allowedTickers?: Set<string>,
): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const ticker = normalizeTickerSymbol(k);
    if (!ticker) continue;
    if (allowedTickers && allowedTickers.size > 0 && !allowedTickers.has(ticker)) continue;
    const num = typeof v === 'number' ? v : Number(v);
    if (!Number.isFinite(num) || num <= 0) continue;
    const clamped = Math.min(100, Math.round(num * 100) / 100);
    if (clamped > 0) {
      out[ticker] = clamped;
    }
  }
  return out;
}

export function sanitizeChartPrefs(raw: unknown): ChartPrefs {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ...DEFAULT_CHART_PREFS };
  }
  const obj = raw as Partial<Record<keyof ChartPrefs, unknown>>;
  return {
    timeframe: VALID_TIMEFRAMES.has(obj.timeframe as ChartTimeframe)
      ? (obj.timeframe as ChartTimeframe)
      : DEFAULT_CHART_PREFS.timeframe,
    styleMode: VALID_STYLE_MODES.has(obj.styleMode as ChartStyleMode)
      ? (obj.styleMode as ChartStyleMode)
      : DEFAULT_CHART_PREFS.styleMode,
    engineMode: VALID_ENGINE_MODES.has(obj.engineMode as ChartEngineMode)
      ? (obj.engineMode as ChartEngineMode)
      : DEFAULT_CHART_PREFS.engineMode,
    showMa20: typeof obj.showMa20 === 'boolean' ? obj.showMa20 : DEFAULT_CHART_PREFS.showMa20,
    showMa50: typeof obj.showMa50 === 'boolean' ? obj.showMa50 : DEFAULT_CHART_PREFS.showMa50,
    showMa200: typeof obj.showMa200 === 'boolean' ? obj.showMa200 : DEFAULT_CHART_PREFS.showMa200,
    show52wLines:
      typeof obj.show52wLines === 'boolean' ? obj.show52wLines : DEFAULT_CHART_PREFS.show52wLines,
    showRsi: typeof obj.showRsi === 'boolean' ? obj.showRsi : DEFAULT_CHART_PREFS.showRsi,
    showVolume:
      typeof obj.showVolume === 'boolean' ? obj.showVolume : DEFAULT_CHART_PREFS.showVolume,
    compareSymbol: VALID_COMPARE_SYMBOLS.has(obj.compareSymbol as CompareSymbol)
      ? (obj.compareSymbol as CompareSymbol)
      : DEFAULT_CHART_PREFS.compareSymbol,
  };
}

export function loadUserPrefs(): UserPrefs {
  const fallback: UserPrefs = {
    version: 1,
    watchlist: [...DEFAULT_WATCHLIST],
    weights: {},
    theme: 'dark',
    colorConvention: 'us',
    chartPrefs: { ...DEFAULT_CHART_PREFS },
  };

  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<UserPrefs> & Record<string, unknown>;

    const theme: ThemeMode = parsed.theme === 'light' ? 'light' : 'dark';
    const colorConvention: ColorConvention = parsed.colorConvention === 'cn' ? 'cn' : 'us';

    let watchlist = [...DEFAULT_WATCHLIST];
    if (Array.isArray(parsed.watchlist)) {
      const seen = new Set<string>();
      const valid: string[] = [];
      for (const item of parsed.watchlist) {
        const t = normalizeTickerSymbol(item);
        if (t && !seen.has(t)) {
          seen.add(t);
          valid.push(t);
          if (valid.length >= MAX_WATCHLIST_SIZE) break;
        }
      }
      watchlist = valid;
    }

    const watchSet = new Set(watchlist);
    const weights = sanitizeWeights(parsed.weights, watchSet);
    const chartPrefs = sanitizeChartPrefs(parsed.chartPrefs);

    return {
      version: 1,
      watchlist,
      weights,
      theme,
      colorConvention,
      chartPrefs,
    };
  } catch {
    return fallback;
  }
}

export function saveUserPrefs(prefs: UserPrefs): void {
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore private-mode quota failures gracefully
  }
}

export function buildWatchlistExportJson(
  watchlist: string[],
  weights?: Record<string, number>,
): string {
  const cleanWeights = weights ? sanitizeWeights(weights, new Set(watchlist)) : {};
  const payload: Record<string, unknown> = {
    version: 1,
    app: 'MGETF',
    exported_at: new Date().toISOString(),
    watchlist,
  };
  if (Object.keys(cleanWeights).length > 0) {
    payload.weights = cleanWeights;
  }
  return JSON.stringify(payload, null, 2);
}

/**
 * Validates imported watchlist JSON against the active 128-ETF pool.
 * - Deduplicates preserving order
 * - Filters out unknown symbols and index tickers
 * - Enforces MAX_WATCHLIST_SIZE (40)
 * - Refuses overwrite when valid count is 0
 * - Preserves optional target portfolio weights if included in exported JSON
 */
export function parseAndValidateWatchlistImport(
  rawText: string,
  validTickers: Set<string>,
): WatchlistImportResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { ok: false, error: '请输入或上传 JSON 格式的自选列表。' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return {
      ok: false,
      error: 'JSON 语法格式有误，请检查括号与引号（示例：["VOO", "QQQM", "SMH"]）。',
    };
  }

  let rawList: unknown[] | null = null;
  let rawWeights: unknown = undefined;
  if (Array.isArray(parsed)) {
    rawList = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.watchlist)) {
      rawList = obj.watchlist;
    } else if (Array.isArray(obj.tickers)) {
      rawList = obj.tickers;
    }
    rawWeights = obj.weights;
  }

  if (!rawList) {
    return {
      ok: false,
      error: '未识别到有效的数组字段，请使用导出文件或 {"watchlist": ["VOO", ...]} 格式。',
    };
  }

  const seen = new Set<string>();
  const accepted: string[] = [];
  const ignoredTickers: string[] = [];

  for (const item of rawList) {
    const t = normalizeTickerSymbol(item);
    if (!t) {
      if (typeof item === 'string' && item.trim()) {
        ignoredTickers.push(item.trim());
      }
      continue;
    }
    if (seen.has(t)) continue;
    seen.add(t);

    if (validTickers.size > 0 && !validTickers.has(t)) {
      ignoredTickers.push(t);
      continue;
    }
    accepted.push(t);
  }

  if (accepted.length === 0) {
    return {
      ok: false,
      error: '导入内容中有效观察池 ETF 数量为 0，已拒绝覆盖当前自选列表。',
    };
  }

  const truncatedCount = Math.max(0, accepted.length - MAX_WATCHLIST_SIZE);
  const watchlist = accepted.slice(0, MAX_WATCHLIST_SIZE);
  const weights =
    rawWeights !== undefined ? sanitizeWeights(rawWeights, new Set(watchlist)) : undefined;

  return {
    ok: true,
    watchlist,
    weights,
    ignoredTickers,
    truncatedCount,
  };
}
