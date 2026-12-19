import { DEFAULT_WATCHLIST, MAX_WATCHLIST_SIZE } from './metadata';

export const PREFS_STORAGE_KEY = 'mgetf_prefs_v1';

export type ThemeMode = 'dark' | 'light';
export type ColorConvention = 'us' | 'cn';

export interface UserPrefs {
  version: 1;
  watchlist: string[];
  theme: ThemeMode;
  colorConvention: ColorConvention;
}

export type WatchlistImportResult =
  | {
      ok: true;
      watchlist: string[];
      ignoredTickers: string[];
      truncatedCount: number;
    }
  | {
      ok: false;
      error: string;
    };

function normalizeTicker(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toUpperCase();
  if (!cleaned || cleaned.startsWith('^') || cleaned.length > 16) return null;
  return cleaned;
}

export function loadUserPrefs(): UserPrefs {
  const fallback: UserPrefs = {
    version: 1,
    watchlist: [...DEFAULT_WATCHLIST],
    theme: 'dark',
    colorConvention: 'us',
  };

  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<UserPrefs>;

    const theme: ThemeMode = parsed.theme === 'light' ? 'light' : 'dark';
    const colorConvention: ColorConvention = parsed.colorConvention === 'cn' ? 'cn' : 'us';

    let watchlist = [...DEFAULT_WATCHLIST];
    if (Array.isArray(parsed.watchlist)) {
      const seen = new Set<string>();
      const valid: string[] = [];
      for (const item of parsed.watchlist) {
        const t = normalizeTicker(item);
        if (t && !seen.has(t)) {
          seen.add(t);
          valid.push(t);
          if (valid.length >= MAX_WATCHLIST_SIZE) break;
        }
      }
      watchlist = valid;
    }

    return {
      version: 1,
      watchlist,
      theme,
      colorConvention,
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

export function buildWatchlistExportJson(watchlist: string[]): string {
  return JSON.stringify(
    {
      version: 1,
      app: 'MGETF',
      exported_at: new Date().toISOString(),
      watchlist,
    },
    null,
    2,
  );
}

/**
 * Validates imported watchlist JSON against the active 128-ETF pool.
 * - Deduplicates preserving order
 * - Filters out unknown symbols and index tickers
 * - Enforces MAX_WATCHLIST_SIZE (40)
 * - Refuses overwrite when valid count is 0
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
  if (Array.isArray(parsed)) {
    rawList = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.watchlist)) {
      rawList = obj.watchlist;
    } else if (Array.isArray(obj.tickers)) {
      rawList = obj.tickers;
    }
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
    const t = normalizeTicker(item);
    if (!t) {
      if (typeof item === 'string' && item.trim()) {
        ignoredTickers.push(item.trim());
      }
      continue;
    }
    if (seen.has(t)) continue;
    seen.add(t);

    if (!validTickers.has(t)) {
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

  return {
    ok: true,
    watchlist,
    ignoredTickers,
    truncatedCount,
  };
}
