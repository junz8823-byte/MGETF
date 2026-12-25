import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, QrCode, RefreshCw } from 'lucide-react';
import type {
  DailySnapshot,
  EtfSnapshot,
  Manifest,
  RrgGroupId,
} from './types/dashboard';
import {
  clearClientCaches,
  fetchManifest,
  fetchSnapshot,
  SchemaMismatchError,
} from './lib/dataClient';
import { MAX_WATCHLIST_SIZE } from './lib/metadata';
import { translateEtfSignals, type SignalTone } from './lib/indicators';
import {
  decodeSyncPayload,
  WATCHLIST_PRESET_MAP,
  type SyncPayload,
  type WatchlistPresetId,
} from './lib/presetsAndSync';
import { ThemeProvider, useThemeTokens } from './hooks/useThemeTokens';
import { useMediaQuery } from './hooks/useMediaQuery';
import { useUrlState } from './hooks/useUrlState';
import { useWatchlist } from './hooks/useWatchlist';
import { ErrorBoundary } from './components/ErrorBoundary';
import { TvTopHeader } from './components/TvTopHeader';
import { TvLeftRail } from './components/TvLeftRail';
import { TvWatchlistSidebar } from './components/TvWatchlistSidebar';
import { TvChartWorkspace } from './components/TvChartWorkspace';
import { TvSignalCockpit } from './components/TvSignalCockpit';
import { SyncModal } from './components/SyncModal';
import { CommandSearch } from './components/CommandSearch';
import { StatusBanners } from './components/StatusBanners';
import { DashboardSkeleton } from './components/Primitives';

const RotationView = lazy(() =>
  import('./views/RotationView').then((m) => ({ default: m.RotationView })),
);
const ValuationView = lazy(() =>
  import('./views/ValuationView').then((m) => ({ default: m.ValuationView })),
);
const MacroView = lazy(() =>
  import('./views/MacroView').then((m) => ({ default: m.MacroView })),
);

function getSignalPillColors(tone: SignalTone): {
  bg: string;
  color: string;
  dot: string;
} {
  switch (tone) {
    case 'up':
      return { bg: 'var(--up-soft)', color: 'var(--up)', dot: 'var(--up)' };
    case 'down':
      return { bg: 'var(--down-soft)', color: 'var(--down)', dot: 'var(--down)' };
    case 'amber':
      return { bg: 'var(--amber-soft)', color: 'var(--amber-text)', dot: 'var(--amber)' };
    case 'accent':
      return { bg: 'var(--accent-soft)', color: 'var(--accent)', dot: 'var(--accent)' };
    case 'neutral':
      return {
        bg: 'var(--bg-elevated)',
        color: 'var(--text-secondary)',
        dot: 'var(--text-muted)',
      };
  }
}

