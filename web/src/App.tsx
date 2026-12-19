import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import type { DailySnapshot, EtfSnapshot, Manifest, RrgGroupId } from './types/dashboard';
import {
  clearClientCaches,
  fetchManifest,
  fetchSnapshot,
  SchemaMismatchError,
} from './lib/dataClient';
import { MAX_WATCHLIST_SIZE } from './lib/metadata';
import { ThemeProvider } from './hooks/useThemeTokens';
import { useUrlState } from './hooks/useUrlState';
import { useWatchlist } from './hooks/useWatchlist';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TopNav } from './components/TopNav';
import { StatusBanners } from './components/StatusBanners';
import { CommandSearch } from './components/CommandSearch';
import { WatchlistModal } from './components/WatchlistModal';
import { DashboardSkeleton } from './components/Primitives';
import { OverviewView } from './views/OverviewView';

const MacroView = lazy(() =>
  import('./views/MacroView').then((m) => ({ default: m.MacroView })),
);
const RotationView = lazy(() =>
  import('./views/RotationView').then((m) => ({ default: m.RotationView })),
);
const ValuationView = lazy(() =>
  import('./views/ValuationView').then((m) => ({ default: m.ValuationView })),
);
const EtfDrawer = lazy(() =>
  import('./components/EtfDrawer').then((m) => ({ default: m.EtfDrawer })),
);

