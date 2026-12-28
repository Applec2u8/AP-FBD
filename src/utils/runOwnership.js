// Lightweight per-browser Run Ownership helper (works with zero DB migration).
// Embeds a readable owner marker in `campaign_title` (`· [Browser • Alias]`) so
// Supabase Realtime immediately shows all other browsers which device owns a run,
// while tracking exact owned `runId`s locally in `localStorage`.

import { getCurrentDeviceIdentity, resolveBrowserBrandKey } from './deviceIdentity';

const OWNED_RUNS_KEY = 'ap_fbd_owned_runs_v1';
const OWNER_MARKER_RE = /\s*·\s*\[([^\]•|]+?)\s*•\s*([^\]]+?)\]\s*$/;

function loadOwnedRunIds() {
  if (typeof localStorage === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(OWNED_RUNS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(list) ? list : []);
  } catch {
    return new Set();
  }
}

export function markRunOwnedByCurrentBrowser(runId) {
  if (!runId || typeof localStorage === 'undefined') return;
  try {
    const set = loadOwnedRunIds();
    set.add(String(runId));
    // Keep last 200 run IDs
    const trimmed = Array.from(set).slice(-200);
    localStorage.setItem(OWNED_RUNS_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore storage errors
  }
}

export function formatTitleWithOwner(baseTitle, userId = null) {
  const clean = stripOwnerMarker(baseTitle);
  const id = getCurrentDeviceIdentity(userId);
  const browser = id.browser_short_name || id.browser_display_name || 'Browser';
  const alias = id.device_alias || 'device';
  return `${clean} · [${browser} • ${alias}]`;
}

export function stripOwnerMarker(title = '') {
  return String(title || '').replace(OWNER_MARKER_RE, '').trim();
}

export function parseRunOwner(run) {
  const match = String(run?.campaign_title || '').match(OWNER_MARKER_RE);
  if (!match) {
    return {
      hasOwnerTag: false,
      browserShort: '',
      browserKey: '',
      deviceAlias: '',
      displayLabel: '',
    };
  }
  const browserShort = match[1].trim();
  const deviceAlias = match[2].trim();
  return {
    hasOwnerTag: true,
    browserShort,
    browserKey: resolveBrowserBrandKey(browserShort),
    deviceAlias,
    displayLabel: `${browserShort} • ${deviceAlias}`,
  };
}

/**
 * Returns true if this run belongs to the CURRENT browser/device.
 * - If runId is stored in this browser's `ap_fbd_owned_runs_v1` -> definitely ours.
 * - If run has an owner tag (`· [Browser • Alias]`) belonging to another browser -> NOT ours!
 * - Legacy runs without any owner tag are treated as controllable.
 */
export function isRunOwnedByCurrentBrowser(run, userId = null) {
  if (!run) return false;
  if (loadOwnedRunIds().has(String(run.id))) return true;
  const owner = parseRunOwner(run);
  if (!owner.hasOwnerTag) return true; // legacy untagged run
  const me = getCurrentDeviceIdentity(userId);
  return (
    owner.browserKey === resolveBrowserBrandKey(me.browser_key) &&
    owner.deviceAlias.toLowerCase() === String(me.device_alias || '').toLowerCase()
  );
}