function TerminalApp() {
  const { theme, colorConvention, setTheme, setColorConvention } = useThemeTokens();
  const isDesktop = useMediaQuery('(min-width: 768px)');

  const [manifest, setManifest] = useState<Manifest | null>(null);
  const [snapshot, setSnapshot] = useState<DailySnapshot | null>(null);
  const [loadingManifest, setLoadingManifest] = useState(true);
  const [loadingSnapshot, setLoadingSnapshot] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [schemaMismatchVersion, setSchemaMismatchVersion] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [searchOpen, setSearchOpen] = useState(false);
  const [syncModalOpen, setSyncModalOpen] = useState(false);
  const [watchlistCollapsed, setWatchlistCollapsed] = useState(false);
  const [mobileChartFullscreen, setMobileChartFullscreen] = useState(false);
  const [mobileBottomPane, setMobileBottomPane] = useState<'watchlist' | 'cockpit'>('watchlist');
  const [orderedTickers, setOrderedTickers] = useState<string[]>([]);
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

  const {
    watchlist,
    weights,
    chartPrefs,
    hasTicker,
    toggleTicker,
    removeTicker,
    setWeight,
    clearWeights,
    applyPreset,
    applySyncPayload,
    updateChartPrefs,
    resetDefaults,
    importFromJson,
  } = useWatchlist(validEtfTickers);

  const {
    tab,
    date,
    ticker,
    incomingSyncToken,
    setTab,
    setDate,
    selectTicker,
    dismissSyncToken,
  } = useUrlState({
    availableDates: manifest?.available_dates ?? null,
    latestDate: manifest?.latest_date ?? null,
    validEtfTickers: snapshot ? validEtfTickers : null,
    defaultTicker: watchlist[0] ?? 'SPY',
  });

  // Resolve guaranteed active ETF for immediate zero-flash chart mount
  const activeEtf = useMemo<EtfSnapshot | null>(() => {
    if (!snapshot || snapshot.etfs.length === 0) return null;
    const direct = etfMap.get(ticker);
    if (direct) return direct;
    for (const w of watchlist) {
      const found = etfMap.get(w);
      if (found) return found;
    }
    return etfMap.get('SPY') ?? snapshot.etfs[0] ?? null;
  }, [etfMap, snapshot, ticker, watchlist]);

  const activeTicker = activeEtf?.ticker ?? ticker;
  const isHistoricalView = Boolean(manifest && date && date !== manifest.latest_date);

  const mobileMiniSignals = useMemo(
    () => (activeEtf ? translateEtfSignals(activeEtf) : []),
    [activeEtf],
  );

  // Decode incoming ?sync=... URL payload
  const pendingSyncPayload = useMemo<SyncPayload | null>(() => {
    if (!incomingSyncToken) return null;
    return decodeSyncPayload(incomingSyncToken, snapshot ? validEtfTickers : null);
  }, [incomingSyncToken, snapshot, validEtfTickers]);

  const handleToggleWatchlist = useCallback(
    (t: string) => {
      const res = toggleTicker(t);
      if (res.limitReached) {
        setToastMsg(`自选列表已达上限（${MAX_WATCHLIST_SIZE} 只），请先移除部分标的。`);
      }
    },
    [toggleTicker],
  );

  const handleApplyPreset = useCallback(
    (presetId: WatchlistPresetId, options?: { useSuggestedWeights?: boolean }) => {
      const nextList = applyPreset(presetId, options);
      const meta = WATCHLIST_PRESET_MAP[presetId];
      if (nextList.length > 0 && !nextList.includes(activeTicker)) {
        selectTicker(nextList[0]!, false);
      }
      if (meta) {
        setToastMsg(
          `已载入预设包「${meta.nameZh}」（${nextList.length} 只${
            options?.useSuggestedWeights ? ' + 推荐权重' : ''
          }）`,
        );
      }
    },
    [activeTicker, applyPreset, selectTicker],
  );

  const handleCommitSyncPayload = useCallback(
    (payload: SyncPayload) => {
      const applied = applySyncPayload(payload);
      setTheme(applied.theme);
      setColorConvention(applied.colorConvention);
      dismissSyncToken();
      if (applied.watchlist[0] && !applied.watchlist.includes(activeTicker)) {
        selectTicker(applied.watchlist[0], false);
      }
      setToastMsg(
        `已成功同步 ${applied.watchlist.length} 只自选${
          Object.keys(applied.weights).length > 0 ? '与仓位配置' : ''
        }`,
      );
    },
    [activeTicker, applySyncPayload, dismissSyncToken, selectTicker, setColorConvention, setTheme],
  );

  const handleSidebarSelectTicker = useCallback(
    (t: string) => {
      selectTicker(t, tab !== 'terminal');
    },
    [selectTicker, tab],
  );

  const handleSpecialistSelectTicker = useCallback(
    (t: string, jumpToTerminal = true) => {
      selectTicker(t, jumpToTerminal);
    },
    [selectTicker],
  );

  const handleJumpToRrg = useCallback(
    (group: RrgGroupId) => {
      setRotationGroup(group);
      setTab('heatmap');
    },
    [setTab],
  );

  const handleRetry = useCallback(() => {
    clearClientCaches();
    setReloadNonce((n) => n + 1);
  }, []);

  // Auto-dismiss transient toast
  useEffect(() => {
    if (!toastMsg) return;
    const timer = window.setTimeout(() => setToastMsg(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toastMsg]);

  // Reset mobile fullscreen chart state when switching tabs or resizing to desktop
  useEffect(() => {
    if ((isDesktop || tab !== 'terminal') && mobileChartFullscreen) {
      setMobileChartFullscreen(false);
    }
  }, [isDesktop, mobileChartFullscreen, tab]);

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

  // Load daily snapshot (latest or 60-day historical archive)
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
  }, [date, manifest, reloadNonce]);

  // Global Keyboard Shortcuts: Ctrl/Cmd+K Symbol Search & ArrowUp/ArrowDown 0ms Watchlist Stepping
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
        return;
      }

      if (e.key === 'Escape' && mobileChartFullscreen && !searchOpen && !syncModalOpen) {
        e.preventDefault();
        setMobileChartFullscreen(false);
        return;
      }

      if (searchOpen || syncModalOpen || e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }

      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const target = e.target as HTMLElement | null;
        if (target) {
          const tag = target.tagName;
          if (
            tag === 'INPUT' ||
            tag === 'TEXTAREA' ||
            tag === 'SELECT' ||
            target.isContentEditable
          ) {
            return;
          }
        }

        const seq = orderedTickers.length > 0 ? orderedTickers : watchlist;
        if (seq.length === 0) return;

        e.preventDefault();
        const curIdx = seq.indexOf(activeTicker);
        let nextIdx: number;
        if (curIdx < 0) {
          nextIdx = 0;
        } else if (e.key === 'ArrowDown') {
          nextIdx = (curIdx + 1) % seq.length;
        } else {
          nextIdx = (curIdx - 1 + seq.length) % seq.length;
        }
        const nextSymbol = seq[nextIdx];
        if (nextSymbol) {
          selectTicker(nextSymbol, false);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeTicker,
    mobileChartFullscreen,
    orderedTickers,
    searchOpen,
    selectTicker,
    syncModalOpen,
    watchlist,
  ]);

  const showInitialSkeleton =
    (loadingManifest || (!snapshot && loadingSnapshot)) && !schemaMismatchVersion;
  const showFatalError = Boolean(errorMsg && !snapshot && !loadingManifest);

  const renderIncomingSyncBanner = () => {
    if (!incomingSyncToken) return null;

    if (!pendingSyncPayload) {
      if (!snapshot) return null;
      return (
        <div
          role="alert"
          className="flex shrink-0 items-center justify-between gap-2 border-b px-3 py-1.5 text-xs"
          style={{
            backgroundColor: 'var(--amber-soft)',
            borderColor: 'var(--amber-border)',
            color: 'var(--amber-text)',
          }}
        >
          <span>跨设备同步链接格式无效或为空，已保留当前本地自选。</span>
          <button
            type="button"
            onClick={dismissSyncToken}
            className="h-6 rounded-[3px] border px-2.5 text-[11px] font-semibold"
            style={{ borderColor: 'var(--amber-border)' }}
          >
            忽略
          </button>
        </div>
      );
    }

    return (
      <div
        id="tv-incoming-sync-banner"
        role="region"
        aria-label="跨设备同步确认提示"
        className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5 text-xs"
        style={{
          backgroundColor: 'var(--accent-soft)',
          borderColor: 'var(--accent-border)',
          color: 'var(--text-primary)',
        }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <QrCode className="h-4 w-4 shrink-0 text-[var(--accent)]" />
          <span>
            检测到跨设备同步链接（含{' '}
            <strong className="font-mono-num">{pendingSyncPayload.watchlist.length}</strong>{' '}
            只自选与仓位配置），是否立即导入覆盖？
          </span>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            id="tv-incoming-sync-confirm-btn"
            type="button"
            onClick={() => handleCommitSyncPayload(pendingSyncPayload)}
            className="h-6 rounded-[3px] px-2.5 text-[11px] font-semibold transition-opacity hover:opacity-90"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--text-inverse)',
            }}
          >
            立即同步
          </button>
          <button
            id="tv-incoming-sync-dismiss-btn"
            type="button"
            onClick={dismissSyncToken}
            className="h-6 rounded-[3px] border px-2.5 text-[11px] font-medium transition-colors hover:bg-[var(--bg-hover)]"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-secondary)',
            }}
          >
            忽略
          </button>
        </div>
      </div>
    );
  };

  const renderFatalErrorPanel = () => (
    <div className="flex flex-1 items-center justify-center p-4">
      <div className="tv-pane p-6 max-w-md w-full text-center space-y-3">
        <AlertTriangle className="h-7 w-7 mx-auto" style={{ color: 'var(--amber)' }} />
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">行情快照暂不可用</h2>
          <p className="text-xs text-[var(--text-secondary)]">{errorMsg}</p>
        </div>
        <button
          type="button"
          onClick={handleRetry}
          className="inline-flex items-center gap-1.5 rounded-[4px] px-4 py-1.5 text-xs font-semibold"
          style={{ backgroundColor: 'var(--accent)', color: 'var(--text-inverse)' }}
        >
          <RefreshCw className="h-3.5 w-3.5" />
          重新拉取数据
        </button>
      </div>
    </div>
  );

  const renderSpecialistView = () => {
    if (!snapshot) return null;
    return (
      <Suspense fallback={<DashboardSkeleton />}>
        {tab === 'heatmap' && (
          <RotationView
            snapshot={snapshot}
            initialRrgGroup={rotationGroup}
            activeTicker={activeTicker}
            onSelectTicker={handleSpecialistSelectTicker}
          />
        )}
        {tab === 'valuation' && (
          <ValuationView
            snapshot={snapshot}
            watchlist={watchlist}
            weights={weights}
            activeTicker={activeTicker}
            onToggleWatchlist={handleToggleWatchlist}
            onSetWeight={setWeight}
            onClearWeights={clearWeights}
            onApplyPreset={handleApplyPreset}
            onOpenSyncModal={() => setSyncModalOpen(true)}
            onSelectTicker={handleSpecialistSelectTicker}
          />
        )}
        {tab === 'macro' && (
          <MacroView
            snapshot={snapshot}
            etfMap={etfMap}
            onSelectTicker={handleSpecialistSelectTicker}
          />
        )}
      </Suspense>
    );
  };

  const lockViewportShell = isDesktop || tab === 'terminal';

  return (
    <div
      className={`${
        lockViewportShell ? 'h-dvh overflow-hidden' : 'min-h-dvh'
      } flex flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]`}
    >
      {/* 44px Docked Top Macro Tape & Terminal Controls */}
      <TvTopHeader
        activeTab={tab}
        onSelectTab={setTab}
        activeTicker={activeTicker}
        activeEtf={activeEtf}
        snapshot={snapshot}
        etfMap={etfMap}
        manifest={manifest}
        selectedDate={date}
        onSelectDate={setDate}
        onSelectTicker={selectTicker}
        onOpenSearch={() => setSearchOpen(true)}
        onOpenSyncModal={() => setSyncModalOpen(true)}
        watchlistCollapsed={watchlistCollapsed}
        onToggleWatchlistCollapse={() => setWatchlistCollapsed((v) => !v)}
      />

      {/* Incoming ?sync= Bar & Compact Status Strips */}
      {renderIncomingSyncBanner()}
      <StatusBanners
        schemaMismatchVersion={schemaMismatchVersion}
        manifest={manifest}
        selectedDate={date}
        meta={snapshot?.meta ?? null}
        onReturnLatest={() => setDate(null)}
      />

      {/* Main Responsive Workspace */}
      {isDesktop ? (
        /* ==================== DESKTOP 3-COLUMN TRADINGVIEW SHELL ==================== */
        <div className="flex-1 min-h-0 flex overflow-hidden">
          <TvLeftRail activeTab={tab} onSelectTab={setTab} meta={snapshot?.meta ?? null} />

          {/* Center Main Stage */}
          <main
            className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden bg-[var(--bg-canvas)] transition-opacity duration-120"
            style={{ opacity: loadingSnapshot && snapshot ? 0.72 : 1 }}
          >
            {showFatalError && renderFatalErrorPanel()}
            {showInitialSkeleton && <DashboardSkeleton />}

            {snapshot && manifest && activeEtf && (
              <>
                {tab === 'terminal' ? (
                  <div className="flex-1 min-h-0 overflow-y-auto flex flex-col">
                    <div className="flex-1 min-h-[430px] flex flex-col bg-[var(--bg-surface)]">
                      <TvChartWorkspace
                        etf={activeEtf}
                        manifest={manifest}
                        snapshot={snapshot}
                        isHistoricalView={isHistoricalView}
                        isWatchlisted={hasTicker(activeEtf.ticker)}
                        onToggleWatchlist={handleToggleWatchlist}
                        chartPrefs={chartPrefs}
                        onUpdateChartPrefs={updateChartPrefs}
                      />
                    </div>
                    <div
                      className="h-px shrink-0"
                      style={{ backgroundColor: 'var(--border-subtle)' }}
                    />
                    <div className="shrink-0 bg-[var(--bg-surface)]">
                      <TvSignalCockpit
                        etf={activeEtf}
                        snapshot={snapshot}
                        onSelectTicker={handleSpecialistSelectTicker}
                        onNavigateTab={setTab}
                        onJumpToRrg={handleJumpToRrg}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="flex-1 min-h-0 overflow-y-auto p-3 lg:p-4">
                    {renderSpecialistView()}
                  </div>
                )}
              </>
            )}
          </main>

          {/* Collapsible Right Watchlist Sidebar */}
          {!watchlistCollapsed && (
            <aside
              className="w-[310px] lg:w-[336px] shrink-0 min-h-0 flex flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-surface)]"
              aria-label="右侧常驻报价栏"
            >
              <TvWatchlistSidebar
                etfs={snapshot?.etfs ?? []}
                etfMap={etfMap}
                watchlist={watchlist}
                activeTicker={activeTicker}
                onSelectTicker={handleSidebarSelectTicker}
                onToggleWatchlist={handleToggleWatchlist}
                onApplyPreset={handleApplyPreset}
                onOpenSyncModal={() => setSyncModalOpen(true)}
                onOrderedTickersChange={setOrderedTickers}
              />
            </aside>
          )}
        </div>
      ) : (
        /* ==================== MOBILE 50/50 LINKED TERMINAL & VIEWS ==================== */
        <>
          {tab === 'terminal' ? (
            <main
              className="flex-1 min-h-0 flex flex-col overflow-hidden transition-opacity duration-120"
              style={{ opacity: loadingSnapshot && snapshot ? 0.72 : 1 }}
            >
              {showFatalError && renderFatalErrorPanel()}
              {showInitialSkeleton && <DashboardSkeleton />}

              {snapshot && manifest && activeEtf && (
                <>
                  {/* Top Half: Fixed Interactive K-Line Workspace (or Fullscreen Overlay) */}
                  <div
                    className={
                      mobileChartFullscreen
                        ? 'fixed inset-0 z-40 h-dvh w-screen flex flex-col bg-[var(--bg-surface)]'
                        : 'h-[44dvh] min-h-[268px] max-h-[380px] shrink-0 border-b border-[var(--border-subtle)] flex flex-col overflow-hidden bg-[var(--bg-surface)]'
                    }
                  >
                    <TvChartWorkspace
                      etf={activeEtf}
                      manifest={manifest}
                      snapshot={snapshot}
                      isHistoricalView={isHistoricalView}
                      isWatchlisted={hasTicker(activeEtf.ticker)}
                      onToggleWatchlist={handleToggleWatchlist}
                      chartPrefs={chartPrefs}
                      onUpdateChartPrefs={updateChartPrefs}
                      compactMobile={!mobileChartFullscreen}
                      isMobileFullscreen={mobileChartFullscreen}
                      onToggleMobileFullscreen={() => setMobileChartFullscreen((v) => !v)}
                    />
                  </div>

                  {/* Bottom Half: 1-Line Beginner Signal Strip + Linked Watchlist / Full Cockpit */}
                  <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-[var(--bg-surface)] pb-mobile-nav">
                    {/* Ultra-Compact 1-Line Beginner Signal Quick Strip */}
                    <div
                      className="flex h-7 shrink-0 items-center gap-1 overflow-x-auto no-scrollbar border-b px-2"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-subtle)',
                      }}
                      aria-label="当前标的四维大白话信号速览"
                    >
                      <span className="shrink-0 font-mono-num text-[10px] font-bold text-[var(--text-muted)] mr-0.5">
                        信号:
                      </span>
                      {mobileMiniSignals.map((sig) => {
                        const colors = getSignalPillColors(sig.tone);
                        return (
                          <button
                            key={sig.key}
                            type="button"
                            onClick={() => setMobileBottomPane('cockpit')}
                            className="inline-flex h-[20px] shrink-0 items-center gap-1 rounded-[3px] px-1.5 text-[10px] font-medium leading-none"
                            style={{
                              backgroundColor: colors.bg,
                              color: colors.color,
                            }}
                            title={sig.summary}
                          >
                            <span
                              className="h-1.5 w-1.5 rounded-full shrink-0"
                              style={{ backgroundColor: colors.dot }}
                            />
                            <span>{sig.badge}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Segmented Sub-Tab: [行情列表 (自选/异动/8分类) | 完整解读驾驶舱] */}
                    <div
                      className="grid h-8 shrink-0 grid-cols-2 gap-1 border-b p-1"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        backgroundColor: 'var(--bg-surface)',
                      }}
                    >
                      <button
                        id="tv-mobile-subtab-watchlist"
                        type="button"
                        onClick={() => setMobileBottomPane('watchlist')}
                        className="flex items-center justify-center rounded-[3px] text-[11px] font-semibold transition-colors duration-120"
                        style={
                          mobileBottomPane === 'watchlist'
                            ? {
                                backgroundColor: 'var(--accent-soft)',
                                color: 'var(--accent)',
                              }
                            : {
                                color: 'var(--text-secondary)',
                              }
                        }
                      >
                        行情列表 (自选/异动/8分类)
                      </button>
                      <button
                        id="tv-mobile-subtab-cockpit"
                        type="button"
                        onClick={() => setMobileBottomPane('cockpit')}
                        className="flex items-center justify-center rounded-[3px] text-[11px] font-semibold transition-colors duration-120"
                        style={
                          mobileBottomPane === 'cockpit'
                            ? {
                                backgroundColor: 'var(--accent-soft)',
                                color: 'var(--accent)',
                              }
                            : {
                                color: 'var(--text-secondary)',
                              }
                        }
                      >
                        完整解读驾驶舱
                      </button>
                    </div>

                    {/* Linked Bottom Body */}
                    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
                      {mobileBottomPane === 'watchlist' ? (
                        <TvWatchlistSidebar
                          etfs={snapshot.etfs}
                          etfMap={etfMap}
                          watchlist={watchlist}
                          activeTicker={activeTicker}
                          onSelectTicker={(t) => selectTicker(t, false)}
                          onToggleWatchlist={handleToggleWatchlist}
                          onApplyPreset={handleApplyPreset}
                          onOpenSyncModal={() => setSyncModalOpen(true)}
                          onOrderedTickersChange={setOrderedTickers}
                        />
                      ) : (
                        <div className="flex-1 min-h-0 overflow-y-auto">
                          <TvSignalCockpit
                            etf={activeEtf}
                            snapshot={snapshot}
                            onSelectTicker={handleSpecialistSelectTicker}
                            onNavigateTab={setTab}
                            onJumpToRrg={handleJumpToRrg}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}
            </main>
          ) : (
            <main
              className="flex-1 w-full p-2.5 pb-mobile-nav transition-opacity duration-120"
              style={{ opacity: loadingSnapshot && snapshot ? 0.72 : 1 }}
            >
              {showFatalError && renderFatalErrorPanel()}
              {showInitialSkeleton && <DashboardSkeleton />}
              {snapshot && renderSpecialistView()}
            </main>
          )}

          {/* Fixed Mobile 54px + Safe-Area 4-Tab Bottom Navigation */}
          <TvLeftRail activeTab={tab} onSelectTab={setTab} meta={snapshot?.meta ?? null} />
        </>
      )}

      {/* Global Overlays: Ctrl+K Symbol Search & Offline QR Sync Modal */}
      <CommandSearch
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        etfs={snapshot?.etfs ?? []}
        watchlist={watchlist}
        activeTicker={activeTicker}
        onSelectTicker={(t) => selectTicker(t, true)}
        onToggleWatchlist={handleToggleWatchlist}
      />

      <SyncModal
        open={syncModalOpen}
        onClose={() => setSyncModalOpen(false)}
        watchlist={watchlist}
        weights={weights}
        theme={theme}
        colorConvention={colorConvention}
        etfs={snapshot?.etfs ?? []}
        validEtfTickers={validEtfTickers}
        onToggleTicker={handleToggleWatchlist}
        onRemoveTicker={removeTicker}
        onResetDefaults={resetDefaults}
        onApplyPreset={handleApplyPreset}
        onApplySyncPayload={handleCommitSyncPayload}
        onImportJson={importFromJson}
      />

      {/* Unobtrusive Terminal Toast */}
      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-18 md:bottom-5 left-1/2 -translate-x-1/2 z-50 rounded-[4px] border px-3.5 py-1.5 text-xs font-medium animate-fade-in"
          style={{
            backgroundColor: 'var(--bg-elevated)',
            borderColor: 'var(--border-strong)',
            color: 'var(--text-primary)',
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
