import {
  Calendar,
  ChevronDown,
  Moon,
  PanelRightClose,
  PanelRightOpen,
  QrCode,
  Search,
  Sun,
} from 'lucide-react';
import type {
  DailySnapshot,
  DashboardTab,
  EtfSnapshot,
  Manifest,
} from '../types/dashboard';
import { REGIME_META, VIX_ZONE_META } from '../lib/metadata';
import { formatBp, formatPrice } from '../lib/format';
import { useThemeTokens } from '../hooks/useThemeTokens';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { PctText } from './Primitives';

interface TvTopHeaderProps {
  activeTab: DashboardTab;
  onSelectTab: (tab: DashboardTab) => void;
  activeTicker: string;
  activeEtf: EtfSnapshot | null;
  snapshot: DailySnapshot | null;
  etfMap: Map<string, EtfSnapshot>;
  manifest: Manifest | null;
  selectedDate: string | null;
  onSelectDate: (date: string | null) => void;
  onSelectTicker: (ticker: string, jumpToTerminal?: boolean) => void;
  onOpenSearch: () => void;
  onOpenSyncModal: () => void;
  watchlistCollapsed: boolean;
  onToggleWatchlistCollapse: () => void;
}

function TvGeometricMark() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect
        x="1"
        y="1"
        width="22"
        height="22"
        rx="4"
        fill="var(--bg-elevated)"
        stroke="var(--border-strong)"
        strokeWidth="1"
      />
      {/* Candlestick & geometric TV bar mark */}
      <line x1="7" y1="5.5" x2="7" y2="18.5" stroke="var(--accent)" strokeWidth="1.5" />
      <rect x="5.4" y="8" width="3.2" height="7" rx="0.8" fill="var(--accent)" />
      <line x1="12.5" y1="7" x2="12.5" y2="18" stroke="var(--text-secondary)" strokeWidth="1.4" />
      <rect x="11" y="10" width="3" height="5" rx="0.8" fill="var(--text-secondary)" />
      <line x1="17.5" y1="4.5" x2="17.5" y2="16.5" stroke="var(--up)" strokeWidth="1.5" />
      <rect x="15.9" y="6.5" width="3.2" height="7.5" rx="0.8" fill="var(--up)" />
    </svg>
  );
}

