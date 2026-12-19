import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Calendar,
  ChevronDown,
  Compass,
  Globe2,
  LayoutGrid,
  Moon,
  Search,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import type { DashboardTab, DataHealth, Manifest, SnapshotMeta } from '../types/dashboard';
import { DASHBOARD_TABS } from '../lib/metadata';
import { useThemeTokens } from '../hooks/useThemeTokens';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { formatShortTime } from '../lib/format';

interface TopNavProps {
  activeTab: DashboardTab;
  onSelectTab: (tab: DashboardTab) => void;
  manifest: Manifest | null;
  selectedDate: string | null;
  onSelectDate: (date: string | null) => void;
  meta: SnapshotMeta | null;
  onOpenSearch: () => void;
}

const TAB_ICONS: Record<DashboardTab, typeof LayoutGrid> = {
  overview: LayoutGrid,
  macro: Globe2,
  rotation: Compass,
  valuation: SlidersHorizontal,
};

function BrandMark() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect
        width="32"
        height="32"
        rx="7"
        fill="var(--bg-elevated)"
        stroke="var(--border-strong)"
        strokeWidth="1.5"
      />
      <path
        d="M7.5 22V10.5L13 17L18.5 10.5V22"
        stroke="var(--accent)"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="24" cy="11.5" r="2.6" fill="var(--up)" />
    </svg>
  );
}

function getSubsystemBadge(status: string): { label: string; tone: 'ok' | 'amber' | 'muted' } {
  switch (status) {
    case 'ok':
      return { label: '正常', tone: 'ok' };
    case 'zero_key_treasury':
      return { label: '财政部免Key', tone: 'ok' };
    case 'zero_key_rss':
      return { label: '免Key RSS', tone: 'ok' };
    case 'fallback_template_no_key':
      return { label: '零Key模板', tone: 'ok' };
    case 'fallback_model':
      return { label: '备模型接管', tone: 'ok' };
    case 'partial_stale':
    case 'partial_proxy':
    case 'partial':
    case 'stale':
      return { label: '部分滞后', tone: 'amber' };
    case 'fallback_template_error':
      return { label: 'AI异常降级', tone: 'amber' };
    case 'empty':
      return { label: '暂缺', tone: 'amber' };
    case 'unavailable':
      return { label: '暂不可用', tone: 'muted' };
    default:
      return { label: status, tone: 'muted' };
  }
}

function HealthPopoverContent({ meta }: { meta: SnapshotMeta }) {
  const h: DataHealth = meta.data_health;
  const rows = [
    {
      name: '行情报价',
      detail: `${h.quotes.coverage} · 核心 ${h.quotes.core_fresh}/${h.quotes.core_total}`,
      badge: getSubsystemBadge(h.quotes.status),
    },
    {
      name: '宏观利率锚',
      detail: `数据源 ${h.macro.source.toUpperCase()}`,
      badge: getSubsystemBadge(h.macro.status),
    },
    {
      name: 'ICI 周度资金',
      detail: h.flows_ici.week_ending ? `截至 ${h.flows_ici.week_ending}` : '无有效周期',
      badge: getSubsystemBadge(h.flows_ici.status),
    },
    {
      name: 'Farside 加密流向',
      detail: h.flows_farside.flow_as_of_date
        ? `截至 ${h.flows_farside.flow_as_of_date}`
        : '无有效日期',
      badge: getSubsystemBadge(h.flows_farside.status),
    },
    {
      name: '归因新闻',
      detail: `${h.news.count} 条 (${h.news.sources.length} 源)`,
      badge: getSubsystemBadge(h.news.status),
    },
    {
      name: 'AI 早报引擎',
      detail: h.ai.model,
      badge: getSubsystemBadge(h.ai.status),
    },
  ];

  const overallTitle =
    h.overall === 'healthy'
      ? '满血健康'
      : h.overall === 'zero_key_ok'
        ? '零 Key 完备运行'
        : '部分子系统降级';

  return (
    <div
      className="fixed right-3 top-14 z-50 w-[min(340px,calc(100vw-24px))] rounded-xl border p-3.5 animate-fade-in"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-strong)',
        boxShadow: 'var(--shadow-popover)',
      }}
      role="dialog"
      aria-label="数据健康状态详情"
    >
      <div className="flex items-center justify-between pb-2.5 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-2">
          <span
            className="h-2 w-2 rounded-full"
            style={{
              backgroundColor: h.overall === 'degraded' ? 'var(--amber)' : 'var(--ok)',
            }}
          />
          <span className="text-sm font-semibold text-[var(--text-primary)]">{overallTitle}</span>
        </div>
        <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
          v{meta.schema_version}
        </span>
      </div>

      <div className="mt-2.5 space-y-1.5">
        {rows.map((row) => {
          const pillStyle =
            row.badge.tone === 'ok'
              ? { bg: 'var(--ok-soft)', color: 'var(--ok)' }
              : row.badge.tone === 'amber'
                ? { bg: 'var(--amber-soft)', color: 'var(--amber-text)' }
                : { bg: 'var(--bg-elevated)', color: 'var(--text-muted)' };
          return (
            <div
              key={row.name}
              className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-xs"
              style={{ backgroundColor: 'var(--bg-subtle)' }}
            >
              <div className="min-w-0">
                <div className="font-medium text-[var(--text-primary)]">{row.name}</div>
                <div className="text-[11px] text-[var(--text-muted)] truncate font-mono-num">
                  {row.detail}
                </div>
              </div>
              <span
                className="shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium"
                style={{ backgroundColor: pillStyle.bg, color: pillStyle.color }}
              >
                {row.badge.label}
              </span>
            </div>
          );
        })}
      </div>

      <div className="mt-3 pt-2.5 border-t border-[var(--border-subtle)] flex items-center justify-between text-[11px] text-[var(--text-muted)] font-mono-num">
        <span>收盘日 {meta.as_of_date}</span>
        <span>生成 {formatShortTime(meta.generated_at)}</span>
      </div>

      {meta.stale_tickers.length > 0 && (
        <div
          className="mt-2 rounded-md border px-2.5 py-1.5 text-[11px]"
          style={{
            backgroundColor: 'var(--amber-soft)',
            borderColor: 'var(--amber-border)',
            color: 'var(--amber-text)',
          }}
        >
          滞后标的（{meta.stale_tickers.length}）：
          {meta.stale_tickers
            .slice(0, 8)
            .map((s) => `${s.ticker}(${s.stale_days}d)`)
            .join(' · ')}
          {meta.stale_tickers.length > 8 ? ' ...' : ''}
        </div>
      )}
    </div>
  );
}

