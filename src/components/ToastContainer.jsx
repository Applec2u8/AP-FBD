import React from 'react';
import { CheckCircle2, AlertOctagon, AlertTriangle, X } from 'lucide-react';

export default function ToastContainer({ toasts, onDismiss }) {
  if (!toasts || toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed right-3 bottom-20 z-50 flex w-[calc(100vw-1.5rem)] max-w-sm flex-col gap-2.5 sm:right-6 lg:bottom-6"
    >
      {toasts.map((toast) => {
        const isError = toast.type === 'error';
        const isWarn = toast.type === 'warning';
        const Icon = isError
          ? AlertOctagon
          : isWarn
            ? AlertTriangle
            : CheckCircle2;

        return (
          <div
            key={toast.id}
            className={`rounded-2xl border bg-white p-4 shadow-xl transition-all ${
              isError
                ? 'border-[#e41e3f]/40'
                : isWarn
                  ? 'border-[#f5b914]/50'
                  : 'border-[#31a24c]/40'
            }`}
          >
            <div className="flex items-start gap-2.5">
              <Icon
                className={`mt-0.5 h-4 w-4 shrink-0 ${
                  isError
                    ? 'text-[#e41e3f]'
                    : isWarn
                      ? 'text-[#f5b914]'
                      : 'text-[#31a24c]'
                }`}
              />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-xs font-bold text-[#050505]">{toast.title}</p>
                {toast.message && (
                  <p className="text-xs text-[#65676b] break-words">{toast.message}</p>
                )}
                {toast.rawError && (
                  <pre className="max-h-28 overflow-auto rounded-xl bg-[#f0f2f5] p-2 font-mono text-[10px] text-[#e41e3f]">
                    {toast.rawError}
                  </pre>
                )}
              </div>
              <button
                type="button"
                onClick={() => onDismiss(toast.id)}
                className="rounded-full p-1 text-[#65676b] hover:bg-[#f0f2f5]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
