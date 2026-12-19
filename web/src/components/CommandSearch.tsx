import { useEffect, useMemo, useRef, useState } from 'react';
import { Search, Star, X } from 'lucide-react';
import type { EtfSnapshot } from '../types/dashboard';
import { CATEGORY_MAP } from '../lib/metadata';
import { formatPrice } from '../lib/format';
import { PctText } from './Primitives';

interface CommandSearchProps {
  open: boolean;
  onClose: () => void;
  etfs: EtfSnapshot[];
  watchlist: string[];
  onSelectTicker: (ticker: string) => void;
}

export function CommandSearch({
  open,
  onClose,
  etfs,
  watchlist,
  onSelectTicker,
}: CommandSearchProps) {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const watchlistSet = useMemo(() => new Set(watchlist), [watchlist]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIdx(0);
    const id = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(id);
  }, [open]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      // Show watchlist first, then top benchmark/sector ETFs
      const prioritized = [...etfs].sort((a, b) => {
        const wa = watchlistSet.has(a.ticker) ? 1 : 0;
        const wb = watchlistSet.has(b.ticker) ? 1 : 0;
        if (wb !== wa) return wb - wa;
        return (b.volume_flow.dollar_vol ?? 0) - (a.volume_flow.dollar_vol ?? 0);
      });
      return prioritized.slice(0, 14);
    }

    const scored: Array<{ etf: EtfSnapshot; rank: number }> = [];
    for (const etf of etfs) {
      const t = etf.ticker.toLowerCase();
      const name = etf.name_zh.toLowerCase();
      const cat = CATEGORY_MAP[etf.category].name_zh.toLowerCase();

      if (t === q) {
        scored.push({ etf, rank: 100 });
      } else if (t.startsWith(q)) {
        scored.push({ etf, rank: 80 });
      } else if (t.includes(q)) {
        scored.push({ etf, rank: 60 });
      } else if (name.includes(q)) {
        scored.push({ etf, rank: 50 });
      } else if (cat.includes(q)) {
        scored.push({ etf, rank: 25 });
      }
    }

    scored.sort((a, b) => {
      if (b.rank !== a.rank) return b.rank - a.rank;
      return (b.etf.volume_flow.dollar_vol ?? 0) - (a.etf.volume_flow.dollar_vol ?? 0);
    });
    return scored.slice(0, 20).map((s) => s.etf);
  }, [etfs, query, watchlistSet]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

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
      className="fixed inset-0 z-50 flex items-start justify-center px-3 pt-[10vh] sm:pt-[14vh] animate-fade-in"
      style={{ backgroundColor: 'var(--bg-overlay)' }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="快速检索 128 只 ETF"
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-xl border"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
          boxShadow: 'var(--shadow-popover)',
        }}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div
          className="flex items-center gap-2.5 border-b px-3.5 py-2.5"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <Search className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="输入代码、中文简称或分类（如 SMH、半导体、黄金、VOO）..."
            className="w-full bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="rounded p-1 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              aria-label="清空输入"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <kbd
            className="hidden sm:inline-flex rounded border px-1.5 py-0.5 font-mono-num text-[10px]"
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-muted)',
            }}
          >
            ESC
          </kbd>
        </div>

        <div className="max-h-[58vh] overflow-y-auto p-1.5">
          {results.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--text-muted)]">
              未匹配到观察池内的 ETF（共 128 只，现货宏观指数不可展开详情）
            </div>
          ) : (
            results.map((etf, idx) => {
              const isSelected = idx === activeIdx;
              const isStarred = watchlistSet.has(etf.ticker);
              const cat = CATEGORY_MAP[etf.category];
              return (
                <button
                  key={etf.ticker}
                  type="button"
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => {
                    onSelectTicker(etf.ticker);
                    onClose();
                  }}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors duration-100"
                  style={{
                    backgroundColor: isSelected ? 'var(--bg-hover)' : 'transparent',
                  }}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="font-mono-num text-xs font-semibold text-[var(--text-primary)] w-12 shrink-0">
                      {etf.ticker}
                    </span>
                    <span className="text-xs text-[var(--text-primary)] truncate">
                      {etf.name_zh}
                    </span>
                    <span
                      className="hidden sm:inline-flex shrink-0 rounded px-1.5 py-0.5 text-[10px]"
                      style={{
                        backgroundColor: 'var(--bg-elevated)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      {cat.short_zh}
                    </span>
                    {isStarred && (
                      <Star
                        className="h-3 w-3 shrink-0"
                        style={{ color: 'var(--amber)', fill: 'var(--amber)' }}
                      />
                    )}
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-mono-num text-xs text-[var(--text-secondary)]">
                      ${formatPrice(etf.price)}
                    </span>
                    <PctText value={etf.ret['1d']} className="text-xs font-medium w-16 text-right" />
                  </div>
                </button>
              );
            })
          )}
        </div>

        <div
          className="flex items-center justify-between border-t px-3.5 py-2 text-[11px] text-[var(--text-muted)]"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-subtle)' }}
        >
          <span>共收录 {etfs.length} 只美股 ETF</span>
          <span className="hidden sm:inline">↑↓ 选择 · Enter 打开详情抽屉</span>
        </div>
      </div>
    </div>
  );
}