export function TopNav({
  activeTab,
  onSelectTab,
  manifest,
  selectedDate,
  onSelectDate,
  meta,
  onOpenSearch,
}: TopNavProps) {
  const { theme, toggleTheme, colorConvention, toggleColorConvention } = useThemeTokens();
  const isCompactViewport = useMediaQuery('(max-width: 639px)');
  const [healthOpen, setHealthOpen] = useState(false);
  const popoverTriggerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!healthOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (popoverTriggerRef.current && !popoverTriggerRef.current.contains(e.target as Node)) {
        setHealthOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setHealthOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [healthOpen]);

  const effectiveDate = selectedDate ?? manifest?.latest_date ?? '';
  const isHistorical = Boolean(manifest && selectedDate && selectedDate !== manifest.latest_date);
  const overallHealth = meta?.data_health.overall ?? 'healthy';
  const healthDotColor = overallHealth === 'degraded' ? 'var(--amber)' : 'var(--ok)';

  return (
    <>
      <header
        className="sticky top-0 z-40 h-13 md:h-14 border-b backdrop-blur-md transition-colors duration-150"
        style={{
          backgroundColor: 'var(--bg-topbar)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-2 px-3 sm:px-5">
          {/* Left: Brand + Desktop Navigation */}
          <div className="flex items-center gap-3 md:gap-4 shrink-0">
            <button
              type="button"
              onClick={() => onSelectTab('overview')}
              className="flex items-center gap-1.5 sm:gap-2 text-left shrink-0 focus-visible:rounded-md"
              aria-label="MGETF 回到总览"
            >
              <BrandMark />
              <div className="flex items-baseline gap-1.5">
                <span className="text-[14px] sm:text-[15px] font-bold tracking-[-0.02em] text-[var(--text-primary)] whitespace-nowrap">
                  MGETF
                </span>
                <span className="hidden xl:inline text-[11px] font-medium text-[var(--text-muted)] whitespace-nowrap">
                  美股 ETF 终端
                </span>
              </div>
            </button>

            <nav className="hidden md:flex items-center gap-0.5 rounded-lg p-0.5 border border-[var(--border-subtle)] bg-[var(--bg-subtle)]" aria-label="主导航">
              {DASHBOARD_TABS.map((t) => {
                const isActive = activeTab === t.id;
                const Icon = TAB_ICONS[t.id];
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onSelectTab(t.id)}
                    className="flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors duration-150"
                    style={
                      isActive
                        ? {
                            backgroundColor: 'var(--bg-elevated)',
                            color: 'var(--text-primary)',
                          }
                        : {
                            backgroundColor: 'transparent',
                            color: 'var(--text-secondary)',
                          }
                    }
                    aria-current={isActive ? 'page' : undefined}
                  >
                    <Icon
                      className="h-3.5 w-3.5 shrink-0"
                      strokeWidth={1.8}
                      style={{ color: isActive ? 'var(--accent)' : 'var(--text-muted)' }}
                    />
                    {t.label}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Right: Search, Date Selector, Health Light, Convention, Theme */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            {/* Quick Search */}
            <button
              type="button"
              onClick={onOpenSearch}
              className="flex h-8 w-8 sm:w-auto items-center justify-center sm:justify-start gap-2 rounded-lg border px-0 sm:px-2.5 text-xs transition-colors duration-150 hover:bg-[var(--bg-hover)]"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
              aria-label="搜索 128 只 ETF (Ctrl+K)"
            >
              <Search className="h-3.5 w-3.5 text-[var(--text-muted)]" strokeWidth={1.8} />
              <span className="hidden lg:inline">搜索 ETF...</span>
              <kbd
                className="hidden sm:inline-flex items-center rounded border px-1 py-0.2 font-mono-num text-[10px]"
                style={{
                  backgroundColor: 'var(--bg-surface)',
                  borderColor: 'var(--border-subtle)',
                  color: 'var(--text-muted)',
                }}
              >
                Ctrl K
              </kbd>
            </button>

            {/* 60-Day History Selector */}
            {manifest && manifest.available_dates.length > 0 && (
              <div className="relative flex items-center">
                <Calendar
                  className="pointer-events-none absolute left-2 h-3.5 w-3.5"
                  strokeWidth={1.8}
                  style={{ color: isHistorical ? 'var(--amber)' : 'var(--text-muted)' }}
                />
                <select
                  aria-label="选择历史快照日期"
                  value={effectiveDate}
                  onChange={(e) => {
                    const next = e.target.value;
                    onSelectDate(next === manifest.latest_date ? null : next);
                  }}
                  className="h-8 appearance-none rounded-lg border pl-6 pr-5 sm:pl-7 sm:pr-6 font-mono-num text-[11px] sm:text-xs font-medium transition-colors duration-150 hover:bg-[var(--bg-hover)]"
                  style={{
                    backgroundColor: isHistorical ? 'var(--amber-soft)' : 'var(--bg-subtle)',
                    borderColor: isHistorical ? 'var(--amber-border)' : 'var(--border-subtle)',
                    color: isHistorical ? 'var(--amber-text)' : 'var(--text-primary)',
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
                      {isCompactViewport ? d.slice(5) : idx === 0 ? `${d} (最新)` : d}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="pointer-events-none absolute right-1.5 h-3 w-3 text-[var(--text-muted)]"
                  strokeWidth={2}
                />
              </div>
            )}

            {/* Health Light Popover */}
            <div ref={popoverTriggerRef} className="relative">
              <button
                type="button"
                onClick={() => setHealthOpen((prev) => !prev)}
                className="flex h-8 w-7 sm:w-auto items-center justify-center gap-1.5 rounded-lg border px-0 sm:px-2 text-xs font-medium transition-colors duration-150 hover:bg-[var(--bg-hover)]"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: healthOpen ? 'var(--border-strong)' : 'var(--border-subtle)',
                  color: 'var(--text-secondary)',
                }}
                aria-label="查看数据健康状态"
                aria-expanded={healthOpen}
              >
                <span
                  className="h-2 w-2 rounded-full shrink-0"
                  style={{ backgroundColor: healthDotColor }}
                />
                <Activity
                  className="h-3.5 w-3.5 hidden sm:block text-[var(--text-muted)]"
                  strokeWidth={1.8}
                />
              </button>
              {healthOpen && meta && <HealthPopoverContent meta={meta} />}
            </div>

            {/* US/CN Color Convention Toggle */}
            <button
              type="button"
              onClick={toggleColorConvention}
              className="flex h-8 items-center gap-1.5 rounded-lg border px-1.5 sm:px-2 text-xs font-medium transition-colors duration-150 hover:bg-[var(--bg-hover)]"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-primary)',
              }}
              title={colorConvention === 'us' ? '当前美股习惯：绿涨红跌（点击切换中式红涨绿跌）' : '当前中式习惯：红涨绿跌（点击切换美股绿涨红跌）'}
              aria-label="切换涨跌配色习惯"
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
              <span className="hidden sm:inline">
                {colorConvention === 'us' ? '美绿' : '中红'}
              </span>
            </button>

            {/* Dark/Light Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              className="flex h-8 w-8 items-center justify-center rounded-lg border transition-colors duration-150 hover:bg-[var(--bg-hover)]"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-subtle)',
                color: 'var(--text-secondary)',
              }}
              title={theme === 'dark' ? '切换浅色模式' : '切换深色模式'}
              aria-label={theme === 'dark' ? '切换浅色模式' : '切换深色模式'}
            >
              {theme === 'dark' ? (
                <Sun className="h-3.5 w-3.5" strokeWidth={1.8} />
              ) : (
                <Moon className="h-3.5 w-3.5" strokeWidth={1.8} />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Fixed Bottom 4-Tab Navigation (>=52px + safe-area) */}
      <nav
        className="fixed bottom-0 inset-x-0 z-40 md:hidden border-t backdrop-blur-md pb-safe"
        style={{
          backgroundColor: 'var(--bg-topbar)',
          borderColor: 'var(--border-subtle)',
        }}
        aria-label="移动端主导航"
      >
        <div className="grid grid-cols-4 min-h-[54px]">
          {DASHBOARD_TABS.map((t) => {
            const isActive = activeTab === t.id;
            const Icon = TAB_ICONS[t.id];
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => onSelectTab(t.id)}
                className="flex flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] font-medium transition-colors duration-150"
                style={{
                  color: isActive ? 'var(--accent)' : 'var(--text-secondary)',
                }}
                aria-current={isActive ? 'page' : undefined}
              >
                <Icon className="h-4.5 w-4.5" strokeWidth={isActive ? 2.1 : 1.75} />
                <span>{t.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