function TerminalApp() {
  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [snapshot, setSnapshot] = useState<DailySnapshot | null>(null);
  const [loadingManifest, setLoadingManifest] = useState(true);
  const [loadingSnapshot, setLoadingSnapshot] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [schemaMismatchVersion, setSchemaMismatchVersion] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [searchOpen, setSearchOpen] = useState(false);
  const [watchlistModalOpen, setWatchlistModalOpen] = useState(false);
  const [rotationGroup, setRotationGroup] = useState<RrgGroupId>('sectors');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const etfMap = useMemo<Map<string, EtfSnapshot>>(() => {
    if (!snapshot) return new Map();
    return new Map(snapshot.etfs.map((e) => [e.ticker, e]));
  }, [snapshot]);

  const validEtfTickers = useMemo<Set<string>>(
    () => new Set(etfMap.keys()),
    [etfMap],
  );

  const { tab, date, ticker, setTab, setDate, openDrawer, closeDrawer } = useUrlState({
    availableDates: manifest?.available_dates ?? null,
    latestDate: manifest?.latest_date ?? null,
    validEtfTickers: snapshot ? validEtfTickers : null,
  });

  const {
    watchlist,
    hasTicker,
    toggleTicker,
    removeTicker,
    resetDefaults,
    importFromJson,
  } = useWatchlist(validEtfTickers);

  const handleToggleWatchlist = useCallback(
    (t: string) => {
      const res = toggleTicker(t);
      if (res.limitReached) {
        setToastMsg(`自选列表已达上限（${MAX_WATCHLIST_SIZE} 只），请先移除部分标的。`);
      }
      return res;
    },
    [toggleTicker],
  );

  useEffect(() => {
    if (!toastMsg) return;
    const timer = window.setTimeout(() => setToastMsg(null), 2800);
    return () => window.clearTimeout(timer);
  }, [toastMsg]);

  // Load manifest with cache: 'no-store' + schema_version major guard
  useEffect(() => {
    let cancelled = false;
    setLoadingManifest(true);
    setErrorMsg(null);
    setSchemaMismatchVersion(null);

    fetchManifest()
      .then((m) => {
        if (!cancelled) {
          setManifest(m);
          setLoadingManifest(false);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof SchemaMismatchError) {
          setSchemaMismatchVersion(err.serverVersion);
        } else {
          setErrorMsg(err instanceof Error ? err.message : '无法加载 manifest.json');
        }
        setLoadingManifest(false);
      });

    return () => {
      cancelled = true;
    };
  }, [reloadNonce]);

  // Load daily snapshot (latest or historical archive)
  useEffect(() => {
    if (!manifest) return;
    let cancelled = false;
    setLoadingSnapshot(true);
    setErrorMsg(null);

    const targetDate =
      date && manifest.available_dates.includes(date) ? date : manifest.latest_date;

    fetchSnapshot(manifest, targetDate)
      .then((data) => {
        if (!cancelled) {
          setSnapshot(data);
          setLoadingSnapshot(false);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof SchemaMismatchError) {
          setSchemaMismatchVersion(err.serverVersion);
        } else {
          setErrorMsg(err instanceof Error ? err.message : '快照加载失败');
        }
        setLoadingSnapshot(false);
      });

    return () => {
      cancelled = true;
    };
  }, [manifest, date, reloadNonce]);

  // Global Ctrl+K / Cmd+K shortcut for 128-ETF search
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleRetry = useCallback(() => {
    clearClientCaches();
    setReloadNonce((n) => n + 1);
  }, []);

  const handleJumpToRrg = useCallback(
    (group: RrgGroupId) => {
      setRotationGroup(group);
      setTab('rotation');
    },
    [setTab],
  );

  const activeEtf = ticker ? etfMap.get(ticker) ?? null : null;
  const isHistoricalView = Boolean(manifest && date && date !== manifest.latest_date);

  return (
    <div className="min-h-dvh flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <TopNav
        activeTab={tab}
        onSelectTab={setTab}
        manifest={manifest}
        selectedDate={date}
        onSelectDate={setDate}
        meta={snapshot?.meta ?? null}
        onOpenSearch={() => setSearchOpen(true)}
      />

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-3 sm:px-5 pt-4 pb-mobile-nav md:pb-10">
        <StatusBanners
          schemaMismatchVersion={schemaMismatchVersion}
          manifest={manifest}
          selectedDate={date}
          meta={snapshot?.meta ?? null}
          onReturnLatest={() => setDate(null)}
        />

        {/* Fatal Fetch Error Fallback */}
        {errorMsg && !snapshot && !loadingManifest && (
          <div className="terminal-panel p-8 my-6 max-w-lg mx-auto text-center space-y-3">
            <AlertTriangle
              className="h-7 w-7 mx-auto"
              style={{ color: 'var(--amber)' }}
            />
            <div className="space-y-1">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                行情数据暂不可用
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">{errorMsg}</p>
            </div>
            <button
              type="button"
              onClick={handleRetry}
              className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold"
              style={{ backgroundColor: 'var(--accent)', color: 'var(--text-inverse)' }}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              重新拉取数据
            </button>
          </div>
        )}

        {/* Initial Zero-CLS Skeleton */}
        {(loadingManifest || (!snapshot && loadingSnapshot)) && !schemaMismatchVersion && (
          <DashboardSkeleton />
        )}

        {/* Active View Content */}
        {snapshot && (
          <div
            className="transition-opacity duration-150"
            style={{ opacity: loadingSnapshot ? 0.65 : 1 }}
          >
            {tab === 'overview' && (
              <OverviewView
                snapshot={snapshot}
                etfMap={etfMap}
                watchlist={watchlist}
                onOpenDrawer={openDrawer}
                onNavigateTab={setTab}
                onOpenWatchlistModal={() => setWatchlistModalOpen(true)}
                onResetWatchlist={resetDefaults}
              />
            )}
            {tab !== 'overview' && (
              <Suspense fallback={<DashboardSkeleton />}>
                {tab === 'macro' && (
                  <MacroView
                    snapshot={snapshot}
                    etfMap={etfMap}
                    onOpenDrawer={openDrawer}
                  />
                )}
                {tab === 'rotation' && (
                  <RotationView
                    snapshot={snapshot}
                    initialRrgGroup={rotationGroup}
                    onOpenDrawer={openDrawer}
                  />
                )}
                {tab === 'valuation' && (
                  <ValuationView
                    snapshot={snapshot}
                    watchlist={watchlist}
                    onToggleWatchlist={handleToggleWatchlist}
                    onOpenDrawer={openDrawer}
                  />
                )}
              </Suspense>
            )}
          </div>
        )}
      </main>

      {/* Subtle Terminal Footer */}
      <footer
        className="hidden md:block border-t py-3 text-[11px] text-[var(--text-muted)]"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div className="max-w-[1440px] mx-auto px-5 flex items-center justify-between gap-4">
          <span>MGETF 美股核心 ETF 终端 · 120 核心 + 8 扩展 + 3 现货指数</span>
          <span className="font-mono-num">
            {snapshot
              ? `Schema v${snapshot.meta.schema_version} · 快照日 ${snapshot.meta.as_of_date} · 数据仅供参考，不构成投资建议`
              : '数据仅供参考，不构成投资建议'}
          </span>
        </div>
      </footer>

      {/* Global Overlays */}
      <CommandSearch
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        etfs={snapshot?.etfs ?? []}
        watchlist={watchlist}
        onSelectTicker={openDrawer}
      />

      <WatchlistModal
        open={watchlistModalOpen}
        onClose={() => setWatchlistModalOpen(false)}
        watchlist={watchlist}
        etfs={snapshot?.etfs ?? []}
        onToggleTicker={handleToggleWatchlist}
        onRemoveTicker={removeTicker}
        onResetDefaults={resetDefaults}
        onImportJson={importFromJson}
      />

      {activeEtf && (
        <Suspense fallback={null}>
          <EtfDrawer
            etf={activeEtf}
            manifest={manifest}
            snapshot={snapshot}
            isHistoricalView={isHistoricalView}
            isWatchlisted={hasTicker(activeEtf.ticker)}
            onToggleWatchlist={handleToggleWatchlist}
            onClose={closeDrawer}
            onJumpToRrg={handleJumpToRrg}
          />
        </Suspense>
      )}

      {/* Unobtrusive Toast for Watchlist Hard Limit */}
      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-18 md:bottom-5 left-1/2 -translate-x-1/2 z-50 rounded-lg border px-3.5 py-2 text-xs font-medium animate-fade-in"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--amber-border)',
            color: 'var(--amber-text)',
            boxShadow: 'var(--shadow-popover)',
          }}
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <TerminalApp />
      </ThemeProvider>
    </ErrorBoundary>
  );
}
