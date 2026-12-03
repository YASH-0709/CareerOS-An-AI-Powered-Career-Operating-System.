import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  details?: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let message = error.message || 'An unexpected application error occurred.';
    let details: string | undefined;
    try {
      const parsed = JSON.parse(message) as {
        error?: string;
        operationType?: string;
        path?: string | null;
      };
      if (parsed && parsed.error) {
        message = parsed.error;
        details = [
          parsed.operationType ? `Operation: ${parsed.operationType}` : null,
          parsed.path ? `Path: ${parsed.path}` : null,
        ]
          .filter(Boolean)
          .join(' · ');
      }
    } catch {
      // Plain non-JSON error message
    }
    return { hasError: true, message, details };
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-canvas text-ink flex items-center justify-center p-6">
          <div className="max-w-lg w-full rounded-lg border border-outline bg-surface p-6 space-y-4">
            <div className="flex items-start gap-3">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-md bg-status-danger-bg text-status-danger shrink-0">
                <AlertTriangle size={20} />
              </span>
              <div className="space-y-1 min-w-0">
                <h1 className="font-display text-lg font-bold text-ink">
                  Something interrupted this workspace view
                </h1>
                <p className="text-sm text-ink-secondary break-words">
                  {this.state.message}
                </p>
                {this.state.details && (
                  <p className="font-mono text-xs text-ink-muted break-all">
                    {this.state.details}
                  </p>
                )}
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 pt-2 border-t border-divider">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '', details: undefined })}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-md bg-ocean hover:bg-ocean-hover text-ocean-contrast cursor-pointer"
              >
                <RotateCcw size={14} />
                Restore Workspace
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
