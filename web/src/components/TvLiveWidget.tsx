import { useEffect, useMemo, useRef, useState, type JSX } from 'react';
import { AlertTriangle, ExternalLink, Radio } from 'lucide-react';
import { useThemeTokens } from '../hooks/useThemeTokens';
import { resolveTradingViewSymbol } from '../lib/presetsAndSync';

export interface TvLiveWidgetProps {
  ticker: string;
  nameZh?: string;
}

const TV_EMBED_SCRIPT_SRC =
  'https://s3.tradingview.com/external-embedding/embed-widget-advanced-chart.js';

export function TvLiveWidget(props: TvLiveWidgetProps): JSX.Element {
  const { ticker, nameZh } = props;
  const { theme, chartTheme } = useThemeTokens();
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [hasError, setHasError] = useState<boolean>(false);
  const [reloadNonce, setReloadNonce] = useState<number>(0);

  const tvSymbol = useMemo(() => resolveTradingViewSymbol(ticker), [ticker]);
  const externalChartUrl = useMemo(
    () => `https://cn.tradingview.com/chart/?symbol=${encodeURIComponent(tvSymbol)}`,
    [tvSymbol],
  );

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    setIsLoading(true);
    setHasError(false);
    container.innerHTML = '';

    const widgetMount = document.createElement('div');
    widgetMount.className = 'tradingview-widget-container__widget';
    widgetMount.style.width = '100%';
    widgetMount.style.height = '100%';

    const script = document.createElement('script');
    script.type = 'text/javascript';
    script.src = TV_EMBED_SCRIPT_SRC;
    script.async = true;

    const widgetConfig = {
      autosize: true,
      symbol: tvSymbol,
      interval: 'D',
      timezone: 'America/New_York',
      theme: theme === 'light' ? 'light' : 'dark',
      style: '1',
      locale: 'zh_CN',
      allow_symbol_change: true,
      calendar: false,
      withdateranges: true,
      hide_side_toolbar: false,
      details: false,
      hotlist: false,
      backgroundColor: chartTheme.surface,
      gridColor: chartTheme.gridLine,
      support_host: 'https://www.tradingview.com',
    };
    script.textContent = JSON.stringify(widgetConfig);

    let settled = false;
    const markLoaded = () => {
      if (settled) return;
      settled = true;
      setIsLoading(false);
    };

    script.onerror = () => {
      settled = true;
      setIsLoading(false);
      setHasError(true);
    };

    const observer = new MutationObserver(() => {
      const iframe = container.querySelector('iframe');
      if (iframe) {
        iframe.addEventListener('load', markLoaded, { once: true });
        // Cross-origin iframe load event may already be in flight; clear shimmer shortly after mount
        window.setTimeout(markLoaded, 450);
      }
    });
    observer.observe(container, { childList: true, subtree: true });

    const fallbackTimer = window.setTimeout(() => {
      const hasIframe = Boolean(container.querySelector('iframe'));
      if (hasIframe) {
        markLoaded();
      } else if (!settled) {
        settled = true;
        setIsLoading(false);
        setHasError(true);
      }
    }, 6500);

    container.appendChild(widgetMount);
    container.appendChild(script);

    return () => {
      settled = true;
      observer.disconnect();
      window.clearTimeout(fallbackTimer);
      container.innerHTML = '';
    };
  }, [tvSymbol, theme, chartTheme.surface, chartTheme.gridLine, reloadNonce]);

  return (
    <div className="relative flex h-full min-h-[180px] w-full flex-col bg-[var(--bg-surface)]">
      {/* Main TradingView Advanced Chart Embed Canvas */}
      <div className="relative min-h-0 flex-1 w-full overflow-hidden">
        <div
          ref={containerRef}
          className="tradingview-widget-container h-full w-full"
          style={{ height: '100%', width: '100%' }}
        />

        {isLoading && !hasError && (
          <div
            className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2.5 bg-[var(--bg-surface)]/90 animate-fade-in"
            aria-live="polite"
          >
            <div className="skeleton-box h-6 w-44" />
            <span className="text-xs text-[var(--text-secondary)]">
              正在连接 TradingView 实时行情终端 ({tvSymbol})…
            </span>
          </div>
        )}

        {hasError && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-[var(--bg-surface)] px-6 text-center animate-fade-in">
            <div className="flex h-9 w-9 items-center justify-center rounded border border-[var(--amber-border)] bg-[var(--amber-soft)] text-[var(--amber)]">
              <AlertTriangle className="h-4 w-4" />
            </div>
            <div className="max-w-md space-y-1">
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                TradingView 实时脚本暂未响应（{tvSymbol}）
              </p>
              <p className="text-[11px] leading-relaxed text-[var(--text-secondary)]">
                当前网络环境可能限制了外部实时组件加载。您可右上角一键切回「本地量化图」离线查看 10 年 OHLCV K 线，或直接前往 TradingView 官网查看。
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setReloadNonce((n) => n + 1)}
                className="tv-pill px-3"
              >
                重试连接
              </button>
              <a
                href={externalChartUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="tv-pill active px-3 no-underline"
              >
                <span>在 TradingView 打开完整图表 ↗</span>
              </a>
            </div>
          </div>
        )}
      </div>

      {/* Subtle Bottom Status Strip */}
      <div className="flex h-7 shrink-0 items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2.5 text-[11px] text-[var(--text-secondary)]">
        <div className="flex min-w-0 items-center gap-2 truncate">
          <span className="inline-flex items-center gap-1 font-mono-num font-semibold text-[var(--accent)]">
            <Radio className="h-3 w-3 shrink-0" />
            <span>{tvSymbol}</span>
          </span>
          {nameZh ? (
            <span className="truncate text-[var(--text-secondary)]">{nameZh}</span>
          ) : null}
          <span className="hidden text-[var(--text-muted)] sm:inline">
            · 美东时区 (ET) 实时分时 / 分钟线 / 画线工具
          </span>
        </div>

        <a
          href={externalChartUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center gap-1 font-medium text-[var(--accent)] transition-colors hover:text-[var(--text-primary)] no-underline"
        >
          <span>在 TradingView 打开完整图表 ↗</span>
          <ExternalLink className="h-3 w-3 shrink-0 opacity-80" />
        </a>
      </div>
    </div>
  );
}
