import { useMemo, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  GlobeLock,
  Settings2,
  Sparkles,
} from 'lucide-react';
import type {
  DailySnapshot,
  DashboardTab,
  EtfSnapshot,
  RrgQuadrant,
} from '../types/dashboard';
import {
  AI_BULLET_TAG_LABELS,
  CATEGORY_MAP,
  REGIME_META,
  RRG_QUADRANT_META,
  VIX_ZONE_META,
} from '../lib/metadata';
import {
  formatBp,
  formatPct,
  formatPrice,
  formatRvol,
  formatShortTime,
  formatSigned,
  getDirectionColorVar,
  selectTopAnomalies,
  selectTopNews,
} from '../lib/format';
import {
  PctText,
  QuadrantBadge,
  RangePositionBar,
  SectionHeader,
  TickerPill,
  VolumeActionBadge,
} from '../components/Primitives';

interface OverviewViewProps {
  snapshot: DailySnapshot;
  etfMap: Map<string, EtfSnapshot>;
  watchlist: string[];
  onOpenDrawer: (ticker: string) => void;
  onNavigateTab: (tab: DashboardTab) => void;
  onOpenWatchlistModal: () => void;
  onResetWatchlist: () => void;
}

const BELLWETHER_ETFS = ['SPY', 'QQQ', 'IWM', 'TLT', 'GLD'] as const;

const QUADRANT_ORDER: Record<RrgQuadrant, number> = {
  leading: 0,
  improving: 1,
  weakening: 2,
  lagging: 3,
};