export function TvTopHeader({
  activeTab,
  onSelectTab,
  activeTicker,
  activeEtf,
  snapshot,
  etfMap,
  manifest,
  selectedDate,
  onSelectDate,
  onSelectTicker,
  onOpenSearch,
  onOpenSyncModal,
  watchlistCollapsed,
  onToggleWatchlistCollapse,
}: TvTopHeaderProps) {
  const { theme, toggleTheme, colorConvention, toggleColorConvention } = useThemeTokens();
  const isCompact = useMediaQuery('(max-width: 639px)');
  const isDesktop = useMediaQuery('(min-width: 768px)');

  const effectiveDate = selectedDate ?? manifest?.latest_date ?? '';
  const isHistorical = Boolean(manifest && selectedDate && selectedDate !== manifest.latest_date);

  const spy = etfMap.get('SPY');
  const qqq = etfMap.get('QQQ');
  const regime = snapshot?.market_regime ?? null;
  const vix = regime?.indices.find((i) => i.ticker === '^VIX') ?? null;
  const tnx = regime?.indices.find((i) => i.ticker === '^TNX') ?? null;
  const dgs10Fallback = regime?.macro_series.find((m) => m.id === 'dgs10') ?? null;
  const tnxVal = tnx?.value ?? dgs10Fallback?.value ?? null;
  const spread10y3m = regime?.spread_10y_3m_pct ?? null;

  const vixMeta = VIX_ZONE_META[vix?.level_zone ?? 'normal'];
  const regimeMeta = regime ? REGIME_META[regime.label] : null;
  const regimeScore = regime?.score.total ?? 0;

  const vixToneStyle =
    vixMeta.tone === 'ok'
      ? { bg: 'var(--ok-soft)', color: 'var(--ok)' }
      : vixMeta.tone === 'amber'
        ? { bg: 'var(--amber-soft)', color: 'var(--amber-text)' }
        : vixMeta.tone === 'danger'
          ? { bg: 'var(--danger-soft)', color: 'var(--danger)' }
          : { bg: 'var(--bg-elevated)', color: 'var(--text-secondary)' };

  const regimeToneStyle =
    regimeMeta?.tone === 'up'
      ? { bg: 'var(--up-soft)', color: 'var(--up)', border: 'var(--up-border)' }
      : regimeMeta?.tone === 'down'
        ? { bg: 'var(--down-soft)', color: 'var(--down)', border: 'var(--down-border)' }
        : regimeMeta?.tone === 'amber'
          ? { bg: 'var(--amber-soft)', color: 'var(--amber-text)', border: 'var(--amber-border)' }
          : {
              bg: 'var(--bg-elevated)',
              color: 'var(--text-secondary)',
              border: 'var(--border-subtle)',
            };

  return (
    <header
      className="sticky top-0 z-30 h-11 shrink-0 border-b select-none"
      style={{
        backgroundColor: 'var(--bg-topbar)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      <div className="flex h-full w-full items-center justify-between gap-1.5 px-2 sm:px-2.5">
        {/* Left: Geometric TV Brand + Active Symbol Quick-Search Trigger */}
        <div className="flex min-w-0 items-center gap-1.5">
          <button
            id="tv-brand-home"
            type="button"
            onClick={() => onSelectTab('terminal')}
            className="flex shrink-0 items-center gap-1.5 rounded-[4px] px-1 py-1 transition-colors hover:bg-[var(--bg-hover)]"
            title="MGETF 看盘工作台"
            aria-label="MGETF 回到看盘工作台"
          >
            <TvGeometricMark />
            <span className="hidden xl:inline text-[13px] font-bold tracking-[-0.02em] text-[var(--text-primary)]">
              MGETF
            </span>
          </button>

          <span
            className="h-4 w-px shrink-0"
            style={{ backgroundColor: 'var(--border-subtle)' }}
            aria-hidden="true"
          />

          <button
            id="tv-top-symbol-search"
            type="button"
            onClick={onOpenSearch}
            className="flex h-7 min-w-0 items-center gap-1.5 rounded-[4px] border px-2 text-xs transition-colors duration-120 hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] active:scale-[0.99]"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
            title="快速搜索 128 只美股 ETF (Ctrl+K)"
            aria-label="打开 ETF 搜索面板 (Ctrl+K)"
          >
            <Search className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" strokeWidth={2} />
            <span className="font-mono-num shrink-0 whitespace-nowrap text-[12px] font-bold text-[var(--text-primary)]">
              {activeTicker || 'SPY'}
            </span>
            {activeEtf && (
              <span className="max-w-[68px] sm:max-w-[84px] lg:max-w-[110px] truncate text-[11px] text-[var(--text-secondary)]">
                {activeEtf.name_zh}
              </span>
            )}
            <kbd
              className="hidden lg:inline-flex shrink-0 items-center rounded-[2px] border px-1 py-0 font-mono-num text-[10px] leading-[15px]"
              style={{
                backgroundColor: 'var(--bg-surface)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-muted)',
              }}
            >
              Ctrl K
            </kbd>
          </button>
        </div>

        {/* Center: Persistent Horizontally Scrollable Macro Ticker Tape (>=640px) */}
        {!isCompact && (
        <div
          className="flex-1 min-w-0 overflow-x-auto no-scrollbar flex items-center gap-0.5 px-1"
          aria-label="全球宏观指数常驻行情条"
        >
          {!snapshot ? (
            <div className="flex items-center gap-2 px-1">
              <div className="skeleton-box h-5 w-24" />
              <div className="skeleton-box h-5 w-24 hidden sm:block" />
              <div className="skeleton-box h-5 w-28 hidden md:block" />
              <div className="skeleton-box h-5 w-28 hidden lg:block" />
            </div>
          ) : (
            <>
              {/* 1. SPY */}
              <button
                type="button"
                onClick={() => onSelectTicker('SPY', true)}
                className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-[3px] px-1.5 text-[11px] transition-colors hover:bg-[var(--bg-hover)]"
                style={
                  activeTab === 'terminal' && activeTicker === 'SPY'
                    ? { backgroundColor: 'var(--bg-elevated)' }
                    : undefined
                }
                title="点击加载 SPY 标普500 K线图"
              >
                <span className="font-mono-num font-bold text-[var(--text-primary)]">SPY</span>
                <span className="font-mono-num text-[var(--text-secondary)]">
                  {formatPrice(spy?.price)}
                </span>
                <PctText value={spy?.ret['1d']} className="font-semibold" />
              </button>

              <span
                className="h-3.5 w-px shrink-0"
                style={{ backgroundColor: 'var(--border-hairline)' }}
              />

              {/* 2. QQQ */}
              <button
                type="button"
                onClick={() => onSelectTicker('QQQ', true)}
                className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-[3px] px-1.5 text-[11px] transition-colors hover:bg-[var(--bg-hover)]"
                style={
                  activeTab === 'terminal' && activeTicker === 'QQQ'
                    ? { backgroundColor: 'var(--bg-elevated)' }
                    : undefined
                }
                title="点击加载 QQQ 纳指100 K线图"
              >
                <span className="font-mono-num font-bold text-[var(--text-primary)]">QQQ</span>
                <span className="font-mono-num text-[var(--text-secondary)]">
                  {formatPrice(qqq?.price)}
                </span>
                <PctText value={qqq?.ret['1d']} className="font-semibold" />
              </button>

              <span
                className="h-3.5 w-px shrink-0"
                style={{ backgroundColor: 'var(--border-hairline)' }}
              />

              {/* 3. VIX Fear Gauge */}
              <button
                type="button"
                onClick={() => onSelectTab('macro')}
                className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-[3px] px-1.5 text-[11px] transition-colors hover:bg-[var(--bg-hover)]"
                title="点击查看 VIX 恐慌锚与宏观温度详情"
              >
                <span className="font-mono-num font-semibold text-[var(--text-secondary)]">
                  VIX
                </span>
                <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                  {vix?.value !== null && vix?.value !== undefined ? vix.value.toFixed(2) : '—'}
                </span>
                <span
                  className="rounded-[2px] px-1 py-0.5 text-[10px] font-medium leading-none"
                  style={{ backgroundColor: vixToneStyle.bg, color: vixToneStyle.color }}
                >
                  {vixMeta.label}
                </span>
              </button>

              <span
                className="h-3.5 w-px shrink-0"
                style={{ backgroundColor: 'var(--border-hairline)' }}
              />

              {/* 4. 10Y US Treasury Yield */}
              <button
                type="button"
                onClick={() => onSelectTab('macro')}
                className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-[3px] px-1.5 text-[11px] transition-colors hover:bg-[var(--bg-hover)]"
                title="点击查看 10Y 美债无风险利率与宏观曲线"
              >
                <span className="text-[var(--text-secondary)]">10Y美债</span>
                <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                  {tnxVal !== null && Number.isFinite(tnxVal) ? `${tnxVal.toFixed(2)}%` : '—'}
                </span>
                {tnx?.chg_bp !== null && tnx?.chg_bp !== undefined && (
                  <span
                    className="font-mono-num text-[10px]"
                    style={{
                      color:
                        Math.abs(tnx.chg_bp) < 0.5
                          ? 'var(--text-muted)'
                          : tnx.chg_bp > 0
                            ? 'var(--amber-text)'
                            : 'var(--cyan)',
                    }}
                  >
                    {formatBp(tnx.chg_bp)}
                  </span>
                )}
              </button>

              <span
                className="h-3.5 w-px shrink-0"
                style={{ backgroundColor: 'var(--border-hairline)' }}
              />

              {/* 5. 10Y-3M Yield Spread */}
              <button
                type="button"
                onClick={() => onSelectTab('macro')}
                className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-[3px] px-1.5 text-[11px] transition-colors hover:bg-[var(--bg-hover)]"
                title="10Y-3M 美债期限利差（负值代表曲线倒挂）"
              >
                <span className="text-[var(--text-secondary)]">10Y-3M利差</span>
                <span
                  className="font-mono-num font-semibold"
                  style={{
                    color:
                      spread10y3m === null
                        ? 'var(--text-muted)'
                        : spread10y3m < 0
                          ? 'var(--amber-text)'
                          : 'var(--text-primary)',
                  }}
                >
                  {spread10y3m !== null && Number.isFinite(spread10y3m)
                    ? `${spread10y3m > 0 ? '+' : ''}${spread10y3m.toFixed(2)}%`
                    : '—'}
                </span>
              </button>

              <span
                className="h-3.5 w-px shrink-0"
                style={{ backgroundColor: 'var(--border-hairline)' }}
              />

              {/* 6. Market Regime Temperature */}
              {regimeMeta && (
                <button
                  type="button"
                  onClick={() => onSelectTab('macro')}
                  className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-[3px] px-1.5 text-[11px] transition-colors hover:bg-[var(--bg-hover)]"
                  title="点击进入宏观温度与每日早报"
                >
                  <span className="text-[var(--text-secondary)]">市场温度</span>
                  <span
                    className="inline-flex items-center gap-1 rounded-[3px] border px-1.5 py-0.5 text-[10px] font-semibold leading-none"
                    style={{
                      backgroundColor: regimeToneStyle.bg,
                      borderColor: regimeToneStyle.border,
                      color: regimeToneStyle.color,
                    }}
                  >
                    <span>{regimeMeta.enLabel}</span>
                    <span>·</span>
                    <span>{regimeMeta.label}</span>
                    <span className="font-mono-num">
                      ({regimeScore > 0 ? `+${regimeScore}` : regimeScore})
                    </span>
                  </span>
                </button>
              )}
            </>
          )}
        </div>
        )}

        {/* Right: 60D Historical Replay + Desktop/Tablet Utility Controls */}
        <div className="flex items-center gap-1 shrink-0">
          {/* 60-Day Historical Replay Date Selector */}
          {manifest && manifest.available_dates.length > 0 && (
            <div className="relative flex items-center">
              <Calendar
                className="pointer-events-none absolute left-1.5 h-3 w-3"
                strokeWidth={1.9}
                style={{ color: isHistorical ? 'var(--amber)' : 'var(--text-muted)' }}
              />
              <select
                id="tv-history-date-select"
                aria-label="选择 60 日历史快照复盘日期"
                value={effectiveDate}
                onChange={(e) => {
                  const next = e.target.value;
                  onSelectDate(next === manifest.latest_date ? null : next);
                }}
                className="h-7 appearance-none rounded-[4px] border pl-5 pr-4 font-mono-num text-[11px] font-medium transition-colors duration-120 hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)]"
                style={{
                  backgroundColor: isHistorical ? 'var(--amber-soft)' : 'var(--bg-subtle)',
                  borderColor: isHistorical ? 'var(--amber-border)' : 'var(--border-subtle)',
                  color: isHistorical ? 'var(--amber-text)' : 'var(--text-secondary)',
                }}
              >
                {manifest.available_dates.map((d, idx) => (
                  <option
                    key={d}
                    value={d}
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {isCompact ? d.slice(5) : idx === 0 ? `${d} 最新` : d}
                  </option>
                ))}
              </select>
              <ChevronDown
                className="pointer-events-none absolute right-1 h-3 w-3 text-[var(--text-muted)]"
                strokeWidth={2}
              />
            </div>
          )}

          {/* Cross-Device Offline QR Sync Button (hidden on <640px mobile; accessible via Watchlist & Valuation panes) */}
          {!isCompact && (
            <button
              id="tv-top-sync-btn"
              type="button"
              onClick={onOpenSyncModal}
              className="tv-btn !h-7 !px-2 border"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
              title="离线二维码跨端同步自选与仓位配置"
              aria-label="跨端同步与自选管理"
            >
              <QrCode className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" strokeWidth={1.9} />
              <span className="hidden lg:inline text-[11px]">跨端同步</span>
            </button>
          )}

          {/* Green-Up / Red-Up Convention Toggle (compact icon-only on <640px, hidden label at 390px) */}
          <button
            id="tv-top-color-convention-btn"
            type="button"
            onClick={toggleColorConvention}
            className="tv-btn !h-7 w-7 !px-0 sm:w-auto sm:!px-2 border"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-primary)',
            }}
            title={
              colorConvention === 'us'
                ? '当前：美股绿涨红跌（点击切换 A 股红涨绿跌）'
                : '当前：中式红涨绿跌（点击切换美股绿涨红跌）'
            }
            aria-label="切换绿涨红跌与红涨绿跌"
          >
            <span className="flex items-center gap-0.5" aria-hidden="true">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: 'var(--up)' }}
              />
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: 'var(--down)' }}
              />
            </span>
            <span className="hidden sm:inline text-[11px] font-medium whitespace-nowrap">
              {colorConvention === 'us' ? '美绿' : '中红'}
            </span>
          </button>

          {/* Dark / Light Theme Toggle */}
          <button
            id="tv-top-theme-btn"
            type="button"
            onClick={toggleTheme}
            className="tv-btn !h-7 w-7 !px-0 border"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-subtle)',
              color: 'var(--text-secondary)',
            }}
            title={theme === 'dark' ? '切换 TV 亮白主题' : '切换 TV 暗黑主题'}
            aria-label={theme === 'dark' ? '切换亮白主题' : '切换暗黑主题'}
          >
            {theme === 'dark' ? (
              <Sun className="h-3.5 w-3.5" strokeWidth={1.9} />
            ) : (
              <Moon className="h-3.5 w-3.5" strokeWidth={1.9} />
            )}
          </button>

          {/* Desktop Right-Watchlist Collapse / Expand Toggle (>=768px only) */}
          {isDesktop && (
            <button
              id="tv-top-watchlist-toggle-btn"
              type="button"
              data-active={!watchlistCollapsed}
              onClick={onToggleWatchlistCollapse}
              className="tv-btn !h-7 w-7 !px-0 border"
              style={
                !watchlistCollapsed
                  ? undefined
                  : {
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: 'var(--border-subtle)',
                      color: 'var(--text-secondary)',
                    }
              }
              title={watchlistCollapsed ? '展开右侧报价栏' : '收起右侧报价栏'}
              aria-label={watchlistCollapsed ? '展开右侧报价栏' : '收起右侧报价栏'}
              aria-pressed={!watchlistCollapsed}
            >
              {watchlistCollapsed ? (
                <PanelRightOpen className="h-3.5 w-3.5" strokeWidth={1.9} />
              ) : (
                <PanelRightClose className="h-3.5 w-3.5" strokeWidth={1.9} />
              )}
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
