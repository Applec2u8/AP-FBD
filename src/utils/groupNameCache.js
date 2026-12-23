// Strict per-user cache & helpers for Facebook Group name auto-fill

function getCacheKey(userId) {
  return userId
    ? `ap_fbd_u_${userId}_group_name_cache_v1`
    : 'ap_fbd_guest_group_name_cache_v1';
}

/**
 * Extracts a normalized key for a Facebook Group URL (ID or slug, lowercased).
 */
export function normalizeGroupKey(rawUrl = '') {
  const s = String(rawUrl || '').trim();
  if (!s) return '';
  const match = s.match(/facebook\.com\/groups\/([^/?#]+)/i);
  if (match && match[1]) {
    return match[1].toLowerCase();
  }
  try {
    const u = new URL(s);
    return `${u.hostname.toLowerCase()}${u.pathname.replace(/\/+$/, '').toLowerCase()}`;
  } catch {
    return s.toLowerCase();
  }
}

/**
 * Generates a readable temporary label from a Facebook Group URL/ID.
 */
export function extractTempGroupLabel(rawUrl = '') {
  const key = normalizeGroupKey(rawUrl);
  if (!key) return 'Group';
  return `Group ${key}`;
}

/**
 * Returns true if the group still uses a placeholder / un-synced label.
 */
export function isPendingNameSync(group) {
  const label = String(group?.label || '').trim();
  if (!label) return true;
  if (label === 'Facebook Group') return true;
  const temp = extractTempGroupLabel(group?.url || '');
  if (label.toLowerCase() === temp.toLowerCase()) return true;
  return false;
}

export function loadGroupNameCache(userId) {
  try {
    const raw = localStorage.getItem(getCacheKey(userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function getCachedGroupName(userId, url) {
  const key = normalizeGroupKey(url);
  if (!key) return '';
  const cache = loadGroupNameCache(userId);
  return String(cache[key] || '').trim();
}

export function saveCachedGroupName(userId, url, name) {
  const key = normalizeGroupKey(url);
  const cleanName = String(name || '').trim();
  if (!key || !cleanName) return;
  try {
    const cache = loadGroupNameCache(userId);
    cache[key] = cleanName;
    localStorage.setItem(getCacheKey(userId), JSON.stringify(cache));
  } catch {
    // ignore storage errors
  }
}
