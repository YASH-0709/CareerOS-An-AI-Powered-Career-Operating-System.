import React, { useEffect } from 'react';
import { AlertTriangle, X } from 'lucide-react';

export interface ConfirmActionState {
  title: string;
  description: string;
  items?: string[];
  confirmLabel: string;
  destructive?: boolean;
  onConfirm: () => Promise<void> | void;
}

interface ConfirmActionModalProps {
  action: ConfirmActionState | null;
  busy?: boolean;
  onClose: () => void;
}

export function ConfirmActionModal({
  action,
  busy = false,
  onClose,
}: ConfirmActionModalProps) {
  useEffect(() => {
    if (!action) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [action, busy, onClose]);

  if (!action) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-canvas/80 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-action-title"
    >
      <div className="w-full max-w-md rounded-lg border border-outline bg-surface shadow-xl p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span
              className={`inline-flex h-9 w-9 items-center justify-center rounded-md shrink-0 ${
                action.destructive
                  ? 'bg-status-danger-bg text-status-danger'
                  : 'bg-electric-soft text-electric-text'
              }`}
            >
              <AlertTriangle size={18} />
            </span>
            <div>
              <h2
                id="confirm-action-title"
                className="font-display text-lg font-bold text-ink"
              >
                {action.title}
              </h2>
              <p className="text-sm text-ink-secondary mt-1 leading-relaxed">
                {action.description}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close confirmation"
            className="p-1.5 rounded-md text-ink-muted hover:text-ink hover:bg-surface-low cursor-pointer disabled:opacity-50"
          >
            <X size={16} />
          </button>
        </div>

        {action.items && action.items.length > 0 && (
          <div className="rounded-md border border-divider bg-surface-low p-3 space-y-1">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
              Affected item{action.items.length > 1 ? 's' : ''} ({action.items.length})
            </p>
            <ul className="text-xs text-ink space-y-1 max-h-32 overflow-y-auto">
              {action.items.map((item, idx) => (
                <li key={`${item}-${idx}`} className="truncate">
                  · {item}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-divider">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold rounded-md border border-outline bg-surface text-ink-secondary hover:bg-surface-low cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              await action.onConfirm();
            }}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer disabled:opacity-50 ${
              action.destructive
                ? 'bg-status-danger text-white hover:opacity-90'
                : 'bg-ocean hover:bg-ocean-hover text-ocean-contrast'
            }`}
          >
            {busy ? 'Applying...' : action.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
