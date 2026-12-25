import { useCallback, useEffect, useState } from 'react';
import type { DashboardTab } from '../types/dashboard';
import { loadUserPrefs, normalizeTickerSymbol } from '../lib/prefsStorage';

const VALID_TABS = new Set<DashboardTab>(['terminal', 'heatmap', 'valuation', 'macro']);
const LEGACY_TAB_ALIASES: Record<string, DashboardTab> = {
  overview: 'terminal',
  rotation: 'heatmap',
  holdings: 'valuation',
};
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface UrlState {
  tab: DashboardTab;
  date: string | null;
  ticker: string;
}

export interface UseUrlStateOptions {
  availableDates: string[] | null;
  latestDate: string | null;
  validEtfTickers: Set<string> | null;
  defaultTicker?: string | null;
}

function resolveFallbackTicker(
  defaultTicker?: string | null,
  validEtfTickers?: Set<string> | null,
): string {
  const candidate = normalizeTickerSymbol(defaultTicker);
  if (candidate && (!validEtfTickers || validEtfTickers.size === 0 || validEtfTickers.has(candidate))) {
    return candidate;
  }

  const savedWatchlist = loadUserPrefs().watchlist;
  for (const item of savedWatchlist) {
    const clean = normalizeTickerSymbol(item);
    if (clean && (!validEtfTickers || validEtfTickers.size === 0 || validEtfTickers.has(clean))) {
      return clean;
    }
  }

  return 'SPY';
}

function parseRawUrl(fallbackTicker: string): {
  tab: DashboardTab;
  date: string | null;
  ticker: string;
  hasExplicitTicker: boolean;
  syncToken: string | null;
  needsNormalize: boolean;
} {
  const params = new URLSearchParams(window.location.search);
  let needsNormalize = false;

  const rawTab = params.get('tab');
  let tab: DashboardTab = 'terminal';
  if (rawTab) {
    if (VALID_TABS.has(rawTab as DashboardTab)) {
      tab = rawTab as DashboardTab;
      if (tab === 'terminal') {
        needsNormalize = true;
      }
    } else if (rawTab in LEGACY_TAB_ALIASES) {
      tab = LEGACY_TAB_ALIASES[rawTab]!;
      needsNormalize = true;
    } else {
      needsNormalize = true;
    }
  }

  const rawDate = params.get('date');
  let date: string | null = null;
  if (rawDate) {
    if (DATE_RE.test(rawDate)) {
      date = rawDate;
    } else {
      needsNormalize = true;
    }
  }

  const rawTicker = params.get('ticker');
  let ticker = fallbackTicker;
  let hasExplicitTicker = false;
  if (rawTicker !== null) {
    const cleaned = normalizeTickerSymbol(rawTicker);
    if (cleaned) {
      ticker = cleaned;
      hasExplicitTicker = true;
      if (cleaned !== rawTicker) needsNormalize = true;
    } else {
      needsNormalize = true;
    }
  }

  const rawSync = params.get('sync');
  const syncToken = rawSync && rawSync.trim() ? rawSync.trim() : null;
  if (rawSync !== null) {
    // Strip ?sync=... from live address bar once captured in memory
    needsNormalize = true;
  }

  return {
    tab,
    date,
    ticker,
    hasExplicitTicker,
    syncToken,
    needsNormalize,
  };
}

function buildSearchString(
  state: UrlState,
  options: {
    latestDate?: string | null;
    includeTickerInUrl?: boolean;
  } = {},
): string {
  const params = new URLSearchParams();
  if (state.tab !== 'terminal') {
    params.set('tab', state.tab);
  }
  if (state.date && state.date !== options.latestDate) {
    params.set('date', state.date);
  }
  if (state.ticker && (options.includeTickerInUrl ?? true)) {
    params.set('ticker', state.ticker);
  }
  const qs = params.toString();
  return `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`;
}

