import { useEffect, useRef, useState } from 'react';
import { CandlestickChart, Globe2, LayoutGrid, PieChart } from 'lucide-react';
import type { DashboardTab, DataHealth, SnapshotMeta } from '../types/dashboard';
import { DASHBOARD_TABS } from '../lib/metadata';
import { formatShortTime } from '../lib/format';

interface TvLeftRailProps {
  activeTab: DashboardTab;
  onSelectTab: (tab: DashboardTab) => void;
  meta: SnapshotMeta | null;
}

const RAIL_META: Record<
  DashboardTab,
  {
    icon: typeof CandlestickChart;
    railLabel: string;
    mobileLabel: string;
    fullTitle: string;
  }
> = {
  terminal: {
    icon: CandlestickChart,
    railLabel: '看盘台',
    mobileLabel: '看盘台',
    fullTitle: '看盘工作台 (K线与信号驾驶舱)',
  },
  heatmap: {
    icon: LayoutGrid,
    railLabel: '热力轮动',
    mobileLabel: '热力轮动',
    fullTitle: '全景热力与四象限轮动 (RRG)',
  },
  valuation: {
    icon: PieChart,
    railLabel: '定投持仓',
    mobileLabel: '定投持仓',
    fullTitle: '定投估值与组合仓位配置',
  },
  macro: {
    icon: Globe2,
    railLabel: '宏观早报',
    mobileLabel: '宏观早报',
    fullTitle: '宏观温度与每日归因早报',
  },
};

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

function HealthDetailCard({ meta }: { meta: SnapshotMeta }) {
  const h: DataHealth = meta.data_health;
  const rows = [
    {
      name: '行情报价',
      detail: `${h.quotes.coverage} (${h.quotes.core_fresh}/${h.quotes.core_total})`,
      badge: getSubsystemBadge(h.quotes.status),
    },
    {
      name: '宏观利率锚',
      detail: h.macro.source.toUpperCase(),
      badge: getSubsystemBadge(h.macro.status),
    },
    {
      name: 'ICI 周度资金',
      detail: h.flows_ici.week_ending ?? '无周期',
      badge: getSubsystemBadge(h.flows_ici.status),
    },
    {
      name: 'Farside 加密流向',
      detail: h.flows_farside.flow_as_of_date ?? '无日期',
      badge: getSubsystemBadge(h.flows_farside.status),
    },
    {
      name: '归因新闻',
      detail: `${h.news.count} 条 / ${h.news.sources.length} 源`,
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
      ? '数据满血健康'
      : h.overall === 'zero_key_ok'
        ? '零 Key 完备运行'
        : '部分子系统降级';

  return (
    <div
      className="w-[292px] rounded-[6px] border p-3 text-left animate-fade-in"
      style={{
        backgroundColor: 'var(--bg-surface)',
        borderColor: 'var(--border-strong)',
        boxShadow: 'var(--shadow-popover)',
      }}
      role="dialog"
      aria-label="数据健康状态详情"
    >
      <div className="flex items-center justify-between pb-2 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-1.5">
          <span
            className="h-2 w-2 rounded-full"
            style={{
              backgroundColor: h.overall === 'degraded' ? 'var(--amber)' : 'var(--ok)',
            }}
          />
          <span className="text-xs font-semibold text-[var(--text-primary)]">{overallTitle}</span>
        </div>
        <span className="font-mono-num text-[10px] text-[var(--text-muted)]">
          v{meta.schema_version}
        </span>
      </div>

      <div className="mt-2 space-y-1">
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
              className="flex items-center justify-between gap-2 rounded-[3px] px-2 py-1 text-[11px]"
              style={{ backgroundColor: 'var(--bg-subtle)' }}
            >
              <div className="min-w-0">
                <span className="font-medium text-[var(--text-primary)] mr-1.5">{row.name}</span>
                <span className="font-mono-num text-[10px] text-[var(--text-muted)] truncate">
                  {row.detail}
                </span>
              </div>
              <span
                className="shrink-0 rounded-[2px] px-1.5 py-0.5 text-[10px] font-medium leading-none"
                style={{ backgroundColor: pillStyle.bg, color: pillStyle.color }}
              >
                {row.badge.label}
              </span>
            </div>
          );
        })}
      </div>

      <div className="mt-2 pt-2 border-t border-[var(--border-subtle)] flex items-center justify-between text-[10px] text-[var(--text-muted)] font-mono-num">
        <span>快照 {meta.as_of_date}</span>
        <span>生成 {formatShortTime(meta.generated_at)}</span>
      </div>

      {meta.stale_tickers.length > 0 && (
        <div
          className="mt-1.5 rounded-[3px] border px-2 py-1 text-[10px]"
          style={{
            backgroundColor: 'var(--amber-soft)',
            borderColor: 'var(--amber-border)',
            color: 'var(--amber-text)',
          }}
        >
          滞后（{meta.stale_tickers.length}）：
          {meta.stale_tickers
            .slice(0, 6)
            .map((s) => `${s.ticker}(${s.stale_days}d)`)
            .join(' · ')}
          {meta.stale_tickers.length > 6 ? ' ...' : ''}
        </div>
      )}
    </div>
  );
}

