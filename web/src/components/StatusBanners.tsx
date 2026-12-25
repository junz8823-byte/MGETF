import type { ReactNode } from 'react';
import { AlertTriangle, CalendarClock, History, Info, RefreshCw } from 'lucide-react';
import type { Manifest, SnapshotMeta } from '../types/dashboard';
import { countWeekdaysBetween, getTodayUtcDateStr } from '../lib/format';

interface StatusBannersProps {
  schemaMismatchVersion: string | null;
  manifest: Manifest | null;
  selectedDate: string | null;
  meta: SnapshotMeta | null;
  onReturnLatest: () => void;
}

/**
 * Compact docked TradingView terminal status strips.
 * Renders zero banners when overall health is `healthy` or `zero_key_ok` on latest regular session.
 */
export function StatusBanners({
  schemaMismatchVersion,
  manifest,
  selectedDate,
  meta,
  onReturnLatest,
}: StatusBannersProps) {
  const banners: ReactNode[] = [];

  // 1. Schema Major Version Mismatch Banner
  if (schemaMismatchVersion) {
    banners.push(
      <div
        key="schema-mismatch"
        role="alert"
        className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5 text-xs"
        style={{
          backgroundColor: 'var(--danger-soft)',
          borderColor: 'var(--danger-border)',
          color: 'var(--text-primary)',
        }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <RefreshCw className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--danger)' }} />
          <span className="truncate">
            终端已发布新版本（数据契约 v{schemaMismatchVersion}），请刷新页面以加载最新界面。
          </span>
        </div>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="inline-flex h-6 items-center gap-1 rounded-[3px] px-2.5 text-[11px] font-semibold transition-opacity hover:opacity-90"
          style={{ backgroundColor: 'var(--danger)', color: '#FFFFFF' }}
        >
          <RefreshCw className="h-3 w-3" />
          点击刷新
        </button>
      </div>,
    );
  }

  // 2. Stale Pipeline (>2 US business days behind current US Eastern date)
  if (manifest?.latest_date) {
    const todayUs = getTodayUtcDateStr();
    const missedBusinessDays = countWeekdaysBetween(manifest.latest_date, todayUs);
    if (missedBusinessDays > 2) {
      banners.push(
        <div
          key="stale-red"
          role="alert"
          className="flex items-center justify-between gap-2 border-b px-3 py-1 text-[11px]"
          style={{
            backgroundColor: 'var(--danger-soft)',
            borderColor: 'var(--danger-border)',
            color: 'var(--text-primary)',
          }}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--danger)' }} />
            <span className="truncate">
              数据已逾 <strong className="font-mono-num">{missedBusinessDays}</strong>{' '}
              个美股工作日未更新（最新快照{' '}
              <span className="font-mono-num">{manifest.latest_date}</span>），请留意上游管线状态。
            </span>
          </div>
        </div>,
      );
    }
  }

  // 3. Historical Archive Replay Amber Strip
  if (manifest && selectedDate && selectedDate !== manifest.latest_date) {
    banners.push(
      <div
        key="history-mode"
        className="flex items-center justify-between gap-2 border-b px-3 py-1 text-[11px]"
        style={{
          backgroundColor: 'var(--amber-soft)',
          borderColor: 'var(--amber-border)',
          color: 'var(--amber-text)',
        }}
      >
        <div className="flex items-center gap-1.5 font-medium min-w-0">
          <History className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">
            历史复盘模式：正在回看{' '}
            <span className="font-mono-num font-semibold">{selectedDate}</span> 收盘快照（K 线已截止至该交易日）
          </span>
        </div>
        <button
          type="button"
          onClick={onReturnLatest}
          className="shrink-0 h-5 rounded-[3px] border px-2 text-[11px] font-semibold transition-colors hover:bg-[var(--bg-surface)]"
          style={{
            borderColor: 'var(--amber-border)',
            color: 'var(--amber-text)',
          }}
        >
          返回最新 ({manifest.latest_date})
        </button>
      </div>,
    );
  }

  // 4. Calendar Flags (Early Close / Quad Witching) or Degraded Neutral Strip
  // Note: zero_key_ok intentionally displays ZERO banner!
  if (meta) {
    const notes: string[] = [];
    if (meta.calendar_flags.includes('early_close') || meta.market_session === 'early_close') {
      notes.push('当日为美股半日市（Early Close），量价异动已自动切换相对基准评估');
    }
    if (meta.calendar_flags.includes('quad_witching')) {
      notes.push('当日为美股四巫日（Quad Witching），衍生品交割推升成交量，异动门槛已自动上调');
    }
    if (meta.data_health.overall === 'degraded') {
      const reasons: string[] = [];
      if (meta.data_health.quotes.status !== 'ok') reasons.push('部分行情滞后');
      if (
        meta.data_health.macro.status === 'partial_proxy' ||
        meta.data_health.macro.status === 'stale'
      ) {
        reasons.push('宏观数据部分代理/滞后');
      }
      if (meta.data_health.news.status === 'partial' || meta.data_health.news.status === 'empty') {
        reasons.push('新闻归因覆盖不足');
      }
      if (meta.data_health.ai.status === 'fallback_template_error') {
        reasons.push('AI 简报回退确定性模板');
      }
      notes.push(`部分子系统降级（${reasons.join('、') || '详见左下角健康指示灯'}）`);
    }

    if (notes.length > 0) {
      const Icon = meta.data_health.overall === 'degraded' ? Info : CalendarClock;
      banners.push(
        <div
          key="calendar-degraded"
          className="flex items-center gap-1.5 border-b px-3 py-1 text-[11px] text-[var(--text-secondary)]"
          style={{
            backgroundColor: 'var(--bg-subtle)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
          <span className="truncate">{notes.join(' · ')}</span>
        </div>,
      );
    }
  }

  if (banners.length === 0) return null;

  return <div className="shrink-0">{banners}</div>;
}
