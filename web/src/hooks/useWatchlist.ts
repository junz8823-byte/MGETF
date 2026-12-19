import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_WATCHLIST, MAX_WATCHLIST_SIZE } from '../lib/metadata';
import {
  loadUserPrefs,
  parseAndValidateWatchlistImport,
  saveUserPrefs,
  type WatchlistImportResult,
} from '../lib/prefsStorage';

export function useWatchlist(validTickers: Set<string>) {
  const [watchlist, setWatchlist] = useState<string[]>(() => loadUserPrefs().watchlist);

  // Sync to localStorage whenever watchlist changes
  useEffect(() => {
    const cur = loadUserPrefs();
    saveUserPrefs({ ...cur, watchlist });
  }, [watchlist]);

  const hasTicker = useCallback(
    (ticker: string) => watchlist.includes(ticker.toUpperCase()),
    [watchlist],
  );

  const toggleTicker = useCallback(
    (rawTicker: string): { changed: boolean; limitReached?: boolean } => {
      const ticker = rawTicker.trim().toUpperCase();
      if (!ticker || ticker.startsWith('^')) return { changed: false };
      if (validTickers.size > 0 && !validTickers.has(ticker)) return { changed: false };

      let limitReached = false;
      setWatchlist((prev) => {
        if (prev.includes(ticker)) {
          return prev.filter((t) => t !== ticker);
        }
        if (prev.length >= MAX_WATCHLIST_SIZE) {
          limitReached = true;
          return prev;
        }
        return [...prev, ticker];
      });
      return { changed: !limitReached, limitReached };
    },
    [validTickers],
  );

  const removeTicker = useCallback((ticker: string) => {
    setWatchlist((prev) => prev.filter((t) => t !== ticker));
  }, []);

  const resetDefaults = useCallback(() => {
    setWatchlist([...DEFAULT_WATCHLIST]);
  }, []);

  const importFromJson = useCallback(
    (rawText: string): WatchlistImportResult => {
      const result = parseAndValidateWatchlistImport(rawText, validTickers);
      if (result.ok) {
        setWatchlist(result.watchlist);
      }
      return result;
    },
    [validTickers],
  );

  return {
    watchlist,
    hasTicker,
    toggleTicker,
    removeTicker,
    resetDefaults,
    importFromJson,
    maxSize: MAX_WATCHLIST_SIZE,
  };
}
