// Single source of truth for the latest Browser Extension version shipped in /public/ap-fbd-extension.zip.
// Keep in sync with extension/manifest.json ("version").
export const LATEST_EXTENSION_VERSION = '1.2.6';

// Default fallback configuration used when Supabase `public.browser_extensions`
// is unavailable, returns empty rows, or has store_url = null / status != 'published'.
export const EDGE_STORE_URL = (import.meta.env?.VITE_EDGE_STORE_URL || '').trim();
export const EDGE_STORE_STATUS = (
  import.meta.env?.VITE_EDGE_STORE_STATUS || 'pending'
)
  .trim()
  .toLowerCase(); // 'pending' | 'published'

export function isValidStoreUrl(url) {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  return /^https?:\/\//i.test(trimmed);
}

export function isStorePublished(entry) {
  if (!entry) return false;
  const status = String(entry.status || '').trim().toLowerCase();
  return status === 'published' && isValidStoreUrl(entry.store_url);
}

export const IS_EDGE_STORE_PUBLISHED = isStorePublished({
  status: EDGE_STORE_STATUS,
  store_url: EDGE_STORE_URL,
});

export const DEFAULT_BROWSER_EXTENSIONS = [
  {
    id: 'edge',
    browser: 'edge',
    display_name: 'Microsoft Edge',
    store_url: EDGE_STORE_URL || null,
    status: IS_EDGE_STORE_PUBLISHED ? 'published' : 'pending',
    is_recommended: true,
    latest_version: LATEST_EXTENSION_VERSION,
    sort_order: 1,
  },
];

export function normalizeBrowserExtensionRow(row, idx = 0) {
  const browser = String(row?.browser || row?.id || `browser-${idx}`)
    .trim()
    .toLowerCase();
  const displayName =
    String(row?.display_name || '').trim() ||
    (browser === 'edge'
      ? 'Microsoft Edge'
      : browser === 'chrome'
        ? 'Google Chrome'
        : browser.toUpperCase());
  const rawUrl = typeof row?.store_url === 'string' ? row.store_url.trim() : '';
  const validUrl = isValidStoreUrl(rawUrl) ? rawUrl : null;
  const rawStatus = String(row?.status || 'pending').trim().toLowerCase();
  const effectiveStatus =
    rawStatus === 'published' && validUrl ? 'published' : 'pending';

  return {
    id: row?.id || browser,
    browser,
    display_name: displayName,
    store_url: validUrl,
    status: effectiveStatus,
    is_recommended: Boolean(row?.is_recommended),
    latest_version: String(row?.latest_version || LATEST_EXTENSION_VERSION).trim(),
    sort_order: Number.isFinite(Number(row?.sort_order)) ? Number(row.sort_order) : idx + 1,
  };
}

export function compareVersions(current, latest = LATEST_EXTENSION_VERSION) {
  if (!current) return -1;
  const a = String(current)
    .replace(/^v/i, '')
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const b = String(latest)
    .replace(/^v/i, '')
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const x = a[i] || 0;
    const y = b[i] || 0;
    if (x < y) return -1;
    if (x > y) return 1;
  }
  return 0;
}
