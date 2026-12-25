import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Plus,
  QrCode,
  Search,
  Star,
  X,
} from 'lucide-react';
import type { CategoryId, EtfSnapshot } from '../types/dashboard';
import { CATEGORIES } from '../lib/metadata';
import { formatPrice, formatRvol, selectTopAnomalies } from '../lib/format';
import { getWatchlistMicroTag } from '../lib/indicators';
import {
  WATCHLIST_PRESETS,
  type WatchlistPresetId,
} from '../lib/presetsAndSync';
import { TvChangePill } from './Primitives';

export type WatchlistSidebarTab = 'watchlist' | 'anomalies' | 'categories';
type SortKey = 'default' | 'ticker' | 'price' | 'ret1d' | 'rvol';
type SortDir = 'asc' | 'desc';

interface TvWatchlistSidebarProps {
  etfs: EtfSnapshot[];
  etfMap: Map<string, EtfSnapshot>;
  watchlist: string[];
  activeTicker: string;
  onSelectTicker: (ticker: string) => void;
  onToggleWatchlist: (ticker: string) => void;
  onApplyPreset: (
    presetId: WatchlistPresetId,
    options?: { useSuggestedWeights?: boolean },
  ) => void;
  onOpenSyncModal: () => void;
  onOrderedTickersChange?: (orderedTickers: string[]) => void;
}

