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
} from 'lucide-react';
import AntiSpamGuard from '../AntiSpamGuard';
import ActionButton from '../ActionButton';
import { DEFAULT_ANTI_SPAM } from '../../data/mockData';
import { evaluateAntiSpamRisk } from '../../utils/templateEngine';
import { useLocalDraft } from '../../hooks/useLocalDraft';
import { useI18n } from '../../contexts/I18nContext';

function normalizeDelayConfig(cfg) {
  const clampedMin = Math.max(5, Math.round(Number(cfg?.minDelaySec ?? 5)) || 5);
  return {
    ...cfg,
    minDelaySec: clampedMin,
    maxDelaySec: clampedMin * 2,
  };
}

function RelayRuleCard({
  rule,
  tpl,
  cat,
  onSaveRelayRule,
  onDeleteRelayRule,
  onRunRuleNow,
  onNotify,
}) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);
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
    try {
      await onSaveRelayRule({ ...rule, anti_spam: normalizedConfig });
      onNotify?.({
        type: 'success',
        title: 'บันทึกการตั้งค่า Rule สำเร็จ',
        message: `${rule.name} — ${
          normalizedConfig.enabled !== false
            ? `Anti-Spam: เปิด (${normalizedConfig.minDelaySec}–${normalizedConfig.maxDelaySec}วิ)`
            : 'ปิดรอคิว (ต่อเนื่อง)'
        }`,
      });
    } catch (err) {
      onNotify?.({
        type: 'error',
        title: 'บันทึกการตั้งค่า Rule ล้มเหลว',
        rawError: err?.message || JSON.stringify(err),
      });
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-[#dadde1] bg-[#f0f2f5]/40 transition">
      {/* Main Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Repeat className="h-4 w-4 text-[#1877f2]" />
            <span className="text-sm font-semibold text-[#050505]">{rule.name}</span>
            <span className="rounded-full bg-[#e7f3ff] px-2.5 py-0.5 text-[11px] font-semibold text-[#1877f2]">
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
          </div>

          <p className="text-xs text-[#65676b]">
            {t('relay.ruleTemplate')} <strong>{tpl?.title || t('relay.missingTpl')}</strong> ↔{' '}
            {t('relay.ruleCategory')} <strong>{cat?.name || t('relay.missingCat')}</strong>
          </p>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <ActionButton
            type="button"
            loading={busyAction === 'dryrun'}
            progressText={t('relay.switching')}
            onClick={handleToggleDryRun}
            className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${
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
            className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
              expanded
                ? 'border-[#1877f2] bg-[#e7f3ff] text-[#1877f2]'
                : 'border-[#dadde1] bg-white text-[#050505] hover:bg-[#f0f2f5]'
            }`}
          >
            <Settings className="h-3.5 w-3.5" />
            <span>{t('relay.settingsBtn')}</span>
          </button>

          <ActionButton
            type="button"
            loading={busyAction === 'run'}
            progressText={t('relay.sending')}
            onClick={async () => {
              setBusyAction('run');
              try {
                await onRunRuleNow({ ...rule, anti_spam: ruleConfig });
              } finally {
                setBusyAction(null);
              }
            }}
            className="rounded-full bg-[#1877f2] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#166fe5]"
          >
            <Play className="mr-1 inline h-3.5 w-3.5" />
            {t('relay.runNowBtn')}
          </ActionButton>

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
            className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
              rule.enabled
                ? 'bg-[#31a24c]/15 text-[#31a24c]'
                : 'bg-[#f0f2f5] text-[#65676b]'
            }`}
          >
            <Power className="mr-1 inline h-3.5 w-3.5" />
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
            className="rounded-full p-1.5 text-[#65676b] hover:bg-[#e41e3f]/10 hover:text-[#e41e3f]"
          >
            <Trash2 className="h-4 w-4" />
          </ActionButton>
        </div>
      </div>

      {/* Accordion: Per-Rule Anti-Spam & Queue Settings */}
      {expanded && (
        <form
          onSubmit={handleSaveRuleSettings}
          className="space-y-4 border-t border-[#dadde1] bg-[#f0f2f5]/70 p-4"
        >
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

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-[#65676b]">
              {t('relay.accScopeNote', { name: rule.name })}
            </span>
            <ActionButton
              type="submit"
              loading={busyAction === 'save-settings'}
              progressText={t('relay.accSavingBtn')}
              className="rounded-full bg-[#1877f2] px-5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#166fe5]"
            >
              <Save className="mr-1 inline h-3.5 w-3.5" />
              {t('relay.accSaveBtn')}
            </ActionButton>
          </div>
        </form>
      )}
    </div>
  );
}

export default function RelayTab({
  templates,
  categories,
  relayRules,
  onSaveRelayRule,
  onDeleteRelayRule,
  onRunRuleNow,
  onNotify,
}) {
  const { t } = useI18n();
  const [savingRule, setSavingRule] = useState(false);
  const [draft, setDraft] = useLocalDraft('ap_fbo_relay_draft', {
    name: 'Relay Rule ใหม่',
    templateId: templates[0]?.id || '',
    categoryId: categories[0]?.id || '',
    scheduleType: 'daily',
    runAt: '09:30',
    repeatCount: 1,
    antiSpam: { ...DEFAULT_ANTI_SPAM },
    dryRun: true,
  });

  const { name, templateId, categoryId, scheduleType, runAt, repeatCount, antiSpam } = draft;
  const dryRun = draft.dryRun !== undefined ? Boolean(draft.dryRun) : true;
  const setField = (key, val) => setDraft((prev) => ({ ...prev, [key]: val }));

  const effectiveTemplateId = templateId || templates[0]?.id || '';
  const effectiveCategoryId = categoryId || categories[0]?.id || '';
  const selectedTemplate =
    templates.find((t) => t.id === effectiveTemplateId) || templates[0];
  const { level } = evaluateAntiSpamRisk(antiSpam, selectedTemplate || {});
  const isBlockedByRed = level === 'red' && !antiSpam.acknowledgeHighRisk;

  const handleSaveRule = async (e) => {
    e.preventDefault();
    if (isBlockedByRed || savingRule) return;
    setSavingRule(true);
    try {
      await onSaveRelayRule({
        name: name.trim() || 'Relay Rule',
        template_id: effectiveTemplateId || null,
        group_category_id: effectiveCategoryId || null,
        schedule_type: scheduleType,
        run_at: runAt,
        repeat_count: Number(repeatCount),
        anti_spam: { ...antiSpam, repeatPerDay: Number(repeatCount), dryRun },
        enabled: true,
      });
      onNotify?.({
        type: 'success',
        title: 'บันทึก Relay Rule สำเร็จ',
        message: name.trim() || 'Relay Rule',
      });
    } catch (err) {
      onNotify?.({
        type: 'error',
        title: 'บันทึก Relay Rule ล้มเหลว',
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
            <div>
              <label className="text-xs font-semibold text-[#050505]">{t('relay.templateLabel')}</label>
              <select
                value={effectiveTemplateId}
                onChange={(e) => setField('templateId', e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#dadde1] bg-white px-3 py-2 text-sm outline-none focus:border-[#1877f2]"
              >
                {templates.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold text-[#050505]">
                {t('relay.categoryLabel')}
              </label>
              <select
                value={effectiveCategoryId}
                onChange={(e) => setField('categoryId', e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#dadde1] bg-white px-3 py-2 text-sm outline-none focus:border-[#1877f2]"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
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
                { id: 'now', label: t('relay.scheduleNow') },
                { id: 'once', label: t('relay.scheduleOnce') },
                { id: 'daily', label: t('relay.scheduleDaily') },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setField('scheduleType', opt.id)}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    scheduleType === opt.id
                      ? 'border-[#1877f2] bg-[#e7f3ff] text-[#1877f2]'
                      : 'border-[#dadde1] bg-white text-[#65676b]'
                  }`}
                >
                  {opt.label}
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
            const tpl = templates.find((t) => t.id === rule.template_id);
            const cat = categories.find((c) => c.id === rule.group_category_id);

            return (
              <RelayRuleCard
                key={rule.id}
                rule={rule}
                tpl={tpl}
                cat={cat}
                onSaveRelayRule={onSaveRelayRule}
                onDeleteRelayRule={onDeleteRelayRule}
                onRunRuleNow={onRunRuleNow}
                onNotify={onNotify}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