export function useUrlState(options: UseUrlStateOptions) {
  const { availableDates, latestDate, validEtfTickers, defaultTicker } = options;
  const fallbackTicker = resolveFallbackTicker(defaultTicker, validEtfTickers);

  const [initialParsed] = useState(() => parseRawUrl(fallbackTicker));

  const [state, setState] = useState<UrlState>(() => ({
    tab: initialParsed.tab,
    date: initialParsed.date,
    ticker: initialParsed.ticker,
  }));

  const [hasExplicitTicker, setHasExplicitTicker] = useState<boolean>(
    () => initialParsed.hasExplicitTicker,
  );

  const [incomingSyncToken, setIncomingSyncToken] = useState<string | null>(
    () => initialParsed.syncToken,
  );

  // Normalize syntax-invalid query params, legacy tab aliases, or captured ?sync= once on mount
  useEffect(() => {
    if (initialParsed.needsNormalize) {
      const next: UrlState = {
        tab: initialParsed.tab,
        date: initialParsed.date,
        ticker: initialParsed.ticker,
      };
      window.history.replaceState(
        window.history.state,
        '',
        buildSearchString(next, {
          latestDate,
          includeTickerInUrl: initialParsed.hasExplicitTicker,
        }),
      );
      setState(next);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep implicit default ticker synchronized with first watchlisted ETF if user hasn't explicitly chosen one
  useEffect(() => {
    if (hasExplicitTicker) return;
    if (state.ticker !== fallbackTicker) {
      setState((prev) => ({ ...prev, ticker: fallbackTicker }));
    }
  }, [fallbackTicker, hasExplicitTicker, state.ticker]);

  // Silently fallback invalid date against manifest.available_dates
  useEffect(() => {
    if (!availableDates || !latestDate) return;
    if (state.date && (!availableDates.includes(state.date) || state.date === latestDate)) {
      const next: UrlState = { ...state, date: null };
      window.history.replaceState(
        window.history.state,
        '',
        buildSearchString(next, { latestDate, includeTickerInUrl: hasExplicitTicker }),
      );
      setState(next);
    }
  }, [availableDates, hasExplicitTicker, latestDate, state]);

  // Silently fallback invalid or index ticker once 128-ETF pool is loaded
  useEffect(() => {
    if (!validEtfTickers || validEtfTickers.size === 0) return;
    if (!validEtfTickers.has(state.ticker)) {
      const safeTicker = resolveFallbackTicker(defaultTicker, validEtfTickers);
      const next: UrlState = { ...state, ticker: safeTicker };
      setHasExplicitTicker(false);
      window.history.replaceState(
        window.history.state,
        '',
        buildSearchString(next, { latestDate, includeTickerInUrl: false }),
      );
      setState(next);
    }
  }, [defaultTicker, latestDate, state, validEtfTickers]);

  // Sync browser Back / Forward
  useEffect(() => {
    const onPopState = () => {
      const parsed = parseRawUrl(resolveFallbackTicker(defaultTicker, validEtfTickers));
      let nextDate = parsed.date;
      if (availableDates && nextDate && !availableDates.includes(nextDate)) {
        nextDate = null;
      }
      if (latestDate && nextDate === latestDate) {
        nextDate = null;
      }
      let nextTicker = parsed.ticker;
      let explicit = parsed.hasExplicitTicker;
      if (validEtfTickers && validEtfTickers.size > 0 && !validEtfTickers.has(nextTicker)) {
        nextTicker = resolveFallbackTicker(defaultTicker, validEtfTickers);
        explicit = false;
      }
      if (parsed.syncToken) {
        setIncomingSyncToken(parsed.syncToken);
      }
      setHasExplicitTicker(explicit);
      setState({ tab: parsed.tab, date: nextDate, ticker: nextTicker });
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [availableDates, defaultTicker, latestDate, validEtfTickers]);

  const setTab = useCallback(
    (tab: DashboardTab) => {
      setState((prev) => {
        if (prev.tab === tab) return prev;
        const next: UrlState = { ...prev, tab };
        window.history.replaceState(
          window.history.state,
          '',
          buildSearchString(next, { latestDate, includeTickerInUrl: hasExplicitTicker }),
        );
        return next;
      });
    },
    [hasExplicitTicker, latestDate],
  );

  const setDate = useCallback(
    (date: string | null) => {
      const normalized = date && date !== latestDate ? date : null;
      setState((prev) => {
        if (prev.date === normalized) return prev;
        const next: UrlState = { ...prev, date: normalized };
        window.history.replaceState(
          window.history.state,
          '',
          buildSearchString(next, { latestDate, includeTickerInUrl: hasExplicitTicker }),
        );
        return next;
      });
    },
    [hasExplicitTicker, latestDate],
  );

  const selectTicker = useCallback(
    (rawTicker: string, jumpToTerminal = false) => {
      const cleaned = normalizeTickerSymbol(rawTicker);
      if (!cleaned) return;
      if (validEtfTickers && validEtfTickers.size > 0 && !validEtfTickers.has(cleaned)) {
        return;
      }

      setHasExplicitTicker(true);
      setState((prev) => {
        const nextTab: DashboardTab = jumpToTerminal ? 'terminal' : prev.tab;
        if (prev.ticker === cleaned && prev.tab === nextTab) {
          return prev;
        }
        const next: UrlState = {
          ...prev,
          tab: nextTab,
          ticker: cleaned,
        };
        window.history.replaceState(
          window.history.state,
          '',
          buildSearchString(next, { latestDate, includeTickerInUrl: true }),
        );
        return next;
      });
    },
    [latestDate, validEtfTickers],
  );

  const dismissSyncToken = useCallback(() => {
    setIncomingSyncToken(null);
    const params = new URLSearchParams(window.location.search);
    if (params.has('sync')) {
      params.delete('sync');
      const qs = params.toString();
      window.history.replaceState(
        window.history.state,
        '',
        `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`,
      );
    }
  }, []);

  // Compatibility aliases
  const openDrawer = useCallback(
    (rawTicker: string) => {
      selectTicker(rawTicker, true);
    },
    [selectTicker],
  );

  const closeDrawer = useCallback(() => {
    // No-op in persistent K-line terminal layout
  }, []);

  return {
    tab: state.tab,
    date: state.date,
    ticker: state.ticker,
    incomingSyncToken,
    setTab,
    setDate,
    selectTicker,
    dismissSyncToken,
    openDrawer,
    closeDrawer,
  };
}
