import React from 'react';
import { Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';

/**
 * Compact save feedback banner with animated progress bar.
 * status: 'idle' | 'saving' | 'success' | 'error'
 */
export default function SaveStatusBanner({ status = 'idle', message = '' }) {
  const { t } = useI18n();
  if (!status || status === 'idle') return null;

  const isSaving = status === 'saving';
  const isSuccess = status === 'success';
  const isError = status === 'error';

  const defaultMsg = isSaving
    ? t('common.saving')
    : isSuccess
      ? t('common.savedSuccess')
      : t('common.saveFailed');

  return (
    <div
      role="status"
      aria-live="polite"
      className={`overflow-hidden rounded-xl border text-xs font-semibold transition-all ${
        isSaving
          ? 'border-[#1877f2]/35 bg-[#e7f3ff] text-[#0b4ea2]'
          : isSuccess
            ? 'border-[#31a24c]/40 bg-[#31a24c]/12 text-[#1b6e2d]'
            : 'border-[#e41e3f]/35 bg-[#e41e3f]/10 text-[#c81835]'
      }`}
    >
      <div className="flex items-center gap-2 px-3 py-2">
        {isSaving && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#1877f2]" />}
        {isSuccess && <CheckCircle2 className="h-4 w-4 shrink-0 text-[#31a24c]" />}
        {isError && <AlertCircle className="h-4 w-4 shrink-0 text-[#e41e3f]" />}
        <span className="min-w-0 flex-1 break-words">{message || defaultMsg}</span>
      </div>
      <div className="h-1 w-full overflow-hidden bg-black/5">
        {isSaving ? (
          <div className="animate-progress-indeterminate h-full w-1/3 rounded-full bg-[#1877f2]" />
        ) : isSuccess ? (
          <div className="h-full w-full bg-[#31a24c] transition-all duration-300" />
        ) : (
          <div className="h-full w-full bg-[#e41e3f]" />
        )}
      </div>
    </div>
  );
}
