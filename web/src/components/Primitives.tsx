import type { ReactNode } from 'react';
import type { RrgQuadrant, TrendState, VolumeAction } from '../types/dashboard';
import { formatPct, getDirectionColorVar } from '../lib/format';
import { RRG_QUADRANT_META, TREND_STATE_META, VOLUME_ACTION_META } from '../lib/metadata';

export function PctText({
  value,
  className = '',
  showSign = true,
}: {
  value: number | null | undefined;
  className?: string;
  showSign?: boolean;
}) {
  return (
    <span
      className={`font-mono-num ${className}`}
      style={{ color: getDirectionColorVar(value) }}
    >
      {formatPct(value, showSign)}
    </span>
  );
}

/**
 * Authentic TradingView solid directional percentage pill:
 * Solid --up / --down fill with crisp #FFFFFF text when |value| >= 0.05%,
 * neutral muted pill near 0% or missing.
 */
export function TvChangePill({
  value,
  className = 'w-[62px]',
}: {
  value: number | null | undefined;
  className?: string;
}) {
  const isSignificant =
    value !== null && value !== undefined && Number.isFinite(value) && Math.abs(value) >= 0.05;
  const isPositive = isSignificant && (value ?? 0) > 0;

  return (
    <span
      className={`inline-flex h-[22px] items-center justify-end rounded-[3px] px-1.5 font-mono-num text-[11px] font-semibold leading-none select-none ${className}`}
      style={
        isSignificant
          ? {
              backgroundColor: isPositive ? 'var(--up)' : 'var(--down)',
              color: '#FFFFFF',
            }
          : {
              backgroundColor: 'var(--bg-elevated)',
              color: 'var(--text-secondary)',
            }
      }
    >
      {formatPct(value, true)}
    </span>
  );
}

export function TickerPill({
  ticker,
  onClick,
  size = 'sm',
  active = false,
}: {
  ticker: string;
  onClick?: (ticker: string) => void;
  size?: 'xs' | 'sm';
  active?: boolean;
}) {
  const isIndex = ticker.startsWith('^');
  const sizeClass =
    size === 'xs'
      ? 'h-[20px] px-1.5 text-[11px]'
      : 'h-[22px] px-2 text-xs';

  if (isIndex || !onClick) {
    return (
      <span
        className={`inline-flex items-center rounded-[3px] border font-mono-num font-semibold leading-none ${sizeClass}`}
        style={{
          backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-elevated)',
          borderColor: active ? 'var(--accent-border)' : 'var(--border-subtle)',
          color: active ? 'var(--accent)' : 'var(--text-primary)',
        }}
      >
        {ticker}
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick(ticker);
      }}
      className={`inline-flex items-center rounded-[3px] border font-mono-num font-semibold leading-none transition-all duration-120 active:scale-[0.98] hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] ${sizeClass}`}
      style={{
        backgroundColor: active ? 'var(--accent-soft)' : 'var(--bg-elevated)',
        borderColor: active ? 'var(--accent-border)' : 'var(--border-subtle)',
        color: active ? 'var(--accent)' : 'var(--text-primary)',
      }}
    >
      {ticker}
    </button>
  );
}

export function RangePositionBar({
  value,
  widthClass = 'w-12',
}: {
  value: number | null | undefined;
  widthClass?: string;
}) {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return <span className="font-mono-num text-xs text-[var(--text-muted)]">—</span>;
  }
  const pct = Math.max(0, Math.min(100, Math.round(value * 100)));
  const fillColor =
    pct >= 80 ? 'var(--up)' : pct <= 25 ? 'var(--down)' : 'var(--accent)';

  return (
    <div
      className="inline-flex items-center gap-1.5"
      title={`52周区间水位 ${pct}%`}
      aria-label={`52周区间水位 ${pct}%`}
    >
      <div
        className={`relative h-[5px] overflow-hidden rounded-[2px] ${widthClass}`}
        style={{ backgroundColor: 'var(--bg-active)' }}
      >
        <div
          className="h-full rounded-[2px] transition-[width] duration-200"
          style={{ width: `${pct}%`, backgroundColor: fillColor }}
        />
      </div>
      <span className="font-mono-num text-[11px] text-[var(--text-secondary)] w-7 text-right">
        {pct}%
      </span>
    </div>
  );
}

