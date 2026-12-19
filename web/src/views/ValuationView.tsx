import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronDown, Search, Star, X } from 'lucide-react';
import type { CategoryId, DailySnapshot, EtfSnapshot } from '../types/dashboard';
import { CATEGORIES, CATEGORY_MAP, FLAG_BADGE_META } from '../lib/metadata';
import { formatPct, formatPrice, getDirectionColorVar } from '../lib/format';
import {
  PctText,
  RangePositionBar,
  SectionHeader,
  TrendBadge,
} from '../components/Primitives';

interface ValuationViewProps {
  snapshot: DailySnapshot;
  watchlist: string[];
  onToggleWatchlist: (ticker: string) => void;
  onOpenDrawer: (ticker: string) => void;
}

type StrategyId =
  | 'all'
  | 'watchlist'
  | 'deep_pullback'
  | 'below_ma200'
  | 'rsi_oversold'
  | 'rsi_overbought';

type SortKey = 'ticker' | 'price' | 'ret_1d' | 'dd_52w' | 'pos_52w' | 'ma200_dev' | 'rsi_14';

function matchesStrategy(
  etf: EtfSnapshot,
  strategy: StrategyId,
  watchlistSet: Set<string>,
): boolean {
  switch (strategy) {
    case 'all':
      return true;
    case 'watchlist':
      return watchlistSet.has(etf.ticker);
    case 'deep_pullback':
      return etf.valuation.dd_52w !== null && etf.valuation.dd_52w <= -10;
    case 'below_ma200':
      return etf.valuation.ma200_dev !== null && etf.valuation.ma200_dev < 0;
    case 'rsi_oversold':
      return etf.valuation.rsi_14 !== null && etf.valuation.rsi_14 <= 30;
    case 'rsi_overbought':
      return etf.valuation.rsi_14 !== null && etf.valuation.rsi_14 >= 70;
  }
}

function getNotableFlags(etf: EtfSnapshot) {
  const keys = ['commodity_futures', 'short_history', 'stale', 'delisted_or_suspended'] as const;
  return etf.flags
    .filter((f): f is (typeof keys)[number] => (keys as readonly string[]).includes(f))
    .map((f) => ({ key: f, meta: FLAG_BADGE_META[f]! }))
    .filter((x) => Boolean(x.meta));
}

function RsiBadge({ rsi, zone }: { rsi: number | null; zone: EtfSnapshot['valuation']['rsi_zone'] }) {
  if (rsi === null) {
    return <span className="font-mono-num text-xs text-[var(--text-muted)]">—</span>;
  }
  if (zone === 'oversold') {
    return (
      <span
        className="inline-flex items-center rounded border px-1.5 py-0.5 font-mono-num text-[11px] font-semibold"
        style={{
          backgroundColor: 'var(--up-soft)',
          borderColor: 'var(--up-border)',
          color: 'var(--up)',
        }}
        title="RSI(14) <= 30 超卖区"
      >
        {rsi.toFixed(1)}
      </span>
    );
  }
  if (zone === 'overbought') {
    return (
      <span
        className="inline-flex items-center rounded border px-1.5 py-0.5 font-mono-num text-[11px] font-semibold"
        style={{
          backgroundColor: 'var(--amber-soft)',
          borderColor: 'var(--amber-border)',
          color: 'var(--amber-text)',
        }}
        title="RSI(14) >= 70 过热区"
      >
        {rsi.toFixed(1)}
      </span>
    );
  }
  return <span className="font-mono-num text-xs text-[var(--text-secondary)]">{rsi.toFixed(1)}</span>;
}

