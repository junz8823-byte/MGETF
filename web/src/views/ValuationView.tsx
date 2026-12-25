import { useMemo, useState, type JSX } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Layers,
  PieChart,
  QrCode,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Star,
  X,
} from 'lucide-react';
import type { CategoryId, DailySnapshot, EtfSnapshot, ReturnHorizon } from '../types/dashboard';
import { CATEGORIES, CATEGORY_MAP, FLAG_BADGE_META } from '../lib/metadata';
import { formatPct, formatPrice, getDirectionColorVar } from '../lib/format';
import {
  WATCHLIST_PRESETS,
  computePortfolioExposure,
  type WatchlistPresetId,
} from '../lib/presetsAndSync';
import { translateEtfSignals, type SignalTone } from '../lib/indicators';
import { PctText, RangePositionBar, TrendBadge } from '../components/Primitives';

export interface ValuationViewProps {
  snapshot: DailySnapshot;
  watchlist: string[];
  weights: Record<string, number>;
  activeTicker?: string;
  onToggleWatchlist: (ticker: string) => void;
  onSetWeight: (ticker: string, weight: number | null) => void;
  onClearWeights: () => void;
  onApplyPreset: (presetId: WatchlistPresetId, options?: { useSuggestedWeights?: boolean }) => void;
  onOpenSyncModal: () => void;
  onSelectTicker: (ticker: string, jumpToTerminal?: boolean) => void;
}

type StrategyId =
  | 'all'
  | 'watchlist'
  | 'golden_pit'
  | 'below_ma200'
  | 'rsi_oversold'
  | 'high_dividend';

type SortKey =
  | 'ticker'
  | 'category'
  | 'price'
  | 'ret_1d'
  | 'dd_52w'
  | 'pos_52w'
  | 'ma200_dev'
  | 'rsi_14';

const COMPARE_HORIZONS: ReadonlyArray<{ id: ReturnHorizon; label: string }> = [
  { id: '1d', label: '1D' },
  { id: '1m', label: '1M' },
  { id: 'ytd', label: 'YTD' },
  { id: '1y', label: '1Y' },
];

function isGoldenPitEtf(etf: EtfSnapshot): boolean {
  if (etf.flags.includes('ultra_low_vol_cash')) return false;
  return (
    etf.valuation.dd_52w !== null &&
    etf.valuation.dd_52w <= -10 &&
    etf.valuation.rsi_14 !== null &&
    etf.valuation.rsi_14 <= 42
  );
}

function isHighDividendEtf(etf: EtfSnapshot): boolean {
  return etf.flags.includes('high_dividend') || etf.flags.includes('covered_call_income');
}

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
    case 'golden_pit':
      return isGoldenPitEtf(etf);
    case 'below_ma200':
      return etf.valuation.ma200_dev !== null && etf.valuation.ma200_dev < 0;
    case 'rsi_oversold':
      return etf.valuation.rsi_14 !== null && etf.valuation.rsi_14 <= 30;
    case 'high_dividend':
      return isHighDividendEtf(etf);
  }
}

function getNotableFlags(etf: EtfSnapshot) {
  const keys = [
    'high_dividend',
    'covered_call_income',
    'commodity_futures',
    'crypto_spot',
    'short_history',
    'stale',
    'delisted_or_suspended',
  ] as const;
  return etf.flags
    .filter((f): f is (typeof keys)[number] => (keys as readonly string[]).includes(f))
    .map((f) => ({ key: f, meta: FLAG_BADGE_META[f]! }))
    .filter((x) => Boolean(x.meta));
}

function getToneBadgeStyle(tone: SignalTone): { bg: string; color: string; border: string } {
  switch (tone) {
    case 'up':
      return { bg: 'var(--up-soft)', color: 'var(--up)', border: 'var(--up-border)' };
    case 'down':
      return { bg: 'var(--down-soft)', color: 'var(--down)', border: 'var(--down-border)' };
    case 'amber':
      return { bg: 'var(--amber-soft)', color: 'var(--amber-text)', border: 'var(--amber-border)' };
    case 'accent':
      return { bg: 'var(--accent-soft)', color: 'var(--accent)', border: 'var(--accent-border)' };
    case 'neutral':
      return {
        bg: 'var(--bg-elevated)',
        color: 'var(--text-secondary)',
        border: 'var(--border-subtle)',
      };
  }
}

