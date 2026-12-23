import React, { useState } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  ShieldX,
  ChevronDown,
  ChevronUp,
  Info,
  AlertTriangle,
  RotateCcw,
} from 'lucide-react';
import { ACCOUNT_TIER_LIMITS, evaluateAntiSpamRisk } from '../utils/templateEngine';
import { useI18n } from '../contexts/I18nContext';
import { useAuth } from '../contexts/AuthContext';
import {
  saveAntiSpamDefaults,
  resetAntiSpamDefaults,
} from '../utils/antiSpamPrefs';

export default function AntiSpamGuard({
  config,
  onChange,
  contentForCheck,
}) {
  const { t } = useI18n();
  const { user } = useAuth();
  const userId = user?.id || null;
  const [expanded, setExpanded] = useState(false);
  const [restoredNotice, setRestoredNotice] = useState(false);
  const { level, warnings } = evaluateAntiSpamRisk(config, contentForCheck);

  const badgeConfig = {
    green: {
      label: t('antispam.green'),
      bg: 'bg-[#31a24c]/10 border-[#31a24c]/30 text-[#31a24c]',
      dot: 'bg-[#31a24c]',
      icon: ShieldCheck,
    },
    yellow: {
      label: t('antispam.yellow'),
      bg: 'bg-[#f5b914]/15 border-[#f5b914]/40 text-[#9a6b00]',
      dot: 'bg-[#f5b914]',
      icon: ShieldAlert,
    },
    red: {
      label: t('antispam.red'),
      bg: 'bg-[#e41e3f]/10 border-[#e41e3f]/30 text-[#e41e3f]',
      dot: 'bg-[#e41e3f]',
      icon: ShieldX,
    },
  }[level];

  const BadgeIcon = badgeConfig.icon;

  const updateDelayMin = (rawVal) => {
    const parsed = Math.round(Number(rawVal));
    const clampedMin = !Number.isFinite(parsed) || parsed < 5 ? 5 : Math.min(600, parsed);
    const nextConfig = {
      ...config,
      minDelaySec: clampedMin,
      maxDelaySec: clampedMin * 2,
      acknowledgeHighRisk: false,
    };
    saveAntiSpamDefaults(userId, nextConfig);
    setRestoredNotice(false);
    onChange(nextConfig);
  };

  const displayMinDelay = Math.max(5, Math.round(Number(config.minDelaySec ?? 5)) || 5);
  const displayMaxDelay = displayMinDelay * 2;

  const updateField = (field, value) => {
    if (field === 'minDelaySec') {
      updateDelayMin(value);
      return;
    }
    const nextConfig = {
      ...config,
      [field]: value,
      ...(field !== 'acknowledgeHighRisk' ? { acknowledgeHighRisk: false } : {}),
    };
    saveAntiSpamDefaults(userId, nextConfig);
    setRestoredNotice(false);
    onChange(nextConfig);
  };

  const handleRestoreDefaults = () => {
    const defaults = resetAntiSpamDefaults(userId);
    onChange(defaults);
    setRestoredNotice(true);
    setTimeout(() => setRestoredNotice(false), 2500);
  };

  return (
    <div
      className={`rounded-[22px] border p-4 sm:p-5 transition-colors ${
        level === 'red'
          ? 'border-[#e41e3f]/40 bg-[#e41e3f]/[0.03]'
          : level === 'yellow'
            ? 'border-[#f5b914]/40 bg-[#f5b914]/[0.03]'
            : 'border-[#dadde1] bg-white'
      }`}
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex cursor-pointer items-center gap-3">
          <input
            type="checkbox"
            checked={Boolean(config.enabled)}
            onChange={(e) => updateField('enabled', e.target.checked)}
            className="h-5 w-5 rounded border-[#dadde1] text-[#1877f2] accent-[#1877f2]"
          />
          <div>
            <span className="text-sm font-semibold text-[#050505]">
              {t('antispam.mainCheckbox')}
            </span>
            <p className="text-xs text-[#65676b]">
              {t('antispam.mainSub')}
            </p>
          </div>
        </label>

        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${badgeConfig.bg}`}
          >
            <span className={`h-2 w-2 rounded-full ${badgeConfig.dot}`} />
            <BadgeIcon className="h-3.5 w-3.5" />
            <span>{badgeConfig.label}</span>
          </span>

          <button
            type="button"
            onClick={handleRestoreDefaults}
            title={t('antispam.restoreTooltip')}
            className="inline-flex items-center gap-1 rounded-full border border-[#dadde1] bg-white px-3 py-1 text-xs font-medium text-[#65676b] transition hover:border-[#1877f2]/40 hover:bg-[#e7f3ff] hover:text-[#1877f2]"
          >
            <RotateCcw className="h-3 w-3" />
            <span>{restoredNotice ? t('antispam.restoredMsg') : t('antispam.restoreBtn')}</span>
          </button>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 rounded-full border border-[#dadde1] bg-[#f0f2f5] px-3 py-1 text-xs font-medium text-[#050505] transition hover:bg-[#e4e6eb]"
          >
            <span>{expanded ? t('antispam.hideSettings') : t('antispam.showSettings')}</span>
            {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Warnings List */}
      {warnings.length > 0 && (
        <div className="mt-3 space-y-1.5">
          {warnings.map((w, idx) => (
            <div
              key={idx}
              className={`flex items-start gap-2 rounded-xl px-3 py-2 text-xs ${
                w.severity === 'red'
                  ? 'bg-[#e41e3f]/10 font-medium text-[#e41e3f]'
                  : 'bg-[#f5b914]/15 text-[#7a5400]'
              }`}
            >
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{w.text}</span>
            </div>
          ))}
        </div>
      )}

      {/* High Risk Explicit Confirmation */}
      {level === 'red' && (
        <label className="mt-3 flex cursor-pointer items-center gap-2.5 rounded-xl border border-[#e41e3f]/40 bg-white px-3.5 py-2.5 text-xs font-semibold text-[#e41e3f]">
          <input
            type="checkbox"
            checked={Boolean(config.acknowledgeHighRisk)}
            onChange={(e) => updateField('acknowledgeHighRisk', e.target.checked)}
            className="h-4 w-4 accent-[#e41e3f]"
          />
          <span>{t('antispam.ackHighRisk')}</span>
        </label>
      )}

      {/* Expandable Guardrails */}
      {expanded && (
        <div className="mt-4 grid grid-cols-1 gap-4 border-t border-[#dadde1] pt-4 md:grid-cols-2">
          <div className="rounded-2xl border border-[#dadde1] bg-[#f0f2f5]/50 p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#050505]">
                {t('antispam.delayTitle')}
              </span>
              <span className="text-[11px] text-[#31a24c]">{t('antispam.delayRec')}</span>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] text-[#65676b]">{t('antispam.minS')}</label>
                <input
                  type="number"
                  min={5}
                  max={600}
                  value={displayMinDelay}
                  onChange={(e) => updateDelayMin(e.target.value)}
                  onBlur={(e) => updateDelayMin(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#dadde1] bg-white px-3 py-1.5 text-sm text-[#050505] outline-none focus:border-[#1877f2]"
                />
              </div>
              <div>
                <label className="text-[11px] text-[#65676b]">
                  {t('antispam.maxS')} (×2)
                </label>
                <input
                  type="number"
                  readOnly
                  value={displayMaxDelay}
                  title="คำนวณอัตโนมัติ = Min × 2"
                  className="mt-1 w-full cursor-not-allowed rounded-xl border border-[#dadde1] bg-[#f0f2f5] px-3 py-1.5 text-sm font-semibold text-[#65676b] outline-none"
                />
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-[#dadde1] bg-[#f0f2f5]/50 p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#050505]">
                {t('antispam.batchTitle')}
              </span>
              <span className="text-[11px] text-[#31a24c]">{t('antispam.batchRec')}</span>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] text-[#65676b]">{t('antispam.groupsBatch')}</label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={config.batchSize}
                  onChange={(e) => updateField('batchSize', Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-[#dadde1] bg-white px-3 py-1.5 text-sm text-[#050505] outline-none focus:border-[#1877f2]"
                />
              </div>
              <div>
                <label className="text-[11px] text-[#65676b]">{t('antispam.restMin')}</label>
                <input
                  type="number"
                  min={1}
                  max={120}
                  value={config.cooldownMin}
                  onChange={(e) => updateField('cooldownMin', Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-[#dadde1] bg-white px-3 py-1.5 text-sm text-[#050505] outline-none focus:border-[#1877f2]"
                />
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-[#dadde1] bg-[#f0f2f5]/50 p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#050505]">
                {t('antispam.tierTitle')}
              </span>
              <span className="text-[11px] text-[#65676b]">{t('antispam.tierRec')}</span>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] text-[#65676b]">{t('antispam.tierLabel')}</label>
                <select
                  value={config.accountTier}
                  onChange={(e) => updateField('accountTier', e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#dadde1] bg-white px-2.5 py-1.5 text-sm text-[#050505] outline-none focus:border-[#1877f2]"
                >
                  {Object.entries(ACCOUNT_TIER_LIMITS).map(([key, info]) => (
                    <option key={key} value={key}>
                      {info.label} (≤{info.recommendedMax})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] text-[#65676b]">{t('antispam.dailyCapLabel')}</label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={config.dailyCap}
                  onChange={(e) => updateField('dailyCap', Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-[#dadde1] bg-white px-3 py-1.5 text-sm text-[#050505] outline-none focus:border-[#1877f2]"
                />
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-[#dadde1] bg-[#f0f2f5]/50 p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#050505]">
                {t('antispam.repeatTitle')}
              </span>
              <span className="text-[11px] text-[#65676b]">{t('antispam.repeatRec')}</span>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] text-[#65676b]">{t('antispam.repeatDay')}</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={config.repeatPerDay}
                  onChange={(e) => updateField('repeatPerDay', Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-[#dadde1] bg-white px-3 py-1.5 text-sm text-[#050505] outline-none focus:border-[#1877f2]"
                />
              </div>
              <div>
                <label className="text-[11px] text-[#65676b]">{t('antispam.maxFail')}</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={config.killSwitchMaxFailures}
                  onChange={(e) =>
                    updateField('killSwitchMaxFailures', Number(e.target.value))
                  }
                  className="mt-1 w-full rounded-xl border border-[#dadde1] bg-white px-3 py-1.5 text-sm text-[#050505] outline-none focus:border-[#1877f2]"
                />
              </div>
            </div>
            <label className="mt-2.5 flex cursor-pointer items-center gap-2 text-[11px] text-[#65676b]">
              <input
                type="checkbox"
                checked={Boolean(config.autoPauseOnSpamDialog)}
                onChange={(e) => updateField('autoPauseOnSpamDialog', e.target.checked)}
                className="h-3.5 w-3.5 accent-[#1877f2]"
              />
              <span>{t('antispam.autoPauseSpam')}</span>
            </label>
          </div>

          <div className="flex items-center gap-2 rounded-2xl bg-[#e7f3ff] px-3.5 py-2.5 text-xs text-[#1877f2] md:col-span-2">
            <Info className="h-4 w-4 shrink-0" />
            <span>{t('antispam.tip')}</span>
          </div>
        </div>
      )}
    </div>
  );
}
