// Clean data/service layer for public.browser_extensions.
// Keeps browser detection, URL validation, silent DB fallback, and future admin readiness out of JSX.

import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
  LATEST_EXTENSION_VERSION,
  EDGE_STORE_URL,
  IS_EDGE_STORE_PUBLISHED,
  isValidStoreUrl,
  isStorePublished,
  compareVersions,
} from '../config/extension';

export const MANUAL_SUPPORTED_BROWSERS = [
  { key: 'edge', name: 'Microsoft Edge', extensionsUrl: 'edge://extensions' },
  { key: 'chrome', name: 'Google Chrome', extensionsUrl: 'chrome://extensions' },
  { key: 'brave', name: 'Brave', extensionsUrl: 'brave://extensions' },
  { key: 'opera', name: 'Opera', extensionsUrl: 'opera://extensions' },
];

export const FALLBACK_BROWSER_EXTENSIONS = [
  {
    browser_key: 'edge',
    display_name: 'Microsoft Edge',
    store_url: EDGE_STORE_URL || null,
    status: IS_EDGE_STORE_PUBLISHED ? 'published' : 'pending',
    latest_version: LATEST_EXTENSION_VERSION,
    is_main: true,
    zip_url: null,
    sort_order: 1,
  },
];

export function detectCurrentBrowser() {
  if (typeof navigator === 'undefined') return 'edge';
  const ua = String(navigator.userAgent || '').toLowerCase();
  if (ua.includes('edg/') || ua.includes('edge/')) return 'edge';
  if (ua.includes('opr/') || ua.includes('opera/')) return 'opera';
  if (navigator.brave && typeof navigator.brave.isBrave === 'function') return 'brave';
  if (ua.includes('brave')) return 'brave';
  if (ua.includes('chrome/') || ua.includes('crios/')) return 'chrome';
  return 'edge';
}

export function getExtensionsPageUrl(browserKey) {
  const match = MANUAL_SUPPORTED_BROWSERS.find((b) => b.key === browserKey);
  return match ? match.extensionsUrl : 'chrome://extensions';
}

export function normalizeBrowserExtensionV2(row, idx = 0) {
  const key = String(row?.browser_key || row?.browser || row?.id || `browser-${idx}`)
    .trim()
    .toLowerCase();
  const displayName =
    String(row?.display_name || '').trim() ||
    MANUAL_SUPPORTED_BROWSERS.find((b) => b.key === key)?.name ||
    key.toUpperCase();

  const rawStoreUrl = typeof row?.store_url === 'string' ? row.store_url.trim() : '';
  const validStoreUrl = isValidStoreUrl(rawStoreUrl) ? rawStoreUrl : null;

  const rawZipUrl = typeof row?.zip_url === 'string' ? row.zip_url.trim() : '';
  const validZipUrl =
    rawZipUrl && (isValidStoreUrl(rawZipUrl) || rawZipUrl.startsWith('/'))
      ? rawZipUrl
      : null;

  const rawStatus = String(row?.status || 'pending').trim().toLowerCase();
  const effectiveStatus =
    rawStatus === 'disabled' || rawStatus === 'hidden'
      ? 'disabled'
      : rawStatus === 'published' && validStoreUrl
        ? 'published'
        : 'pending';

  return {
    browser_key: key,
    display_name: displayName,
    store_url: validStoreUrl,
    status: effectiveStatus,
    latest_version: String(row?.latest_version || LATEST_EXTENSION_VERSION).trim(),
    is_main: Boolean(row?.is_main ?? row?.is_recommended),
    zip_url: validZipUrl,
    sort_order: Number.isFinite(Number(row?.sort_order)) ? Number(row.sort_order) : idx + 1,
  };
}

/**
 * Fetches browser_extensions from Supabase ordered by sort_order.
 * Silently falls back to FALLBACK_BROWSER_EXTENSIONS on any error, missing table, or empty result.
 */
export async function fetchBrowserExtensions() {
  if (!isSupabaseConfigured || !supabase) {
    return FALLBACK_BROWSER_EXTENSIONS;
  }
  try {
    const { data, error } = await supabase
      .from('browser_extensions')
      .select('*')
      .order('sort_order', { ascending: true });

    if (error || !Array.isArray(data) || data.length === 0) {
      return FALLBACK_BROWSER_EXTENSIONS;
    }

    const normalized = data
      .map((row, idx) => normalizeBrowserExtensionV2(row, idx))
      .filter((row) => row.status !== 'disabled')
      .sort((a, b) => a.sort_order - b.sort_order);

    return normalized.length > 0 ? normalized : FALLBACK_BROWSER_EXTENSIONS;
  } catch {
    return FALLBACK_BROWSER_EXTENSIONS;
  }
}

/**
 * Returns the main entry (always first) plus ONLY secondary browsers that are
 * published AND have a valid store_url.
 */
export function getVisibleStoreEntries(entries = []) {
  const list = Array.isArray(entries) && entries.length > 0 ? entries : FALLBACK_BROWSER_EXTENSIONS;
  const mainEntry = list.find((e) => e.is_main) || list[0];
  const publishedOthers = list.filter(
    (e) => e.browser_key !== mainEntry.browser_key && isStorePublished(e)
  );
  return {
    mainEntry,
    publishedOthers,
    visible: [mainEntry, ...publishedOthers],
  };
}

/**
 * Always picks the higher version between the web app bundle (`LATEST_EXTENSION_VERSION`)
 * and Supabase `latest_version` so HeaderBar and ExtensionModal never disagree.
 */
export function resolveEffectiveLatestVersion(entries = []) {
  const mainEntry = (entries || []).find((e) => e.is_main) || entries?.[0];
  const dbVer = mainEntry?.latest_version || '';
  if (dbVer && compareVersions(dbVer, LATEST_EXTENSION_VERSION) > 0) {
    return dbVer;
  }
  return LATEST_EXTENSION_VERSION;
}

/**
 * Finds the entry matching the user's current browser if it has a valid published Store URL.
 */
export function getInstallTargetForBrowser(entries = [], browserKey) {
  const match = (entries || []).find((e) => e.browser_key === browserKey);
  if (match && isStorePublished(match)) {
    return match;
  }
  return null;
}

export { isStorePublished };
