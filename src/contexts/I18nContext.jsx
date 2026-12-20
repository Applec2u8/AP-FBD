import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { translations } from '../i18n/translations';

const LOCALE_STORAGE_KEY = 'ap_fbo_locale_v1';
const VALID_LOCALES = new Set(['en', 'th', 'lo']);

const I18nContext = createContext(null);

function getNestedValue(obj, path) {
  return path.split('.').reduce((acc, part) => (acc && acc[part] !== undefined ? acc[part] : undefined), obj);
}

function interpolate(str, vars) {
  if (typeof str !== 'string' || !vars) return str;
  return str.replace(/\{(\w+)\}/g, (_, k) =>
    vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : `{${k}}`
  );
}

export function I18nProvider({ children }) {
  const [locale, setLocaleState] = useState(() => {
    try {
      const saved = localStorage.getItem(LOCALE_STORAGE_KEY);
      if (saved && VALID_LOCALES.has(saved)) return saved;
    } catch {
      // ignore
    }
    return 'th';
  });

  const setLocale = useCallback((nextLocale) => {
    if (!VALID_LOCALES.has(nextLocale)) return;
    setLocaleState(nextLocale);
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, nextLocale);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const t = useCallback(
    (key, vars) => {
      const dict = translations[locale] || translations.th;
      let val = getNestedValue(dict, key);
      if (val === undefined) {
        val = getNestedValue(translations.en, key);
      }
      if (val === undefined) {
        val = getNestedValue(translations.th, key);
      }
      if (val === undefined) return key;
      return typeof val === 'string' ? interpolate(val, vars) : val;
    },
    [locale]
  );

  const translateSystemNote = useCallback(
    (rawNote) => {
      if (!rawNote) return { label: '', raw: '' };
      const knownKeys = [
        'extension_not_connected',
        'composer_not_found',
        'media_preview_timeout',
        'media_input_not_found_in_dialog',
      ];
      for (const k of knownKeys) {
        if (rawNote === k || rawNote.startsWith(`${k} `)) {
          return { label: t(`errors.${k}`), raw: rawNote };
        }
      }
      return { label: rawNote, raw: '' };
    },
    [t]
  );

  return (
    <I18nContext.Provider value={{ locale, setLocale, t, translateSystemNote }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used within I18nProvider');
  }
  return ctx;
}
