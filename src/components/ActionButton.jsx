import React from 'react';
import { Loader2 } from 'lucide-react';

export default function ActionButton({
  loading = false,
  progressText = '',
  disabled = false,
  type = 'button',
  onClick,
  className = '',
  children,
  ...rest
}) {
  const isDisabled = Boolean(disabled || loading);

  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={loading}
      onClick={onClick}
      className={`inline-flex items-center justify-center gap-1.5 transition disabled:cursor-not-allowed disabled:opacity-55 ${className}`}
      {...rest}
    >
      {loading && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />}
      <span className="inline-flex items-center justify-center gap-1 whitespace-nowrap">
        {loading && progressText ? progressText : children}
      </span>
    </button>
  );
}
