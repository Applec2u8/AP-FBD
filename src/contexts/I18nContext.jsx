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
      const str = String(rawNote).trim();
      const lower = str.toLowerCase();

      // Dynamic status badges saved in any previous locale
      if (lower.includes('dry-run mode')) {
        const dryLabels = {
          en: 'Dry-Run Mode (Post button not clicked)',
          th: 'Dry-Run Mode (ไม่ได้กดโพสต์จริง)',
          lo: 'Dry-Run Mode (ບໍ່ໄດ້ກົດໂພສຈິງ)',
        };
        return { label: dryLabels[locale] || dryLabels.en, raw: str };
      }
      if (str === 'stopped_by_user' || str === 'Stopped by Kill-Switch' || str === 'หยุดโดย Kill-Switch' || str === 'ຢຸດໂດຍ Kill-Switch') {
        const stopLabels = {
          en: 'Stopped by user',
          th: 'หยุดโดยผู้ใช้',
          lo: 'ຢຸດໂດຍຜູ້ໃຊ້',
        };
        return { label: stopLabels[locale] || stopLabels.en, raw: str };
      }
      if (str === 'skipped_by_user') {
        const skipLabels = {
          en: 'Skipped by user',
          th: 'ข้ามโดยผู้ใช้',
          lo: 'ຂ້າມໂດຍຜູ້ໃຊ້',
        };
        return { label: skipLabels[locale] || skipLabels.en, raw: str };
      }
      if (str === 'Stopped while queued') {
        const qLabels = {
          en: 'Stopped while queued',
          th: 'ยกเลิกระหว่างรอคิว',
          lo: 'ຍົກເລີກລະຫວ່າງລໍຖ້າຄິວ',
        };
        return { label: qLabels[locale] || qLabels.en, raw: str };
      }
      if (lower.includes('video_guard_emergency_stopped')) {
        return { label: t('campaigns.videoGuardStoppedNote'), raw: str };
      }
      if (str.startsWith('failed_blocked:') || str.startsWith('paused_by_block:')) {
        const payload = str.replace(/^(failed_blocked|paused_by_block):/, '');
        const [reason = 'spam_block', snippet = ''] = payload.split('|');
        const label = `${t('blockAlert.notePrefix')} (${reason})${snippet ? `: ${snippet.slice(0, 70)}` : ''}`;
        return { label, raw: str };
      }

      const knownKeys = [
        'extension_not_connected',
        'composer_not_found',
        'media_preview_timeout',
        'media_input_not_found_in_dialog',
        'local_media_missing',
        'paused_tab_switched',
        'video_guard_force_stopped',
      ];
      for (const k of knownKeys) {
        if (str === k || str.startsWith(`${k} `) || str.startsWith(`${k}:`)) {
          return { label: t(`errors.${k}`), raw: str };
        }
      }
      return { label: str, raw: '' };
    },
    [t, locale]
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
