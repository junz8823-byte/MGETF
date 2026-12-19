import { useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { EtfSnapshot } from '../types/dashboard';
import { buildWatchlistExportJson, type WatchlistImportResult } from '../lib/prefsStorage';
import { CATEGORY_MAP, MAX_WATCHLIST_SIZE } from '../lib/metadata';

interface WatchlistModalProps {
  open: boolean;
  onClose: () => void;
  watchlist: string[];
  etfs: EtfSnapshot[];
  onToggleTicker: (ticker: string) => { changed: boolean; limitReached?: boolean };
  onRemoveTicker: (ticker: string) => void;
  onResetDefaults: () => void;
  onImportJson: (rawText: string) => WatchlistImportResult;
}

export function WatchlistModal({
  open,
  onClose,
  watchlist,
  etfs,
  onToggleTicker,
  onRemoveTicker,
  onResetDefaults,
  onImportJson,
}: WatchlistModalProps) {
  const [mode, setMode] = useState<'manage' | 'io'>('manage');
  const [search, setSearch] = useState('');
  const [importText, setImportText] = useState('');
  const [copied, setCopied] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; message: string } | null>(
    null,
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const etfMap = useMemo(() => new Map(etfs.map((e) => [e.ticker, e])), [etfs]);
  const watchlistSet = useMemo(() => new Set(watchlist), [watchlist]);

  const candidates = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return [];
    return etfs
      .filter(
        (e) =>
          !watchlistSet.has(e.ticker) &&
          (e.ticker.toLowerCase().includes(q) ||
            e.name_zh.toLowerCase().includes(q) ||
            CATEGORY_MAP[e.category].short_zh.includes(q)),
      )
      .slice(0, 10);
  }, [etfs, search, watchlistSet]);

  if (!open) return null;

  const handleDownloadExport = () => {
    const json = buildWatchlistExportJson(watchlist);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const today = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `mgetf-watchlist-${today}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedback({ type: 'ok', message: `已下载包含 ${watchlist.length} 只自选的 JSON 备份文件。` });
  };

  const handleCopyExport = async () => {
    try {
      await navigator.clipboard.writeText(buildWatchlistExportJson(watchlist));
      setCopied(true);
      setFeedback({ type: 'ok', message: '自选 JSON 已复制到剪贴板。' });
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setFeedback({ type: 'error', message: '剪贴板写入受限，请使用「下载 JSON 文件」。' });
    }
  };

  const applyImportText = (raw: string) => {
    const res = onImportJson(raw);
    if (!res.ok) {
      setFeedback({ type: 'error', message: res.error });
      return;
    }
    const notes: string[] = [`已导入 ${res.watchlist.length} 只有效 ETF`];
    if (res.ignoredTickers.length > 0) {
      notes.push(`已过滤 ${res.ignoredTickers.length} 个池外代码`);
    }
    if (res.truncatedCount > 0) {
      notes.push(`超出 ${MAX_WATCHLIST_SIZE} 只上限已截断 ${res.truncatedCount} 只`);
    }
    setFeedback({ type: 'ok', message: `${notes.join('；')}。` });
    setImportText('');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === 'string' ? reader.result : '';
      setImportText(content);
      applyImportText(content);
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
      aria-label="管理自选与导入导出"
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-xl border"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
          boxShadow: 'var(--shadow-popover)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between border-b px-4 py-3"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div className="flex items-baseline gap-2">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">自选列表管理</h3>
            <span className="font-mono-num text-xs text-[var(--text-muted)]">
              {watchlist.length}/{MAX_WATCHLIST_SIZE}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            aria-label="关闭窗口"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div
          className="flex items-center gap-1 border-b px-4 py-2"
          style={{ borderColor: 'var(--border-subtle)', backgroundColor: 'var(--bg-subtle)' }}
        >
          <button
            type="button"
            onClick={() => {
              setMode('manage');
              setFeedback(null);
            }}
            className="rounded-md px-3 py-1 text-xs font-medium transition-colors"
            style={
              mode === 'manage'
                ? { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }
                : { color: 'var(--text-secondary)' }
            }
          >
            编辑标的 ({watchlist.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('io');
              setFeedback(null);
            }}
            className="rounded-md px-3 py-1 text-xs font-medium transition-colors"
            style={
              mode === 'io'
                ? { backgroundColor: 'var(--bg-elevated)', color: 'var(--text-primary)' }
                : { color: 'var(--text-secondary)' }
            }
          >
            JSON 导入 / 导出
          </button>
        </div>

        <div className="max-h-[65vh] overflow-y-auto p-4 space-y-3.5">
          {feedback && (
            <div
              className="rounded-lg border px-3 py-2 text-xs"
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

          {mode === 'manage' ? (
            <>
              {/* Quick Add Search */}
              <div>
                <label className="sr-only" htmlFor="watchlist-add-input">
                  搜索添加 ETF
                </label>
                <div
                  className="flex items-center gap-2 rounded-lg border px-2.5 py-1.5"
                  style={{
                    backgroundColor: 'var(--bg-subtle)',
                    borderColor: 'var(--border-subtle)',
                  }}
                >
                  <Search className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  <input
                    id="watchlist-add-input"
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="搜索代码或名称添加到自选（如 QQQ、XLE、IBIT）..."
                    className="w-full bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                  />
                </div>
                {candidates.length > 0 && (
                  <div
                    className="mt-1.5 divide-y rounded-lg border overflow-hidden"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      backgroundColor: 'var(--bg-subtle)',
                    }}
                  >
                    {candidates.map((c) => (
                      <div
                        key={c.ticker}
                        className="flex items-center justify-between px-2.5 py-1.5 text-xs"
                        style={{ borderColor: 'var(--border-hairline)' }}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                            {c.ticker}
                          </span>
                          <span className="text-[var(--text-secondary)] truncate">
                            {c.name_zh}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const res = onToggleTicker(c.ticker);
                            if (res.limitReached) {
                              setFeedback({
                                type: 'error',
                                message: `自选数量已达上限（${MAX_WATCHLIST_SIZE} 只），请先移除部分标的。`,
                              });
                            } else {
                              setFeedback(null);
                              setSearch('');
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium hover:bg-[var(--accent-soft)]"
                          style={{ color: 'var(--accent)' }}
                        >
                          <Plus className="h-3 w-3" />
                          添加
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Current Watchlist */}
              <div className="space-y-1.5">
                {watchlist.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-[var(--border-strong)] py-6 text-center text-xs text-[var(--text-muted)]">
                    当前自选列表为空，可搜索添加或点击下方恢复默认组合。
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {watchlist.map((ticker) => {
                      const info = etfMap.get(ticker);
                      return (
                        <div
                          key={ticker}
                          className="flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs"
                          style={{
                            backgroundColor: 'var(--bg-subtle)',
                            borderColor: 'var(--border-subtle)',
                          }}
                        >
                          <div className="min-w-0">
                            <span className="font-mono-num font-semibold text-[var(--text-primary)] mr-1.5">
                              {ticker}
                            </span>
                            <span className="text-[var(--text-secondary)] truncate">
                              {info?.name_zh ?? '观察池标的'}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => onRemoveTicker(ticker)}
                            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                            aria-label={`移除 ${ticker}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => {
                    onResetDefaults();
                    setFeedback({ type: 'ok', message: '已恢复默认 6 只核心定投自选。' });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  style={{ borderColor: 'var(--border-subtle)' }}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  恢复默认 6 只
                </button>
                <span className="text-[11px] text-[var(--text-muted)]">
                  本地私有存储（mgetf_prefs_v1）
                </span>
              </div>
            </>
          ) : (
            <>
              {/* Export Section */}
              <div
                className="rounded-lg border p-3 space-y-2.5"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  导出当前自选（{watchlist.length} 只）
                </div>
                <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                  自选清单完全保存在当前浏览器本地。更换设备或清理缓存前可随时导出 JSON 备份。
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadExport}
                    className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-hover)]"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <Download className="h-3.5 w-3.5" />
                    下载 JSON 文件
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyExport}
                    className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-hover)]"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? '已复制' : '一键复制 JSON'}
                  </button>
                </div>
              </div>

              {/* Import Section */}
              <div
                className="rounded-lg border p-3 space-y-2.5"
                style={{
                  backgroundColor: 'var(--bg-subtle)',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    导入并校验自选 JSON
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-medium hover:bg-[var(--bg-hover)]"
                    style={{
                      backgroundColor: 'var(--bg-surface)',
                      borderColor: 'var(--border-strong)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <Upload className="h-3 w-3" />
                    上传 .json 文件
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,application/json"
                    className="hidden"
                    onChange={handleFileChange}
                  />
                </div>
                <textarea
                  rows={5}
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  placeholder='粘贴导出 JSON 或数组，例如：["VOO", "QQQM", "SMH", "GLD", "TLT"]'
                  className="w-full rounded-lg border p-2.5 font-mono-num text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)]"
                  style={{
                    backgroundColor: 'var(--bg-surface)',
                    borderColor: 'var(--border-subtle)',
                  }}
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[var(--text-muted)]">
                    自动去重、过滤池外代码、上限 {MAX_WATCHLIST_SIZE} 只；有效数为 0 拒绝覆盖
                  </span>
                  <button
                    type="button"
                    onClick={() => applyImportText(importText)}
                    className="shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold transition-opacity hover:opacity-90"
                    style={{
                      backgroundColor: 'var(--accent)',
                      color: 'var(--text-inverse)',
                    }}
                  >
                    校验并导入
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
