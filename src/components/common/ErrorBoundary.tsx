import React from 'react';
import { AlertTriangle, RefreshCw, Home } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  scopeLabel?: string;
  onRetrySync?: () => void;
  onBackHome?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Terjadi kendala saat menampilkan halaman.',
    };
  }

  public componentDidCatch(error: Error, info: React.ErrorInfo) {
    if (typeof console !== 'undefined') {
      console.error(`[ErrorBoundary${this.props.scopeLabel ? `:${this.props.scopeLabel}` : ''}]`, error, info?.componentStack);
    }
  }

  private handleReloadPanel = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  private handleSyncAndRetry = () => {
    this.setState({ hasError: false, errorMessage: '' });
    if (this.props.onRetrySync) {
      this.props.onRetrySync();
    }
  };

  public render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="glass-surface-strong rounded-3xl p-6 sm:p-8 max-w-lg mx-auto my-6 text-center space-y-4 border border-amber-200/80">
        <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 border border-amber-200 flex items-center justify-center mx-auto">
          <AlertTriangle className="w-6 h-6" />
        </div>
        <div className="space-y-1">
          <h3 className="text-sm sm:text-base font-bold text-[#12211A]">
            Tampilan {this.props.scopeLabel || 'Halaman'} Sempat Terhenti
          </h3>
          <p className="text-xs text-[#465950] leading-relaxed">
            Sesi akun Anda tetap aman. Coba muat ulang panel ini atau segarkan data terbaru dari server.
          </p>
          {this.state.errorMessage && (
            <p className="text-[11px] font-mono text-amber-800 bg-amber-50/90 border border-amber-200/70 rounded-xl px-3 py-2 break-words mt-2">
              {this.state.errorMessage}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          <button
            type="button"
            onClick={this.handleReloadPanel}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F6B43] hover:bg-[#0B5233] text-white text-xs font-bold cursor-pointer transition"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Muat Ulang Panel</span>
          </button>
          {this.props.onRetrySync && (
            <button
              type="button"
              onClick={this.handleSyncAndRetry}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold cursor-pointer transition"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Segarkan Data</span>
            </button>
          )}
          {this.props.onBackHome && (
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, errorMessage: '' });
                this.props.onBackHome?.();
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer transition"
            >
              <Home className="w-3.5 h-3.5" />
              <span>Ke Beranda</span>
            </button>
          )}
        </div>
      </div>
    );
  }
}