function RsiBadge({
  rsi,
  zone,
}: {
  rsi: number | null;
  zone: EtfSnapshot['valuation']['rsi_zone'];
}) {
  if (rsi === null) {
    return <span className="font-mono-num text-xs whitespace-nowrap text-[var(--text-muted)]">—</span>;
  }
  if (zone === 'oversold' || rsi <= 30) {
    return (
      <span
        className="inline-flex items-center whitespace-nowrap rounded-[2px] border px-1.5 py-0.5 font-mono-num text-[11px] font-semibold"
        style={{
          backgroundColor: 'var(--accent-soft)',
          borderColor: 'var(--accent-border)',
          color: 'var(--accent)',
        }}
        title="RSI(14) ≤ 30 超卖区间"
      >
        {rsi.toFixed(1)}
      </span>
    );
  }
  if (zone === 'overbought' || rsi >= 70) {
    return (
      <span
        className="inline-flex items-center whitespace-nowrap rounded-[2px] border px-1.5 py-0.5 font-mono-num text-[11px] font-semibold"
        style={{
          backgroundColor: 'var(--amber-soft)',
          borderColor: 'var(--amber-border)',
          color: 'var(--amber-text)',
        }}
        title="RSI(14) ≥ 70 短线过热区"
      >
        {rsi.toFixed(1)}
      </span>
    );
  }
  return (
    <span className="font-mono-num text-xs whitespace-nowrap text-[var(--text-secondary)]">
      {rsi.toFixed(1)}
    </span>
  );
}

