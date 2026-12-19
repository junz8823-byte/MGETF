import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  public state: State = { hasError: false, message: '' };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || '界面渲染时发生未知异常',
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[MGETF ErrorBoundary]', error, info.componentStack);
  }

  public render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-dvh flex items-center justify-center p-4 bg-[var(--bg-canvas)] text-[var(--text-primary)]">
        <div className="terminal-panel max-w-md w-full p-6 space-y-4 text-center">
          <AlertTriangle
            className="h-8 w-8 mx-auto"
            style={{ color: 'var(--amber)' }}
          />
          <div className="space-y-1">
            <h1 className="text-base font-semibold">页面组件遇到意外状态</h1>
            <p className="text-xs text-[var(--text-secondary)] break-words">
              {this.state.message}
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--text-inverse)' }}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            重新加载终端
          </button>
        </div>
      </div>
    );
  }
}
