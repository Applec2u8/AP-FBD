// Single source of truth for the latest Chrome Extension version shipped in /public/ap-fbd-extension.zip.
// Keep in sync with extension/manifest.json ("version").
export const LATEST_EXTENSION_VERSION = '1.2.4';

export function compareVersions(current, latest = LATEST_EXTENSION_VERSION) {
  if (!current) return -1;
  const a = String(current).replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const b = String(latest).replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const x = a[i] || 0;
    const y = b[i] || 0;
    if (x < y) return -1;
    if (x > y) return 1;
  }
  return 0;
}
