import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RotateCw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected error occurred.',
    };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught application error:', error, errorInfo);
  }

  private handleReset = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  public render() {
    if (this.state.hasError) {
      let parsedError: { error?: string; operationType?: string; path?: string } | null = null;
      try {
        parsedError = JSON.parse(this.state.errorMessage);
      } catch {
        parsedError = null;
      }

      return (
        <div className="min-h-screen bg-[#F6F8FC] text-[#0B1B3B] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl shadow-lg p-6 space-y-4">
            <div className="flex items-center gap-3 text-[#D62328]">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h2 className="text-base font-black uppercase tracking-tight text-[#0B1B3B]">
                Application Error
              </h2>
            </div>

            {parsedError ? (
              <div className="p-3 bg-[#F6F8FC] border border-slate-200 rounded-lg text-xs font-mono space-y-1 text-slate-700">
                <p>
                  <span className="text-slate-500">Operation:</span>{' '}
                  <span className="text-[#0B1B3B] font-bold">{parsedError.operationType}</span>
                </p>
                {parsedError.path && (
                  <p>
                    <span className="text-slate-500">Path:</span> {parsedError.path}
                  </p>
                )}
                <p className="text-[#D62328] pt-1">{parsedError.error}</p>
              </div>
            ) : (
              <p className="text-xs text-slate-600 font-mono">{this.state.errorMessage}</p>
            )}

            <button
              onClick={this.handleReset}
              className="px-5 py-2.5 bg-[#0B1B3B] hover:bg-[#D62328] text-white text-xs font-bold uppercase tracking-wider rounded-lg inline-flex items-center gap-2 cursor-pointer transition-colors"
            >
              <RotateCw className="w-3.5 h-3.5" />
              <span>Reload Interface</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