export function VolumeActionBadge({ action }: { action: VolumeAction }) {
  const meta = VOLUME_ACTION_META[action];
  const toneStyles: Record<typeof meta.tone, { bg: string; color: string; border: string }> = {
    up: { bg: 'var(--up-soft)', color: 'var(--up)', border: 'var(--up-border)' },
    down: { bg: 'var(--down-soft)', color: 'var(--down)', border: 'var(--down-border)' },
    amber: { bg: 'var(--amber-soft)', color: 'var(--amber-text)', border: 'var(--amber-border)' },
    accent: { bg: 'var(--accent-soft)', color: 'var(--accent)', border: 'var(--accent-border)' },
    neutral: {
      bg: 'var(--bg-elevated)',
      color: 'var(--text-secondary)',
      border: 'var(--border-subtle)',
    },
  };
  const s = toneStyles[meta.tone];

  return (
    <span
      className="inline-flex items-center whitespace-nowrap rounded-[3px] border px-1.5 py-0.5 text-[11px] font-medium leading-tight"
      style={{ backgroundColor: s.bg, color: s.color, borderColor: s.border }}
    >
      {meta.label}
    </span>
  );
}

export function QuadrantBadge({
  quadrant,
  compact = false,
}: {
  quadrant: RrgQuadrant;
  compact?: boolean;
}) {
  const meta = RRG_QUADRANT_META[quadrant];
  const colorVar = `var(--q-${quadrant})`;
  const bgVar = `var(--q-${quadrant}-bg)`;

  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-[3px] font-medium leading-tight ${
        compact ? 'px-1.5 py-0.5 text-[11px]' : 'px-2 py-0.5 text-xs'
      }`}
      style={{ backgroundColor: bgVar, color: colorVar }}
    >
      <span
        className="h-1.5 w-1.5 rounded-full shrink-0"
        style={{ backgroundColor: colorVar }}
      />
      {meta.label}
    </span>
  );
}

export function TrendBadge({ state }: { state: TrendState }) {
  const meta = TREND_STATE_META[state];
  const styleMap: Record<typeof meta.tone, { bg: string; color: string }> = {
    up: { bg: 'var(--up-soft)', color: 'var(--up)' },
    down: { bg: 'var(--down-soft)', color: 'var(--down)' },
    neutral: { bg: 'var(--bg-elevated)', color: 'var(--text-secondary)' },
    muted: { bg: 'var(--bg-elevated)', color: 'var(--text-muted)' },
  };
  const s = styleMap[meta.tone];

  return (
    <span
      className="inline-flex items-center whitespace-nowrap rounded-[3px] px-1.5 py-0.5 text-[11px] font-medium leading-tight"
      style={{ backgroundColor: s.bg, color: s.color }}
    >
      {meta.label}
    </span>
  );
}

export function SectionHeader({
  title,
  subtitle,
  right,
}: {
  title: string;
  subtitle?: string;
  right?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
      <div className="flex items-baseline gap-2 min-w-0">
        <h2 className="text-[13px] sm:text-[14px] font-semibold tracking-[-0.01em] text-[var(--text-primary)] truncate">
          {title}
        </h2>
        {subtitle && (
          <span className="text-[11px] text-[var(--text-muted)] truncate hidden sm:inline">
            {subtitle}
          </span>
        )}
      </div>
      {right && <div className="flex items-center gap-1.5 shrink-0">{right}</div>}
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div
      className="w-full h-full p-3 space-y-2.5"
      aria-busy="true"
      aria-label="正在加载行情工作台"
    >
      <div className="tv-pane p-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="skeleton-box h-5 w-16" />
          <div className="skeleton-box h-5 w-28" />
          <div className="skeleton-box h-5 w-20 hidden sm:block" />
        </div>
        <div className="flex items-center gap-1.5">
          <div className="skeleton-box h-5 w-24" />
          <div className="skeleton-box h-5 w-20 hidden md:block" />
        </div>
      </div>

      <div className="tv-pane p-3 h-[340px] sm:h-[420px] flex flex-col justify-between">
        <div className="flex items-center gap-2">
          <div className="skeleton-box h-4 w-48" />
        </div>
        <div className="flex-1 my-4 grid grid-cols-12 items-end gap-1.5 opacity-70">
          {Array.from({ length: 12 }).map((_, i) => (
            <div
              key={i}
              className="skeleton-box w-full"
              style={{ height: `${32 + ((i * 19) % 58)}%` }}
            />
          ))}
        </div>
        <div className="skeleton-box h-4 w-full" />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="tv-pane p-2.5 h-[84px] space-y-2">
            <div className="skeleton-box h-3.5 w-24" />
            <div className="skeleton-box h-3 w-full" />
            <div className="skeleton-box h-3 w-3/4" />
          </div>
        ))}
      </div>
    </div>
  );
}