export function TvWatchlistSidebar({
  etfs,
  etfMap,
  watchlist,
  activeTicker,
  onSelectTicker,
  onToggleWatchlist,
  onApplyPreset,
  onOpenSyncModal,
  onOrderedTickersChange,
}: TvWatchlistSidebarProps) {
  const [tab, setTab] = useState<WatchlistSidebarTab>('watchlist');
  const [categoryFilter, setCategoryFilter] = useState<'all' | CategoryId>('all');
  const [quickFilter, setQuickFilter] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('default');
  const [sortDir, setSortDir] = useState<SortDir>('desc');

  const watchlistSet = useMemo(() => new Set(watchlist), [watchlist]);
  const rowRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const prevOrderedKeyRef = useRef<string>('');

  const handleSortToggle = (targetKey: Exclude<SortKey, 'default'>) => {
    if (sortKey !== targetKey) {
      setSortKey(targetKey);
      setSortDir(targetKey === 'ticker' ? 'asc' : 'desc');
      return;
    }
    const initialDir: SortDir = targetKey === 'ticker' ? 'asc' : 'desc';
    if (sortDir === initialDir) {
      setSortDir(initialDir === 'desc' ? 'asc' : 'desc');
    } else {
      setSortKey('default');
    }
  };

  const baseRows = useMemo<EtfSnapshot[]>(() => {
    if (tab === 'watchlist') {
      const resolved: EtfSnapshot[] = [];
      for (const ticker of watchlist) {
        const item = etfMap.get(ticker);
        if (item) resolved.push(item);
      }
      return resolved;
    }

    if (tab === 'anomalies') {
      const anomalies = selectTopAnomalies(etfs, 40);
      if (anomalies.length > 0) return anomalies;
      return [...etfs]
        .filter((e) => !e.flags.includes('ultra_low_vol_cash'))
        .sort((a, b) => (b.volume_flow.rvol ?? 0) - (a.volume_flow.rvol ?? 0))
        .slice(0, 24);
    }

    const q = quickFilter.trim().toLowerCase();
    return etfs.filter((e) => {
      if (categoryFilter !== 'all' && e.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        e.ticker.toLowerCase().includes(q) ||
        e.name_zh.toLowerCase().includes(q)
      );
    });
  }, [categoryFilter, etfMap, etfs, quickFilter, tab, watchlist]);

  const sortedRows = useMemo<EtfSnapshot[]>(() => {
    if (sortKey === 'default') return baseRows;
    const factor = sortDir === 'asc' ? 1 : -1;
    return [...baseRows].sort((a, b) => {
      if (sortKey === 'ticker') {
        return a.ticker.localeCompare(b.ticker) * factor;
      }
      if (sortKey === 'price') {
        return (a.price - b.price) * factor;
      }
      if (sortKey === 'ret1d') {
        const ra = a.ret['1d'] ?? -9999;
        const rb = b.ret['1d'] ?? -9999;
        return (ra - rb) * factor;
      }
      const va = a.volume_flow.rvol ?? -1;
      const vb = b.volume_flow.rvol ?? -1;
      return (va - vb) * factor;
    });
  }, [baseRows, sortDir, sortKey]);

  const orderedTickers = useMemo(
    () => sortedRows.map((e) => e.ticker),
    [sortedRows],
  );

  // Notify parent of active visible symbol sequence for ArrowUp/ArrowDown stepping
  useEffect(() => {
    if (!onOrderedTickersChange) return;
    const nextKey = orderedTickers.join(',');
    if (nextKey !== prevOrderedKeyRef.current) {
      prevOrderedKeyRef.current = nextKey;
      onOrderedTickersChange(orderedTickers);
    }
  }, [onOrderedTickersChange, orderedTickers]);

  // Smoothly keep active ticker row visible inside scrollable sidebar
  useEffect(() => {
    if (!activeTicker) return;
    rowRefs.current.get(activeTicker)?.scrollIntoView({ block: 'nearest' });
  }, [activeTicker, tab]);

  const renderSortIcon = (key: Exclude<SortKey, 'default'>) => {
    if (sortKey !== key) return null;
    return sortDir === 'asc' ? (
      <ArrowUp className="h-2.5 w-2.5 shrink-0 text-[var(--accent)]" strokeWidth={2.4} />
    ) : (
      <ArrowDown className="h-2.5 w-2.5 shrink-0 text-[var(--accent)]" strokeWidth={2.4} />
    );
  };

  return (
    <div className="flex h-full min-h-0 w-full flex-col bg-[var(--bg-surface)] select-none">
      {/* Top 3-Tab Segmented Switch */}
      <div
        className="grid h-9 shrink-0 grid-cols-3 border-b p-1 gap-1"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-subtle)',
        }}
        role="tablist"
        aria-label="报价列表模式切换"
      >
        <button
          id="tv-sidebar-tab-watchlist"
          type="button"
          role="tab"
          aria-selected={tab === 'watchlist'}
          onClick={() => setTab('watchlist')}
          className="flex items-center justify-center rounded-[3px] text-[11px] font-semibold transition-colors duration-120"
          style={
            tab === 'watchlist'
              ? {
                  backgroundColor: 'var(--bg-elevated)',
                  color: 'var(--text-primary)',
                }
              : {
                  color: 'var(--text-secondary)',
                }
          }
        >
          自选 ({watchlist.length})
        </button>

        <button
          id="tv-sidebar-tab-anomalies"
          type="button"
          role="tab"
          aria-selected={tab === 'anomalies'}
          onClick={() => setTab('anomalies')}
          className="flex items-center justify-center rounded-[3px] text-[11px] font-semibold transition-colors duration-120"
          style={
            tab === 'anomalies'
              ? {
                  backgroundColor: 'var(--bg-elevated)',
                  color: 'var(--text-primary)',
                }
              : {
                  color: 'var(--text-secondary)',
                }
          }
        >
          异动榜
        </button>

        <button
          id="tv-sidebar-tab-categories"
          type="button"
          role="tab"
          aria-selected={tab === 'categories'}
          onClick={() => setTab('categories')}
          className="flex items-center justify-center rounded-[3px] text-[11px] font-semibold transition-colors duration-120"
          style={
            tab === 'categories'
              ? {
                  backgroundColor: 'var(--bg-elevated)',
                  color: 'var(--text-primary)',
                }
              : {
                  color: 'var(--text-secondary)',
                }
          }
        >
          8大分类
        </button>
      </div>

      {/* Mode-Specific Sub-Toolbar */}
      {tab === 'watchlist' && (
        <div
          className="flex h-8 shrink-0 items-center justify-between gap-1.5 border-b px-2"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
          }}
        >
          {/* Starter Preset Quick Selector */}
          <div className="relative flex-1 min-w-0">
            <select
              id="tv-watchlist-preset-select"
              aria-label="一键切换预设组合包"
              value=""
              onChange={(e) => {
                const val = e.target.value as WatchlistPresetId | '';
                if (val) {
                  onApplyPreset(val, { useSuggestedWeights: true });
                }
              }}
              className="h-6 w-full appearance-none rounded-[3px] border pl-2 pr-5 text-[11px] font-medium transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
            >
              <option value="">预设组合包 (4套模板)...</option>
              {WATCHLIST_PRESETS.map((p) => (
                <option
                  key={p.id}
                  value={p.id}
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    color: 'var(--text-primary)',
                  }}
                >
                  {p.nameZh} ({p.tickers.length}只)
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 h-3 w-3 text-[var(--text-muted)]"
              strokeWidth={2}
            />
          </div>

          <button
            id="tv-watchlist-manage-sync-btn"
            type="button"
            onClick={onOpenSyncModal}
            className="inline-flex h-6 shrink-0 items-center gap-1 rounded-[3px] border px-2 text-[11px] font-medium transition-colors hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)]"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            <Plus className="h-3 w-3 text-[var(--accent)]" strokeWidth={2.1} />
            <span>管理/同步</span>
          </button>
        </div>
      )}

      {tab === 'anomalies' && (
        <div
          className="flex h-7 shrink-0 items-center justify-between gap-2 border-b px-2.5 text-[10px]"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
            color: 'var(--text-muted)',
          }}
        >
          <span>放量突破 · 探底承接 · 异常换手雷达 ({sortedRows.length} 只)</span>
          <button
            type="button"
            onClick={onOpenSyncModal}
            className="inline-flex items-center gap-1 text-[var(--accent)] hover:underline"
          >
            <QrCode className="h-2.5 w-2.5" />
            <span>同步</span>
          </button>
        </div>
      )}

      {tab === 'categories' && (
        <div
          className="shrink-0 border-b"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface)',
          }}
        >
          {/* L1..L8 Horizontal Scrollable Layer Pills */}
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar px-2 pt-1.5 pb-1">
            <button
              type="button"
              data-active={categoryFilter === 'all'}
              onClick={() => setCategoryFilter('all')}
              className="tv-pill !h-[22px] !px-1.5 !text-[10px] shrink-0"
            >
              全部
            </button>
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                data-active={categoryFilter === c.id}
                onClick={() => setCategoryFilter(c.id)}
                className="tv-pill !h-[22px] !px-1.5 !text-[10px] shrink-0"
                title={c.name_zh}
              >
                {c.layer} {c.short_zh}
              </button>
            ))}
          </div>

          {/* Quick Inline Filter Input */}
          <div className="px-2 pb-1.5">
            <div
              className="flex h-6 items-center gap-1.5 rounded-[3px] border px-2"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <Search className="h-3 w-3 shrink-0 text-[var(--text-muted)]" />
              <input
                id="tv-sidebar-category-filter"
                type="text"
                value={quickFilter}
                onChange={(e) => setQuickFilter(e.target.value)}
                placeholder="页内过滤代码或简称..."
                className="w-full bg-transparent text-[11px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
              {quickFilter && (
                <button
                  type="button"
                  onClick={() => setQuickFilter('')}
                  className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  aria-label="清空过滤词"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Sortable TV Column Header */}
      <div
        className="flex h-7 shrink-0 items-center justify-between border-b px-2.5 text-[10px] font-medium"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-subtle)',
          color: 'var(--text-muted)',
        }}
      >
        <button
          type="button"
          onClick={() => handleSortToggle('ticker')}
          className="inline-flex items-center gap-0.5 hover:text-[var(--text-primary)]"
        >
          <span>代码/名称</span>
          {renderSortIcon('ticker')}
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleSortToggle('price')}
            className="inline-flex items-center justify-end gap-0.5 hover:text-[var(--text-primary)]"
          >
            <span>现价</span>
            {renderSortIcon('price')}
          </button>

          <div className="inline-flex w-[64px] items-center justify-end gap-1">
            <button
              type="button"
              onClick={() => handleSortToggle('ret1d')}
              className="inline-flex items-center gap-0.5 hover:text-[var(--text-primary)]"
              title="按日涨跌幅排序"
            >
              <span
                style={{
                  color: sortKey === 'ret1d' ? 'var(--accent)' : undefined,
                }}
              >
                涨跌%
              </span>
              {renderSortIcon('ret1d')}
            </button>
            <span>/</span>
            <button
              type="button"
              onClick={() => handleSortToggle('rvol')}
              className="inline-flex items-center gap-0.5 hover:text-[var(--text-primary)]"
              title="按相对量比 (RVOL) 排序"
            >
              <span
                style={{
                  color: sortKey === 'rvol' ? 'var(--accent)' : undefined,
                }}
              >
                量比
              </span>
              {renderSortIcon('rvol')}
            </button>
          </div>
        </div>
      </div>

      {/* Dense 38px Scrollable TV Quote Rows */}
      <div
        className="flex-1 min-h-0 overflow-y-auto divide-y divide-[var(--border-hairline)]"
        role="listbox"
        aria-label="ETF 报价列表"
      >
        {sortedRows.length === 0 ? (
          <div className="px-4 py-10 text-center space-y-2.5">
            <p className="text-xs text-[var(--text-muted)]">
              {tab === 'watchlist'
                ? '当前自选列表为空，可一键载入上方预设组合包或搜索添加标的。'
                : '未匹配到符合筛选条件的 ETF。'}
            </p>
            {tab === 'watchlist' && (
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {WATCHLIST_PRESETS.slice(0, 2).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onApplyPreset(p.id, { useSuggestedWeights: true })}
                    className="tv-pill"
                  >
                    载入「{p.nameZh}」
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : (
          sortedRows.map((etf) => {
            const isActive = etf.ticker === activeTicker;
            const isStarred = watchlistSet.has(etf.ticker);
            const microTag = getWatchlistMicroTag(etf);
            const showRvolSub =
              tab === 'anomalies' ||
              sortKey === 'rvol' ||
              (etf.volume_flow.rvol !== null && etf.volume_flow.rvol >= 1.45);

            const tagStyle =
              microTag?.tone === 'up'
                ? { bg: 'var(--up-soft)', color: 'var(--up)' }
                : microTag?.tone === 'down'
                  ? { bg: 'var(--down-soft)', color: 'var(--down)' }
                  : microTag?.tone === 'amber'
                    ? { bg: 'var(--amber-soft)', color: 'var(--amber-text)' }
                    : { bg: 'var(--accent-soft)', color: 'var(--accent)' };

            return (
              <div
                key={etf.ticker}
                ref={(el) => {
                  if (el) rowRefs.current.set(etf.ticker, el);
                  else rowRefs.current.delete(etf.ticker);
                }}
                role="option"
                aria-selected={isActive}
                onClick={() => onSelectTicker(etf.ticker)}
                className="group relative flex h-[38px] min-h-[38px] w-full cursor-pointer items-center justify-between gap-2 px-2 transition-colors duration-100 hover:bg-[var(--bg-hover)]"
                style={{
                  backgroundColor: isActive ? 'var(--accent-soft)' : undefined,
                }}
              >
                {/* 2px #2962FF Left Active Bar */}
                {isActive && (
                  <span
                    className="absolute left-0 top-0 bottom-0 w-[2px]"
                    style={{ backgroundColor: '#2962FF' }}
                  />
                )}

                {/* Left: Star + Symbol + Micro Tag + Chinese Name */}
                <div className="flex items-center gap-1.5 min-w-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleWatchlist(etf.ticker);
                    }}
                    className="flex h-6 w-5 shrink-0 items-center justify-center rounded-[2px] text-[var(--text-muted)] transition-colors hover:text-[var(--amber)]"
                    aria-label={isStarred ? `从自选移除 ${etf.ticker}` : `添加 ${etf.ticker} 到自选`}
                  >
                    <Star
                      className="h-3 w-3"
                      strokeWidth={1.8}
                      style={
                        isStarred
                          ? { color: 'var(--amber)', fill: 'var(--amber)' }
                          : undefined
                      }
                    />
                  </button>

                  <div className="min-w-0 leading-tight">
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="font-mono-num text-[12px] font-bold text-[var(--text-primary)]">
                        {etf.ticker}
                      </span>
                      {microTag && (
                        <span
                          className="shrink-0 rounded-[2px] px-1 py-0 text-[9px] font-semibold leading-[14px]"
                          style={{
                            backgroundColor: tagStyle.bg,
                            color: tagStyle.color,
                          }}
                        >
                          {microTag.label}
                        </span>
                      )}
                    </div>
                    <div className="truncate text-[10px] text-[var(--text-secondary)]">
                      {etf.name_zh}
                    </div>
                  </div>
                </div>

                {/* Right: Price (+ RVOL) + Solid TV Directional Pill */}
                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-right leading-tight">
                    <div className="font-mono-num text-[12px] font-medium text-[var(--text-primary)]">
                      {formatPrice(etf.price)}
                    </div>
                    {showRvolSub && etf.volume_flow.rvol !== null && (
                      <div className="font-mono-num text-[9px] text-[var(--text-muted)]">
                        量比 {formatRvol(etf.volume_flow.rvol)}
                      </div>
                    )}
                  </div>

                  <TvChangePill value={etf.ret['1d']} className="w-[60px]" />
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
