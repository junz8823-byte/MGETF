import { useCallback, useEffect, useState } from 'react';
import type { DashboardTab } from '../types/dashboard';

const VALID_TABS = new Set<DashboardTab>(['overview', 'macro', 'rotation', 'valuation']);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export interface UrlState {
  tab: DashboardTab;
  date: string | null;
  ticker: string | null;
}

function parseRawUrl(): {
  tab: DashboardTab;
  date: string | null;
  ticker: string | null;
  needsNormalize: boolean;
} {
  const params = new URLSearchParams(window.location.search);
  let needsNormalize = false;

  const rawTab = params.get('tab');
  let tab: DashboardTab = 'overview';
  if (rawTab) {
    if (VALID_TABS.has(rawTab as DashboardTab)) {
      tab = rawTab as DashboardTab;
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
  let ticker: string | null = null;
  if (rawTicker) {
    const cleaned = rawTicker.trim().toUpperCase();
    // Reject spot indices (^VIX, ^TNX, ^IRX) and malformed symbols immediately
    if (cleaned && !cleaned.startsWith('^') && /^[A-Z0-9.\-]{1,16}$/.test(cleaned)) {
      ticker = cleaned;
      if (cleaned !== rawTicker) needsNormalize = true;
    } else {
      needsNormalize = true;
    }
  }

  return { tab, date, ticker, needsNormalize };
}

function buildSearchString(state: UrlState, latestDate?: string | null): string {
  const params = new URLSearchParams();
  if (state.tab !== 'overview') {
    params.set('tab', state.tab);
  }
  if (state.date && state.date !== latestDate) {
    params.set('date', state.date);
  }
  if (state.ticker) {
    params.set('ticker', state.ticker);
  }
  const qs = params.toString();
  return `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`;
}

export function useUrlState(options: {
  availableDates: string[] | null;
  latestDate: string | null;
  validEtfTickers: Set<string> | null;
}) {
  const { availableDates, latestDate, validEtfTickers } = options;

  const [state, setState] = useState<UrlState>(() => {
    const parsed = parseRawUrl();
    return { tab: parsed.tab, date: parsed.date, ticker: parsed.ticker };
  });

  // Normalize syntax-invalid query params once on mount
  useEffect(() => {
    const parsed = parseRawUrl();
    if (parsed.needsNormalize) {
      const next: UrlState = { tab: parsed.tab, date: parsed.date, ticker: parsed.ticker };
      window.history.replaceState(window.history.state, '', buildSearchString(next, latestDate));
      setState(next);
    }
  }, [latestDate]);

  // Silently fallback invalid date against manifest.available_dates
  useEffect(() => {
    if (!availableDates || !latestDate) return;
    if (state.date && !availableDates.includes(state.date)) {
      const next: UrlState = { ...state, date: null };
      window.history.replaceState(window.history.state, '', buildSearchString(next, latestDate));
      setState(next);
    } else if (state.date && state.date === latestDate) {
      const next: UrlState = { ...state, date: null };
      window.history.replaceState(window.history.state, '', buildSearchString(next, latestDate));
      setState(next);
    }
  }, [availableDates, latestDate, state]);

  // Silently fallback invalid or index ticker once ETFs are loaded
  useEffect(() => {
    if (!validEtfTickers || validEtfTickers.size === 0) return;
    if (state.ticker && !validEtfTickers.has(state.ticker)) {
      const next: UrlState = { ...state, ticker: null };
      window.history.replaceState(window.history.state, '', buildSearchString(next, latestDate));
      setState(next);
    }
  }, [validEtfTickers, latestDate, state]);

  // Sync browser Back / Forward
  useEffect(() => {
    const onPopState = () => {
      const parsed = parseRawUrl();
      let nextDate = parsed.date;
      if (availableDates && nextDate && !availableDates.includes(nextDate)) {
        nextDate = null;
      }
      if (latestDate && nextDate === latestDate) {
        nextDate = null;
      }
      let nextTicker = parsed.ticker;
      if (validEtfTickers && nextTicker && !validEtfTickers.has(nextTicker)) {
        nextTicker = null;
      }
      setState({ tab: parsed.tab, date: nextDate, ticker: nextTicker });
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [availableDates, latestDate, validEtfTickers]);

  const setTab = useCallback(
    (tab: DashboardTab) => {
      setState((prev) => {
        if (prev.tab === tab) return prev;
        const next: UrlState = { ...prev, tab };
        window.history.replaceState(window.history.state, '', buildSearchString(next, latestDate));
        return next;
      });
    },
    [latestDate],
  );

  const setDate = useCallback(
    (date: string | null) => {
      const normalized = date && date !== latestDate ? date : null;
      setState((prev) => {
        if (prev.date === normalized) return prev;
        const next: UrlState = { ...prev, date: normalized };
        window.history.replaceState(window.history.state, '', buildSearchString(next, latestDate));
        return next;
      });
    },
    [latestDate],
  );

  const openDrawer = useCallback(
    (rawTicker: string) => {
      const cleaned = rawTicker.trim().toUpperCase();
      if (!cleaned || cleaned.startsWith('^')) return;
      if (validEtfTickers && validEtfTickers.size > 0 && !validEtfTickers.has(cleaned)) {
        return;
      }

      setState((prev) => {
        if (prev.ticker === cleaned) return prev;
        const next: UrlState = { ...prev, ticker: cleaned };
        const nextUrl = buildSearchString(next, latestDate);
        if (!prev.ticker) {
          // Only push history entry when opening drawer from inside the app
          window.history.pushState({ fromApp: true }, '', nextUrl);
        } else {
          // Switching ticker inside an already-open drawer replaces current entry
          window.history.replaceState(window.history.state, '', nextUrl);
        }
        return next;
      });
    },
    [latestDate, validEtfTickers],
  );

  const closeDrawer = useCallback(() => {
    const historyState = window.history.state as { fromApp?: boolean } | null;
    if (historyState?.fromApp === true) {
      window.history.back();
      return;
    }
    // Deep-linked entry: use replaceState so closing drawer never kicks user off site
    setState((prev) => {
      if (!prev.ticker) return prev;
      const next: UrlState = { ...prev, ticker: null };
      window.history.replaceState(null, '', buildSearchString(next, latestDate));
      return next;
    });
  }, [latestDate]);

  return {
    tab: state.tab,
    date: state.date,
    ticker: state.ticker,
    setTab,
    setDate,
    openDrawer,
    closeDrawer,
  };
}