export function ValuationView({
  snapshot,
  watchlist,
  onToggleWatchlist,
  onOpenDrawer,
}: ValuationViewProps) {
  const [strategy, setStrategy] = useState<StrategyId>('all');
  const [category, setCategory] = useState<'all' | CategoryId>('all');
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('dd_52w');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const watchlistSet = useMemo(() => new Set(watchlist), [watchlist]);

  // Strategy live counts across all 128 ETFs
  const strategyCounts = useMemo(() => {
    const counts: Record<StrategyId, number> = {
      all: snapshot.etfs.length,
      watchlist: 0,
      deep_pullback: 0,
      below_ma200: 0,
      rsi_oversold: 0,
      rsi_overbought: 0,
    };
    for (const e of snapshot.etfs) {
      if (watchlistSet.has(e.ticker)) counts.watchlist += 1;
      if (e.valuation.dd_52w !== null && e.valuation.dd_52w <= -10) counts.deep_pullback += 1;
      if (e.valuation.ma200_dev !== null && e.valuation.ma200_dev < 0) counts.below_ma200 += 1;
      if (e.valuation.rsi_14 !== null && e.valuation.rsi_14 <= 30) counts.rsi_oversold += 1;
      if (e.valuation.rsi_14 !== null && e.valuation.rsi_14 >= 70) counts.rsi_overbought += 1;
    }
    return counts;
  }, [snapshot.etfs, watchlistSet]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = snapshot.etfs.filter((e) => {
      if (!matchesStrategy(e, strategy, watchlistSet)) return false;
      if (category !== 'all' && e.category !== category) return false;
      if (q) {
        const hit =
          e.ticker.toLowerCase().includes(q) ||
          e.name_zh.toLowerCase().includes(q) ||
          CATEGORY_MAP[e.category].short_zh.includes(q);
        if (!hit) return false;
      }
      return true;
    });

    const getVal = (e: EtfSnapshot): number | string => {
      switch (sortKey) {
        case 'ticker':
          return e.ticker;
        case 'price':
          return e.price;
        case 'ret_1d':
          return e.ret['1d'] ?? -9999;
        case 'dd_52w':
          return e.valuation.dd_52w ?? 9999;
        case 'pos_52w':
          return e.valuation.pos_52w ?? -1;
        case 'ma200_dev':
          return e.valuation.ma200_dev ?? 9999;
        case 'rsi_14':
          return e.valuation.rsi_14 ?? 9999;
      }
    };

    return list.sort((a, b) => {
      const va = getVal(a);
      const vb = getVal(b);
      if (typeof va === 'string' && typeof vb === 'string') {
        return sortDir === 'asc' ? va.localeCompare(vb) : vb.localeCompare(va);
      }
      const na = Number(va);
      const nb = Number(vb);
      return sortDir === 'asc' ? na - nb : nb - na;
    });
  }, [snapshot.etfs, strategy, category, query, sortKey, sortDir, watchlistSet]);

  const handleSort = (key: SortKey, defaultDir: 'asc' | 'desc' = 'asc') => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(defaultDir);
    }
  };

  const STRATEGIES: ReadonlyArray<{ id: StrategyId; label: string }> = [
    { id: 'all', label: '全部' },
    { id: 'watchlist', label: '我的自选' },
    { id: 'deep_pullback', label: '深度回调 ≤-10%' },
    { id: 'below_ma200', label: '跌破 200MA' },
    { id: 'rsi_oversold', label: 'RSI 超卖 ≤30' },
    { id: 'rsi_overbought', label: 'RSI 过热 ≥70' },
  ];

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) return null;
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3 w-3 inline ml-0.5" />
    ) : (
      <ArrowDown className="h-3 w-3 inline ml-0.5" />
    );
  };

  return (
    <div className="space-y-4">
      <section className="terminal-panel p-4" aria-label="128 只定投估值池">
        <SectionHeader
          title={`全池定投估值监控 (${filtered.length}/${snapshot.etfs.length})`}
          subtitle="含 120 核心 + 8 扩展定投 ETF · 52W 回撤、区间水位、200MA 偏离与 Wilder RSI(14)"
        />

        {/* 6 One-Click Strategy Pills */}
        <div className="flex flex-wrap items-center gap-1.5 mb-3">
          {STRATEGIES.map((s) => {
            const active = strategy === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setStrategy(s.id)}
                className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors"
                style={
                  active
                    ? {
                        backgroundColor: 'var(--accent-soft)',
                        borderColor: 'var(--accent-border)',
                        color: 'var(--accent)',
                      }
                    : {
                        backgroundColor: 'var(--bg-subtle)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-secondary)',
                      }
                }
              >
                <span>{s.label}</span>
                <span className="font-mono-num text-[11px] opacity-80">
                  {strategyCounts[s.id]}
                </span>
              </button>
            );
          })}
        </div>

        {/* Category Filter + Search */}
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5 pb-3 border-b border-[var(--border-subtle)]">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => setCategory('all')}
              className="rounded-md px-2 py-1 text-xs font-medium transition-colors"
              style={
                category === 'all'
                  ? { backgroundColor: 'var(--bg-active)', color: 'var(--text-primary)' }
                  : { color: 'var(--text-muted)' }
              }
            >
              全部分类
            </button>
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setCategory(c.id)}
                className="rounded-md px-2 py-1 text-xs font-medium transition-colors"
                style={
                  category === c.id
                    ? { backgroundColor: 'var(--bg-active)', color: 'var(--text-primary)' }
                    : { color: 'var(--text-muted)' }
                }
              >
                {c.layer} {c.short_zh}
              </button>
            ))}
          </div>

          <div
            className="flex items-center gap-2 rounded-lg border px-2.5 py-1.5 w-full sm:w-60"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-subtle)',
            }}
          >
            <Search className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="筛选代码或中文简称..."
              aria-label="筛选定投估值池标的"
              className="w-full bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                aria-label="清空筛选"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Empty State */}
        {filtered.length === 0 ? (
          <div className="py-12 text-center space-y-2">
            <div className="text-xs text-[var(--text-secondary)]">
              当前策略与分类组合下暂无符合条件的 ETF。
            </div>
            <button
              type="button"
              onClick={() => {
                setStrategy('all');
                setCategory('all');
                setQuery('');
              }}
              className="rounded-md border px-3 py-1 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              style={{ borderColor: 'var(--border-strong)' }}
            >
              重置全部筛选
            </button>
          </div>
        ) : (
          <>
            {/* Desktop Dense Terminal Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                    <th className="py-2 w-8 text-center font-medium" aria-label="收藏">
                      <Star className="h-3.5 w-3.5 inline opacity-60" />
                    </th>
                    <th className="py-2 pr-3 text-left font-medium">
                      <button
                        type="button"
                        onClick={() => handleSort('ticker', 'asc')}
                        className="hover:text-[var(--text-primary)]"
                        style={{ color: sortKey === 'ticker' ? 'var(--accent)' : undefined }}
                      >
                        标的{renderSortIcon('ticker')}
                      </button>
                    </th>
                    <th className="py-2 px-2 text-right font-medium">
                      <button
                        type="button"
                        onClick={() => handleSort('price', 'desc')}
                        className="hover:text-[var(--text-primary)]"
                        style={{ color: sortKey === 'price' ? 'var(--accent)' : undefined }}
                      >
                        现价{renderSortIcon('price')}
                      </button>
                    </th>
                    <th className="py-2 px-2 text-right font-medium">
                      <button
                        type="button"
                        onClick={() => handleSort('ret_1d', 'desc')}
                        className="hover:text-[var(--text-primary)]"
                        style={{ color: sortKey === 'ret_1d' ? 'var(--accent)' : undefined }}
                      >
                        1D 涨跌{renderSortIcon('ret_1d')}
                      </button>
                    </th>
                    <th className="py-2 px-2 text-right font-medium">
                      <button
                        type="button"
                        onClick={() => handleSort('dd_52w', 'asc')}
                        className="hover:text-[var(--text-primary)]"
                        style={{ color: sortKey === 'dd_52w' ? 'var(--accent)' : undefined }}
                      >
                        52W 回撤{renderSortIcon('dd_52w')}
                      </button>
                    </th>
                    <th className="py-2 px-2 text-right font-medium">
                      <button
                        type="button"
                        onClick={() => handleSort('pos_52w', 'asc')}
                        className="hover:text-[var(--text-primary)]"
                        style={{ color: sortKey === 'pos_52w' ? 'var(--accent)' : undefined }}
                      >
                        52W 水位{renderSortIcon('pos_52w')}
                      </button>
                    </th>
                    <th className="py-2 px-2 text-right font-medium">
                      <button
                        type="button"
                        onClick={() => handleSort('ma200_dev', 'asc')}
                        className="hover:text-[var(--text-primary)]"
                        style={{ color: sortKey === 'ma200_dev' ? 'var(--accent)' : undefined }}
                      >
                        200MA 偏离{renderSortIcon('ma200_dev')}
                      </button>
                    </th>
                    <th className="py-2 px-2 text-center font-medium">趋势</th>
                    <th className="py-2 pl-2 text-right font-medium">
                      <button
                        type="button"
                        onClick={() => handleSort('rsi_14', 'asc')}
                        className="hover:text-[var(--text-primary)]"
                        style={{ color: sortKey === 'rsi_14' ? 'var(--accent)' : undefined }}
                      >
                        RSI(14){renderSortIcon('rsi_14')}
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {filtered.map((etf) => {
                    const starred = watchlistSet.has(etf.ticker);
                    const flags = getNotableFlags(etf);
                    return (
                      <tr
                        key={etf.ticker}
                        onClick={() => onOpenDrawer(etf.ticker)}
                        className="cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                      >
                        <td className="py-2 text-center">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleWatchlist(etf.ticker);
                            }}
                            className="p-1 rounded hover:bg-[var(--bg-active)]"
                            aria-label={starred ? `取消收藏 ${etf.ticker}` : `收藏 ${etf.ticker}`}
                          >
                            <Star
                              className="h-3.5 w-3.5"
                              style={{
                                color: starred ? 'var(--amber)' : 'var(--text-muted)',
                                fill: starred ? 'var(--amber)' : 'transparent',
                              }}
                            />
                          </button>
                        </td>
                        <td className="py-2 pr-3">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono-num font-bold text-[var(--text-primary)] w-12 shrink-0">
                              {etf.ticker}
                            </span>
                            <span className="text-[var(--text-primary)] truncate max-w-[160px]">
                              {etf.name_zh}
                            </span>
                            {etf.pool === 'watchlist_extra' && (
                              <span
                                className="rounded px-1 py-0.2 text-[10px]"
                                style={{
                                  backgroundColor: 'var(--accent-soft)',
                                  color: 'var(--accent)',
                                }}
                              >
                                扩展
                              </span>
                            )}
                            {flags.map((f) => (
                              <span
                                key={f.key}
                                title={f.meta.tooltip}
                                className="rounded px-1.5 py-0.2 text-[10px]"
                                style={{
                                  backgroundColor: 'var(--amber-soft)',
                                  color: 'var(--amber-text)',
                                }}
                              >
                                {f.meta.label}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="py-2 px-2 text-right font-mono-num text-[var(--text-primary)]">
                          ${formatPrice(etf.price)}
                        </td>
                        <td className="py-2 px-2 text-right">
                          <PctText value={etf.ret['1d']} className="font-medium" />
                        </td>
                        <td className="py-2 px-2 text-right font-mono-num">
                          <span
                            style={{
                              color:
                                (etf.valuation.dd_52w ?? 0) <= -10
                                  ? 'var(--down)'
                                  : 'var(--text-secondary)',
                              fontWeight: (etf.valuation.dd_52w ?? 0) <= -10 ? 600 : 400,
                            }}
                            title={
                              etf.valuation.is_partial_52w
                                ? '上市不足 252 个交易日，按已有历史高点计算'
                                : undefined
                            }
                          >
                            {formatPct(etf.valuation.dd_52w, false)}
                            {etf.valuation.is_partial_52w ? '*' : ''}
                          </span>
                        </td>
                        <td className="py-2 px-2 text-right">
                          <RangePositionBar value={etf.valuation.pos_52w} widthClass="w-12" />
                        </td>
                        <td
                          className="py-2 px-2 text-right font-mono-num"
                          style={{ color: getDirectionColorVar(etf.valuation.ma200_dev) }}
                        >
                          {formatPct(etf.valuation.ma200_dev, true)}
                        </td>
                        <td className="py-2 px-2 text-center">
                          <TrendBadge state={etf.valuation.trend_state} />
                        </td>
                        <td className="py-2 pl-2 text-right">
                          <RsiBadge rsi={etf.valuation.rsi_14} zone={etf.valuation.rsi_zone} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Zero-Horizontal-Scroll Card Rows */}
            <div className="md:hidden divide-y divide-[var(--border-hairline)]">
              <div className="flex items-center justify-between pb-2 text-[11px] text-[var(--text-muted)]">
                <span>点击展开 1 年走势与详情</span>
                <div className="relative inline-flex items-center">
                  <select
                    aria-label="移动端排序方式"
                    value={`${sortKey}:${sortDir}`}
                    onChange={(e) => {
                      const [k, d] = e.target.value.split(':') as [SortKey, 'asc' | 'desc'];
                      setSortKey(k);
                      setSortDir(d);
                    }}
                    className="appearance-none rounded-md border pl-2 pr-6 py-1 text-[11px] text-[var(--text-primary)]"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  >
                    <option value="dd_52w:asc" style={{ backgroundColor: 'var(--bg-surface)' }}>
                      52W 回撤最深优先
                    </option>
                    <option value="ma200_dev:asc" style={{ backgroundColor: 'var(--bg-surface)' }}>
                      200MA 偏离最低优先
                    </option>
                    <option value="rsi_14:asc" style={{ backgroundColor: 'var(--bg-surface)' }}>
                      RSI 超卖优先
                    </option>
                    <option value="ret_1d:desc" style={{ backgroundColor: 'var(--bg-surface)' }}>
                      今日涨幅优先
                    </option>
                  </select>
                  <ChevronDown
                    className="pointer-events-none absolute right-1.5 h-3 w-3 text-[var(--text-muted)]"
                    strokeWidth={2}
                  />
                </div>
              </div>

              {filtered.map((etf) => {
                const starred = watchlistSet.has(etf.ticker);
                const flags = getNotableFlags(etf);
                return (
                  <div
                    key={etf.ticker}
                    onClick={() => onOpenDrawer(etf.ticker)}
                    className="py-2.5 space-y-1.5 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleWatchlist(etf.ticker);
                          }}
                          className="p-1 -ml-1"
                          aria-label={starred ? `取消收藏 ${etf.ticker}` : `收藏 ${etf.ticker}`}
                        >
                          <Star
                            className="h-3.5 w-3.5"
                            style={{
                              color: starred ? 'var(--amber)' : 'var(--text-muted)',
                              fill: starred ? 'var(--amber)' : 'transparent',
                            }}
                          />
                        </button>
                        <span className="font-mono-num text-xs font-bold text-[var(--text-primary)]">
                          {etf.ticker}
                        </span>
                        <span className="text-xs text-[var(--text-secondary)] truncate">
                          {etf.name_zh}
                        </span>
                        {flags.map((f) => (
                          <span
                            key={f.key}
                            className="rounded px-1 py-0.2 text-[10px] shrink-0"
                            style={{
                              backgroundColor: 'var(--amber-soft)',
                              color: 'var(--amber-text)',
                            }}
                          >
                            {f.meta.label}
                          </span>
                        ))}
                      </div>
                      <div className="flex items-baseline gap-2 shrink-0">
                        <span className="font-mono-num text-xs font-semibold text-[var(--text-primary)]">
                          ${formatPrice(etf.price)}
                        </span>
                        <PctText value={etf.ret['1d']} className="text-xs font-semibold" />
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <div className="flex items-center gap-2 font-mono-num min-w-0">
                        <span className="text-[var(--text-muted)] whitespace-nowrap">
                          回撤{' '}
                          <span
                            style={{
                              color:
                                (etf.valuation.dd_52w ?? 0) <= -10
                                  ? 'var(--down)'
                                  : 'var(--text-primary)',
                            }}
                          >
                            {formatPct(etf.valuation.dd_52w, false)}
                          </span>
                        </span>
                        <span className="text-[var(--text-muted)] whitespace-nowrap">
                          200M{' '}
                          <span style={{ color: getDirectionColorVar(etf.valuation.ma200_dev) }}>
                            {formatPct(etf.valuation.ma200_dev, true)}
                          </span>
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <RangePositionBar value={etf.valuation.pos_52w} widthClass="w-8" />
                        <TrendBadge state={etf.valuation.trend_state} />
                        <RsiBadge rsi={etf.valuation.rsi_14} zone={etf.valuation.rsi_zone} />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
