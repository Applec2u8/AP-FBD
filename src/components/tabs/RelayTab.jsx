import React, { useState, useEffect } from 'react';
import {
  Repeat,
  CalendarClock,
  Save,
  Trash2,
  Play,
  AlertCircle,
  Power,
  Settings,
  ShieldCheck,
  Zap,
  FlaskConical,
  Radio,
  ChevronRight,
  FileText,
  Users,
} from 'lucide-react';
import AntiSpamGuard from '../AntiSpamGuard';
import ActionButton from '../ActionButton';
import SaveStatusBanner from '../SaveStatusBanner';
import MediaSourceBadge from '../MediaSourceBadge';
import MediaKindBadge from '../MediaKindBadge';
import { detectMediaKind } from '../../utils/mediaKind';
import { TemplatePickerModal, CategoryPickerModal } from '../PickerModals';
import MobileBottomSheet from '../MobileBottomSheet';
import { DEFAULT_ANTI_SPAM } from '../../data/mockData';
import { evaluateAntiSpamRisk } from '../../utils/templateEngine';
import { normalizeMediaSource } from '../../utils/localMediaStore';
import { getSavedAntiSpamDefaults } from '../../utils/antiSpamPrefs';
import { useLocalDraft } from '../../hooks/useLocalDraft';
import { useI18n } from '../../contexts/I18nContext';
import { useAuth } from '../../contexts/AuthContext';

function normalizeDelayConfig(cfg) {
  const clampedMin = Math.max(5, Math.round(Number(cfg?.minDelaySec ?? 5)) || 5);
  return {
    ...cfg,
    minDelaySec: clampedMin,
    maxDelaySec: clampedMin * 2,
  };
}

function estimateTotalDurationLabel(postCount, antiSpam = {}, locale = 'th') {
  const count = Math.max(0, Number(postCount || 0));
  if (count === 0) return '';
  const perPostWorkSec = 10; // open tab + hydrate + paste + attach media
  const isAntiSpamOn = antiSpam?.enabled !== false;
  const minDelay = isAntiSpamOn ? Math.max(5, Number(antiSpam?.minDelaySec ?? 5)) : 1;
  const maxDelay = isAntiSpamOn ? Math.max(minDelay * 2, Number(antiSpam?.maxDelaySec ?? minDelay * 2)) : 1;
  const avgDelay = (minDelay + maxDelay) / 2;
  const batchCooldownOn = isAntiSpamOn && antiSpam?.batchCooldownEnabled !== false;
  const batchSize = Math.max(1, Number(antiSpam?.batchSize ?? 4));
  const cooldownSec = Math.min(20, Number(antiSpam?.cooldownMin ?? 15)) * 60;

  let totalSec = count * perPostWorkSec;
  if (count > 1) {
    const gaps = count - 1;
    const cooldownGaps = batchCooldownOn ? Math.floor((count - 1) / batchSize) : 0;
    const normalGaps = Math.max(0, gaps - cooldownGaps);
    totalSec += normalGaps * avgDelay + cooldownGaps * cooldownSec;
  }

  const mins = Math.floor(totalSec / 60);
  const secs = Math.round(totalSec % 60);
  if (locale === 'en') {
    return mins > 0 ? `~${mins}m ${secs > 0 ? `${secs}s` : ''}`.trim() : `~${secs}s`;
  }
  if (locale === 'lo') {
    return mins > 0 ? `~${mins} ນາທີ ${secs > 0 ? `${secs} ວິ` : ''}`.trim() : `~${secs} ວິ`;
  }
  return mins > 0 ? `~${mins} นาที ${secs > 0 ? `${secs} วิ` : ''}`.trim() : `~${secs} วิ`;
}

