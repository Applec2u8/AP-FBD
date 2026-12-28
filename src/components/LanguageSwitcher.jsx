import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, Check } from 'lucide-react';
import { LOCALES } from '../i18n/translations';
import { useI18n } from '../contexts/I18nContext';

function FlagIcon({ code }) {
  if (code === 'en') {
    // Crisp UK / English Union Jack SVG
    return (
      <svg
        viewBox="0 0 24 16"
        className="h-3.5 w-5 shrink-0 rounded-[3px] ring-1 ring-black/10"
        aria-hidden="true"
      >
        <rect width="24" height="16" fill="#012169" />
        <path d="M0 0 L24 16 M24 0 L0 16" stroke="#ffffff" strokeWidth="3" />
        <path d="M0 0 L24 16 M24 0 L0 16" stroke="#C8102E" strokeWidth="1.4" />
        <path d="M12 0 V16 M0 8 H24" stroke="#ffffff" strokeWidth="5" />
        <path d="M12 0 V16 M0 8 H24" stroke="#C8102E" strokeWidth="2.8" />
      </svg>
    );
  }

  if (code === 'th') {
    // Crisp Thailand Flag SVG
    return (
      <svg
        viewBox="0 0 24 16"
        className="h-3.5 w-5 shrink-0 rounded-[3px] ring-1 ring-black/10"
        aria-hidden="true"
      >
        <rect width="24" height="16" fill="#A51931" />
        <rect y="2.67" width="24" height="10.66" fill="#F4F5F8" />
        <rect y="5.33" width="24" height="5.34" fill="#2D2A4A" />
      </svg>
    );
  }

  // Crisp Laos Flag SVG
  return (
    <svg
      viewBox="0 0 24 16"
      className="h-3.5 w-5 shrink-0 rounded-[3px] ring-1 ring-black/10"
      aria-hidden="true"
    >
      <rect width="24" height="16" fill="#CE1126" />
      <rect y="4" width="24" height="8" fill="#002868" />
      <circle cx="12" cy="8" r="2.8" fill="#FFFFFF" />
    </svg>
  );
}

export default function LanguageSwitcher() {
  const { locale, setLocale } = useI18n();
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);

  useEffect(() => {
    function handleOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside, { passive: true });
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, []);

  const current = LOCALES.find((l) => l.code === locale) || LOCALES[1];

  return (
    <div ref={containerRef} className="relative z-30">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="inline-flex touch-manipulation items-center gap-1.5 rounded-full border border-[#dadde1] bg-[#f0f2f5] px-2.5 py-1.5 text-xs font-semibold text-[#050505] transition hover:bg-[#e4e6eb]"
      >
        <FlagIcon code={current.code} />
        <span>{current.label}</span>
        <ChevronDown className={`h-3.5 w-3.5 text-[#65676b] transition ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute right-0 z-[70] mt-2 w-40 overflow-hidden rounded-2xl border border-[#dadde1] bg-white p-1.5 shadow-xl"
        >
          {LOCALES.map((item) => {
            const active = item.code === locale;
            return (
              <button
                key={item.code}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => {
                  setLocale(item.code);
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs font-medium transition ${
                  active
                    ? 'bg-[#e7f3ff] font-semibold text-[#1877f2]'
                    : 'text-[#050505] hover:bg-[#f0f2f5]'
                }`}
              >
                <span className="flex items-center gap-2">
                  <FlagIcon code={item.code} />
                  <span>{item.name}</span>
                </span>
                {active && <Check className="h-3.5 w-3.5 text-[#1877f2]" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