export function TvLeftRail({ activeTab, onSelectTab, meta }: TvLeftRailProps) {
  const [healthPinned, setHealthPinned] = useState(false);
  const [healthHovered, setHealthHovered] = useState(false);
  const healthWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!healthPinned) return;
    const onPointerDown = (e: MouseEvent) => {
      if (healthWrapRef.current && !healthWrapRef.current.contains(e.target as Node)) {
        setHealthPinned(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setHealthPinned(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [healthPinned]);

  const overallHealth = meta?.data_health.overall ?? 'healthy';
  const isDegraded = overallHealth === 'degraded';
  const ledColor = isDegraded ? 'var(--amber)' : 'var(--ok)';
  const showHealthCard = Boolean(meta && (healthPinned || healthHovered));

  return (
    <>
      {/* Desktop 48px Docked Left Icon Rail */}
      <aside
        className="hidden md:flex w-12 shrink-0 flex-col justify-between border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1.5 z-20 select-none"
        aria-label="主功能导航栏"
      >
        <nav className="flex flex-col items-center gap-1">
          {DASHBOARD_TABS.map((t) => {
            const isActive = activeTab === t.id;
            const info = RAIL_META[t.id];
            const Icon = info.icon;

            return (
              <div key={t.id} className="group relative flex w-full justify-center">
                {isActive && (
                  <span
                    className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-r"
                    style={{ backgroundColor: '#2962FF' }}
                  />
                )}
                <button
                  id={`tv-rail-tab-${t.id}`}
                  type="button"
                  onClick={() => onSelectTab(t.id)}
                  className="flex h-10 w-10 flex-col items-center justify-center gap-0.5 rounded-[4px] transition-colors duration-120 hover:bg-[var(--bg-hover)] active:scale-[0.97]"
                  style={
                    isActive
                      ? {
                          backgroundColor: 'var(--accent-soft)',
                          color: 'var(--accent)',
                        }
                      : {
                          color: 'var(--text-secondary)',
                        }
                  }
                  aria-label={info.fullTitle}
                  aria-current={isActive ? 'page' : undefined}
                >
                  <Icon className="h-4 w-4 shrink-0" strokeWidth={isActive ? 2.1 : 1.8} />
                  <span className="text-[9px] font-medium leading-none tracking-tight">
                    {t.shortLabel}
                  </span>
                </button>

                {/* Crisp Floating Tooltip Label */}
                <div
                  className="pointer-events-none invisible opacity-0 group-hover:visible group-hover:opacity-100 absolute left-full top-1/2 -translate-y-1/2 ml-2 z-50 whitespace-nowrap rounded-[4px] border px-2.5 py-1 text-xs font-medium transition-opacity duration-100"
                  style={{
                    backgroundColor: 'var(--bg-elevated)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--text-primary)',
                    boxShadow: 'var(--shadow-popover)',
                  }}
                >
                  {info.railLabel} · {t.label}
                </div>
              </div>
            );
          })}
        </nav>

        {/* Bottom Data Health LED Badge */}
        <div
          ref={healthWrapRef}
          className="relative flex flex-col items-center pb-1"
          onMouseEnter={() => setHealthHovered(true)}
          onMouseLeave={() => setHealthHovered(false)}
        >
          <button
            id="tv-rail-health-led"
            type="button"
            onClick={() => setHealthPinned((prev) => !prev)}
            className="flex h-9 w-9 flex-col items-center justify-center gap-1 rounded-[4px] transition-colors hover:bg-[var(--bg-hover)]"
            aria-label="查看数据管线健康状态"
            aria-expanded={showHealthCard}
          >
            <span className="relative flex h-2.5 w-2.5 items-center justify-center">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: ledColor }}
              />
            </span>
            <span className="font-mono-num text-[9px] leading-none text-[var(--text-muted)]">
              {isDegraded ? '降级' : '正常'}
            </span>
          </button>

          {showHealthCard && meta && (
            <div className="absolute left-full bottom-0 ml-2 z-50">
              <HealthDetailCard meta={meta} />
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Fixed 54px + Safe-Area 4-Tab Bottom Bar */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[var(--border-subtle)] bg-[var(--bg-topbar)] pb-safe select-none"
        aria-label="手机端底部主导航"
      >
        <div className="grid grid-cols-4 h-[54px]">
          {DASHBOARD_TABS.map((t) => {
            const isActive = activeTab === t.id;
            const info = RAIL_META[t.id];
            const Icon = info.icon;
            return (
              <button
                key={t.id}
                id={`tv-mobile-tab-${t.id}`}
                type="button"
                onClick={() => onSelectTab(t.id)}
                className="relative flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors duration-120 active:scale-[0.97]"
                style={{
                  color: isActive ? 'var(--accent)' : 'var(--text-secondary)',
                }}
                aria-current={isActive ? 'page' : undefined}
              >
                {isActive && (
                  <span
                    className="absolute top-0 left-4 right-4 h-[2px] rounded-b"
                    style={{ backgroundColor: '#2962FF' }}
                  />
                )}
                <Icon className="h-4 w-4 shrink-0" strokeWidth={isActive ? 2.1 : 1.8} />
                <span className="leading-none">{info.mobileLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
