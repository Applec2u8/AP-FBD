import { DEFAULT_ANTI_SPAM } from '../data/mockData';

function getPrefsKey(userId) {
  return userId ? `ap_fbd_u_${userId}_antispam_defaults_v1` : 'ap_fbd_guest_antispam_defaults_v1';
}

export function getSavedAntiSpamDefaults(userId) {
  try {
    const raw = localStorage.getItem(getPrefsKey(userId));
    if (!raw) return { ...DEFAULT_ANTI_SPAM };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_ANTI_SPAM };
    const clampedMin = Math.max(
      5,
      Math.round(Number(parsed.minDelaySec ?? DEFAULT_ANTI_SPAM.minDelaySec)) || 5
    );
    return {
      ...DEFAULT_ANTI_SPAM,
      ...parsed,
      minDelaySec: clampedMin,
      maxDelaySec: clampedMin * 2,
      acknowledgeHighRisk: false,
    };
  } catch {
    return { ...DEFAULT_ANTI_SPAM };
  }
}

export function saveAntiSpamDefaults(userId, config) {
  if (!config || typeof config !== 'object') return;
  try {
    const clampedMin = Math.max(
      5,
      Math.round(Number(config.minDelaySec ?? DEFAULT_ANTI_SPAM.minDelaySec)) || 5
    );
    const toStore = {
      enabled: config.enabled !== undefined ? Boolean(config.enabled) : DEFAULT_ANTI_SPAM.enabled,
      minDelaySec: clampedMin,
      maxDelaySec: clampedMin * 2,
      batchSize: Number(config.batchSize ?? DEFAULT_ANTI_SPAM.batchSize),
      cooldownMin: Number(config.cooldownMin ?? DEFAULT_ANTI_SPAM.cooldownMin),
      accountTier: config.accountTier || DEFAULT_ANTI_SPAM.accountTier,
      dailyCap: Number(config.dailyCap ?? DEFAULT_ANTI_SPAM.dailyCap),
      repeatPerDay: Number(config.repeatPerDay ?? DEFAULT_ANTI_SPAM.repeatPerDay),
      killSwitchMaxFailures: Number(
        config.killSwitchMaxFailures ?? DEFAULT_ANTI_SPAM.killSwitchMaxFailures
      ),
      autoPauseOnSpamDialog:
        config.autoPauseOnSpamDialog !== undefined
          ? Boolean(config.autoPauseOnSpamDialog)
          : DEFAULT_ANTI_SPAM.autoPauseOnSpamDialog,
    };
    localStorage.setItem(getPrefsKey(userId), JSON.stringify(toStore));
  } catch {
    // ignore storage errors
  }
}

export function resetAntiSpamDefaults(userId) {
  try {
    localStorage.removeItem(getPrefsKey(userId));
  } catch {
    // ignore storage errors
  }
  return { ...DEFAULT_ANTI_SPAM };
}