function RelayRuleCard({
  rule,
  tpls = [],
  cats = [],
  groups = [],
  isRuleRunning = false,
  onSaveRelayRule,
  onDeleteRelayRule,
  onRunRuleNow,
  onNotify,
}) {
  const { t, locale } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const [sheetClosing, setSheetClosing] = useState(false);
  const [saveStatus, setSaveStatus] = useState('idle'); // 'idle' | 'saving' | 'success' | 'error'
  const [saveMessage, setSaveMessage] = useState('');
  const [busyAction, setBusyAction] = useState(null);
  const [ruleConfig, setRuleConfig] = useState(() =>
    normalizeDelayConfig({
      ...DEFAULT_ANTI_SPAM,
      batchCooldownEnabled: true,
      autoStopOnError: true,
      ...(rule.anti_spam || {}),
    })
  );

  useEffect(() => {
    setRuleConfig(
      normalizeDelayConfig({
        ...DEFAULT_ANTI_SPAM,
        batchCooldownEnabled: true,
        autoStopOnError: true,
        ...(rule.anti_spam || {}),
      })
    );
  }, [rule]);

  const isDryRun = ruleConfig.dryRun !== undefined ? Boolean(ruleConfig.dryRun) : true;
  const isAntiSpamOn = ruleConfig.enabled !== false;

  const estimatedPosts = cats.reduce((sum, cat) => {
    const cnt = groups.filter((g) => g.category_id === cat.id && g.enabled).length;
    return sum + cnt * Math.max(1, tpls.length);
  }, 0);
  const etaLabel = estimateTotalDurationLabel(estimatedPosts, ruleConfig, locale);

  const handleToggleDryRun = async () => {
    if (busyAction) return;
    const nextDryRun = !isDryRun;
    const nextAntiSpam = { ...ruleConfig, dryRun: nextDryRun };
    setRuleConfig(nextAntiSpam);
    setBusyAction('dryrun');
    try {
      await onSaveRelayRule({ ...rule, anti_spam: nextAntiSpam });
      onNotify?.({
        type: 'success',
        title: `สลับเป็น${nextDryRun ? 'โหมดจำลอง (Dry-Run)' : 'โหมดจริง (Live)'} แล้ว`,
        message: rule.name,
      });
    } catch (err) {
      setRuleConfig(ruleConfig);
      onNotify?.({
        type: 'error',
        title: 'บันทึกโหมดของ Rule ล้มเหลว',
        rawError: err?.message || JSON.stringify(err),
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveRuleSettings = async (e) => {
    e.preventDefault();
    if (busyAction) return;
    const normalizedConfig = normalizeDelayConfig(ruleConfig);
    setRuleConfig(normalizedConfig);
    setBusyAction('save-settings');
    setSaveStatus('saving');
    setSaveMessage(t('common.saving'));
    try {
      await onSaveRelayRule({ ...rule, anti_spam: normalizedConfig });
      setSaveStatus('success');
      setSaveMessage(t('common.savedSuccess'));
      onNotify?.({
        type: 'success',
        title: t('common.savedSuccess'),
        message: `${rule.name} — ${
          normalizedConfig.enabled !== false
            ? `Anti-Spam: ON (${normalizedConfig.minDelaySec}–${normalizedConfig.maxDelaySec}s)`
            : 'Anti-Spam: OFF'
        }`,
      });
      // Smoothly auto-close after briefly showing green checkmark
      setTimeout(() => {
        setSheetClosing(true);
        setTimeout(() => {
          setExpanded(false);
          setSheetClosing(false);
          setSaveStatus('idle');
          setSaveMessage('');
        }, 260);
      }, 420);
    } catch (err) {
      const raw = err?.message || JSON.stringify(err);
      setSaveStatus('error');
      setSaveMessage(raw);
      onNotify?.({
        type: 'error',
        title: t('common.saveFailed'),
        rawError: raw,
      });
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-[#dadde1] bg-[#f0f2f5]/40 transition">
      {/* Main Row */}
      <div className="flex flex-col gap-2.5 bg-white p-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3 sm:p-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <Repeat className="h-3.5 w-3.5 shrink-0 text-[#1877f2] sm:h-4 sm:w-4" />
            <span className="text-xs font-semibold text-[#050505] sm:text-sm">{rule.name}</span>
            <span className="rounded-full bg-[#e7f3ff] px-2 py-0.5 text-[10px] font-semibold text-[#1877f2] sm:px-2.5 sm:text-[11px]">
              {rule.schedule_type === 'daily'
                ? `${t('relay.scheduleDaily')} ${rule.run_at} (${rule.repeat_count}×)`
                : rule.schedule_type === 'once'
                  ? `${t('relay.scheduleOnce')} ${rule.run_at}`
                  : t('relay.scheduleNow')}
            </span>

            {/* Summary Badges */}
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                isDryRun
                  ? 'bg-[#f5b914]/15 text-[#9a6b00]'
                  : 'bg-[#31a24c]/15 text-[#1b6e2d]'
              }`}
            >
              {isDryRun ? (
                <>
                  <FlaskConical className="h-3 w-3" />
                  {t('relay.badgeDryRun')}
                </>
              ) : (
                <>
                  <Radio className="h-3 w-3" />
                  {t('relay.badgeLive')}
                </>
              )}
            </span>

            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                isAntiSpamOn
                  ? 'bg-[#1877f2]/10 text-[#1877f2]'
                  : 'bg-[#e41e3f]/10 text-[#e41e3f]'
              }`}
            >
              {isAntiSpamOn ? (
                <>
                  <ShieldCheck className="h-3 w-3" />
                  {t('relay.badgeAntiSpamOn', {
                    min: ruleConfig.minDelaySec,
                    max: ruleConfig.maxDelaySec,
                  })}
                </>
              ) : (
                <>
                  <Zap className="h-3 w-3" />
                  {t('relay.badgeAntiSpamOff')}
                </>
              )}
            </span>

            {estimatedPosts > 0 && etaLabel && (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#f0f2f5] px-2.5 py-0.5 text-[11px] font-semibold text-[#050505]">
                <CalendarClock className="h-3 w-3 text-[#1877f2]" />
                {estimatedPosts} posts • {etaLabel}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#65676b]">
            <span>
              {t('relay.ruleTemplate')}
              {tpls.length > 1 && (
                <strong className="ml-1 text-[#1877f2]">({tpls.length})</strong>
              )}
            </span>
            {tpls.length === 0 ? (
              <strong className="text-[#e41e3f]">{t('relay.missingTpl')}</strong>
            ) : (
              tpls.map((itemTpl, idx) => (
                <span
                  key={itemTpl.id}
                  className="inline-flex items-center gap-1 rounded-full bg-[#f0f2f5] px-2 py-0.5 text-[11px] font-semibold text-[#050505]"
                >
                  {tpls.length > 1 && (
                    <span className="text-[#1877f2]">#{idx + 1}</span>
                  )}
                  <span>{itemTpl.title}</span>
                  <MediaSourceBadge source={itemTpl} compact />
                  <MediaKindBadge kind={detectMediaKind(itemTpl.media || []).media_kind} compact />
                </span>
              ))
            )}
            <span>↔ {t('relay.ruleCategory')}</span>
            {cats.length === 0 ? (
              <strong className="text-[#e41e3f]">{t('relay.missingCat')}</strong>
            ) : (
              cats.map((c) => (
                <strong key={c.id} className="text-[#050505]">
                  {c.name}
                </strong>
              ))
            )}
          </div>
        </div>

        {/* Settings & Toggle Controls Row (single clean row) */}
        <div className="flex w-full items-center gap-1.5 overflow-x-auto pb-0.5 sm:w-auto sm:flex-wrap sm:justify-end sm:gap-2 sm:overflow-visible sm:pb-0">
          <ActionButton
            type="button"
            loading={busyAction === 'dryrun'}
            progressText={t('relay.switching')}
            onClick={handleToggleDryRun}
            className={`shrink-0 whitespace-nowrap rounded-full border px-2.5 py-1.5 text-[11px] font-semibold sm:px-3 sm:text-xs ${
              isDryRun
                ? 'border-[#f5b914]/60 bg-[#f5b914]/15 text-[#7a5400] hover:bg-[#f5b914]/25'
                : 'border-[#31a24c]/50 bg-[#31a24c]/15 text-[#1b6e2d] hover:bg-[#31a24c]/25'
            }`}
          >
            {isDryRun ? t('relay.switchToLive') : t('relay.switchToDryRun')}
          </ActionButton>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-1.5 text-[11px] font-semibold transition sm:px-3 sm:text-xs ${
              expanded
                ? 'border-[#1877f2] bg-[#e7f3ff] text-[#1877f2]'
                : 'border-[#dadde1] bg-white text-[#050505] hover:bg-[#f0f2f5]'
            }`}
          >
            <Settings className="h-3.5 w-3.5 shrink-0" />
            <span>{t('relay.settingsBtn')}</span>
          </button>

          <ActionButton
            type="button"
            loading={busyAction === 'toggle'}
            progressText="..."
            onClick={async () => {
              setBusyAction('toggle');
              try {
                await onSaveRelayRule({ ...rule, enabled: !rule.enabled });
              } catch (err) {
                onNotify?.({
                  type: 'error',
                  title: t('campaigns.status.failed'),
                  rawError: err?.message,
                });
              } finally {
                setBusyAction(null);
              }
            }}
            className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-1.5 text-[11px] font-semibold sm:px-3 sm:text-xs ${
              rule.enabled
                ? 'bg-[#31a24c]/15 text-[#31a24c]'
                : 'bg-[#f0f2f5] text-[#65676b]'
            }`}
          >
            <Power className="mr-1 inline h-3.5 w-3.5 shrink-0" />
            {rule.enabled ? t('relay.enabled') : t('relay.disabled')}
          </ActionButton>

          <ActionButton
            type="button"
            loading={busyAction === 'del'}
            onClick={async () => {
              setBusyAction('del');
              try {
                await onDeleteRelayRule(rule.id);
              } catch (err) {
                onNotify?.({
                  type: 'error',
                  title: 'ลบ Relay Rule ล้มเหลว',
                  rawError: err?.message,
                });
              } finally {
                setBusyAction(null);
              }
            }}
            className="ml-auto shrink-0 rounded-full p-1.5 text-[#65676b] hover:bg-[#e41e3f]/10 hover:text-[#e41e3f] sm:ml-0"
          >
            <Trash2 className="h-4 w-4" />
          </ActionButton>
        </div>
      </div>

      {/* Dedicated Primary Action Bar (Full-width bottom CTA on Mobile/Side Panel) */}
      <div className="border-t border-[#dadde1]/70 bg-[#f8faff] px-3 py-2.5 sm:flex sm:justify-end sm:px-4">
        <ActionButton
          type="button"
          loading={busyAction === 'run' || isRuleRunning}
          disabled={busyAction === 'run' || isRuleRunning}
          progressText={isRuleRunning ? t('relay.runningInProgress') : t('relay.sending')}
          onClick={async () => {
            if (isRuleRunning) return;
            setBusyAction('run');
            try {
              await onRunRuleNow({ ...rule, anti_spam: ruleConfig });
            } finally {
              setBusyAction(null);
            }
          }}
          className={`flex w-full items-center justify-center rounded-xl px-4 py-2.5 text-xs font-bold text-white shadow-xs transition sm:w-auto sm:rounded-full sm:px-5 sm:py-2 ${
            isRuleRunning
              ? 'bg-[#1877f2]/80'
              : 'bg-[#1877f2] hover:bg-[#166fe5] active:scale-[0.99]'
          }`}
        >
          <Play className="mr-1.5 inline h-3.5 w-3.5 fill-current" />
          {t('relay.runNowBtn')}
        </ActionButton>
      </div>

      {/* Settings: Desktop inline accordion, Mobile slide-up bottom sheet */}
      {expanded && (
        <>
          <div
            onClick={() => setExpanded(false)}
            className="animate-backdrop-fade fixed inset-0 z-[60] bg-black/45 backdrop-blur-[2px] lg:hidden"
          />
          <form
            onSubmit={handleSaveRuleSettings}
            className={`fixed inset-x-0 bottom-0 z-[65] flex max-h-[88dvh] flex-col overflow-hidden rounded-t-[28px] border-t border-[#dadde1] bg-[#f0f2f5] shadow-[0_-12px_40px_rgba(0,0,0,0.25)] ${
              sheetClosing ? 'animate-sheet-down' : 'animate-sheet-up'
            } lg:static lg:z-auto lg:block lg:max-h-none lg:space-y-4 lg:overflow-visible lg:rounded-none lg:border-t lg:border-[#dadde1] lg:bg-[#f0f2f5]/70 lg:p-4 lg:shadow-none lg:animate-none`}
          >
            <div className="shrink-0 border-b border-[#dadde1] bg-white px-4 pt-2.5 pb-2.5 lg:hidden">
              <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-[#dadde1]" />
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-sm font-bold text-[#050505]">
                  {t('relay.settingsBtn')} — {rule.name}
                </span>
                <button
                  type="button"
                  onClick={() => setExpanded(false)}
                  className="shrink-0 rounded-full bg-[#f0f2f5] px-3 py-1 text-[11px] font-semibold text-[#050505]"
                >
                  ปิด
                </button>
              </div>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto px-4 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] lg:overflow-visible lg:p-0">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-4">
            {/* 1. Enable/Disable Anti-Spam Guard */}
            <div className="rounded-2xl border border-[#dadde1] bg-white p-3.5">
              <label className="flex cursor-pointer items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={isAntiSpamOn}
                  onChange={(e) =>
                    setRuleConfig((prev) => ({ ...prev, enabled: e.target.checked }))
                  }
                  className="mt-0.5 h-4 w-4 accent-[#1877f2]"
                />
                <div>
                  <span className="text-xs font-bold text-[#050505]">
                    {t('relay.accEnableAntiSpam')}
                  </span>
                  <p className="mt-0.5 text-[11px] text-[#65676b]">
                    {isAntiSpamOn ? t('relay.accAntiSpamOnDesc') : t('relay.accAntiSpamOffDesc')}
                  </p>
                </div>
              </label>
            </div>

            {/* 2. Delay Min / Max (Min >= 5, Max = Min * 2) */}
            <div
              className={`rounded-2xl border border-[#dadde1] bg-white p-3.5 ${
                !isAntiSpamOn ? 'opacity-50' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-bold text-[#050505]">
                  {t('relay.accDelayTitle')}
                </span>
                <span className="text-[10px] font-semibold text-[#1877f2]">
                  {t('relay.accDelayRule')}
                </span>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-[#65676b]">{t('relay.accMinLabel')}</label>
                  <input
                    type="number"
                    min={5}
                    max={600}
                    disabled={!isAntiSpamOn}
                    value={ruleConfig.minDelaySec}
                    onChange={(e) => {
                      const raw = Number(e.target.value);
                      const nextMin = Number.isFinite(raw) ? raw : 5;
                      const clampedForMax = Math.max(5, Math.round(nextMin) || 5);
                      setRuleConfig((prev) => ({
                        ...prev,
                        minDelaySec: nextMin,
                        maxDelaySec: clampedForMax * 2,
                      }));
                    }}
                    onBlur={() => setRuleConfig((prev) => normalizeDelayConfig(prev))}
                    className="mt-0.5 w-full rounded-xl border border-[#dadde1] px-2.5 py-1 text-xs outline-none focus:border-[#1877f2]"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-[#65676b]">{t('relay.accMaxLabel')}</label>
                  <input
                    type="number"
                    readOnly
                    disabled={!isAntiSpamOn}
                    value={Math.max(5, Math.round(Number(ruleConfig.minDelaySec) || 5)) * 2}
                    className="mt-0.5 w-full cursor-not-allowed rounded-xl border border-[#dadde1] bg-[#f0f2f5] px-2.5 py-1 text-xs font-semibold text-[#050505] outline-none"
                  />
                </div>
              </div>
            </div>

            {/* 3. Batch Cooldown */}
            <div
              className={`rounded-2xl border border-[#dadde1] bg-white p-3.5 ${
                !isAntiSpamOn ? 'opacity-50' : ''
              }`}
            >
              <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-[#050505]">
                <input
                  type="checkbox"
                  disabled={!isAntiSpamOn}
                  checked={ruleConfig.batchCooldownEnabled !== false}
                  onChange={(e) =>
                    setRuleConfig((prev) => ({
                      ...prev,
                      batchCooldownEnabled: e.target.checked,
                    }))
                  }
                  className="h-3.5 w-3.5 accent-[#1877f2]"
                />
                <span>{t('relay.accBatchTitle')}</span>
              </label>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-[#65676b]">{t('relay.accGroupsPerBatch')}</label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    disabled={!isAntiSpamOn || ruleConfig.batchCooldownEnabled === false}
                    value={ruleConfig.batchSize}
                    onChange={(e) =>
                      setRuleConfig((prev) => ({
                        ...prev,
                        batchSize: Number(e.target.value),
                      }))
                    }
                    className="mt-0.5 w-full rounded-xl border border-[#dadde1] px-2.5 py-1 text-xs outline-none focus:border-[#1877f2]"
                  />
                </div>
                <div>
                  <label className="text-[10px] text-[#65676b]">{t('relay.accRestMin')}</label>
                  <input
                    type="number"
                    min={1}
                    max={120}
                    disabled={!isAntiSpamOn || ruleConfig.batchCooldownEnabled === false}
                    value={ruleConfig.cooldownMin}
                    onChange={(e) =>
                      setRuleConfig((prev) => ({
                        ...prev,
                        cooldownMin: Number(e.target.value),
                      }))
                    }
                    className="mt-0.5 w-full rounded-xl border border-[#dadde1] px-2.5 py-1 text-xs outline-none focus:border-[#1877f2]"
                  />
                </div>
              </div>
            </div>

            {/* 4. Auto-stop on Error */}
            <div className="rounded-2xl border border-[#dadde1] bg-white p-3.5">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-bold text-[#050505]">
                <input
                  type="checkbox"
                  checked={ruleConfig.autoStopOnError !== false}
                  onChange={(e) =>
                    setRuleConfig((prev) => ({
                      ...prev,
                      autoStopOnError: e.target.checked,
                    }))
                  }
                  className="h-3.5 w-3.5 accent-[#1877f2]"
                />
                <span>{t('relay.accAutoStopTitle')}</span>
              </label>
              <div className="mt-2">
                <label className="text-[10px] text-[#65676b]">
                  {t('relay.accMaxFailLabel')}
                </label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  disabled={ruleConfig.autoStopOnError === false}
                  value={ruleConfig.killSwitchMaxFailures}
                  onChange={(e) =>
                    setRuleConfig((prev) => ({
                      ...prev,
                      killSwitchMaxFailures: Number(e.target.value),
                    }))
                  }
                  className="mt-0.5 w-full rounded-xl border border-[#dadde1] px-2.5 py-1 text-xs outline-none focus:border-[#1877f2]"
                />
              </div>
            </div>
          </div>

          <SaveStatusBanner status={saveStatus} message={saveMessage} />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-[#65676b]">
              {t('relay.accScopeNote', { name: rule.name })}
            </span>
            <ActionButton
              type="submit"
              loading={busyAction === 'save-settings'}
              disabled={busyAction === 'save-settings'}
              progressText={t('common.saving')}
              className="rounded-full bg-[#1877f2] px-5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#166fe5] disabled:opacity-70"
            >
              <Save className="mr-1 inline h-3.5 w-3.5" />
              {t('relay.accSaveBtn')}
            </ActionButton>
          </div>
            </div>
        </form>
        </>
      )}
    </div>
  );
}

export default function RelayTab({
  templates,
  categories,
  groups = [],
  relayRules,
  jobRuns = [],
  onOpenPreview,
  onSaveRelayRule,
  onDeleteRelayRule,
  onRunRuleNow,
  onNotify,
}) {
  const { t } = useI18n();
  const { user } = useAuth();
  const [savingRule, setSavingRule] = useState(false);
  const [tplPickerOpen, setTplPickerOpen] = useState(false);
  const [catPickerOpen, setCatPickerOpen] = useState(false);
  const [draft, setDraft] = useLocalDraft('ap_fbo_relay_draft', () => ({
    name: 'Relay Rule ใหม่',
    templateId: templates[0]?.id || '',
    templateIds: templates[0]?.id ? [templates[0].id] : [],
    categoryId: categories[0]?.id || '',
    categoryIds: categories[0]?.id ? [categories[0].id] : [],
    scheduleType: 'now',
    runAt: '09:30',
    repeatCount: 1,
    antiSpam: getSavedAntiSpamDefaults(user?.id || null),
    dryRun: true,
  }));

  const { name, templateId, categoryId, scheduleType, runAt, repeatCount, antiSpam } = draft;
  const dryRun = draft.dryRun !== undefined ? Boolean(draft.dryRun) : true;
  const setField = (key, val) => setDraft((prev) => ({ ...prev, [key]: val }));

  const effectiveTemplateIds =
    Array.isArray(draft.templateIds) && draft.templateIds.length > 0
      ? draft.templateIds.filter((id) => templates.some((t) => t.id === id))
      : templateId && templates.some((t) => t.id === templateId)
        ? [templateId]
        : templates[0]?.id
          ? [templates[0].id]
          : [];

  const effectiveCategoryIds =
    Array.isArray(draft.categoryIds) && draft.categoryIds.length > 0
      ? draft.categoryIds.filter((id) => categories.some((c) => c.id === id))
      : categoryId && categories.some((c) => c.id === categoryId)
        ? [categoryId]
        : categories[0]?.id
          ? [categories[0].id]
          : [];

  const selectedTemplates = effectiveTemplateIds
    .map((id) => templates.find((t) => t.id === id))
    .filter(Boolean);
  const selectedCategories = effectiveCategoryIds
    .map((id) => categories.find((c) => c.id === id))
    .filter(Boolean);

  const selectedTemplate = selectedTemplates[0] || templates[0];
  const { level } = evaluateAntiSpamRisk(antiSpam, selectedTemplate || {});
  const isBlockedByRed = level === 'red' && !antiSpam.acknowledgeHighRisk;

  const handleSaveRule = async (e) => {
    e.preventDefault();
    if (isBlockedByRed || savingRule) return;
    if (effectiveTemplateIds.length === 0 || effectiveCategoryIds.length === 0) {
      onNotify?.({
        type: 'warning',
        title: effectiveTemplateIds.length === 0 ? t('relay.missingTpl') : t('relay.missingCat'),
      });
      return;
    }
    setSavingRule(true);
    try {
      let normalizedRunAt = null;
      if (scheduleType === 'once' && runAt) {
        const dt = new Date(runAt);
        normalizedRunAt = Number.isNaN(dt.getTime()) ? null : dt.toISOString();
      } else if (scheduleType === 'daily' && runAt) {
        const timeMatch = /^(\d{1,2}):(\d{2})$/.exec(String(runAt).trim());
        if (timeMatch) {
          const dt = new Date();
          dt.setHours(Number(timeMatch[1]), Number(timeMatch[2]), 0, 0);
          normalizedRunAt = dt.toISOString();
        } else {
          const dt = new Date(runAt);
          normalizedRunAt = Number.isNaN(dt.getTime()) ? null : dt.toISOString();
        }
      }

      await onSaveRelayRule({
        name: name.trim() || 'Relay Rule',
        template_id: effectiveTemplateIds[0] || null,
        group_category_id: effectiveCategoryIds[0] || null,
        schedule_type: scheduleType,
        run_at: scheduleType === 'now' ? null : normalizedRunAt,
        repeat_count: Number(repeatCount),
        anti_spam: {
          ...antiSpam,
          repeatPerDay: Number(repeatCount),
          dryRun,
          templateIds: effectiveTemplateIds,
          categoryIds: effectiveCategoryIds,
          scheduleTimeLabel: scheduleType === 'daily' ? runAt : null,
        },
        enabled: true,
      });
      onNotify?.({
        type: 'success',
        title: t('relay.saveRuleBtn'),
        message: `${name.trim() || 'Relay Rule'} — ${effectiveTemplateIds.length} Template(s) → ${effectiveCategoryIds.length} Category(s)`,
      });
    } catch (err) {
      onNotify?.({
        type: 'error',
        title: 'สร้าง Relay Rule ล้มเหลว',
        rawError: err?.message || JSON.stringify(err),
      });
    } finally {
      setSavingRule(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Reminder Banner */}
      <div className="flex items-start gap-3 rounded-2xl border border-[#1877f2]/30 bg-[#e7f3ff] p-4 text-xs text-[#050505]">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#1877f2]" />
        <div className="space-y-1">
          <p className="font-semibold text-[#1877f2]">
            {t('relay.reminderTitle')}
          </p>
          <p className="text-[#050505]/80">
            {t('relay.reminderDesc')}
          </p>
        </div>
      </div>

      {/* Create Relay Rule Form */}
      <form onSubmit={handleSaveRule} className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-4 rounded-[24px] border border-[#dadde1] bg-[#f0f2f5]/45 p-5 lg:col-span-6">
          <div>
            <h2 className="text-lg font-bold text-[#050505]">
              {t('relay.title')}
            </h2>
            <p className="text-xs text-[#65676b]">
              {t('relay.subtitle')}
            </p>
          </div>

          <div>
            <label className="text-xs font-semibold text-[#050505]">{t('relay.ruleNameLabel')}</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setField('name', e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[#dadde1] bg-white px-3.5 py-2 text-sm outline-none focus:border-[#1877f2]"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {/* Template Modal Picker Button */}
            <div>
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-semibold text-[#050505]">{t('relay.templateLabel')}</label>
                {selectedTemplates.length === 1 && (
                  <MediaSourceBadge source={selectedTemplates[0]} compact />
                )}
              </div>
              <button
                type="button"
                onClick={() => setTplPickerOpen(true)}
                className="mt-1.5 flex w-full items-center justify-between gap-2 rounded-xl border border-[#dadde1] bg-white px-3 py-2.5 text-left transition hover:border-[#1877f2] hover:bg-[#e7f3ff]/30"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <FileText className="h-4 w-4 shrink-0 text-[#1877f2]" />
                  <div className="min-w-0">
                    {selectedTemplates.length === 0 ? (
                      <span className="text-xs text-[#65676b]">{t('campaigns.noTemplates')}</span>
                    ) : selectedTemplates.length === 1 ? (
                      <span className="block truncate text-xs font-semibold text-[#050505] sm:text-sm">
                        {selectedTemplates[0].title}
                      </span>
                    ) : (
                      <span className="block truncate text-xs font-semibold text-[#050505] sm:text-sm">
                        {selectedTemplates.length} Templates (#1 {selectedTemplates[0].title}...)
                      </span>
                    )}
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#65676b]" />
              </button>
              {selectedTemplates.length > 1 && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {selectedTemplates.map((st, idx) => (
                    <span
                      key={st.id}
                      className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[10px] font-medium text-[#050505] ring-1 ring-[#dadde1]"
                    >
                      <strong className="text-[#1877f2]">#{idx + 1}</strong>
                      <span className="max-w-[110px] truncate">{st.title}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Category Modal Picker Button */}
            <div>
              <label className="text-xs font-semibold text-[#050505]">
                {t('relay.categoryLabel')}
              </label>
              <button
                type="button"
                onClick={() => setCatPickerOpen(true)}
                className="mt-1.5 flex w-full items-center justify-between gap-2 rounded-xl border border-[#dadde1] bg-white px-3 py-2.5 text-left transition hover:border-[#1877f2] hover:bg-[#e7f3ff]/30"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <Users className="h-4 w-4 shrink-0 text-[#1877f2]" />
                  <div className="min-w-0">
                    {selectedCategories.length === 0 ? (
                      <span className="text-xs text-[#65676b]">{t('campaigns.noCategories')}</span>
                    ) : selectedCategories.length === 1 ? (
                      <span className="block truncate text-xs font-semibold text-[#050505] sm:text-sm">
                        {selectedCategories[0].name}
                      </span>
                    ) : (
                      <span className="block truncate text-xs font-semibold text-[#050505] sm:text-sm">
                        {selectedCategories.length} Categories ({selectedCategories[0].name}...)
                      </span>
                    )}
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-[#65676b]" />
              </button>
              {selectedCategories.length > 1 && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {selectedCategories.map((sc, idx) => (
                    <span
                      key={sc.id}
                      className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 text-[10px] font-medium text-[#050505] ring-1 ring-[#dadde1]"
                    >
                      <strong className="text-[#1877f2]">#{idx + 1}</strong>
                      <span className="max-w-[110px] truncate">{sc.name}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Schedule Options */}
          <div className="space-y-3 rounded-2xl border border-[#dadde1] bg-white p-4">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-[#050505]">
              <CalendarClock className="h-4 w-4 text-[#1877f2]" />
              {t('relay.scheduleTypeLabel')}
            </label>

            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'now', label: t('relay.scheduleNow'), recommended: true },
                { id: 'once', label: t('relay.scheduleOnce') },
                { id: 'daily', label: t('relay.scheduleDaily') },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setField('scheduleType', opt.id)}
                  className={`flex flex-col items-center justify-center gap-0.5 rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                    scheduleType === opt.id
                      ? 'border-[#1877f2] bg-[#e7f3ff] text-[#1877f2]'
                      : 'border-[#dadde1] bg-white text-[#65676b]'
                  }`}
                >
                  <span>{opt.label}</span>
                  {opt.recommended && (
                    <span className="rounded-full bg-[#31a24c]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#1b6e2d]">
                      {t('relay.scheduleRecommended')}
                    </span>
                  )}
                </button>
              ))}
            </div>

            {scheduleType !== 'now' && (
              <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                <div>
                  <label className="text-[11px] text-[#65676b]">
                    {scheduleType === 'once' ? t('relay.runAtOnce') : t('relay.runAtDaily')}
                  </label>
                  <input
                    type={scheduleType === 'once' ? 'datetime-local' : 'time'}
                    value={runAt}
                    onChange={(e) => setField('runAt', e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#dadde1] bg-[#f0f2f5]/50 px-3 py-2 text-xs outline-none focus:border-[#1877f2] focus:bg-white"
                  />
                </div>

                {scheduleType === 'daily' && (
                  <div>
                    <label className="text-[11px] text-[#65676b]">
                      {t('relay.repeatPerDay')}
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={5}
                      value={repeatCount}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setDraft((prev) => ({
                          ...prev,
                          repeatCount: val,
                          antiSpam: { ...prev.antiSpam, repeatPerDay: val },
                        }));
                      }}
                      className="mt-1 w-full rounded-xl border border-[#dadde1] bg-[#f0f2f5]/50 px-3 py-2 text-xs outline-none focus:border-[#1877f2] focus:bg-white"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Dry-Run Mode Switch */}
          <div
            className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-xs ${
              dryRun
                ? 'border-[#f5b914]/40 bg-[#f5b914]/10 text-[#7a5400]'
                : 'border-[#31a24c]/40 bg-[#31a24c]/10 text-[#1b6e2d]'
            }`}
          >
            <div>
              <p className="font-semibold">
                {t('campaigns.dryRunTitle')}
              </p>
              <p className="text-[11px] opacity-85">
                {dryRun ? t('campaigns.dryRunOnDesc') : t('campaigns.dryRunOffDesc')}
              </p>
            </div>
            <label className="flex cursor-pointer items-center gap-2 font-semibold">
              <input
                type="checkbox"
                checked={dryRun}
                onChange={(e) => setField('dryRun', e.target.checked)}
                className="h-4 w-4 accent-[#1877f2]"
              />
              <span>{dryRun ? t('campaigns.dryRunOnLabel') : t('campaigns.dryRunOffLabel')}</span>
            </label>
          </div>

          <div className="flex justify-end">
            <ActionButton
              type="submit"
              loading={savingRule}
              progressText={t('relay.savingRuleBtn')}
              disabled={isBlockedByRed}
              className="rounded-full bg-[#1877f2] px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#166fe5]"
            >
              <Save className="mr-1 inline h-4 w-4" />
              {t('relay.saveRuleBtn')}
            </ActionButton>
          </div>
        </div>

        <div className="lg:col-span-6">
          <AntiSpamGuard
            config={{ ...antiSpam, repeatPerDay: scheduleType === 'daily' ? repeatCount : 1 }}
            onChange={(nextAntiSpam) => setField('antiSpam', nextAntiSpam)}
            contentForCheck={selectedTemplate || {}}
          />
        </div>
      </form>

      {/* Saved Relay Rules */}
      <div className="space-y-3 rounded-[24px] border border-[#dadde1] bg-white p-5">
        <h3 className="text-base font-bold text-[#050505]">
          {t('relay.savedRulesTitle', { count: relayRules.length })}
        </h3>

        <div className="space-y-3">
          {relayRules.map((rule) => {
            const ruleTplIds =
              Array.isArray(rule.anti_spam?.templateIds) && rule.anti_spam.templateIds.length > 0
                ? rule.anti_spam.templateIds
                : rule.template_id
                  ? [rule.template_id]
                  : [];
            const ruleCatIds =
              Array.isArray(rule.anti_spam?.categoryIds) && rule.anti_spam.categoryIds.length > 0
                ? rule.anti_spam.categoryIds
                : rule.group_category_id
                  ? [rule.group_category_id]
                  : [];

            const tpls = ruleTplIds
              .map((id) => templates.find((t) => t.id === id))
              .filter(Boolean);
            const cats = ruleCatIds
              .map((id) => categories.find((c) => c.id === id))
              .filter(Boolean);

            const isRuleRunning = jobRuns.some(
              (r) =>
                r.relay_rule_id === rule.id &&
                (r.status === 'running' || r.status === 'paused' || r.status === 'pending')
            );

            return (
              <RelayRuleCard
                key={rule.id}
                rule={rule}
                tpls={tpls}
                cats={cats}
                groups={groups}
                isRuleRunning={isRuleRunning}
                onSaveRelayRule={onSaveRelayRule}
                onDeleteRelayRule={onDeleteRelayRule}
                onRunRuleNow={onRunRuleNow}
                onNotify={onNotify}
              />
            );
          })}
        </div>
      </div>

      {/* Multi-Select Picker Modals */}
      <TemplatePickerModal
        isOpen={tplPickerOpen}
        onClose={() => setTplPickerOpen(false)}
        templates={templates}
        selectedIds={effectiveTemplateIds}
        onOpenPreview={onOpenPreview}
        onConfirm={(ids) =>
          setDraft((prev) => ({
            ...prev,
            templateIds: ids,
            templateId: ids[0] || '',
          }))
        }
      />

      <CategoryPickerModal
        isOpen={catPickerOpen}
        onClose={() => setCatPickerOpen(false)}
        categories={categories}
        groups={groups}
        selectedIds={effectiveCategoryIds}
        onConfirm={(ids) =>
          setDraft((prev) => ({
            ...prev,
            categoryIds: ids,
            categoryId: ids[0] || '',
          }))
        }
      />
    </div>
  );
}
