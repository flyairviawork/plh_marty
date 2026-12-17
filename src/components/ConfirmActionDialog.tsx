import { useEffect } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, X } from 'lucide-react';
import type { ConfirmDialogState } from '../types';

interface ConfirmActionDialogProps {
  dialog: ConfirmDialogState | null;
  isBusy: boolean;
  onClose: () => void;
  onExecute: () => void;
}

export function ConfirmActionDialog({
  dialog,
  isBusy,
  onClose,
  onExecute,
}: ConfirmActionDialogProps) {
  useEffect(() => {
    if (!dialog) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isBusy) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [dialog, isBusy, onClose]);

  if (!dialog) return null;

  const isDanger = dialog.variant === 'danger';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden">
        <div className="p-5 sm:p-6">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div
                className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                  isDanger ? 'bg-rose-50 text-rose-600' : 'bg-blue-50 text-blue-700'
                }`}
              >
                {isDanger ? <AlertTriangle className="h-5 w-5" /> : <CheckCircle2 className="h-5 w-5" />}
              </div>
              <div>
                <h2
                  id="confirm-dialog-title"
                  className="font-display text-base font-bold text-slate-900 leading-snug"
                >
                  {dialog.title}
                </h2>
                <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                  {dialog.description}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={isBusy}
              aria-label="Đóng hộp thoại xác nhận"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors disabled:opacity-50"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {dialog.details && dialog.details.length > 0 && (
            <div className="mt-4 rounded-xl bg-slate-50 border border-slate-200/80 px-4 py-3 space-y-1.5">
              {dialog.details.map((line, idx) => (
                <p key={idx} className="text-xs text-slate-700 leading-relaxed">
                  {line}
                </p>
              ))}
            </div>
          )}

          <div className="mt-6 flex flex-col-reverse sm:flex-row sm:justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={isBusy}
              className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap disabled:opacity-50"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={onExecute}
              disabled={isBusy}
              className={`min-h-[44px] px-5 py-2.5 rounded-xl text-sm font-semibold text-white transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap disabled:opacity-60 ${
                isDanger
                  ? 'bg-rose-600 hover:bg-rose-700'
                  : 'bg-blue-700 hover:bg-blue-800'
              }`}
            >
              {isBusy && <Loader2 className="h-4 w-4 animate-spin" />}
              {dialog.confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
