import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, Star, X } from 'lucide-react';
import type { CategoryId, EtfSnapshot } from '../types/dashboard';
import { CATEGORIES, CATEGORY_MAP } from '../lib/metadata';
import { formatPrice } from '../lib/format';
import { getWatchlistMicroTag } from '../lib/indicators';
import { TvChangePill } from './Primitives';

interface CommandSearchProps {
  open: boolean;
  onClose: () => void;
  etfs: EtfSnapshot[];
  watchlist: string[];
  activeTicker?: string;
  onSelectTicker: (ticker: string) => void;
  onToggleWatchlist?: (ticker: string) => void;
}

type SearchScope = 'all' | 'watchlist' | CategoryId;

export function CommandSearch({
  open,
  onClose,
  etfs,
  watchlist,
  activeTicker,
  onSelectTicker,
  onToggleWatchlist,
}: CommandSearchProps) {
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<SearchScope>('all');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const rowRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const watchlistSet = useMemo(() => new Set(watchlist), [watchlist]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setScope('all');
    setActiveIdx(0);
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [open]);

  const results = useMemo(() => {
    const scopedPool = etfs.filter((etf) => {
      if (scope === 'all') return true;
      if (scope === 'watchlist') return watchlistSet.has(etf.ticker);
      return etf.category === scope;
    });

    const q = query.trim().toLowerCase();
    if (!q) {
      const prioritized = [...scopedPool].sort((a, b) => {
        const wa = watchlistSet.has(a.ticker) ? 1 : 0;
        const wb = watchlistSet.has(b.ticker) ? 1 : 0;
        if (wb !== wa) return wb - wa;
        return (b.volume_flow.dollar_vol ?? 0) - (a.volume_flow.dollar_vol ?? 0);
      });
      return prioritized.slice(0, 24);
    }

    const scored: Array<{ etf: EtfSnapshot; rank: number }> = [];
    for (const etf of scopedPool) {
      const t = etf.ticker.toLowerCase();
      const name = etf.name_zh.toLowerCase();
      const cat = CATEGORY_MAP[etf.category];
      const catMatch =
        cat.name_zh.toLowerCase().includes(q) || cat.layer.toLowerCase() === q;

      if (t === q) {
        scored.push({ etf, rank: 100 });
      } else if (t.startsWith(q)) {
        scored.push({ etf, rank: 82 });
      } else if (t.includes(q)) {
        scored.push({ etf, rank: 64 });
      } else if (name.includes(q)) {
        scored.push({ etf, rank: 54 });
      } else if (catMatch) {
        scored.push({ etf, rank: 28 });
      }
    }

    scored.sort((a, b) => {
      if (b.rank !== a.rank) return b.rank - a.rank;
      return (b.etf.volume_flow.dollar_vol ?? 0) - (a.etf.volume_flow.dollar_vol ?? 0);
    });
    return scored.slice(0, 28).map((s) => s.etf);
  }, [etfs, query, scope, watchlistSet]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query, scope]);

  useEffect(() => {
    if (!open) return;
    rowRefs.current.get(activeIdx)?.scrollIntoView({ block: 'nearest' });
  }, [activeIdx, open]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((prev) => (results.length === 0 ? 0 : (prev + 1) % results.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((prev) =>
        results.length === 0 ? 0 : (prev - 1 + results.length) % results.length,
      );
    } else if (e.key === 'Enter' && results[activeIdx]) {
      e.preventDefault();
      onSelectTicker(results[activeIdx].ticker);
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center px-3 pt-[8vh] sm:pt-[11vh] animate-fade-in"
      style={{ backgroundColor: 'var(--bg-overlay)' }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="TradingView 标的快速搜索"
    >
      <div
        className="w-full max-w-[580px] overflow-hidden rounded-[6px] border animate-modal-pop"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
          boxShadow: 'var(--shadow-popover)',
        }}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        {/* Top Search Input Row */}
        <div
          className="flex items-center gap-2.5 border-b px-3.5 h-11"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <Search className="h-4 w-4 shrink-0 text-[var(--accent)]" strokeWidth={2} />
          <input
            id="tv-command-search-input"
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索代码、中文名称或分层（如 SPY、SMH、半导体、黄金、L4）..."
            className="w-full bg-transparent text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="rounded-[3px] p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              aria-label="清空搜索词"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center rounded-[3px] border px-1.5 py-0.5 font-mono-num text-[10px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            ESC
          </button>
        </div>

        {/* Asset Layer Filter Strip (TradingView Symbol Search Categories) */}
        <div
          className="flex items-center gap-1 overflow-x-auto no-scrollbar border-b px-3 py-1.5"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-subtle)',
          }}
        >
          <button
            type="button"
            data-active={scope === 'all'}
            onClick={() => setScope('all')}
            className="tv-pill shrink-0"
          >
            全部 ({etfs.length})
          </button>
          <button
            type="button"
            data-active={scope === 'watchlist'}
            onClick={() => setScope('watchlist')}
            className="tv-pill shrink-0"
          >
            自选 ({watchlist.length})
          </button>
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              data-active={scope === c.id}
              onClick={() => setScope(c.id)}
              className="tv-pill shrink-0"
            >
              {c.layer} {c.short_zh}
            </button>
          ))}
        </div>

        {/* High-Density Symbol List */}
        <div className="max-h-[54vh] overflow-y-auto divide-y divide-[var(--border-hairline)]">
          {results.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--text-muted)]">
              未匹配到符合条件的观察池 ETF（共收录 128 只美股核心 ETF）
            </div>
          ) : (
            results.map((etf, idx) => {
              const isSelected = idx === activeIdx;
              const isCurrent = etf.ticker === activeTicker;
              const isStarred = watchlistSet.has(etf.ticker);
              const cat = CATEGORY_MAP[etf.category];
              const microTag = getWatchlistMicroTag(etf);

              return (
                <div
                  key={etf.ticker}
                  ref={(el) => {
                    if (el) rowRefs.current.set(idx, el);
                    else rowRefs.current.delete(idx);
                  }}
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => {
                    onSelectTicker(etf.ticker);
                    onClose();
                  }}
                  className="relative flex h-[40px] w-full cursor-pointer items-center justify-between gap-2 px-3 transition-colors duration-100"
                  style={{
                    backgroundColor: isSelected
                      ? 'var(--bg-hover)'
                      : isCurrent
                        ? 'var(--accent-soft)'
                        : 'transparent',
                  }}
                >
                  {isCurrent && (
                    <span
                      className="absolute left-0 top-1 bottom-1 w-[2px]"
                      style={{ backgroundColor: 'var(--accent)' }}
                    />
                  )}

                  <div className="flex items-center gap-2 min-w-0">
                    {onToggleWatchlist ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleWatchlist(etf.ticker);
                        }}
                        className="rounded-[3px] p-1 text-[var(--text-muted)] hover:text-[var(--amber)]"
                        aria-label={isStarred ? `取消自选 ${etf.ticker}` : `加入自选 ${etf.ticker}`}
                      >
                        <Star
                          className="h-3.5 w-3.5 shrink-0"
                          style={
                            isStarred
                              ? { color: 'var(--amber)', fill: 'var(--amber)' }
                              : undefined
                          }
                        />
                      </button>
                    ) : (
                      isStarred && (
                        <Star
                          className="h-3.5 w-3.5 shrink-0"
                          style={{ color: 'var(--amber)', fill: 'var(--amber)' }}
                        />
                      )
                    )}

                    <span className="font-mono-num text-[12px] font-bold text-[var(--text-primary)] w-12 shrink-0">
                      {etf.ticker}
                    </span>

                    <span className="text-xs text-[var(--text-primary)] truncate">
                      {etf.name_zh}
                    </span>

                    {microTag && (
                      <span
                        className="hidden sm:inline-flex shrink-0 rounded-[2px] px-1 py-0.5 text-[10px] font-medium leading-none"
                        style={{
                          backgroundColor:
                            microTag.tone === 'up'
                              ? 'var(--up-soft)'
                              : microTag.tone === 'down'
                                ? 'var(--down-soft)'
                                : microTag.tone === 'amber'
                                  ? 'var(--amber-soft)'
                                  : 'var(--accent-soft)',
                          color:
                            microTag.tone === 'up'
                              ? 'var(--up)'
                              : microTag.tone === 'down'
                                ? 'var(--down)'
                                : microTag.tone === 'amber'
                                  ? 'var(--amber-text)'
                                  : 'var(--accent)',
                        }}
                      >
                        {microTag.label}
                      </span>
                    )}

                    <span
                      className="hidden md:inline-flex shrink-0 rounded-[2px] px-1.5 py-0.5 text-[10px] font-mono-num"
                      style={{
                        backgroundColor: 'var(--bg-elevated)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      {cat.layer} · {cat.short_zh}
                    </span>
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="font-mono-num text-xs font-medium text-[var(--text-primary)]">
                      {formatPrice(etf.price)}
                    </span>
                    <TvChangePill value={etf.ret['1d']} />
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Bottom Hint Strip */}
        <div
          className="flex items-center justify-between border-t px-3.5 py-1.5 text-[11px] text-[var(--text-muted)]"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-subtle)' }}
        >
          <span>匹配 {results.length} / {etfs.length} 只核心 ETF</span>
          <span className="hidden sm:inline">↑↓ 选择 · Enter 切换 K 线主图 · 星标收藏</span>
        </div>
      </div>
    </div>
  );
}