export function ValuationView(props: ValuationViewProps): JSX.Element {
  const {
    snapshot,
    watchlist,
    weights,
    activeTicker,
    onToggleWatchlist,
    onSetWeight,
    onClearWeights,
    onApplyPreset,
    onOpenSyncModal,
    onSelectTicker,
  } = props;

  const [showWeightEditor, setShowWeightEditor] = useState(false);
  const [strategy, setStrategy] = useState<StrategyId>('all');
  const [category, setCategory] = useState<'all' | CategoryId>('all');
  const [query, setQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('dd_52w');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const etfMap = useMemo(
    () => new Map(snapshot.etfs.map((e) => [e.ticker, e])),
    [snapshot.etfs],
  );
  const spyEtf = etfMap.get('SPY');
  const watchlistSet = useMemo(() => new Set(watchlist), [watchlist]);

  const watchlistedEtfs = useMemo(
    () => watchlist.map((t) => etfMap.get(t)).filter((e): e is EtfSnapshot => Boolean(e)),
    [watchlist, etfMap],
  );

  const exposure = useMemo(
    () => computePortfolioExposure(watchlistedEtfs, weights),
    [watchlistedEtfs, weights],
  );

  const dcaSignalByTicker = useMemo(() => {
    const map = new Map<string, { badge: string; summary: string; tone: SignalTone }>();
    for (const etf of snapshot.etfs) {
      const cards = translateEtfSignals(etf);
      const posCard = cards[1] ?? cards[0]!;
      map.set(etf.ticker, {
        badge: posCard.badge,
        summary: posCard.summary,
        tone: posCard.tone,
      });
    }
    return map;
  }, [snapshot.etfs]);

  const strategyCounts = useMemo(() => {
    const counts: Record<StrategyId, number> = {
      all: snapshot.etfs.length,
      watchlist: 0,
      golden_pit: 0,
      below_ma200: 0,
      rsi_oversold: 0,
      high_dividend: 0,
    };
    for (const e of snapshot.etfs) {
      if (watchlistSet.has(e.ticker)) counts.watchlist += 1;
      if (isGoldenPitEtf(e)) counts.golden_pit += 1;
      if (e.valuation.ma200_dev !== null && e.valuation.ma200_dev < 0) counts.below_ma200 += 1;
      if (e.valuation.rsi_14 !== null && e.valuation.rsi_14 <= 30) counts.rsi_oversold += 1;
      if (isHighDividendEtf(e)) counts.high_dividend += 1;
    }
    return counts;
  }, [snapshot.etfs, watchlistSet]);

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = snapshot.etfs.filter((e) => {
      if (!matchesStrategy(e, strategy, watchlistSet)) return false;
      if (category !== 'all' && e.category !== category) return false;
      if (q) {
        const catMeta = CATEGORY_MAP[e.category];
        const hit =
          e.ticker.toLowerCase().includes(q) ||
          e.name_zh.toLowerCase().includes(q) ||
          catMeta.short_zh.toLowerCase().includes(q) ||
          catMeta.layer.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });

    const getVal = (e: EtfSnapshot): number | string => {
      switch (sortKey) {
        case 'ticker':
          return e.ticker;
        case 'category':
          return CATEGORY_MAP[e.category].layer;
        case 'price':
          return e.price;
        case 'ret_1d':
          return e.ret['1d'] ?? -9999;
        case 'dd_52w':
          return e.valuation.dd_52w ?? 9999;
        case 'pos_52w':
          return e.valuation.pos_52w ?? 9999;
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
      return sortDir === 'asc' ? Number(va) - Number(vb) : Number(vb) - Number(va);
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

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) return null;
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3 w-3 inline ml-0.5" />
    ) : (
      <ArrowDown className="h-3 w-3 inline ml-0.5" />
    );
  };

  const STRATEGY_TABS: ReadonlyArray<{ id: StrategyId; label: string }> = [
    { id: 'all', label: `全部 (${strategyCounts.all})` },
    { id: 'watchlist', label: '我的自选' },
    { id: 'golden_pit', label: '黄金坑 (回撤≥10% & RSI≤42)' },
    { id: 'below_ma200', label: '跌破200日年线' },
    { id: 'rsi_oversold', label: 'RSI超卖 (≤30)' },
    { id: 'high_dividend', label: '高股息红利' },
  ];

  const weightedCount = useMemo(
    () =>
      watchlistedEtfs.filter((e) => {
        const w = weights[e.ticker];
        return typeof w === 'number' && Number.isFinite(w) && w > 0;
      }).length,
    [watchlistedEtfs, weights],
  );

  return (
    <div className="space-y-3 p-2.5 sm:p-3">
      {/* TOP PANEL: 自选组合大类资产暴露与目标仓位配置器 */}
      <section className="tv-pane overflow-hidden" aria-label="自选组合大类资产暴露与目标仓位配置器">
        {/* Top Header & Actions */}
        <div className="px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <PieChart className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
            <h2 className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
              自选组合大类资产暴露与目标仓位配置
            </h2>
            <span
              className="hidden sm:inline-flex items-center rounded-[2px] border px-1.5 py-0.5 font-mono-num text-[10px]"
              style={{
                backgroundColor: exposure.useCustomWeights
                  ? 'var(--accent-soft)'
                  : 'var(--bg-elevated)',
                borderColor: exposure.useCustomWeights
                  ? 'var(--accent-border)'
                  : 'var(--border-subtle)',
                color: exposure.useCustomWeights ? 'var(--accent)' : 'var(--text-secondary)',
              }}
            >
              {exposure.useCustomWeights
                ? `自定义权重 (输入 ${exposure.totalInputWeight}% → 归一 100%)`
                : `等权均分 (${exposure.totalItems} 只)`}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowWeightEditor((v) => !v)}
              data-active={showWeightEditor}
              className="tv-btn border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span>目标仓位 %</span>
              {weightedCount > 0 && (
                <span className="font-mono-num text-[11px] text-[var(--accent)]">
                  ({weightedCount})
                </span>
              )}
              {showWeightEditor ? (
                <ChevronUp className="h-3 w-3" />
              ) : (
                <ChevronDown className="h-3 w-3" />
              )}
            </button>

            <button
              type="button"
              onClick={onOpenSyncModal}
              className="tv-btn border border-[var(--accent-border)] bg-[var(--accent-soft)] text-[var(--accent)] font-semibold"
            >
              <QrCode className="h-3.5 w-3.5" />
              <span>跨端扫码同步</span>
            </button>
          </div>
        </div>

        {/* Preset Starter Packs Strip */}
        <div className="px-3 py-1.5 border-b border-[var(--border-subtle)] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <span className="text-[11px] text-[var(--text-muted)] shrink-0">一键载入预设组合+权重：</span>
          {WATCHLIST_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              title={`${preset.descriptionZh}（含推荐目标权重%）`}
              onClick={() => onApplyPreset(preset.id, { useSuggestedWeights: true })}
              className="tv-pill shrink-0"
            >
              <span>{preset.nameZh}</span>
              <span className="font-mono-num text-[10px] opacity-70">
                {preset.tickers.length}只
              </span>
            </button>
          ))}
        </div>

        {watchlistedEtfs.length === 0 ? (
          <div className="p-5 text-center space-y-2.5">
            <p className="text-xs text-[var(--text-secondary)]">
              当前自选列表为空。点击上方任一「预设组合包」即可一键载入美股核心 ETF 与推荐目标仓位权重。
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {WATCHLIST_PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onApplyPreset(p.id, { useSuggestedWeights: true })}
                  className="tv-btn border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                >
                  载入「{p.nameZh}」
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="p-3 space-y-3">
            {/* Horizontal Segmented Asset Allocation Bar */}
            <div className="space-y-2">
              <div
                className="h-2.5 w-full overflow-hidden rounded-[2px] flex gap-[1px] bg-[var(--bg-canvas)] border border-[var(--border-subtle)]"
                role="img"
                aria-label="四大类资产暴露比例条"
              >
                {exposure.buckets
                  .filter((b) => b.rawPct > 0)
                  .map((b) => (
                    <div
                      key={b.id}
                      title={`${b.labelZh}: ${b.count} 只 · ${b.intPct}% (${b.tickers.join(', ')})`}
                      className="h-full transition-[width] duration-200"
                      style={{
                        width: `${b.rawPct}%`,
                        backgroundColor: b.color,
                      }}
                    />
                  ))}
              </div>

              {/* 4 Asset Class Breakdown Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
                {exposure.buckets.map((b) => (
                  <div
                    key={b.id}
                    className="rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 py-2 flex flex-col justify-between gap-1.5"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="h-2.5 w-2.5 rounded-[2px] shrink-0"
                          style={{ backgroundColor: b.color }}
                        />
                        <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                          {b.labelZh}
                        </span>
                      </div>
                      <span className="font-mono-num text-xs font-bold text-[var(--text-primary)] shrink-0 whitespace-nowrap">
                        {b.count} 只 · {b.intPct}%
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1 min-h-[18px]">
                      {b.tickers.length === 0 ? (
                        <span className="text-[10px] text-[var(--text-muted)] whitespace-nowrap">未配置</span>
                      ) : (
                        b.tickers.slice(0, 6).map((t) => (
                          <button
                            key={t}
                            type="button"
                            onClick={() => onSelectTicker(t, true)}
                            className="whitespace-nowrap rounded-[2px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1 py-0.5 font-mono-num text-[10px] font-semibold text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors"
                          >
                            {t}
                          </button>
                        ))
                      )}
                      {b.tickers.length > 6 && (
                        <span className="font-mono-num text-[10px] text-[var(--text-muted)] whitespace-nowrap">
                          +{b.tickers.length - 6}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Weighted Portfolio Return vs SPY Benchmark Strip (1D / 1M / YTD / 1Y) */}
            <div className="rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-[11px]">
                <span className="font-semibold text-[var(--text-primary)]">
                  组合加权收益 vs 标普 500 (SPY) 基准对比
                </span>
                <span className="font-mono-num text-[var(--text-muted)]">
                  按当前{exposure.useCustomWeights ? '目标仓位权重' : '自选等权'}静态回测各周期表现
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {COMPARE_HORIZONS.map((h) => {
                  const portRet = exposure.weightedReturns[h.id];
                  const spyRet = spyEtf?.ret[h.id] ?? null;
                  const alpha =
                    portRet !== null && spyRet !== null
                      ? Math.round((portRet - spyRet) * 100) / 100
                      : null;

                  return (
                    <div
                      key={h.id}
                      className="rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5"
                    >
                      <div className="flex items-center justify-between gap-1 text-[11px]">
                        <span className="font-mono-num font-bold text-[var(--text-secondary)] shrink-0 whitespace-nowrap">
                          {h.label}
                        </span>
                        {alpha !== null && (
                          <span
                            className="font-mono-num text-[10px] font-semibold shrink-0 whitespace-nowrap"
                            style={{ color: getDirectionColorVar(alpha) }}
                          >
                            超额 {formatPct(alpha)}
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                        <div className="flex items-baseline gap-1 shrink-0 whitespace-nowrap">
                          <span className="text-[10px] text-[var(--text-muted)] shrink-0 whitespace-nowrap">
                            组合
                          </span>
                          <PctText
                            value={portRet}
                            className="text-xs font-bold shrink-0 whitespace-nowrap"
                          />
                        </div>
                        <div className="font-mono-num text-[10px] text-[var(--text-muted)] shrink-0 whitespace-nowrap">
                          SPY {formatPct(spyRet)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Collapsible Target Weight % Editor */}
            {showWeightEditor && (
              <div className="rounded-[3px] border border-[var(--accent-border)] bg-[var(--bg-subtle)] p-2.5 space-y-2.5 animate-fade-in">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
                  <div className="text-xs text-[var(--text-secondary)]">
                    <span className="font-semibold text-[var(--text-primary)]">
                      目标仓位 `%` 编辑器：
                    </span>
                    填写各标的目标权重（任意正数均可自动按比例折算为 100% 实际仓位，全部清空则恢复等权）。
                  </div>
                  <button
                    type="button"
                    onClick={onClearWeights}
                    disabled={!exposure.useCustomWeights}
                    className="tv-btn shrink-0 whitespace-nowrap border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>清空权重</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  {watchlistedEtfs.map((etf) => {
                    const rawWeight = weights[etf.ticker];
                    const normPct = exposure.normalizedItemPct[etf.ticker] ?? 0;
                    return (
                      <div
                        key={etf.ticker}
                        className="rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5 flex items-center justify-between gap-2"
                      >
                        <button
                          type="button"
                          onClick={() => onSelectTicker(etf.ticker, true)}
                          className="min-w-0 text-left group"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono-num text-xs font-bold text-[var(--text-primary)] group-hover:text-[var(--accent)] shrink-0 whitespace-nowrap">
                              {etf.ticker}
                            </span>
                            <span className="text-[11px] text-[var(--text-secondary)] truncate">
                              {etf.name_zh}
                            </span>
                          </div>
                          <div className="font-mono-num text-[10px] text-[var(--text-muted)] whitespace-nowrap">
                            实际占比 {normPct.toFixed(1)}%
                          </div>
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
                          <input
                            type="number"
                            min={0}
                            max={1000}
                            step="any"
                            aria-label={`${etf.ticker} 目标仓位百分比`}
                            placeholder="均分"
                            value={rawWeight !== undefined ? rawWeight : ''}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => {
                              const raw = e.target.value.trim();
                              if (raw === '') {
                                onSetWeight(etf.ticker, null);
                                return;
                              }
                              const parsed = Number(raw);
                              if (Number.isFinite(parsed)) {
                                onSetWeight(etf.ticker, parsed <= 0 ? null : parsed);
                              }
                            }}
                            className="w-16 rounded-[2px] border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-1.5 py-1 text-right font-mono-num text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                          />
                          <span className="font-mono-num text-xs text-[var(--text-muted)]">%</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* MAIN PANEL: 128 只 ETF 定投黄金坑筛选表 */}
      <section className="tv-pane overflow-hidden" aria-label="128 只 ETF 定投黄金坑筛选表">
        {/* Screener Header */}
        <div className="px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Layers className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
            <h2 className="text-[13px] font-semibold text-[var(--text-primary)] truncate">
              128 只 ETF 定投黄金坑筛选表
            </h2>
            <span className="font-mono-num text-xs text-[var(--text-muted)]">
              ({filteredRows.length}/{snapshot.etfs.length})
            </span>
          </div>

          {/* Search Input */}
          <div className="flex items-center gap-1.5 rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 py-1 w-full sm:w-60">
            <Search className="h-3.5 w-3.5 text-[var(--text-muted)] shrink-0" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索代码 / 中文名 / 分类..."
              aria-label="筛选定投估值池标的"
              className="w-full bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                aria-label="清空搜索"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Strategy Filter Bar */}
        <div className="px-3 py-1.5 border-b border-[var(--border-subtle)] flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {STRATEGY_TABS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStrategy(s.id)}
              data-active={strategy === s.id}
              className="tv-pill shrink-0"
            >
              <span>{s.label}</span>
              {s.id !== 'all' && (
                <span className="font-mono-num opacity-75">{strategyCounts[s.id]}</span>
              )}
            </button>
          ))}
        </div>

        {/* Category Filter Bar */}
        <div className="px-3 py-1.5 border-b border-[var(--border-subtle)] flex items-center gap-1 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setCategory('all')}
            data-active={category === 'all'}
            className="tv-pill shrink-0"
          >
            全部分类
          </button>
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setCategory((prev) => (prev === c.id ? 'all' : c.id))}
              data-active={category === c.id}
              className="tv-pill shrink-0"
            >
              <span className="font-mono-num opacity-75">{c.layer}</span>
              <span>{c.short_zh}</span>
            </button>
          ))}
        </div>

        {/* Screener Results */}
        {filteredRows.length === 0 ? (
          <div className="py-12 px-4 text-center space-y-2.5">
            <div className="text-xs text-[var(--text-secondary)]">
              当前策略与分类组合下暂无命中条件的 ETF。
            </div>
            <button
              type="button"
              onClick={() => {
                setStrategy('all');
                setCategory('all');
                setQuery('');
              }}
              className="tv-btn border border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
            >
              重置筛选条件
            </button>
          </div>
        ) : (
          <>
            {/* Desktop High-Density Sortable TV Screener Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] text-[var(--text-muted)]">
                    <th className="py-2 px-2 w-8 text-center font-medium whitespace-nowrap" aria-label="自选星标">
                      ★
                    </th>
                    <th className="py-2 pr-2 text-left font-medium whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleSort('ticker', 'asc')}
                        className="inline-flex items-center whitespace-nowrap hover:text-[var(--text-primary)]"
                        style={{ color: sortKey === 'ticker' ? 'var(--accent)' : undefined }}
                      >
                        代码 / 中文简称{renderSortIcon('ticker')}
                      </button>
                    </th>
                    <th className="py-2 px-2 text-left font-medium whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleSort('category', 'asc')}
                        className="inline-flex items-center whitespace-nowrap hover:text-[var(--text-primary)]"
                        style={{ color: sortKey === 'category' ? 'var(--accent)' : undefined }}
                      >
                        分类{renderSortIcon('category')}
                      </button>
                    </th>
                    <th className="py-2 px-2 text-right font-medium whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleSort('price', 'desc')}
                        className="inline-flex items-center justify-end whitespace-nowrap hover:text-[var(--text-primary)]"
                        style={{ color: sortKey === 'price' ? 'var(--accent)' : undefined }}
                      >
                        现价{renderSortIcon('price')}
                      </button>
                    </th>
                    <th className="py-2 px-2 text-right font-medium whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleSort('ret_1d', 'desc')}
                        className="inline-flex items-center justify-end whitespace-nowrap hover:text-[var(--text-primary)]"
                        style={{ color: sortKey === 'ret_1d' ? 'var(--accent)' : undefined }}
                      >
                        1D%{renderSortIcon('ret_1d')}
                      </button>
                    </th>
                    <th className="py-2 px-2 text-right font-medium whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleSort('dd_52w', 'asc')}
                        className="inline-flex items-center justify-end whitespace-nowrap hover:text-[var(--text-primary)]"
                        style={{ color: sortKey === 'dd_52w' ? 'var(--accent)' : undefined }}
                      >
                        52W回撤{renderSortIcon('dd_52w')}
                      </button>
                    </th>
                    <th className="py-2 px-2 text-right font-medium whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleSort('pos_52w', 'asc')}
                        className="inline-flex items-center justify-end whitespace-nowrap hover:text-[var(--text-primary)]"
                        style={{ color: sortKey === 'pos_52w' ? 'var(--accent)' : undefined }}
                      >
                        52W水位条{renderSortIcon('pos_52w')}
                      </button>
                    </th>
                    <th className="py-2 px-2 text-right font-medium whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleSort('ma200_dev', 'asc')}
                        className="inline-flex items-center justify-end whitespace-nowrap hover:text-[var(--text-primary)]"
                        style={{ color: sortKey === 'ma200_dev' ? 'var(--accent)' : undefined }}
                      >
                        200MA偏离{renderSortIcon('ma200_dev')}
                      </button>
                    </th>
                    <th className="py-2 px-2 text-center font-medium whitespace-nowrap">趋势</th>
                    <th className="py-2 px-2 text-right font-medium whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleSort('rsi_14', 'asc')}
                        className="inline-flex items-center justify-end whitespace-nowrap hover:text-[var(--text-primary)]"
                        style={{ color: sortKey === 'rsi_14' ? 'var(--accent)' : undefined }}
                      >
                        RSI(14){renderSortIcon('rsi_14')}
                      </button>
                    </th>
                    <th className="py-2 pl-2 pr-3 text-left font-medium whitespace-nowrap">大白话定投提示</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {filteredRows.map((etf) => {
                    const starred = watchlistSet.has(etf.ticker);
                    const isSelected = activeTicker === etf.ticker;
                    const catMeta = CATEGORY_MAP[etf.category];
                    const flags = getNotableFlags(etf);
                    const dcaTip = dcaSignalByTicker.get(etf.ticker)!;
                    const tipStyle = getToneBadgeStyle(dcaTip.tone);
                    const hasCustomW = starred && weights[etf.ticker] !== undefined;

                    return (
                      <tr
                        key={etf.ticker}
                        onClick={() => onSelectTicker(etf.ticker, true)}
                        className="cursor-pointer transition-colors hover:bg-[var(--bg-hover)]"
                        style={
                          isSelected
                            ? {
                                backgroundColor: 'var(--accent-soft)',
                                boxShadow: 'inset 2px 0 0 var(--accent)',
                              }
                            : undefined
                        }
                      >
                        <td className="py-1.5 px-2 text-center whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onToggleWatchlist(etf.ticker);
                            }}
                            className="p-1 rounded-[2px] hover:bg-[var(--bg-active)]"
                            aria-label={starred ? `移出自选 ${etf.ticker}` : `加入自选 ${etf.ticker}`}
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

                        <td className="py-1.5 pr-2 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono-num font-bold text-[var(--text-primary)] w-12 shrink-0 whitespace-nowrap">
                              {etf.ticker}
                            </span>
                            <span className="text-[var(--text-primary)] truncate max-w-[150px]">
                              {etf.name_zh}
                            </span>
                            {hasCustomW && (
                              <span
                                className="rounded-[2px] border px-1 py-0.2 font-mono-num text-[10px] shrink-0 whitespace-nowrap"
                                style={{
                                  backgroundColor: 'var(--accent-soft)',
                                  borderColor: 'var(--accent-border)',
                                  color: 'var(--accent)',
                                }}
                              >
                                {exposure.normalizedItemPct[etf.ticker]?.toFixed(0)}%
                              </span>
                            )}
                            {flags.slice(0, 2).map((f) => (
                              <span
                                key={f.key}
                                title={f.meta.tooltip}
                                className="hidden xl:inline-flex whitespace-nowrap rounded-[2px] px-1 py-0.2 text-[10px] shrink-0"
                                style={{
                                  backgroundColor: 'var(--bg-elevated)',
                                  color: 'var(--text-muted)',
                                }}
                              >
                                {f.meta.label}
                              </span>
                            ))}
                          </div>
                        </td>

                        <td className="py-1.5 px-2 whitespace-nowrap text-[11px] text-[var(--text-secondary)]">
                          <span className="font-mono-num text-[var(--text-muted)] mr-1">
                            {catMeta.layer}
                          </span>
                          {catMeta.short_zh}
                        </td>

                        <td className="py-1.5 px-2 text-right font-mono-num whitespace-nowrap text-[var(--text-primary)]">
                          ${formatPrice(etf.price)}
                        </td>

                        <td className="py-1.5 px-2 text-right whitespace-nowrap">
                          <PctText value={etf.ret['1d']} className="font-medium whitespace-nowrap" />
                        </td>

                        <td className="py-1.5 px-2 text-right font-mono-num whitespace-nowrap">
                          <span
                            style={{
                              color:
                                (etf.valuation.dd_52w ?? 0) <= -10
                                  ? 'var(--down)'
                                  : 'var(--text-secondary)',
                              fontWeight: (etf.valuation.dd_52w ?? 0) <= -10 ? 700 : 400,
                            }}
                            title={
                              etf.valuation.is_partial_52w
                                ? '上市未满 252 交易日，按已有高点计算回撤'
                                : undefined
                            }
                          >
                            {formatPct(etf.valuation.dd_52w, false)}
                            {etf.valuation.is_partial_52w ? '*' : ''}
                          </span>
                        </td>

                        <td className="py-1.5 px-2 text-right whitespace-nowrap">
                          <RangePositionBar value={etf.valuation.pos_52w} widthClass="w-14" />
                        </td>

                        <td
                          className="py-1.5 px-2 text-right font-mono-num whitespace-nowrap"
                          style={{ color: getDirectionColorVar(etf.valuation.ma200_dev) }}
                        >
                          {formatPct(etf.valuation.ma200_dev, true)}
                        </td>

                        <td className="py-1.5 px-2 text-center whitespace-nowrap">
                          <TrendBadge state={etf.valuation.trend_state} />
                        </td>

                        <td className="py-1.5 px-2 text-right whitespace-nowrap">
                          <RsiBadge rsi={etf.valuation.rsi_14} zone={etf.valuation.rsi_zone} />
                        </td>

                        <td className="py-1.5 pl-2 pr-3 whitespace-nowrap">
                          <span
                            title={dcaTip.summary}
                            className="inline-flex items-center whitespace-nowrap rounded-[2px] border px-1.5 py-0.5 text-[11px] font-medium"
                            style={{
                              backgroundColor: tipStyle.bg,
                              borderColor: tipStyle.border,
                              color: tipStyle.color,
                            }}
                          >
                            {dcaTip.badge}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Compact Zero-Overflow Rows */}
            <div className="md:hidden divide-y divide-[var(--border-hairline)]">
              <div className="px-3 py-2 bg-[var(--bg-subtle)] flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
                <span className="truncate">点选任意 ETF 立即跳转 K 线主图</span>
                <div className="relative inline-flex shrink-0 items-center">
                  <select
                    aria-label="移动端排序字段"
                    value={`${sortKey}:${sortDir}`}
                    onChange={(e) => {
                      const [k, d] = e.target.value.split(':') as [SortKey, 'asc' | 'desc'];
                      setSortKey(k);
                      setSortDir(d);
                    }}
                    className="appearance-none whitespace-nowrap rounded-[3px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] pl-2 pr-6 py-1 text-[11px] text-[var(--text-primary)]"
                  >
                    <option value="dd_52w:asc">52W回撤最深优先</option>
                    <option value="pos_52w:asc">52W水位最低优先</option>
                    <option value="ma200_dev:asc">200MA负乖离优先</option>
                    <option value="rsi_14:asc">RSI超卖优先</option>
                    <option value="ret_1d:desc">1D涨幅优先</option>
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-1.5 h-3 w-3 text-[var(--text-muted)]" />
                </div>
              </div>

              {filteredRows.map((etf) => {
                const starred = watchlistSet.has(etf.ticker);
                const isSelected = activeTicker === etf.ticker;
                const dcaTip = dcaSignalByTicker.get(etf.ticker)!;
                const tipStyle = getToneBadgeStyle(dcaTip.tone);
                return (
                  <div
                    key={etf.ticker}
                    onClick={() => onSelectTicker(etf.ticker, true)}
                    className="px-3 py-2.5 space-y-1.5 cursor-pointer hover:bg-[var(--bg-hover)]"
                    style={
                      isSelected
                        ? {
                            backgroundColor: 'var(--accent-soft)',
                            boxShadow: 'inset 2px 0 0 var(--accent)',
                          }
                        : undefined
                    }
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleWatchlist(etf.ticker);
                          }}
                          className="p-1 -ml-1 shrink-0"
                          aria-label={starred ? `移出自选 ${etf.ticker}` : `加入自选 ${etf.ticker}`}
                        >
                          <Star
                            className="h-3.5 w-3.5"
                            style={{
                              color: starred ? 'var(--amber)' : 'var(--text-muted)',
                              fill: starred ? 'var(--amber)' : 'transparent',
                            }}
                          />
                        </button>
                        <span className="font-mono-num text-xs font-bold text-[var(--text-primary)] shrink-0 whitespace-nowrap">
                          {etf.ticker}
                        </span>
                        <span className="text-xs text-[var(--text-secondary)] truncate">
                          {etf.name_zh}
                        </span>
                        <span
                          className="shrink-0 whitespace-nowrap rounded-[2px] border px-1 py-0.5 text-[10px] font-medium leading-none"
                          style={{
                            backgroundColor: tipStyle.bg,
                            borderColor: tipStyle.border,
                            color: tipStyle.color,
                          }}
                        >
                          {dcaTip.badge}
                        </span>
                      </div>

                      <div className="flex items-baseline gap-2 shrink-0 whitespace-nowrap">
                        <span className="font-mono-num text-xs font-semibold text-[var(--text-primary)] whitespace-nowrap">
                          ${formatPrice(etf.price)}
                        </span>
                        <PctText value={etf.ret['1d']} className="text-xs font-semibold whitespace-nowrap" />
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <div className="flex items-center gap-2 font-mono-num min-w-0 overflow-hidden whitespace-nowrap">
                        <span className="text-[var(--text-muted)] shrink-0 whitespace-nowrap">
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
                        <span className="text-[var(--text-muted)] shrink-0 whitespace-nowrap">
                          200MA{' '}
                          <span style={{ color: getDirectionColorVar(etf.valuation.ma200_dev) }}>
                            {formatPct(etf.valuation.ma200_dev, true)}
                          </span>
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 whitespace-nowrap">
                        <RangePositionBar value={etf.valuation.pos_52w} widthClass="w-9" />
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
