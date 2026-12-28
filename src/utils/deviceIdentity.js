// Browser Identity utility & Supabase sync layer for Local Media origin stamping.
// Browser prefix is strictly locked to the detected browser; device_alias is auto-randomized
// and user-editable (duplicates allowed).

import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { detectCurrentBrowser } from '../services/browserExtensions';

const ALIAS_STORAGE_KEY = 'ap_fbd_device_alias_v1';
const DEVICE_ID_STORAGE_KEY = 'ap_fbd_device_id_v1';
const MAX_ALIAS_LENGTH = 24;

export function getStoredDeviceId() {
  if (typeof localStorage === 'undefined') return '';
  try {
    const existing = localStorage.getItem(DEVICE_ID_STORAGE_KEY);
    if (existing && existing.length >= 8) return existing;
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `dev-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, generated);
    return generated;
  } catch {
    return '';
  }
}

const BROWSER_META = {
  edge: { key: 'edge', displayName: 'Microsoft Edge', shortName: 'Edge' },
  chrome: { key: 'chrome', displayName: 'Google Chrome', shortName: 'Chrome' },
  safari: { key: 'safari', displayName: 'Safari', shortName: 'Safari' },
  samsung: { key: 'samsung', displayName: 'Samsung Internet', shortName: 'Samsung' },
  brave: { key: 'brave', displayName: 'Brave', shortName: 'Brave' },
  firefox: { key: 'firefox', displayName: 'Firefox', shortName: 'Firefox' },
  opera: { key: 'opera', displayName: 'Opera', shortName: 'Opera' },
  other: { key: 'other', displayName: 'Browser', shortName: 'Browser' },
};

const BROWSER_BRAND_STYLES = {
  edge: {
    key: 'edge',
    label: 'Edge',
    dotClass: 'bg-[#0078D4]',
    badgeClass: 'bg-[#0078D4]/10 text-[#005a9e] border-[#0078D4]/30',
    textClass: 'text-[#0078D4]',
  },
  chrome: {
    key: 'chrome',
    label: 'Chrome',
    dotClass: 'bg-gradient-to-tr from-[#34A853] via-[#FBBC05] to-[#EA4335]',
    badgeClass: 'bg-[#1a73e8]/10 text-[#1a73e8] border-[#34A853]/35',
    textClass: 'text-[#1a73e8]',
  },
  safari: {
    key: 'safari',
    label: 'Safari',
    dotClass: 'bg-[#006CFF]',
    badgeClass: 'bg-[#006CFF]/10 text-[#0051c3] border-[#006CFF]/30',
    textClass: 'text-[#006CFF]',
  },
  samsung: {
    key: 'samsung',
    label: 'Samsung',
    dotClass: 'bg-[#5E4AE3]',
    badgeClass: 'bg-[#5E4AE3]/10 text-[#4534b8] border-[#5E4AE3]/30',
    textClass: 'text-[#5E4AE3]',
  },
  brave: {
    key: 'brave',
    label: 'Brave',
    dotClass: 'bg-[#FB542B]',
    badgeClass: 'bg-[#FB542B]/10 text-[#c93a17] border-[#FB542B]/30',
    textClass: 'text-[#FB542B]',
  },
  firefox: {
    key: 'firefox',
    label: 'Firefox',
    dotClass: 'bg-[#FF7139]',
    badgeClass: 'bg-[#FF7139]/10 text-[#c44510] border-[#FF7139]/30',
    textClass: 'text-[#FF7139]',
  },
  opera: {
    key: 'opera',
    label: 'Opera',
    dotClass: 'bg-[#FF1B2D]',
    badgeClass: 'bg-[#FF1B2D]/10 text-[#c81020] border-[#FF1B2D]/30',
    textClass: 'text-[#FF1B2D]',
  },
};

export function detectDeviceType() {
  if (typeof navigator === 'undefined') return 'Desktop';
  const ua = String(navigator.userAgent || '');
  const platform = String(navigator.platform || '');
  const touchPoints = Number(navigator.maxTouchPoints || 0);

  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/iPad/i.test(ua) || (platform === 'MacIntel' && touchPoints > 1)) return 'iPad';
  if (/Android/i.test(ua)) {
    return /Mobile/i.test(ua) ? 'Android' : 'Tablet';
  }
  if (/Tablet|Silk|PlayBook/i.test(ua)) return 'Tablet';
  return 'Desktop';
}

export function isMobileOrTabletDevice() {
  const dt = detectDeviceType();
  return dt !== 'Desktop';
}

export function resolveBrowserBrandKey(browserKeyOrName = '') {
  const s = String(browserKeyOrName || '')
    .toLowerCase()
    .replace(/[\s_-]+/g, '');
  if (!s) return 'other';
  if (s.includes('samsung') || s.includes('samsungbrowser')) return 'samsung';
  if (s.includes('edge') || s.includes('msedge') || s.includes('edgios') || s.includes('edga') || s.includes('edg')) return 'edge';
  if (s.includes('brave')) return 'brave';
  if (s.includes('firefox') || s.includes('fxios')) return 'firefox';
  if (s.includes('opera') || s.includes('opr') || s.includes('opt')) return 'opera';
  if (s.includes('chrome') || s.includes('googlechrome') || s.includes('crios') || s.includes('chromium')) return 'chrome';
  if (s.includes('safari')) return 'safari';
  return 'other';
}

export function getBrowserBrandStyle(browserKeyOrName = '') {
  const key = resolveBrowserBrandKey(browserKeyOrName);
  return BROWSER_BRAND_STYLES[key] || {
    key: 'default',
    label: browserKeyOrName || 'Browser',
    dotClass: 'bg-[#64748b]',
    badgeClass: 'bg-[#f1f5f9] text-[#334155] border-[#cbd5e1]',
    textClass: 'text-[#334155]',
  };
}

export function summarizeLocalMediaOrigins(media = []) {
  const items = Array.isArray(media) ? media : [];
  const locals = items.filter((m) => {
    const srcType = String(m?.source_type || m?.source || '').toLowerCase();
    if (srcType === 'url' || srcType === 'mega' || srcType === 'cloud') return false;
    const url = String(m?.url || '');
    if (
      srcType !== 'local' &&
      (url.startsWith('http://') || url.startsWith('https://'))
    ) {
      return false;
    }
    return srcType === 'local' || url.startsWith('local://');
  });

  if (locals.length === 0) {
    return { hasLocal: false, count: 0, isMixed: false, uniqueCombos: [] };
  }

  const stamped = locals.filter(
    (m) => m.origin_browser_short || m.origin_browser || m.origin_device_alias || m.origin_license
  );
  if (stamped.length === 0) {
    return { hasLocal: true, count: locals.length, hasStamp: false, isMixed: false, uniqueCombos: [] };
  }

  const comboMap = new Map();
  for (const m of stamped) {
    const browserShort = m.origin_browser_short || m.origin_browser || '';
    const browserKey = resolveBrowserBrandKey(m.origin_browser_key || browserShort);
    const deviceId = m.origin_device_id || '';
    const deviceAlias = m.origin_device_alias || '';
    const license = m.origin_license || '';
    const key = `${browserKey}|${deviceId}|${deviceAlias}|${license}`;
    if (!comboMap.has(key)) {
      comboMap.set(key, {
        browserKey,
        browserShort: browserShort || BROWSER_BRAND_STYLES[browserKey]?.label || 'Browser',
        deviceId,
        deviceAlias,
        license,
        count: 0,
      });
    }
    comboMap.get(key).count += 1;
  }

  const uniqueCombos = Array.from(comboMap.values());
  const first = uniqueCombos[0];
  return {
    hasLocal: true,
    hasStamp: true,
    count: locals.length,
    isMixed: uniqueCombos.length > 1,
    browserKey: first.browserKey,
    browserShort: first.browserShort,
    deviceAlias: first.deviceAlias,
    license: first.license,
    uniqueCombos,
  };
}

export function getLockedBrowserMeta() {
  const ua = typeof navigator !== 'undefined' ? String(navigator.userAgent || '') : '';
  const deviceType = detectDeviceType();
  let key = 'other';

  if (/SamsungBrowser/i.test(ua)) key = 'samsung';
  else if (/Edg\/|EdgiOS\/|EdgA\/|Edge\//i.test(ua)) key = 'edge';
  else if (/OPR\/|Opera\/|OPT\//i.test(ua)) key = 'opera';
  else if ((typeof navigator !== 'undefined' && navigator.brave && typeof navigator.brave.isBrave === 'function') || /Brave/i.test(ua)) key = 'brave';
  else if (/Firefox\/|FxiOS\//i.test(ua)) key = 'firefox';
  else if (/Chrome\/|CriOS\/|Chromium\//i.test(ua)) key = 'chrome';
  else if (/Safari\//i.test(ua)) key = 'safari';
  else {
    const fallback = detectCurrentBrowser();
    key = BROWSER_META[fallback] ? fallback : 'other';
  }

  const base = BROWSER_META[key] || BROWSER_META.other;
  const isMobileOrTablet = deviceType !== 'Desktop';
  return {
    key: base.key,
    deviceType,
    displayName: isMobileOrTablet ? `${base.displayName} • ${deviceType}` : base.displayName,
    shortName: isMobileOrTablet ? `${base.shortName} • ${deviceType}` : base.shortName,
  };
}

export function buildSafeLicenseTag(userId) {
  if (!userId || typeof userId !== 'string') return 'LIC-GUEST';
  const clean = userId.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  return `LIC-${clean.slice(0, 6) || 'USER'}`;
}

export function sanitizeAlias(raw) {
  const trimmed = String(raw || '')
    .replace(/\s+/g, '-')
    .replace(/[^\w\-ก-๙ກ-ໝ]/g, '')
    .trim()
    .slice(0, MAX_ALIAS_LENGTH);
  return trimmed;
}

function generateRandomAlias() {
  const chars = 'abcdefghijkmnpqrstuvwxyz23456789';
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `pc-${suffix}`;
}

export function getStoredDeviceAlias() {
  if (typeof localStorage === 'undefined') return generateRandomAlias();
  try {
    const existing = sanitizeAlias(localStorage.getItem(ALIAS_STORAGE_KEY));
    if (existing) return existing;
    const generated = generateRandomAlias();
    localStorage.setItem(ALIAS_STORAGE_KEY, generated);
    return generated;
  } catch {
    return generateRandomAlias();
  }
}

export function getCurrentDeviceIdentity(userId = null) {
  const browser = getLockedBrowserMeta();
  const alias = getStoredDeviceAlias();
  const deviceId = getStoredDeviceId();
  const licenseTag = buildSafeLicenseTag(userId);
  const originHint = typeof window !== 'undefined' ? window.location.origin : '';
  return {
    device_id: deviceId,
    device_type: browser.deviceType || detectDeviceType(),
    browser_key: browser.key,
    browser_display_name: browser.displayName,
    browser_short_name: browser.shortName,
    device_alias: alias,
    origin_license: licenseTag,
    origin_hint: originHint,
  };
}

export function formatDeviceBadgeLabel(identity) {
  if (!identity) return '';
  return `[${identity.browser_short_name || identity.browser_display_name}] • ${identity.device_alias}`;
}

export async function upsertDeviceIdentityToDb(userId, identity) {
  if (!userId || !isSupabaseConfigured || !supabase) {
    return { ok: true, skipped: true };
  }
  try {
    const payload = {
      user_id: userId,
      license_key: identity.origin_license || buildSafeLicenseTag(userId),
      browser_key: identity.browser_key,
      browser_display_name: identity.browser_display_name,
      device_alias: identity.device_alias,
      origin_hint: identity.origin_hint || '',
      updated_at: new Date().toISOString(),
    };
    const { error } = await supabase
      .from('browser_device_identities')
      .upsert(payload, { onConflict: 'user_id,browser_key,origin_hint' });
    if (error) {
      return { ok: false, error: error.message || 'Database rejected update' };
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || 'Network error' };
  }
}

export async function saveDeviceAlias(userId, nextAlias) {
  const res = await saveDeviceAliasDbFirst(userId, nextAlias);
  return res.identity;
}

/**
 * DB-First save: writes to Supabase BEFORE touching localStorage.
 * If DB fails / RLS rejects, rolls back and returns previousIdentity with ok: false.
 */
export async function saveDeviceAliasDbFirst(userId, nextAlias, previousIdentity = null) {
  const prev = previousIdentity || getCurrentDeviceIdentity(userId);
  const cleaned = sanitizeAlias(nextAlias) || prev.device_alias;
  const candidate = {
    ...prev,
    device_alias: cleaned,
  };

  const dbRes = await upsertDeviceIdentityToDb(userId, candidate);
  if (!dbRes.ok) {
    return {
      ok: false,
      error: dbRes.error || 'Failed to save device alias',
      identity: prev,
      previousAlias: prev.device_alias,
      changed: false,
    };
  }

  try {
    localStorage.setItem(ALIAS_STORAGE_KEY, cleaned);
  } catch {
    // ignore storage errors
  }

  return {
    ok: true,
    identity: candidate,
    previousAlias: prev.device_alias,
    changed: cleaned !== prev.device_alias,
    skippedDb: Boolean(dbRes.skipped),
  };
}

export async function syncDeviceIdentityFromDb(userId) {
  const localIdentity = getCurrentDeviceIdentity(userId);
  if (!userId || !isSupabaseConfigured || !supabase) return localIdentity;
  try {
    const { data, error } = await supabase
      .from('browser_device_identities')
      .select('device_alias, license_key, updated_at')
      .eq('user_id', userId)
      .eq('browser_key', localIdentity.browser_key)
      .eq('origin_hint', localIdentity.origin_hint)
      .maybeSingle();

    if (error) return localIdentity;

    if (data?.device_alias) {
      const cleaned = sanitizeAlias(data.device_alias);
      if (cleaned) {
        try {
          localStorage.setItem(ALIAS_STORAGE_KEY, cleaned);
        } catch {
          // ignore
        }
        return {
          ...localIdentity,
          device_alias: cleaned,
        };
      }
    } else {
      // First time this user + browser + origin connects -> persist generated random alias
      await upsertDeviceIdentityToDb(userId, localIdentity);
    }
  } catch {
    // Silent fallback when table 009 is not yet migrated
  }
  return localIdentity;
}

export function buildLocalOriginStamp(userId = null) {
  const id = getCurrentDeviceIdentity(userId);
  return {
    origin_device_id: id.device_id,
    origin_browser: id.browser_display_name,
    origin_browser_key: id.browser_key,
    origin_browser_short: id.browser_short_name,
    origin_device_alias: id.device_alias,
    origin_license: id.origin_license,
  };
}
