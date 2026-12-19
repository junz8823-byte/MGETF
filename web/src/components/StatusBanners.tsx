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

export function StatusBanners({
  schemaMismatchVersion,
  manifest,
  selectedDate,
  meta,
  onReturnLatest,
}: StatusBannersProps) {
  const banners: React.ReactNode[] = [];

  // 1. Schema Major Version Mismatch Banner
  if (schemaMismatchVersion) {
    banners.push(
      <div
        key="schema-mismatch"
        role="alert"
        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3.5 py-2.5 text-xs sm:text-[13px]"
        style={{
          backgroundColor: 'var(--danger-soft)',
          borderColor: 'var(--danger-border)',
          color: 'var(--text-primary)',
        }}
      >
        <div className="flex items-center gap-2">
          <RefreshCw className="h-4 w-4 shrink-0" style={{ color: 'var(--danger)' }} />
          <span>
            看板已发布新版本（数据契约 v{schemaMismatchVersion}），请刷新页面以加载最新界面。
          </span>
        </div>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-semibold transition-opacity hover:opacity-90"
          style={{ backgroundColor: 'var(--danger)', color: '#FFFFFF' }}
        >
          <RefreshCw className="h-3.5 w-3.5" />
          点击刷新
        </button>
      </div>,
    );
  }

  // 2. Stale Pipeline (>2 US business days behind current US Eastern date) Red Banner
  if (manifest?.latest_date) {
    const todayUs = getTodayUtcDateStr();
    const missedBusinessDays = countWeekdaysBetween(manifest.latest_date, todayUs);
    if (missedBusinessDays > 2) {
      banners.push(
        <div
          key="stale-red"
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3.5 py-2 text-xs"
          style={{
            backgroundColor: 'var(--danger-soft)',
            borderColor: 'var(--danger-border)',
            color: 'var(--text-primary)',
          }}
        >
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" style={{ color: 'var(--danger)' }} />
            <span>
              数据已逾 <strong className="font-mono-num">{missedBusinessDays}</strong>{' '}
              个美股工作日未更新（最新快照 <span className="font-mono-num">{manifest.latest_date}</span>），请留意上游管线状态。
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
        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3.5 py-2 text-xs"
        style={{
          backgroundColor: 'var(--amber-soft)',
          borderColor: 'var(--amber-border)',
          color: 'var(--amber-text)',
        }}
      >
        <div className="flex items-center gap-2 font-medium">
          <History className="h-4 w-4 shrink-0" />
          <span>
            正在回看 <span className="font-mono-num font-semibold">{selectedDate}</span> 历史快照
          </span>
        </div>
        <button
          type="button"
          onClick={onReturnLatest}
          className="rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors hover:bg-[var(--bg-surface)]"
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
      notes.push('当日为美股半日市（Early Close），量价异动已自动切换相对基准放量评估');
    }
    if (meta.calendar_flags.includes('quad_witching')) {
      notes.push('当日为美股四巫日（Quad Witching），衍生品交割推升成交量，异动门槛已自动上调');
    }
    if (meta.data_health.overall === 'degraded') {
      const reasons: string[] = [];
      if (meta.data_health.quotes.status !== 'ok') reasons.push('部分行情滞后');
      if (meta.data_health.macro.status === 'partial_proxy' || meta.data_health.macro.status === 'stale') {
        reasons.push('宏观数据部分代理/滞后');
      }
      if (meta.data_health.news.status === 'partial' || meta.data_health.news.status === 'empty') {
        reasons.push('新闻归因覆盖不足');
      }
      if (meta.data_health.ai.status === 'fallback_template_error') {
        reasons.push('AI 简报已回退确定性模板');
      }
      notes.push(`部分数据降级（${reasons.join('、') || '详情请点击顶栏健康灯'}）`);
    }

    if (notes.length > 0) {
      const Icon = meta.data_health.overall === 'degraded' ? Info : CalendarClock;
      banners.push(
        <div
          key="calendar-degraded"
          className="flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs text-[var(--text-secondary)]"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
          <span className="leading-relaxed">{notes.join(' · ')}</span>
        </div>,
      );
    }
  }

  if (banners.length === 0) return null;

  return <div className="space-y-2 mb-4">{banners}</div>;
}
