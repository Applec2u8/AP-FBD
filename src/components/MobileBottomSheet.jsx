import React, { useEffect } from 'react';
import { X } from 'lucide-react';

/**
 * Reusable mobile slide-up bottom sheet (< lg only).
 * Locks body scroll while open and supports tap-backdrop or close button dismissal.
 */
export default function MobileBottomSheet({ isOpen, onClose, title, subtitle, children }) {
  useEffect(() => {
    if (!isOpen) return;
    const isMobile = window.innerWidth < 1024;
    if (!isMobile) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[65] flex flex-col justify-end lg:hidden"
      role="dialog"
      aria-modal="true"
    >
      {/* Dimmed backdrop */}
      <div
        onClick={onClose}
        className="animate-backdrop-fade absolute inset-0 bg-black/45 backdrop-blur-[2px]"
      />

      {/* Slide-up Sheet */}
      <div className="animate-sheet-up relative z-10 flex h-[92dvh] max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[28px] border-t border-[#dadde1] bg-white shadow-[0_-12px_40px_rgba(0,0,0,0.22)]">
        {/* Grab handle */}
        <div className="flex justify-center pt-2.5 pb-1">
          <span className="h-1 w-10 rounded-full bg-[#dadde1]" />
        </div>

        {/* Sticky Sheet Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#dadde1] px-4 py-2.5">
          <div className="min-w-0">
            <h3 className="truncate text-sm font-bold text-[#050505]">{title}</h3>
            {subtitle && (
              <p className="truncate text-[11px] text-[#65676b]">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="shrink-0 rounded-full bg-[#f0f2f5] p-1.5 text-[#65676b] transition hover:bg-[#e4e6eb] hover:text-[#050505]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-3.5 pt-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {children}
        </div>
      </div>
    </div>
  );
}
