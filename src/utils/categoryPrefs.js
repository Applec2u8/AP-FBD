// Per-user, per-category posting mode preferences (All 100% vs Random %)

function getKey(userId) {
  return userId ? `ap_fbd_u_${userId}_category_prefs_v1` : 'ap_fbd_guest_category_prefs_v1';
}

export const DEFAULT_CATEGORY_PREF = {
  mode: 'all', // 'all' | 'random'
  percent: 100, // 1..100
};

export function loadAllCategoryPrefs(userId) {
  try {
    const raw = localStorage.getItem(getKey(userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function getCategoryPref(userId, categoryId) {
  if (!categoryId) return { ...DEFAULT_CATEGORY_PREF };
  const all = loadAllCategoryPrefs(userId);
  const entry = all[categoryId];
  if (!entry || typeof entry !== 'object') return { ...DEFAULT_CATEGORY_PREF };
  const mode = entry.mode === 'random' ? 'random' : 'all';
  const pct = Math.max(1, Math.min(100, Math.round(Number(entry.percent ?? 100)) || 100));
  return { mode, percent: mode === 'all' ? 100 : pct };
}

export function saveCategoryPref(userId, categoryId, pref) {
  if (!categoryId) return;
  try {
    const all = loadAllCategoryPrefs(userId);
    const mode = pref?.mode === 'random' ? 'random' : 'all';
    const pct = Math.max(1, Math.min(100, Math.round(Number(pref?.percent ?? 100)) || 100));
    all[categoryId] = { mode, percent: mode === 'all' ? 100 : pct };
    localStorage.setItem(getKey(userId), JSON.stringify(all));
  } catch {
    // ignore storage errors
  }
}

/**
 * Selects enabled groups according to category preference (All 100% vs Random X%).
 */
export function selectGroupsByCategoryPref(enabledGroups, pref) {
  if (!Array.isArray(enabledGroups) || enabledGroups.length === 0) {
    return { selected: [], sampled: false, percent: 100 };
  }
  const mode = pref?.mode === 'random' ? 'random' : 'all';
  const pct = Math.max(1, Math.min(100, Math.round(Number(pref?.percent ?? 100)) || 100));
  if (mode !== 'random' || pct >= 100) {
    return { selected: enabledGroups, sampled: false, percent: 100 };
  }
  const targetCount = Math.max(1, Math.round((enabledGroups.length * pct) / 100));
  const pool = [...enabledGroups];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return {
    selected: pool.slice(0, targetCount),
    sampled: true,
    percent: pct,
  };
}
