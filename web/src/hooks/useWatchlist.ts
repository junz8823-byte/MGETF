import { useCallback, useEffect, useState } from 'react';
import type { ChartPrefs } from '../types/dashboard';
import { DEFAULT_WATCHLIST, MAX_WATCHLIST_SIZE } from '../lib/metadata';
import {
  loadUserPrefs,
  normalizeTickerSymbol,
  parseAndValidateWatchlistImport,
  sanitizeChartPrefs,
  sanitizeWeights,
  saveUserPrefs,
  type ColorConvention,
  type ThemeMode,
  type WatchlistImportResult,
} from '../lib/prefsStorage';
import {
  WATCHLIST_PRESET_MAP,
  type SyncPayload,
  type WatchlistPresetId,
} from '../lib/presetsAndSync';

export function useWatchlist(validTickers: Set<string>) {
  const [watchlist, setWatchlist] = useState<string[]>(() => loadUserPrefs().watchlist);
  const [weights, setWeights] = useState<Record<string, number>>(() => loadUserPrefs().weights);
  const [chartPrefs, setChartPrefs] = useState<ChartPrefs>(() => loadUserPrefs().chartPrefs);

  // Sync watchlist, target weights, and chart preferences to localStorage atomically
  useEffect(() => {
    const cur = loadUserPrefs();
    saveUserPrefs({
      ...cur,
      watchlist,
      weights,
      chartPrefs,
    });
  }, [watchlist, weights, chartPrefs]);

  const hasTicker = useCallback(
    (ticker: string) => watchlist.includes(ticker.trim().toUpperCase()),
    [watchlist],
  );

  const toggleTicker = useCallback(
    (rawTicker: string): { changed: boolean; limitReached?: boolean } => {
      const ticker = normalizeTickerSymbol(rawTicker);
      if (!ticker) return { changed: false };
      if (validTickers.size > 0 && !validTickers.has(ticker)) return { changed: false };

      if (watchlist.includes(ticker)) {
        setWatchlist((prev) => prev.filter((t) => t !== ticker));
        setWeights((prev) => {
          if (!(ticker in prev)) return prev;
          const next = { ...prev };
          delete next[ticker];
          return next;
        });
        return { changed: true };
      }

      if (watchlist.length >= MAX_WATCHLIST_SIZE) {
        return { changed: false, limitReached: true };
      }

      setWatchlist((prev) => (prev.includes(ticker) ? prev : [...prev, ticker]));
      return { changed: true, limitReached: false };
    },
    [validTickers, watchlist],
  );

  const addTicker = useCallback(
    (rawTicker: string): { changed: boolean; limitReached?: boolean } => {
      const ticker = normalizeTickerSymbol(rawTicker);
      if (!ticker) return { changed: false };
      if (validTickers.size > 0 && !validTickers.has(ticker)) return { changed: false };
      if (watchlist.includes(ticker)) return { changed: false };
      if (watchlist.length >= MAX_WATCHLIST_SIZE) {
        return { changed: false, limitReached: true };
      }
      setWatchlist((prev) => (prev.includes(ticker) ? prev : [...prev, ticker]));
      return { changed: true, limitReached: false };
    },
    [validTickers, watchlist],
  );

  const removeTicker = useCallback((rawTicker: string) => {
    const ticker = rawTicker.trim().toUpperCase();
    setWatchlist((prev) => prev.filter((t) => t !== ticker));
    setWeights((prev) => {
      if (!(ticker in prev)) return prev;
      const next = { ...prev };
      delete next[ticker];
      return next;
    });
  }, []);

  const setWeight = useCallback((rawTicker: string, weight: number | null) => {
    const ticker = normalizeTickerSymbol(rawTicker);
    if (!ticker) return;
    setWeights((prev) => {
      if (weight === null || !Number.isFinite(weight) || weight <= 0) {
        if (!(ticker in prev)) return prev;
        const next = { ...prev };
        delete next[ticker];
        return next;
      }
      const clamped = Math.min(100, Math.round(weight * 100) / 100);
      if (prev[ticker] === clamped) return prev;
      return { ...prev, [ticker]: clamped };
    });
  }, []);

  const clearWeights = useCallback(() => {
    setWeights({});
  }, []);

  const applyPreset = useCallback(
    (
      presetId: WatchlistPresetId,
      options?: { useSuggestedWeights?: boolean },
    ): string[] => {
      const preset = WATCHLIST_PRESET_MAP[presetId];
      if (!preset) return watchlist;

      const nextList = preset.tickers
        .filter((t) => validTickers.size === 0 || validTickers.has(t))
        .slice(0, MAX_WATCHLIST_SIZE);

      if (nextList.length === 0) return watchlist;

      setWatchlist(nextList);
      if (options?.useSuggestedWeights) {
        setWeights(sanitizeWeights(preset.suggestedWeights, new Set(nextList)));
      } else {
        setWeights({});
      }
      return nextList;
    },
    [validTickers, watchlist],
  );

  const applySyncPayload = useCallback(
    (
      payload: SyncPayload,
    ): {
      watchlist: string[];
      weights: Record<string, number>;
      theme: ThemeMode;
      colorConvention: ColorConvention;
    } => {
      const filteredList = payload.watchlist
        .map((t) => normalizeTickerSymbol(t))
        .filter((t): t is string => Boolean(t && (validTickers.size === 0 || validTickers.has(t))))
        .slice(0, MAX_WATCHLIST_SIZE);

      const nextWatchlist = filteredList.length > 0 ? filteredList : [...watchlist];
      const nextWeights = sanitizeWeights(payload.weights, new Set(nextWatchlist));
      const nextTheme: ThemeMode = payload.theme === 'light' ? 'light' : 'dark';
      const nextConvention: ColorConvention = payload.colorConvention === 'cn' ? 'cn' : 'us';

      setWatchlist(nextWatchlist);
      setWeights(nextWeights);

      const cur = loadUserPrefs();
      saveUserPrefs({
        ...cur,
        watchlist: nextWatchlist,
        weights: nextWeights,
        theme: nextTheme,
        colorConvention: nextConvention,
      });

      return {
        watchlist: nextWatchlist,
        weights: nextWeights,
        theme: nextTheme,
        colorConvention: nextConvention,
      };
    },
    [validTickers, watchlist],
  );

  const updateChartPrefs = useCallback((patch: Partial<ChartPrefs>) => {
    setChartPrefs((prev) => sanitizeChartPrefs({ ...prev, ...patch }));
  }, []);

  const resetDefaults = useCallback(() => {
    setWatchlist([...DEFAULT_WATCHLIST]);
    setWeights({});
  }, []);

  const importFromJson = useCallback(
    (rawText: string): WatchlistImportResult => {
      const result = parseAndValidateWatchlistImport(rawText, validTickers);
      if (result.ok) {
        setWatchlist(result.watchlist);
        setWeights(result.weights ?? {});
      }
      return result;
    },
    [validTickers],
  );

  return {
    watchlist,
    weights,
    chartPrefs,
    hasTicker,
    toggleTicker,
    addTicker,
    removeTicker,
    setWeight,
    clearWeights,
    applyPreset,
    applySyncPayload,
    updateChartPrefs,
    resetDefaults,
    importFromJson,
    maxSize: MAX_WATCHLIST_SIZE,
  };
}