export function OverviewView({
  snapshot,
  etfMap,
  watchlist,
  onOpenDrawer,
  onNavigateTab,
  onOpenWatchlistModal,
  onResetWatchlist,
}: OverviewViewProps) {
  const [showAllNews, setShowAllNews] = useState(false);

  const indexMap = useMemo(
    () => new Map(snapshot.market_regime.indices.map((idx) => [idx.ticker, idx])),
    [snapshot.market_regime.indices],
  );
  const vix = indexMap.get('^VIX');
  const tnx = indexMap.get('^TNX');

  const regimeMeta = REGIME_META[snapshot.market_regime.label];
  const regimeStyleMap = {
    up: { bg: 'var(--up-soft)', color: 'var(--up)', border: 'var(--up-border)' },
    down: { bg: 'var(--down-soft)', color: 'var(--down)', border: 'var(--down-border)' },
    amber: { bg: 'var(--amber-soft)', color: 'var(--amber-text)', border: 'var(--amber-border)' },
    neutral: {
      bg: 'var(--bg-elevated)',
      color: 'var(--text-secondary)',
      border: 'var(--border-subtle)',
    },
  };
  const regimeStyle = regimeStyleMap[regimeMeta.tone];

  const watchlistItems = useMemo(
    () => watchlist.map((t) => etfMap.get(t)).filter((e): e is EtfSnapshot => Boolean(e)),
    [watchlist, etfMap],
  );

  // Overview Top 6 Anomalies (max 2 per category)
  const topAnomalies = useMemo(
    () => selectTopAnomalies(snapshot.etfs, 6, 2),
    [snapshot.etfs],
  );

  // When fewer than 6 threshold anomalies trigger (e.g. quad witching / calm day),
  // pad up to 6 rows with highest-RVOL active core ETFs so the left panel stays visually balanced.
  const activeVolumeWatch = useMemo(() => {
    const need = Math.max(0, 6 - topAnomalies.length);
    if (need === 0) return [];
    const picked = new Set(topAnomalies.map((e) => e.ticker));
    return snapshot.etfs
      .filter(
        (e) =>
          e.pool === 'core' &&
          !picked.has(e.ticker) &&
          !e.flags.includes('ultra_low_vol_cash') &&
          !e.flags.includes('delisted_or_suspended') &&
          e.volume_flow.rvol !== null,
      )
      .sort((a, b) => {
        const ra = a.volume_flow.rvol ?? 0;
        const rb = b.volume_flow.rvol ?? 0;
        if (rb !== ra) return rb - ra;
        return (b.volume_flow.anomaly_score ?? 0) - (a.volume_flow.anomaly_score ?? 0);
      })
      .slice(0, need);
  }, [snapshot.etfs, topAnomalies]);

  // 11 Sectors RRG quick lookup
  const sectorItems = useMemo(() => {
    return snapshot.etfs
      .filter((e) => e.category === 'us_sectors')
      .sort((a, b) => {
        const qa = a.rrg?.quadrant ? QUADRANT_ORDER[a.rrg.quadrant] : 9;
        const qb = b.rrg?.quadrant ? QUADRANT_ORDER[b.rrg.quadrant] : 9;
        if (qa !== qb) return qa - qb;
        const rsa = a.rrg?.tail[a.rrg.tail.length - 1]?.rs ?? 0;
        const rsb = b.rrg?.tail[b.rrg.tail.length - 1]?.rs ?? 0;
        return rsb - rsa;
      });
  }, [snapshot.etfs]);

  const newsMap = useMemo(
    () => new Map(snapshot.news.map((n) => [n.id, n])),
    [snapshot.news],
  );

  const topNews = useMemo(
    () => selectTopNews(snapshot.news, etfMap, 5, 2),
    [snapshot.news, etfMap],
  );

  const displayedNews = showAllNews ? snapshot.news : topNews;

  const aiStatus = snapshot.meta.data_health.ai.status;
  const aiBadgeLabel =
    aiStatus === 'fallback_template_no_key'
      ? '零 Key 模板'
      : aiStatus === 'fallback_template_error'
        ? '模板降级'
        : snapshot.meta.data_health.ai.model;

  return (
    <div className="space-y-5">
      {/* 1. Macro Bellwether Strip */}
      <section aria-label="宏观风向标">
        <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2">
          {BELLWETHER_ETFS.map((ticker) => {
            const etf = etfMap.get(ticker);
            if (!etf) return null;
            return (
              <button
                key={ticker}
                type="button"
                onClick={() => onOpenDrawer(ticker)}
                className="terminal-panel p-2.5 text-left transition-colors duration-150 hover:bg-[var(--bg-hover)] hover:border-[var(--border-strong)]"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono-num text-xs font-bold text-[var(--text-primary)]">
                    {etf.ticker}
                  </span>
                  <span className="text-[11px] text-[var(--text-muted)] truncate">
                    {etf.name_zh}
                  </span>
                </div>
                <div className="mt-1.5 flex items-baseline justify-between gap-1">
                  <span className="font-mono-num text-sm font-semibold text-[var(--text-primary)]">
                    ${formatPrice(etf.price)}
                  </span>
                  <PctText value={etf.ret['1d']} className="text-xs font-medium" />
                </div>
              </button>
            );
          })}

          {/* ^VIX Spot Index (non-clickable) */}
          <div className="terminal-panel p-2.5" aria-label="VIX 恐慌指数">
            <div className="flex items-center justify-between gap-1">
              <span className="font-mono-num text-xs font-bold text-[var(--text-primary)]">
                ^VIX
              </span>
              {vix && (
                <span
                  className="rounded px-1.5 py-0.5 text-[10px] font-medium leading-none"
                  style={
                    VIX_ZONE_META[vix.level_zone].tone === 'ok'
                      ? { backgroundColor: 'var(--ok-soft)', color: 'var(--ok)' }
                      : VIX_ZONE_META[vix.level_zone].tone === 'amber'
                        ? { backgroundColor: 'var(--amber-soft)', color: 'var(--amber-text)' }
                        : VIX_ZONE_META[vix.level_zone].tone === 'danger'
                          ? { backgroundColor: 'var(--danger-soft)', color: 'var(--danger)' }
                          : {
                              backgroundColor: 'var(--bg-elevated)',
                              color: 'var(--text-secondary)',
                            }
                  }
                >
                  {VIX_ZONE_META[vix.level_zone].label}
                </span>
              )}
            </div>
            <div className="mt-1.5 flex items-baseline justify-between gap-1">
              <span className="font-mono-num text-sm font-semibold text-[var(--text-primary)]">
                {vix?.value !== null && vix?.value !== undefined ? vix.value.toFixed(2) : '—'}
              </span>
              <span
                className="font-mono-num text-xs font-medium"
                style={{ color: getDirectionColorVar(vix?.chg_abs) }}
              >
                {formatSigned(vix?.chg_abs, 2)}
              </span>
            </div>
          </div>

          {/* ^TNX 10Y Treasury Yield (bp change, non-clickable) */}
          <div className="terminal-panel p-2.5" aria-label="10Y 美债收益率">
            <div className="flex items-center justify-between gap-1">
              <span className="font-mono-num text-xs font-bold text-[var(--text-primary)]">
                ^TNX
              </span>
              <span className="text-[11px] text-[var(--text-muted)]">10Y 美债</span>
            </div>
            <div className="mt-1.5 flex items-baseline justify-between gap-1">
              <span className="font-mono-num text-sm font-semibold text-[var(--text-primary)]">
                {tnx?.value !== null && tnx?.value !== undefined ? `${tnx.value.toFixed(2)}%` : '—'}
              </span>
              <span
                className="font-mono-num text-xs font-medium"
                style={{ color: getDirectionColorVar(tnx?.chg_bp) }}
              >
                {formatBp(tnx?.chg_bp)}
              </span>
            </div>
          </div>

          {/* Market Regime Status Tile */}
          <button
            type="button"
            onClick={() => onNavigateTab('macro')}
            className="terminal-panel p-2.5 text-left transition-colors duration-150 hover:bg-[var(--bg-hover)] hover:border-[var(--border-strong)]"
            title={snapshot.market_regime.summary_tag}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-medium text-[var(--text-muted)]">市场状态</span>
              <span className="font-mono-num text-[11px] font-semibold text-[var(--text-secondary)]">
                {snapshot.market_regime.score.total > 0
                  ? `+${snapshot.market_regime.score.total}`
                  : snapshot.market_regime.score.total}
                /5
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-1">
              <span
                className="inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-semibold leading-none"
                style={{
                  backgroundColor: regimeStyle.bg,
                  color: regimeStyle.color,
                  borderColor: regimeStyle.border,
                }}
              >
                {regimeMeta.enLabel}
              </span>
              <span className="text-[11px] text-[var(--text-secondary)] truncate">
                {regimeMeta.label}
              </span>
            </div>
          </button>
        </div>
      </section>

      {/* 2. AI Morning Brief Card */}
      <section className="terminal-panel p-4" aria-label="AI 每日简报">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles
              className="h-4 w-4 shrink-0"
              strokeWidth={1.8}
              style={{ color: 'var(--accent)' }}
            />
            <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
              AI 收盘简报
            </h2>
            <span className="hidden sm:inline text-xs text-[var(--text-secondary)] truncate">
              {snapshot.market_regime.summary_tag}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span
              className="rounded border px-2 py-0.5 font-mono-num text-[11px]"
              style={{
                backgroundColor: snapshot.ai_brief.is_fallback
                  ? 'var(--bg-elevated)'
                  : 'var(--accent-soft)',
                borderColor: snapshot.ai_brief.is_fallback
                  ? 'var(--border-subtle)'
                  : 'var(--accent-border)',
                color: snapshot.ai_brief.is_fallback
                  ? 'var(--text-secondary)'
                  : 'var(--accent)',
              }}
            >
              {aiBadgeLabel}
            </span>
            <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
              {snapshot.meta.as_of_date}
            </span>
          </div>
        </div>

        <div className="divide-y divide-[var(--border-hairline)]">
          {snapshot.ai_brief.market_bullets.map((bullet, idx) => (
            <div key={idx} className="py-2.5 first:pt-3 last:pb-2.5 flex flex-col gap-1.5">
              <div className="flex items-start gap-2.5">
                <span
                  className="mt-0.5 shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {AI_BULLET_TAG_LABELS[bullet.tag]}
                </span>
                <p className="text-[13px] leading-relaxed text-[var(--text-primary)] max-w-[78ch]">
                  {bullet.text}
                </p>
              </div>
              {(bullet.tickers.length > 0 || bullet.evidence_news_ids.length > 0) && (
                <div className="flex flex-wrap items-center gap-1.5 pl-0 sm:pl-[62px]">
                  {bullet.tickers.map((t) => (
                    <TickerPill key={t} ticker={t} size="xs" onClick={onOpenDrawer} />
                  ))}
                  {bullet.evidence_news_ids.map((nid) => {
                    const n = newsMap.get(nid);
                    if (!n) return null;
                    return (
                      <a
                        key={nid}
                        href={n.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={`${n.source}: ${n.title_zh ?? n.title_en}`}
                        className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 font-mono-num text-[10px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] transition-colors"
                      >
                        [{nid} {n.source}]
                        <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="mt-1 pt-2.5 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
          <span>{snapshot.ai_brief.disclaimer}</span>
        </div>
      </section>

      {/* 3. Above-the-Fold Watchlist Strip */}
      <section aria-label="我的自选速览">
        <SectionHeader
          title={`我的自选速览 (${watchlistItems.length})`}
          subtitle="现价 · 今日涨跌 · 距 52W 高点 · 200MA 偏离 · 区间水位"
          right={
            <button
              type="button"
              onClick={onOpenWatchlistModal}
              className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
              }}
            >
              <Settings2 className="h-3.5 w-3.5" />
              管理 / 导入导出
            </button>
          }
        />

        {watchlistItems.length === 0 ? (
          <div className="terminal-panel p-5 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-[var(--text-secondary)]">
              当前未添加自选 ETF。添加关注的宽基、行业或定投标的后，可在此一屏监控估值位置与异动。
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onResetWatchlist}
                className="rounded-md border px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                style={{ borderColor: 'var(--border-strong)' }}
              >
                恢复默认 6 只
              </button>
              <button
                type="button"
                onClick={onOpenWatchlistModal}
                className="rounded-md px-3 py-1.5 text-xs font-semibold"
                style={{ backgroundColor: 'var(--accent)', color: 'var(--text-inverse)' }}
              >
                添加自选
              </button>
            </div>
          </div>
        ) : (
          <div className="flex gap-2.5 overflow-x-auto pb-1 snap-x lg:grid lg:grid-cols-3 xl:grid-cols-6 lg:overflow-visible lg:pb-0">
            {watchlistItems.map((etf) => (
              <button
                key={etf.ticker}
                type="button"
                onClick={() => onOpenDrawer(etf.ticker)}
                className="terminal-panel shrink-0 w-[212px] lg:w-auto snap-start p-3 text-left transition-colors duration-150 hover:bg-[var(--bg-hover)] hover:border-[var(--border-strong)]"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-baseline gap-1.5 min-w-0">
                    <span className="font-mono-num text-[13px] font-bold text-[var(--text-primary)]">
                      {etf.ticker}
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)] truncate">
                      {etf.name_zh}
                    </span>
                  </div>
                  <PctText value={etf.ret['1d']} className="text-xs font-semibold shrink-0" />
                </div>

                <div className="mt-2 flex items-baseline justify-between">
                  <span className="font-mono-num text-[15px] font-semibold text-[var(--text-primary)]">
                    ${formatPrice(etf.price)}
                  </span>
                  <RangePositionBar value={etf.valuation.pos_52w} widthClass="w-10" />
                </div>

                <div className="mt-2 pt-2 border-t border-[var(--border-hairline)] flex items-center justify-between text-[11px] font-mono-num">
                  <span className="text-[var(--text-muted)]">
                    52W{' '}
                    <span
                      style={{
                        color:
                          (etf.valuation.dd_52w ?? 0) <= -10
                            ? 'var(--down)'
                            : 'var(--text-secondary)',
                      }}
                    >
                      {formatPct(etf.valuation.dd_52w, false)}
                    </span>
                  </span>
                  <span className="text-[var(--text-muted)]">
                    200M{' '}
                    <span style={{ color: getDirectionColorVar(etf.valuation.ma200_dev) }}>
                      {formatPct(etf.valuation.ma200_dev, true)}
                    </span>
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      {/* 4. Two-Column Highlights: Anomalies Top 6 + 11 Sectors RRG Mini */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left: Anomalies Top 6 (max 2 per category) */}
        <div className="terminal-panel p-4 lg:col-span-6 flex flex-col">
          <SectionHeader
            title="今日量价异动 Top 6"
            subtitle="单类上限 2 席 · 按强度与波动综合排序"
            right={
              <button
                type="button"
                onClick={() => onNavigateTab('rotation')}
                className="inline-flex items-center gap-1 text-xs font-medium transition-colors hover:underline"
                style={{ color: 'var(--accent)' }}
              >
                查看全部
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            }
          />

          {topAnomalies.length === 0 && activeVolumeWatch.length === 0 ? (
            <div className="flex-1 flex items-center justify-center py-10 text-xs text-[var(--text-muted)]">
              当日全池量价平稳，暂无显著放量或异常波动标的。
            </div>
          ) : (
            <div className="flex-1 flex flex-col">
              {topAnomalies.length > 0 && (
                <div className="divide-y divide-[var(--border-hairline)]">
                  {topAnomalies.map((etf) => {
                    const cat = CATEGORY_MAP[etf.category];
                    return (
                      <button
                        key={etf.ticker}
                        type="button"
                        onClick={() => onOpenDrawer(etf.ticker)}
                        className="w-full py-2.5 px-1.5 -mx-1.5 rounded-md flex items-center justify-between gap-2 text-left transition-colors duration-100 hover:bg-[var(--bg-hover)]"
                      >
                        <div className="min-w-0 flex items-center gap-2">
                          <span className="font-mono-num text-xs font-bold text-[var(--text-primary)] w-11 shrink-0">
                            {etf.ticker}
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                              {etf.name_zh}
                            </div>
                            <div className="text-[11px] text-[var(--text-muted)]">
                              {cat.short_zh} · 量比 {formatRvol(etf.volume_flow.rvol)}
                              {etf.volume_flow.z_ret !== null
                                ? ` · 波动 ${etf.volume_flow.z_ret.toFixed(1)}x`
                                : ''}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <PctText
                            value={etf.ret['1d']}
                            className="text-xs font-semibold w-15 text-right"
                          />
                          <VolumeActionBadge action={etf.volume_flow.volume_action} />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {activeVolumeWatch.length > 0 && (
                <div className={topAnomalies.length > 0 ? 'mt-2 pt-2 border-t border-[var(--border-subtle)]' : ''}>
                  <div className="mb-1 flex items-center justify-between text-[11px] text-[var(--text-muted)]">
                    <span>量能活跃观察（未破阈值）</span>
                    <span className="font-mono-num">按 RVOL 排序</span>
                  </div>
                  <div className="divide-y divide-[var(--border-hairline)]">
                    {activeVolumeWatch.map((etf) => {
                      const cat = CATEGORY_MAP[etf.category];
                      return (
                        <button
                          key={etf.ticker}
                          type="button"
                          onClick={() => onOpenDrawer(etf.ticker)}
                          className="w-full py-2 px-1.5 -mx-1.5 rounded-md flex items-center justify-between gap-2 text-left transition-colors duration-100 hover:bg-[var(--bg-hover)]"
                        >
                          <div className="min-w-0 flex items-center gap-2">
                            <span className="font-mono-num text-xs font-semibold text-[var(--text-secondary)] w-11 shrink-0">
                              {etf.ticker}
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs text-[var(--text-secondary)] truncate">
                                {etf.name_zh}
                              </div>
                              <div className="text-[11px] text-[var(--text-muted)]">
                                {cat.short_zh} · 量比 {formatRvol(etf.volume_flow.rvol)}
                                {etf.volume_flow.z_ret !== null
                                  ? ` · 波动 ${etf.volume_flow.z_ret.toFixed(1)}x`
                                  : ''}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <PctText
                              value={etf.ret['1d']}
                              className="text-xs font-medium w-15 text-right"
                            />
                            <span
                              className="inline-flex items-center whitespace-nowrap rounded border px-1.5 py-0.5 text-[11px] font-medium leading-tight"
                              style={{
                                backgroundColor: 'var(--bg-subtle)',
                                borderColor: 'var(--border-subtle)',
                                color: 'var(--text-muted)',
                              }}
                            >
                              量能活跃
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: 11 Sectors RRG Mini Quick Lookup */}
        <div className="terminal-panel p-4 lg:col-span-6 flex flex-col">
          <SectionHeader
            title="11 大行业 RRG 轮动速查"
            subtitle="相对标普 500 强弱与动能象限"
            right={
              <button
                type="button"
                onClick={() => onNavigateTab('rotation')}
                className="inline-flex items-center gap-1 text-xs font-medium transition-colors hover:underline"
                style={{ color: 'var(--accent)' }}
              >
                6 组完整 RRG
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            }
          />

          <div className="divide-y divide-[var(--border-hairline)]">
            {sectorItems.map((etf) => {
              const rrg = etf.rrg;
              const lastPt = rrg?.tail[rrg.tail.length - 1];
              const transitioned =
                Boolean(rrg?.quadrant && rrg?.prev_quadrant && rrg.quadrant !== rrg.prev_quadrant);

              return (
                <button
                  key={etf.ticker}
                  type="button"
                  onClick={() => onOpenDrawer(etf.ticker)}
                  className="w-full py-1.5 px-1.5 -mx-1.5 rounded-md flex items-center justify-between gap-2 text-left transition-colors duration-100 hover:bg-[var(--bg-hover)]"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono-num text-xs font-bold text-[var(--text-primary)] w-11 shrink-0">
                      {etf.ticker}
                    </span>
                    <span className="text-xs text-[var(--text-primary)] truncate">
                      {etf.name_zh}
                    </span>
                    {transitioned && rrg?.prev_quadrant && rrg?.quadrant && (
                      <span
                        className="hidden sm:inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium shrink-0"
                        style={{
                          backgroundColor: 'var(--amber-soft)',
                          color: 'var(--amber-text)',
                        }}
                      >
                        {RRG_QUADRANT_META[rrg.prev_quadrant].label}
                        <ArrowRight className="h-2.5 w-2.5" />
                        {RRG_QUADRANT_META[rrg.quadrant].label}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2.5 shrink-0">
                    {lastPt && (
                      <span className="hidden sm:inline font-mono-num text-[11px] text-[var(--text-muted)]">
                        {lastPt.rs.toFixed(1)} / {lastPt.mom.toFixed(1)}
                      </span>
                    )}
                    {rrg?.quadrant && <QuadrantBadge quadrant={rrg.quadrant} compact />}
                    <PctText
                      value={etf.ret['1d']}
                      className="text-xs font-medium w-14 text-right"
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 5. Attributed News Top 5 */}
      <section className="terminal-panel p-4" aria-label="归因新闻">
        <SectionHeader
          title={showAllNews ? `全部归因新闻 (${snapshot.news.length})` : '归因新闻 Top 5'}
          subtitle="按置信度 · 标的异动强度 · 时间排序（同主标 ≤2 条）"
          right={
            snapshot.news.length > topNews.length ? (
              <button
                type="button"
                onClick={() => setShowAllNews((prev) => !prev)}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                {showAllNews ? (
                  <>
                    收起至 Top 5 <ChevronUp className="h-3.5 w-3.5" />
                  </>
                ) : (
                  <>
                    展开全部 {snapshot.news.length} 条 <ChevronDown className="h-3.5 w-3.5" />
                  </>
                )}
              </button>
            ) : null
          }
        />

        {displayedNews.length === 0 ? (
          <div className="py-8 text-center text-xs text-[var(--text-muted)]">
            当日暂无归因新闻数据。
          </div>
        ) : (
          <div className="divide-y divide-[var(--border-hairline)]">
            {displayedNews.map((item) => (
              <article key={item.id} className="py-3 first:pt-1 last:pb-1 space-y-1.5">
                <div className="flex items-start justify-between gap-3">
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group text-[13px] font-medium leading-snug text-[var(--text-primary)] hover:text-[var(--accent)] transition-colors"
                  >
                    <span>{item.title_zh ?? item.title_en}</span>
                    <ExternalLink className="inline-block ml-1.5 h-3 w-3 opacity-50 group-hover:opacity-100 align-middle" />
                  </a>
                  <span className="shrink-0 font-mono-num text-[11px] text-[var(--text-muted)]">
                    {formatShortTime(item.published_at)}
                  </span>
                </div>

                {item.summary_zh && (
                  <p className="text-xs leading-relaxed text-[var(--text-secondary)] max-w-[82ch]">
                    {item.summary_zh}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {item.tickers.map((t) => (
                    <TickerPill key={t} ticker={t} size="xs" onClick={onOpenDrawer} />
                  ))}
                  <span className="text-[11px] text-[var(--text-muted)] ml-1">{item.source}</span>
                  {item.requires_proxy && (
                    <span
                      className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px]"
                      style={{
                        backgroundColor: 'var(--bg-elevated)',
                        color: 'var(--text-muted)',
                      }}
                      title="外网聚合链接，国内网络环境可能需要代理访问"
                    >
                      <GlobeLock className="h-2.5 w-2.5" />
                      需代理
                    </span>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
