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

export function TickerPill({
  ticker,
  onClick,
  size = 'sm',
}: {
  ticker: string;
  onClick?: (ticker: string) => void;
  size?: 'xs' | 'sm';
}) {
  const isIndex = ticker.startsWith('^');
  const sizeClass =
    size === 'xs'
      ? 'px-1.5 py-0.5 text-[11px] leading-tight'
      : 'px-2 py-0.5 text-xs leading-tight';

  if (isIndex || !onClick) {
    return (
      <span
        className={`inline-flex items-center rounded border font-mono-num font-semibold ${sizeClass}`}
        style={{
          backgroundColor: 'var(--bg-elevated)',
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-primary)',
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
      className={`inline-flex items-center rounded border font-mono-num font-semibold transition-colors duration-150 hover:border-[var(--accent-border)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] ${sizeClass}`}
      style={{
        backgroundColor: 'var(--bg-elevated)',
        borderColor: 'var(--border-subtle)',
        color: 'var(--text-primary)',
      }}
    >
      ${ticker}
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
        className={`relative h-1.5 overflow-hidden rounded-full ${widthClass}`}
        style={{ backgroundColor: 'var(--bg-active)' }}
      >
        <div
          className="h-full rounded-full transition-[width] duration-200"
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
      className="inline-flex items-center whitespace-nowrap rounded border px-1.5 py-0.5 text-[11px] font-medium leading-tight"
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
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded font-medium leading-tight ${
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
      className="inline-flex items-center whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-medium leading-tight"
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
    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
      <div className="flex items-baseline gap-2.5 min-w-0">
        <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-[var(--text-primary)] truncate">
          {title}
        </h2>
        {subtitle && (
          <span className="text-xs text-[var(--text-muted)] truncate hidden sm:inline">
            {subtitle}
          </span>
        )}
      </div>
      {right && <div className="flex items-center gap-2 shrink-0">{right}</div>}
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="space-y-4 py-4" aria-busy="true" aria-label="正在加载行情快照">
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
        {Array.from({ length: 8 }).map((_, i) => (
          <div key={i} className="terminal-panel p-2.5 h-[68px]">
            <div className="skeleton-box h-3 w-12 mb-2" />
            <div className="skeleton-box h-4 w-16" />
          </div>
        ))}
      </div>
      <div className="terminal-panel p-4 h-[196px]">
        <div className="skeleton-box h-4 w-36 mb-4" />
        <div className="space-y-2.5">
          <div className="skeleton-box h-3.5 w-full" />
          <div className="skeleton-box h-3.5 w-11/12" />
          <div className="skeleton-box h-3.5 w-4/5" />
          <div className="skeleton-box h-3.5 w-10/12" />
        </div>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="terminal-panel p-4 h-[290px]">
          <div className="skeleton-box h-4 w-40 mb-4" />
          <div className="space-y-2.5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="skeleton-box h-8 w-full" />
            ))}
          </div>
        </div>
        <div className="terminal-panel p-4 h-[290px]">
          <div className="skeleton-box h-4 w-40 mb-4" />
          <div className="space-y-2.5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="skeleton-box h-8 w-full" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
