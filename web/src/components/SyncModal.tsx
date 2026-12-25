import { useEffect, useMemo, useRef, useState } from 'react';
import * as QRCode from 'qrcode';
import {
  Check,
  Copy,
  Download,
  Link2,
  Plus,
  QrCode,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { EtfSnapshot } from '../types/dashboard';
import { CATEGORY_MAP, MAX_WATCHLIST_SIZE } from '../lib/metadata';
import {
  buildWatchlistExportJson,
  type ColorConvention,
  type ThemeMode,
  type WatchlistImportResult,
} from '../lib/prefsStorage';
import {
  buildSyncShareUrl,
  decodeSyncPayload,
  WATCHLIST_PRESETS,
  type SyncPayload,
  type WatchlistPresetId,
} from '../lib/presetsAndSync';

interface SyncModalProps {
  open: boolean;
  onClose: () => void;
  watchlist: string[];
  weights: Record<string, number>;
  theme: ThemeMode;
  colorConvention: ColorConvention;
  etfs: EtfSnapshot[];
  validEtfTickers: Set<string>;
  onToggleTicker: (ticker: string) => void;
  onRemoveTicker: (ticker: string) => void;
  onResetDefaults: () => void;
  onApplyPreset: (
    presetId: WatchlistPresetId,
    options?: { useSuggestedWeights?: boolean },
  ) => void;
  onApplySyncPayload: (payload: SyncPayload) => void;
  onImportJson: (rawText: string) => WatchlistImportResult;
}

export function SyncModal({
  open,
  onClose,
  watchlist,
  weights,
  theme,
  colorConvention,
  etfs,
  validEtfTickers,
  onToggleTicker,
  onRemoveTicker,
  onResetDefaults,
  onApplyPreset,
  onApplySyncPayload,
  onImportJson,
}: SyncModalProps) {
  const [qrSvg, setQrSvg] = useState<string>('');
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);
  const [syncInput, setSyncInput] = useState('');
  const [addQuery, setAddQuery] = useState('');
  const [jsonInput, setJsonInput] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; message: string } | null>(
    null,
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const etfMap = useMemo(() => new Map(etfs.map((e) => [e.ticker, e])), [etfs]);
  const watchlistSet = useMemo(() => new Set(watchlist), [watchlist]);

  const shareUrl = useMemo(() => {
    if (!open) return '';
    return buildSyncShareUrl({
      watchlist,
      weights,
      colorConvention,
      theme,
    });
  }, [colorConvention, open, theme, watchlist, weights]);

  // Offline zero-network SVG QR code generation
  useEffect(() => {
    if (!open || !shareUrl) return;
    let cancelled = false;
    QRCode.toString(shareUrl, {
      type: 'svg',
      margin: 1,
      color: { dark: '#131722', light: '#FFFFFF' },
    })
      .then((svg) => {
        if (!cancelled) setQrSvg(svg);
      })
      .catch(() => {
        if (!cancelled) setQrSvg('');
      });
    return () => {
      cancelled = true;
    };
  }, [open, shareUrl]);

  useEffect(() => {
    if (!open) return;
    setFeedback(null);
    setSyncInput('');
    setAddQuery('');
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, open]);

  const addCandidates = useMemo(() => {
    const q = addQuery.trim().toLowerCase();
    if (!q) return [];
    return etfs
      .filter(
        (e) =>
          !watchlistSet.has(e.ticker) &&
          (e.ticker.toLowerCase().includes(q) ||
            e.name_zh.toLowerCase().includes(q) ||
            CATEGORY_MAP[e.category].short_zh.toLowerCase().includes(q)),
      )
      .slice(0, 8);
  }, [addQuery, etfs, watchlistSet]);

  if (!open) return null;

  const weightCount = Object.keys(weights).length;

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setFeedback({
        type: 'ok',
        message: '跨设备同步链接已复制，在手机或另一台电脑浏览器打开即可一键导入。',
      });
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      setFeedback({
        type: 'error',
        message: '当前浏览器环境限制自动写入剪贴板，请直接用手机扫码或复制下方链接。',
      });
    }
  };

  const handleApplyPastedSync = () => {
    const decoded = decodeSyncPayload(syncInput, validEtfTickers);
    if (!decoded) {
      setFeedback({
        type: 'error',
        message: '无法识别该同步链接或口令，请粘贴完整的 ?sync=... 链接。',
      });
      return;
    }
    onApplySyncPayload(decoded);
    setSyncInput('');
    setFeedback({
      type: 'ok',
      message: `已成功同步 ${decoded.watchlist.length} 只自选标的${
        Object.keys(decoded.weights).length > 0 ? '与目标仓位权重' : ''
      }。`,
    });
  };

  const handleDownloadJson = () => {
    const json = buildWatchlistExportJson(watchlist, weights);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const today = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `mgetf-watchlist-${today}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedback({
      type: 'ok',
      message: `已下载包含 ${watchlist.length} 只自选${weightCount > 0 ? '及目标权重' : ''}的 JSON 备份文件。`,
    });
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(buildWatchlistExportJson(watchlist, weights));
      setCopiedJson(true);
      setFeedback({ type: 'ok', message: 'JSON 备份内容已复制到剪贴板。' });
      window.setTimeout(() => setCopiedJson(false), 1800);
    } catch {
      setFeedback({ type: 'error', message: '剪贴板写入受限，请使用「下载 JSON」。' });
    }
  };

  const applyJsonImportText = (raw: string) => {
    const res = onImportJson(raw);
    if (!res.ok) {
      setFeedback({ type: 'error', message: res.error });
      return;
    }
    const notes: string[] = [`已导入 ${res.watchlist.length} 只有效 ETF`];
    if (res.weights && Object.keys(res.weights).length > 0) {
      notes.push(`含 ${Object.keys(res.weights).length} 项仓位权重`);
    }
    if (res.ignoredTickers.length > 0) {
      notes.push(`已过滤 ${res.ignoredTickers.length} 个池外代码`);
    }
    if (res.truncatedCount > 0) {
      notes.push(`超出 ${MAX_WATCHLIST_SIZE} 只上限已截断 ${res.truncatedCount} 只`);
    }
    setFeedback({ type: 'ok', message: `${notes.join('；')}。` });
    setJsonInput('');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setJsonInput(content);
      applyJsonImportText(content);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 animate-fade-in"
      style={{ backgroundColor: 'var(--bg-overlay)' }}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="跨端扫码同步与自选组合管理"
    >
      <div
        className="flex max-h-[88dvh] w-full max-w-[680px] flex-col overflow-hidden rounded-[6px] border animate-modal-pop"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
          boxShadow: 'var(--shadow-popover)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div
          className="flex shrink-0 items-center justify-between border-b px-4 py-2.5"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-subtle)',
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <QrCode className="h-4 w-4 shrink-0 text-[var(--accent)]" strokeWidth={2} />
            <h3 className="text-[13px] sm:text-sm font-semibold text-[var(--text-primary)] truncate">
              跨设备扫码同步 · 预设组合包 · 自选管理
            </h3>
            <span className="font-mono-num text-[11px] text-[var(--text-muted)] shrink-0">
              {watchlist.length}/{MAX_WATCHLIST_SIZE}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-[4px] p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            aria-label="关闭同步与管理弹窗"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 sm:p-4 space-y-4">
          {feedback && (
            <div
              role="status"
              className="rounded-[4px] border px-3 py-2 text-xs"
              style={
                feedback.type === 'ok'
                  ? {
                      backgroundColor: 'var(--ok-soft)',
                      borderColor: 'var(--ok-border)',
                      color: 'var(--ok)',
                    }
                  : {
                      backgroundColor: 'var(--danger-soft)',
                      borderColor: 'var(--danger-border)',
                      color: 'var(--danger)',
                    }
              }
            >
              {feedback.message}
            </div>
          )}

          {/* Section 1: Offline Vector QR Code + Link Sync */}
          <section className="tv-pane p-3">
            <div className="flex flex-col sm:flex-row items-center sm:items-start gap-3.5">
              {/* Zero-Network Offline SVG QR Frame */}
              <div className="shrink-0 flex flex-col items-center gap-1.5">
                <div
                  id="tv-sync-qr-svg"
                  className="h-36 w-36 rounded-[4px] border bg-white p-2 flex items-center justify-center [&>svg]:h-full [&>svg]:w-full"
                  style={{ borderColor: 'var(--border-subtle)' }}
                  aria-label="跨端同步离线二维码"
                  dangerouslySetInnerHTML={qrSvg ? { __html: qrSvg } : undefined}
                />
                <span className="text-[10px] text-[var(--text-muted)]">
                  纯本地离线生成 · 零服务器上传
                </span>
              </div>

              {/* Share Link Copy + Paste Sync Token Box */}
              <div className="flex-1 min-w-0 w-full space-y-2.5">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-semibold text-[var(--text-primary)]">
                      手机微信 / 系统相机扫码即刻同步
                    </h4>
                    <span className="font-mono-num text-[10px] text-[var(--text-muted)]">
                      含 {watchlist.length} 只自选
                      {weightCount > 0 ? ` · ${weightCount} 项权重` : ''}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[var(--text-secondary)] leading-relaxed">
                    将当前自选清单、目标仓位权重及红绿主题编码进加密 URL 参数，扫码或复制链接到另一台设备打开即可同步。
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    readOnly
                    value={shareUrl}
                    aria-label="当前跨设备同步链接"
                    onFocus={(e) => e.currentTarget.select()}
                    className="h-7 flex-1 min-w-0 rounded-[3px] border px-2 font-mono-num text-[11px] text-[var(--text-secondary)] focus:outline-none"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  />
                  <button
                    id="tv-sync-copy-link-btn"
                    type="button"
                    onClick={handleCopyShareLink}
                    className="inline-flex h-7 shrink-0 items-center gap-1 rounded-[3px] px-2.5 text-xs font-semibold transition-opacity hover:opacity-90"
                    style={{
                      backgroundColor: 'var(--accent)',
                      color: 'var(--text-inverse)',
                    }}
                  >
                    {copiedLink ? (
                      <Check className="h-3.5 w-3.5" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>{copiedLink ? '已复制链接' : '复制同步链接'}</span>
                  </button>
                </div>

                {/* Paste Incoming Sync Link / Token */}
                <div
                  className="pt-2 border-t flex items-center gap-1.5"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <Link2 className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                  <input
                    id="tv-sync-paste-input"
                    type="text"
                    value={syncInput}
                    onChange={(e) => setSyncInput(e.target.value)}
                    placeholder="在此粘贴其他设备生成的同步链接 (?sync=...) 或同步口令..."
                    className="h-7 flex-1 min-w-0 rounded-[3px] border px-2 text-[11px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
                    style={{
                      backgroundColor: 'var(--bg-subtle)',
                      borderColor: 'var(--border-subtle)',
                    }}
                  />
                  <button
                    id="tv-sync-apply-token-btn"
                    type="button"
                    onClick={handleApplyPastedSync}
                    className="tv-btn !h-7 border shrink-0"
                    style={{
                      backgroundColor: 'var(--bg-elevated)',
                      borderColor: 'var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    导入链接
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Section 2: 4 Validated Starter Preset Packs */}
          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
                <h4 className="text-xs font-semibold text-[var(--text-primary)]">
                  4 套小白看盘与定投预设组合包
                </h4>
              </div>
              <span className="text-[10px] text-[var(--text-muted)]">
                支持仅替换自选或连同推荐仓位权重一键载入
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {WATCHLIST_PRESETS.map((preset) => (
                <div
                  key={preset.id}
                  className="tv-pane p-2.5 flex flex-col justify-between gap-2"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--text-primary)]">
                        {preset.nameZh}
                      </span>
                      <span
                        className="rounded-[2px] px-1.5 py-0.5 font-mono-num text-[10px]"
                        style={{
                          backgroundColor: 'var(--bg-elevated)',
                          color: 'var(--text-secondary)',
                        }}
                      >
                        {preset.shortZh} · {preset.tickers.length}只
                      </span>
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)] leading-snug">
                      {preset.descriptionZh}
                    </p>
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {preset.tickers.map((t) => (
                        <span
                          key={t}
                          className="rounded-[2px] border px-1 py-0 font-mono-num text-[10px] leading-[16px]"
                          style={{
                            backgroundColor: 'var(--bg-subtle)',
                            borderColor: 'var(--border-subtle)',
                            color: 'var(--text-primary)',
                          }}
                        >
                          {t}
                          {preset.suggestedWeights[t] ? ` ${preset.suggestedWeights[t]}%` : ''}
                        </span>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        onApplyPreset(preset.id, { useSuggestedWeights: false });
                        setFeedback({
                          type: 'ok',
                          message: `已载入「${preset.nameZh}」自选清单（${preset.tickers.length} 只，等权模式）。`,
                        });
                      }}
                      className="tv-btn !h-6 !text-[11px] border"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        borderColor: 'var(--border-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      仅载入自选
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        onApplyPreset(preset.id, { useSuggestedWeights: true });
                        setFeedback({
                          type: 'ok',
                          message: `已载入「${preset.nameZh}」自选清单及 100% 推荐目标权重。`,
                        });
                      }}
                      className="tv-btn !h-6 !text-[11px] border"
                      style={{
                        backgroundColor: 'var(--accent-soft)',
                        borderColor: 'var(--accent-border)',
                        color: 'var(--accent)',
                      }}
                    >
                      载入自选+推荐权重%
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Section 3: Quick Watchlist Edit & JSON Export / Import */}
          <section className="tv-pane p-3 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                自选快捷增删 & JSON 离线备份（{watchlist.length}/{MAX_WATCHLIST_SIZE}）
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onResetDefaults();
                    setFeedback({ type: 'ok', message: '已恢复默认 6 只核心定投自选。' });
                  }}
                  className="tv-pill"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>恢复默认</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadJson}
                  className="tv-pill"
                >
                  <Download className="h-3 w-3" />
                  <span>下载 JSON</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyJson}
                  className="tv-pill"
                >
                  {copiedJson ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  <span>{copiedJson ? '已复制' : '复制 JSON'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="tv-pill"
                >
                  <Upload className="h-3 w-3" />
                  <span>上传 .json</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  className="hidden"
                  onChange={handleFileChange}
                />
              </div>
            </div>

            {/* Quick Search to Add */}
            <div>
              <div
                className="flex h-7 items-center gap-1.5 rounded-[3px] border px-2"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <Search className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={addQuery}
                  onChange={(e) => setAddQuery(e.target.value)}
                  placeholder="搜索代码或中文简称添加进自选（如 SMH、IBIT、XLE）..."
                  className="w-full bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                />
              </div>
              {addCandidates.length > 0 && (
                <div
                  className="mt-1 flex flex-wrap gap-1 rounded-[3px] border p-1.5"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  {addCandidates.map((c) => (
                    <button
                      key={c.ticker}
                      type="button"
                      onClick={() => {
                        onToggleTicker(c.ticker);
                        setAddQuery('');
                      }}
                      className="tv-pill"
                    >
                      <Plus className="h-3 w-3 text-[var(--accent)]" />
                      <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                        {c.ticker}
                      </span>
                      <span>{c.name_zh}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Active Watchlist Chips */}
            {watchlist.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {watchlist.map((t) => {
                  const info = etfMap.get(t);
                  const w = weights[t];
                  return (
                    <span
                      key={t}
                      className="inline-flex items-center gap-1 rounded-[3px] border px-2 py-0.5 text-[11px]"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        borderColor: 'var(--border-subtle)',
                      }}
                    >
                      <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                        {t}
                      </span>
                      {info && (
                        <span className="text-[var(--text-secondary)] max-w-[76px] truncate">
                          {info.name_zh}
                        </span>
                      )}
                      {w !== undefined && (
                        <span className="font-mono-num text-[10px] text-[var(--accent)]">
                          {w}%
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => onRemoveTicker(t)}
                        className="ml-0.5 rounded-[2px] p-0.5 text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                        aria-label={`移除 ${t}`}
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </span>
                  );
                })}
              </div>
            )}

            {/* Paste JSON Import */}
            <div className="flex items-center gap-1.5">
              <input
                id="tv-sync-json-import-input"
                type="text"
                value={jsonInput}
                onChange={(e) => setJsonInput(e.target.value)}
                placeholder='粘贴 JSON 数组或导出内容导入，例如：["VOO","QQQM","SMH","GLD"]'
                className="h-7 flex-1 min-w-0 rounded-[3px] border px-2 font-mono-num text-[11px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: 'var(--border-subtle)',
                }}
              />
              <button
                type="button"
                onClick={() => applyJsonImportText(jsonInput)}
                className="tv-btn !h-7 border shrink-0"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-strong)',
                  color: 'var(--text-primary)',
                }}
              >
                校验导入 JSON
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
