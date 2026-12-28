import React, { useMemo, useState, useEffect, useRef } from 'react';
import {
  Rocket,
  Eye,
  Play,
  Pause,
  OctagonX,
  CheckCircle2,
  XCircle,
  Clock,
  SkipForward,
  Loader2,
  AlertTriangle,
  RotateCcw,
  History,
  Trash2,
  X,
  PanelTopClose,
  Zap,
  ExternalLink,
} from 'lucide-react';
import AntiSpamGuard from '../AntiSpamGuard';
import ActionButton from '../ActionButton';
import MediaSourceBadge from '../MediaSourceBadge';
import MediaKindBadge from '../MediaKindBadge';
import PostRunModal from '../PostRunModal';
import { isVideoKind } from '../../utils/mediaKind';
import { DEFAULT_ANTI_SPAM } from '../../data/mockData';
import { evaluateAntiSpamRisk, resolveTemplateText } from '../../utils/templateEngine';
import { normalizeMediaSource } from '../../utils/localMediaStore';
import { getSavedAntiSpamDefaults } from '../../utils/antiSpamPrefs';
import { getCategoryPref, selectGroupsByCategoryPref } from '../../utils/categoryPrefs';
import {
  isRunOwnedByCurrentBrowser,
  parseRunOwner,
  stripOwnerMarker,
} from '../../utils/runOwnership';
import { getBrowserBrandStyle } from '../../utils/deviceIdentity';
import { useLocalDraft } from '../../hooks/useLocalDraft';
import { useI18n } from '../../contexts/I18nContext';
import { useAuth } from '../../contexts/AuthContext';

const STATUS_BADGE = {
  pending: { key: 'campaigns.status.pending', cls: 'bg-[#f0f2f5] text-[#65676b]', icon: Clock },
  running: { key: 'campaigns.status.running', cls: 'bg-[#e7f3ff] text-[#1877f2]', icon: Loader2 },
  paused: { key: 'campaigns.status.paused', cls: 'bg-[#f5b914]/15 text-[#9a6b00]', icon: Pause },
  success: { key: 'campaigns.status.success', cls: 'bg-[#31a24c]/15 text-[#31a24c]', icon: CheckCircle2 },
  completed: { key: 'campaigns.status.completed', cls: 'bg-[#31a24c]/15 text-[#31a24c]', icon: CheckCircle2 },
  failed: { key: 'campaigns.status.failed', cls: 'bg-[#e41e3f]/10 text-[#e41e3f]', icon: XCircle },
  stopped: { key: 'campaigns.status.stopped', cls: 'bg-[#e41e3f]/10 text-[#e41e3f]', icon: OctagonX },
  skipped: { key: 'campaigns.status.skipped', cls: 'bg-[#f0f2f5] text-[#65676b]', icon: SkipForward },
};

export default function CampaignsTab({
  templates,
  categories,
  groups,
  jobRuns,
  retryLogs = [],
  extensionConnected,
  onOpenPreview,
  onStartCampaign,
  onRetryItem,
  onSkipItem,
  onRunItemNow,
  onRestartRun,
  onScopedRerun,
  onPromoteToLive,
  onPauseRun,
  onResumeRun,
  onStopRun,
  onDeleteRuns,
  onClearAllRuns,
  onCloseRunTabs,
  onEmergencyStopVideo,
  needsReviewTabMap = {},
  onFocusReviewTab,
  onMarkReadyToSubmit,
  activeVideoGuard = null,
  cooldownState = null,
  onNotify,
}) {
  const { t, language, translateSystemNote } = useI18n();
  const { user } = useAuth();
  const [dispatching, setDispatching] = useState(false);
  const [retryingItemId, setRetryingItemId] = useState(null);
  const [controlBusyId, setControlBusyId] = useState(null);
  const [selectedRunIds, setSelectedRunIds] = useState([]);
  const [deletingSelected, setDeletingSelected] = useState(false);
  const [confirmClearModal, setConfirmClearModal] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);
  const [postRunTarget, setPostRunTarget] = useState(null);
  const [rerunMenuRunId, setRerunMenuRunId] = useState(null);
  const rerunCloseTimerRef = useRef(null);
  const lastScrolledTargetRef = useRef(null);

  useEffect(() => {
    if (!rerunMenuRunId) return;
    const onDocClick = (e) => {
      if (!e.target.closest?.(`[data-rerun-menu="${rerunMenuRunId}"]`)) {
        setRerunMenuRunId(null);
      }
    };
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, [rerunMenuRunId]);

  // Auto-scroll precisely to the first active/running queue card or item (and on mount)
  useEffect(() => {
    let targetId = null;
    const runningRun = jobRuns.find((r) => r.status === 'running' || r.status === 'paused');
    if (runningRun) {
      const runningItem = (runningRun.items || []).find((i) => i.status === 'running');
      targetId = runningItem ? `queue-item-${runningItem.id}` : `queue-run-${runningRun.id}`;
    } else {
      const pendingRun = jobRuns.find((r) => r.status === 'pending');
      if (pendingRun) {
        targetId = `queue-run-${pendingRun.id}`;
      }
    }

    if (!targetId) return;
    if (lastScrolledTargetRef.current === targetId) return;
    lastScrolledTargetRef.current = targetId;

    const timer = setTimeout(() => {
      const el = document.getElementById(targetId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } else {
        const fallbackCard = runningRun
          ? document.getElementById(`queue-run-${runningRun.id}`)
          : null;
        fallbackCard?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 220);

    return () => clearTimeout(timer);
  }, [jobRuns]);

  const [draft, setDraft] = useLocalDraft('ap_fbo_campaign_draft', () => ({
    mode: 'template',
    selectedTemplateId: templates[0]?.id || '',
    oneOff: {
      title: 'โพสต์ด่วนเฉพาะกิจ',
      opening_text: '🔥 {random:โปรพิเศษวันนี้|หลุดจองราคาดี}',
      description: 'สวัสดีสมาชิก {group_name}\n\nสนใจทักแชทสอบถามได้เลยครับ อัปเดต {date}',
      hashtags: ['#สินค้าดีบอกต่อ'],
      media: [],
    },
    selectedCategoryId: categories[0]?.id || '',
    antiSpam: getSavedAntiSpamDefaults(user?.id || null),
    dryRun: true,
  }));

  const { mode, selectedTemplateId, oneOff, selectedCategoryId, antiSpam } = draft;
  const dryRun = draft.dryRun !== undefined ? Boolean(draft.dryRun) : true;
  const setField = (key, val) => setDraft((prev) => ({ ...prev, [key]: val }));

  const effectiveTemplateId = selectedTemplateId || templates[0]?.id || '';
  const effectiveCategoryId = selectedCategoryId || categories[0]?.id || '';

  const activeTemplate =
    mode === 'template'
      ? templates.find((t) => t.id === effectiveTemplateId) || templates[0]
      : oneOff;

  const targetGroups = useMemo(
    () => groups.filter((g) => g.category_id === effectiveCategoryId && g.enabled),
    [groups, effectiveCategoryId]
  );

  const approvalCount = targetGroups.filter((g) => g.requires_approval).length;

  const { level } = evaluateAntiSpamRisk(antiSpam, activeTemplate || {});
  const isBlockedByRed = level === 'red' && !antiSpam.acknowledgeHighRisk;

  const handleDispatch = async () => {
    if (!activeTemplate || targetGroups.length === 0 || isBlockedByRed || dispatching) return;
    setDispatching(true);
    try {
      const categoryName =
        categories.find((c) => c.id === effectiveCategoryId)?.name || 'หมวดหมู่';
      const catPref = getCategoryPref(user?.id || null, effectiveCategoryId);
      const { selected: sampledGroups, sampled, percent } = selectGroupsByCategoryPref(
        targetGroups,
        catPref
      );

      const items = sampledGroups.map((grp) => ({
        group_url: grp.url,
        group_label: grp.label || grp.url,
        rendered_text: resolveTemplateText(activeTemplate, grp.label || 'กลุ่มเป้าหมาย'),
        media: activeTemplate.media || [],
      }));

      const titleSuffix = sampled
        ? ` [${t('groups.randomBadge', { pct: percent })} ${sampledGroups.length}/${targetGroups.length}]`
        : '';

      await onStartCampaign({
        campaignTitle: `${activeTemplate.title || 'One-Off Post'} → ${categoryName}${titleSuffix}`,
        templateId: activeTemplate.id || 'oneoff',
        mediaSource: mode === 'template' ? normalizeMediaSource(activeTemplate) : 'local',
        items,
        antiSpam,
        dryRun,
      });
    } finally {
      setDispatching(false);
    }
  };

  const needsReviewItems = useMemo(() => {
    const list = [];
    for (const run of jobRuns || []) {
      for (const item of run.items || []) {
        const note = String(item.error_note || '');
        const mapped = needsReviewTabMap[item.id];
        if (item.status === 'failed' && (note.startsWith('needs_review:') || mapped)) {
          const reason =
            mapped?.reason || note.replace(/^needs_review:/, '').trim() || 'readiness_timeout';
          const logMeta = retryLogs.find((l) => l.job_item_id === item.id)?.payload;
          list.push({
            run,
            item,
            runId: run.id,
            itemId: item.id,
            tabId: mapped?.tabId || null,
            groupUrl: mapped?.groupUrl || item.group_url,
            groupLabel: mapped?.groupLabel || item.group_label || item.group_url,
            mediaKind: mapped?.mediaKind || logMeta?.media_kind || null,
            reason,
          });
        }
      }
    }
    return list;
  }, [jobRuns, needsReviewTabMap, retryLogs]);

  return (
    <div className="space-y-6">
      {/* Side Panel & Dashboard Needs Review Jump List */}
      {needsReviewItems.length > 0 && (
        <section className="rounded-2xl border border-[#f59e0b]/50 bg-[#fffbeb] p-3.5 shadow-sm sm:p-4">
          <div className="mb-2.5 flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#d97706]" />
              <div>
                <h3 className="text-xs font-bold text-[#92400e] sm:text-sm">
                  {t('campaigns.needsReviewTitle', { count: needsReviewItems.length })}
                </h3>
                <p className="text-[11px] leading-snug text-[#92400e]/85">
                  {t('campaigns.needsReviewSubtitle')}
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            {needsReviewItems.map((entry) => {
              const reasonKey = `campaigns.needsReviewReasons.${entry.reason}`;
              const translatedReason = t(reasonKey);
              const reasonLabel =
                translatedReason && translatedReason !== reasonKey
                  ? translatedReason
                  : entry.reason;
              return (
                <div
                  key={entry.itemId}
                  className="flex flex-col gap-2 rounded-xl border border-[#f59e0b]/35 bg-white px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {entry.mediaKind && (
                        <MediaKindBadge kind={entry.mediaKind} compact />
                      )}
                      <span className="truncate text-xs font-semibold text-[#050505]">
                        {entry.groupLabel}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded-full bg-[#fef3c7] px-2 py-0.5 text-[10px] font-semibold text-[#92400e]">
                        {reasonLabel}
                      </span>
                      <span className="font-mono text-[10px] text-[#65676b]">
                        {entry.reason}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0">
                    <button
                      type="button"
                      onClick={() => onFocusReviewTab?.(entry)}
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-[#1877f2] px-3 py-1.5 text-[11px] font-semibold text-white shadow-xs hover:bg-[#166fe5]"
                    >
                      <ExternalLink className="h-3 w-3" />
                      {t('campaigns.goToTabBtn')}
                    </button>
                    <button
                      type="button"
                      onClick={() => onMarkReadyToSubmit?.(entry.runId, entry.itemId)}
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-[#31a24c] bg-white px-3 py-1.5 text-[11px] font-semibold text-[#1b6e2d] hover:bg-[#31a24c]/10"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      {t('campaigns.markReadyBtn')}
                    </button>
                    <button
                      type="button"
                      onClick={() => onRetryItem?.(entry.run, entry.item, antiSpam, dryRun)}
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-[#dadde1] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#050505] hover:bg-[#f0f2f5]"
                    >
                      <RotateCcw className="h-3 w-3" />
                      {t('campaigns.requeueBtn')}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Live Queue Monitor (Campaign Runner & Anti-Spam moved to Relay & Settings) */}
      {false && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left: Post & Target Selection */}
          <div className="space-y-4 rounded-[24px] border border-[#dadde1] bg-[#f0f2f5]/45 p-5 lg:col-span-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-bold text-[#050505]">
                  {t('campaigns.title')}
                </h2>
                <p className="text-xs text-[#65676b]">
                  {t('campaigns.subtitle')}
                </p>
              </div>
              <div className="flex rounded-full border border-[#dadde1] bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => setField('mode', 'template')}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition ${mode === 'template' ? 'bg-[#1877f2] text-white' : 'text-[#65676b]'
                    }`}
                >
                  {t('campaigns.useTemplate')}
                </button>
                <button
                  type="button"
                  onClick={() => setField('mode', 'oneoff')}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition ${mode === 'oneoff' ? 'bg-[#1877f2] text-white' : 'text-[#65676b]'
                    }`}
                >
                  {t('campaigns.oneOff')}
                </button>
              </div>
            </div>

            {mode === 'template' ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[#050505]">{t('campaigns.selectTemplate')}</label>
                  {activeTemplate && (
                    <MediaSourceBadge source={activeTemplate} compact />
                  )}
                </div>
                <select
                  value={effectiveTemplateId}
                  onChange={(e) => setField('selectedTemplateId', e.target.value)}
                  className="w-full rounded-xl border border-[#dadde1] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#1877f2]"
                >
                  {templates.length === 0 && <option value="">{t('campaigns.noTemplates')}</option>}
                  {templates.map((tpl) => {
                    const srcLabel =
                      normalizeMediaSource(tpl) === 'local'
                        ? t('mediaSource.optionLocal')
                        : t('mediaSource.optionCloud');
                    return (
                      <option key={tpl.id} value={tpl.id}>
                        [{tpl.category}] {tpl.title} • {srcLabel} ({t('campaigns.mediaFiles', { count: tpl.media?.length || 0 })})
                      </option>
                    );
                  })}
                </select>
                {activeTemplate && (
                  <div
                    className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-[11px] leading-snug ${normalizeMediaSource(activeTemplate) === 'local'
                      ? 'border-[#31a24c]/30 bg-[#31a24c]/10 text-[#1b6e2d]'
                      : 'border-[#f5b914]/45 bg-[#f5b914]/15 text-[#7a5400]'
                      }`}
                  >
                    <MediaSourceBadge source={activeTemplate} compact className="mt-0.5" />
                    <span>
                      {normalizeMediaSource(activeTemplate) === 'local'
                        ? t('mediaSource.campaignNoticeLocal')
                        : t('mediaSource.campaignNoticeCloud')}
                    </span>
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                <input
                  type="text"
                  value={oneOff.opening_text}
                  onChange={(e) =>
                    setField('oneOff', { ...oneOff, opening_text: e.target.value })
                  }
                  placeholder="ประโยคเปิด (รองรับ {random:a|b})"
                  className="w-full rounded-xl border border-[#dadde1] bg-white px-3.5 py-2 text-sm outline-none focus:border-[#1877f2]"
                />
                <textarea
                  rows={4}
                  value={oneOff.description}
                  onChange={(e) =>
                    setField('oneOff', { ...oneOff, description: e.target.value })
                  }
                  placeholder="เนื้อหาโพสต์..."
                  className="w-full rounded-xl border border-[#dadde1] bg-white p-3 text-sm outline-none focus:border-[#1877f2]"
                />
              </div>
            )}

            {/* Target Group Category */}
            <div>
              <label className="text-xs font-semibold text-[#050505]">
                {t('campaigns.targetCategory')}
              </label>
              <select
                value={effectiveCategoryId}
                onChange={(e) => setField('selectedCategoryId', e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#dadde1] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#1877f2]"
              >
                {categories.length === 0 && <option value="">{t('campaigns.noCategories')}</option>}
                {categories.map((c) => {
                  const cnt = groups.filter((g) => g.category_id === c.id && g.enabled).length;
                  return (
                    <option key={c.id} value={c.id}>
                      {c.name} ({t('campaigns.enabledGroupsCount', { count: cnt })})
                    </option>
                  );
                })}
              </select>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-[#65676b]">
                <span>
                  {t('campaigns.targetsLabel')} <strong className="text-[#050505]">{targetGroups.length}</strong> {t('campaigns.groupsUnit')}
                </span>
                {approvalCount > 0 && (
                  <span className="inline-flex items-center gap-1 text-[#9a6b00]">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    {t('campaigns.approvalNotice', { count: approvalCount })}
                  </span>
                )}
                {!extensionConnected && (
                  <span className="inline-flex items-center gap-1 font-medium text-[#e41e3f]">
                    <XCircle className="h-3.5 w-3.5" />
                    {t('campaigns.extNotConnectedWarn')}
                  </span>
                )}
              </div>
            </div>

            {/* Dry-Run Mode Switch */}
            <div
              className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-3.5 py-2.5 text-xs ${dryRun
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

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={() =>
                  activeTemplate &&
                  onOpenPreview(activeTemplate, targetGroups[0]?.label || 'Group')
                }
                className="inline-flex items-center gap-1.5 rounded-full border border-[#1877f2] bg-white px-4 py-2 text-xs font-semibold text-[#1877f2] hover:bg-[#e7f3ff]"
              >
                <Eye className="h-4 w-4" />
                {t('campaigns.previewResult')}
              </button>

              <ActionButton
                type="button"
                loading={dispatching}
                progressText={t('campaigns.sendingQueue')}
                disabled={targetGroups.length === 0 || isBlockedByRed}
                onClick={handleDispatch}
                className="rounded-full bg-[#1877f2] px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#166fe5]"
              >
                <Rocket className="mr-1 inline h-4 w-4" />
                {t('campaigns.postNow')}
              </ActionButton>
            </div>
          </div>

          {/* Right: Anti-Spam Guard */}
          <div className="lg:col-span-6">
            <AntiSpamGuard
              config={antiSpam}
              onChange={(next) => setField('antiSpam', next)}
              contentForCheck={activeTemplate || {}}
            />
          </div>
        </div>
      )}

      {/* Live Queue Monitor */}
      <div className="space-y-4 rounded-[24px] border border-[#dadde1] bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-[#050505]">
              {t('campaigns.monitorTitle')}
            </h3>
            <p className="text-xs text-[#65676b]">
              {t('campaigns.monitorSub')}
            </p>
          </div>

          {jobRuns.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex cursor-pointer items-center gap-1.5 rounded-full border border-[#dadde1] bg-[#f0f2f5] px-3 py-1.5 text-xs font-medium text-[#050505]">
                <input
                  type="checkbox"
                  checked={
                    jobRuns.length > 0 && selectedRunIds.length === jobRuns.length
                  }
                  onChange={(e) =>
                    setSelectedRunIds(
                      e.target.checked ? jobRuns.map((r) => r.id) : []
                    )
                  }
                  className="h-3.5 w-3.5 accent-[#1877f2]"
                />
                <span>{t('campaigns.selectAll', { count: jobRuns.length })}</span>
              </label>

              {selectedRunIds.length > 0 && (
                <ActionButton
                  type="button"
                  loading={deletingSelected}
                  progressText={t('campaigns.deleting')}
                  onClick={async () => {
                    setDeletingSelected(true);
                    try {
                      await onDeleteRuns(selectedRunIds);
                      onNotify?.({
                        type: 'success',
                        title: t('campaigns.deleteSelected', { count: selectedRunIds.length }),
                      });
                      setSelectedRunIds([]);
                    } catch (err) {
                      onNotify?.({
                        type: 'error',
                        title: t('campaigns.status.failed'),
                        rawError: err?.message,
                      });
                    } finally {
                      setDeletingSelected(false);
                    }
                  }}
                  className="rounded-full bg-[#e41e3f] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#c81835]"
                >
                  <Trash2 className="mr-1 inline h-3.5 w-3.5" />
                  {t('campaigns.deleteSelected', { count: selectedRunIds.length })}
                </ActionButton>
              )}

              <button
                type="button"
                onClick={() => setConfirmClearModal(true)}
                className="inline-flex items-center gap-1 rounded-full border border-[#e41e3f]/40 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#e41e3f] hover:bg-[#e41e3f]/10"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {t('campaigns.clearAllBtn')}
              </button>
            </div>
          )}
        </div>

        {jobRuns.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#dadde1] py-10 text-center text-xs text-[#65676b]">
            {t('campaigns.noRuns')}
          </div>
        ) : (
          (() => {
            const activeRuns = jobRuns
              .filter((r) => r.status === 'running' || r.status === 'paused')
              .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
            const waitingRuns = jobRuns
              .filter((r) => r.status === 'pending')
              .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
            const queuedRuns = [...activeRuns, ...waitingRuns];
            const historyRuns = jobRuns.filter(
              (r) => r.status !== 'running' && r.status !== 'paused' && r.status !== 'pending'
            );

            const renderRunCard = (run, queueNumber = null) => {
              const badge = STATUS_BADGE[run.status] || STATUS_BADGE.pending;
              const BadgeIcon = badge.icon;
              const successCount = run.items.filter((i) => i.status === 'success').length;
              const remainingCount = run.items.filter(
                (i) => i.status === 'pending' || i.status === 'running'
              ).length;
              const estMinDelay = Math.max(5, Number(antiSpam?.minDelaySec ?? 5));
              const estMaxDelay = Math.max(estMinDelay * 2, Number(antiSpam?.maxDelaySec ?? estMinDelay * 2));
              const avgStepSec = 10 + (antiSpam?.enabled !== false ? (estMinDelay + estMaxDelay) / 2 : 1);
              const totalEstSec = Math.round(remainingCount * avgStepSec);
              const estMins = Math.floor(totalEstSec / 60);
              const estSecs = totalEstSec % 60;
              const estLabel =
                remainingCount > 0 &&
                  (run.status === 'running' || run.status === 'paused' || run.status === 'pending')
                  ? `~${estMins > 0 ? `${estMins}m ` : ''}${estSecs}s`
                  : '';
              const isActiveCard = run.status === 'running' || run.status === 'paused';
              const runOwner = parseRunOwner(run);
              const isOtherBrowserRun = !isRunOwnedByCurrentBrowser(run, user?.id);
              const ownerBrand = runOwner.hasOwnerTag
                ? getBrowserBrandStyle(runOwner.browserKey || runOwner.browserShort)
                : null;
              const displayCampaignTitle = stripOwnerMarker(run.campaign_title);

              return (
                <div
                  key={run.id}
                  id={`queue-run-${run.id}`}
                  className={`scroll-mt-24 rounded-2xl border transition ${isActiveCard
                    ? 'border-[#1877f2]/60 bg-[#e7f3ff]/35 shadow-sm ring-1 ring-[#1877f2]/15'
                    : queueNumber !== null
                      ? 'border-[#f5b914]/50 bg-[#fff8e1]/30'
                      : 'border-[#dadde1] bg-[#f0f2f5]/40'
                    }`}
                >
                  {/* Run Header */}
                  <div className="flex flex-col gap-2.5 rounded-t-2xl border-b border-[#dadde1] bg-white px-3 py-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-4 sm:py-3">
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2.5">
                      <input
                        type="checkbox"
                        checked={selectedRunIds.includes(run.id)}
                        onChange={(e) => {
                          setSelectedRunIds((prev) =>
                            e.target.checked
                              ? [...prev, run.id]
                              : prev.filter((id) => id !== run.id)
                          );
                        }}
                        className="h-4 w-4 shrink-0 accent-[#1877f2]"
                      />
                      {queueNumber !== null && (
                        <span
                          className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-[10px] font-bold sm:text-[11px] ${isActiveCard
                            ? 'bg-[#1877f2] text-white shadow-xs'
                            : 'bg-[#f5b914]/25 text-[#7a5400]'
                            }`}
                        >
                          {isActiveCard
                            ? t('campaigns.queuePositionActive', { num: queueNumber })
                            : t('campaigns.queuePositionWaiting', { num: queueNumber })}
                        </span>
                      )}
                      <span
                        className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[10px] font-semibold sm:px-3 sm:py-1 sm:text-xs ${badge.cls}`}
                      >
                        <BadgeIcon
                          className={`h-3 w-3 shrink-0 sm:h-3.5 sm:w-3.5 ${run.status === 'running' ? 'animate-spin' : ''
                            }`}
                        />
                        {t(badge.key)}
                      </span>
                      <span className="min-w-0 text-xs font-semibold leading-snug text-[#050505] sm:text-sm">
                        {displayCampaignTitle}
                      </span>
                      {runOwner.hasOwnerTag && ownerBrand && (
                        <span
                          title={
                            isOtherBrowserRun
                              ? language === 'th'
                                ? `กำลังรันบน ${runOwner.displayLabel} (ดูได้อย่างเดียว ห้ามควบคุมข้ามเบราว์เซอร์)`
                                : language === 'lo'
                                  ? `ກຳລັງເຮັດວຽກເທິງ ${runOwner.displayLabel} (ເບິ່ງໄດ້ຢ່າງດຽວ ຫ້າມຄວບຄຸມຂ້າມບຣາວເຊີ)`
                                  : `Running on ${runOwner.displayLabel} (read-only on this browser)`
                              : runOwner.displayLabel
                          }
                          className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold leading-none ${ownerBrand.badgeClass}`}
                        >
                          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${ownerBrand.dotClass}`} />
                          <span>{runOwner.displayLabel}</span>
                          {isOtherBrowserRun && (
                            <span className="font-normal opacity-80">
                              • {language === 'th' ? 'เบราว์เซอร์อื่น' : language === 'lo' ? 'ບຣາວເຊີອື່ນ' : 'Other browser'}
                            </span>
                          )}
                        </span>
                      )}
                      <span className="whitespace-nowrap text-[10px] text-[#65676b] sm:text-xs">
                        {t('campaigns.successRatio', { ok: successCount, total: run.items.length })}
                      </span>
                      {estLabel && (
                        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-[#e7f3ff] px-2 py-0.5 text-[10px] font-semibold text-[#1877f2]">
                          <Clock className="h-2.5 w-2.5" />
                          ETA {estLabel}
                        </span>
                      )}
                    </div>

                    {/* Manual Controls: Resume/Retry locked to owning browser, while Pause/Stop work remotely from any browser */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isOtherBrowserRun && (run.status === 'running' || run.status === 'paused' || run.status === 'pending') && (
                        <span
                          title={
                            language === 'th'
                              ? `เริ่มต่อ/Resume ได้เฉพาะบน ${runOwner.displayLabel} แต่สั่ง Pause/หยุดจากเบราว์เซอร์นี้ได้`
                              : language === 'lo'
                                ? `ເລີ່ມຕໍ່/Resume ໄດ້ສະເພາະເທິງ ${runOwner.displayLabel} ແຕ່ສັ່ງ Pause/ຢຸດຈາກບຣາວເຊີນີ້ໄດ້`
                                : `Resume only on ${runOwner.displayLabel}; Pause/Stop works remotely here`
                          }
                          className="inline-flex items-center gap-1 rounded-full border border-[#dadde1] bg-[#f8fafc] px-2 py-0.5 text-[10px] font-medium text-[#65676b]"
                        >
                          {language === 'th'
                            ? `เจ้าของ: ${runOwner.displayLabel}`
                            : language === 'lo'
                              ? `ເຈົ້າຂອງ: ${runOwner.displayLabel}`
                              : `Owner: ${runOwner.displayLabel}`}
                        </span>
                      )}
                      {run.status === 'running' && (
                        <ActionButton
                          type="button"
                          loading={controlBusyId === `pause-${run.id}`}
                          onClick={async () => {
                            setControlBusyId(`pause-${run.id}`);
                            try {
                              await onPauseRun(run.id);
                            } finally {
                              setControlBusyId(null);
                            }
                          }}
                          className="rounded-full border border-[#f5b914] bg-[#f5b914]/15 px-2.5 py-1 text-[10px] font-semibold text-[#9a6b00] hover:bg-[#f5b914]/25 sm:px-3 sm:text-[11px]"
                        >
                          <Pause className="mr-0.5 inline h-3 w-3" />
                          {t('campaigns.pause')}
                        </ActionButton>
                      )}
                      {run.status === 'paused' && !isOtherBrowserRun && (
                        <ActionButton
                          type="button"
                          loading={controlBusyId === `resume-${run.id}`}
                          onClick={async () => {
                            setControlBusyId(`resume-${run.id}`);
                            try {
                              await Promise.race([
                                Promise.resolve(onResumeRun(run.id)),
                                new Promise((_, reject) =>
                                  setTimeout(() => reject(new Error('Resume timeout (10s)')), 10000)
                                ),
                              ]);
                            } catch (err) {
                              console.warn('[AP-FBD] Resume error:', err?.message);
                            } finally {
                              setControlBusyId(null);
                            }
                          }}
                          className="rounded-full border border-[#31a24c] bg-[#31a24c]/15 px-3 py-1 text-xs font-semibold text-[#31a24c] hover:bg-[#31a24c]/25"
                        >
                          <Play className="mr-1 inline h-3.5 w-3.5" />
                          {t('campaigns.resume')}
                        </ActionButton>
                      )}
                      {(run.status === 'running' || run.status === 'paused' || run.status === 'pending') && (
                        <ActionButton
                          type="button"
                          loading={controlBusyId === `stop-${run.id}`}
                          onClick={async () => {
                            setControlBusyId(`stop-${run.id}`);
                            try {
                              await onStopRun(run.id);
                            } finally {
                              setControlBusyId(null);
                            }
                          }}
                          className="rounded-full bg-[#e41e3f] px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-[#c81835] sm:px-3 sm:text-[11px]"
                        >
                          <OctagonX className="mr-0.5 inline h-3 w-3" />
                          {t('campaigns.killSwitch')}
                        </ActionButton>
                      )}
                      {(run.status === 'completed' ||
                        run.status === 'stopped' ||
                        run.status === 'failed') && (
                          <button
                            type="button"
                            onClick={() => setPostRunTarget(run)}
                            className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-[#31a24c] bg-[#31a24c]/10 px-2.5 py-1 text-[10px] font-semibold text-[#1b6e2d] hover:bg-[#31a24c]/20 sm:px-3 sm:text-[11px]"
                          >
                            <Rocket className="h-3 w-3 shrink-0" />
                            {t('campaigns.postRunBtn')}
                          </button>
                        )}
                      {(run.status === 'stopped' ||
                        run.status === 'failed' ||
                        run.status === 'paused' ||
                        (run.status === 'completed' &&
                          (run.items || []).some((it) => it.status !== 'success'))) && (() => {
                            const allItems = run.items || [];
                            // Include failed, skipped, needs_review, pending, and interrupted running items
                            // so resuming continues from the problem item through every unfinished item in queue order.
                            const issueItems = allItems.filter((it) => it.status !== 'success');
                            const menuOpen = rerunMenuRunId === run.id;
                            return (
                              <div
                                data-rerun-menu={run.id}
                                className="relative"
                              >
                                <ActionButton
                                  type="button"
                                  loading={controlBusyId === `restart-${run.id}`}
                                  progressText={t('campaigns.restartingRunBtn')}
                                  onClick={() => {
                                    setRerunMenuRunId((prev) => (prev === run.id ? null : run.id));
                                  }}
                                  className="rounded-full bg-[#1877f2] px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-[#166fe5] sm:px-3 sm:text-xs"
                                >
                                  <RotateCcw className="mr-1 inline h-3.5 w-3.5" />
                                  {t('campaigns.restartRunBtn')}
                                </ActionButton>

                                {menuOpen && (
                                  <div className="absolute left-0 top-full z-40 mt-1.5 w-60 overflow-hidden rounded-2xl border border-[#dadde1] bg-white p-1.5 shadow-xl sm:left-auto sm:right-0">
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        setRerunMenuRunId(null);
                                        setControlBusyId(`restart-${run.id}`);
                                        try {
                                          if (onScopedRerun) {
                                            await onScopedRerun(run, allItems, { scope: 'all' });
                                          } else {
                                            await onRestartRun?.(run, antiSpam, dryRun);
                                          }
                                        } finally {
                                          setControlBusyId(null);
                                        }
                                      }}
                                      className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[#050505] hover:bg-[#e7f3ff] hover:text-[#1877f2]"
                                    >
                                      <span>{t('campaigns.scopeAllTitle', { count: allItems.length })}</span>
                                    </button>

                                    <button
                                      type="button"
                                      disabled={issueItems.length === 0}
                                      onClick={async () => {
                                        setRerunMenuRunId(null);
                                        setControlBusyId(`restart-${run.id}`);
                                        try {
                                          await onScopedRerun?.(run, issueItems, { scope: 'issues' });
                                        } finally {
                                          setControlBusyId(null);
                                        }
                                      }}
                                      className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[#b45309] hover:bg-[#fffbeb] disabled:cursor-not-allowed disabled:opacity-40"
                                    >
                                      <span>{t('campaigns.scopeIssuesTitle', { count: issueItems.length })}</span>
                                    </button>

                                    <button
                                      type="button"
                                      onClick={() => {
                                        setRerunMenuRunId(null);
                                        setPostRunTarget(run);
                                      }}
                                      className="flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-[#1b6e2d] hover:bg-[#31a24c]/10"
                                    >
                                      <span>{t('campaigns.scopeSuspectTitle', { count: allItems.length })}</span>
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                      {extensionConnected && (
                        <button
                          type="button"
                          onClick={() => onCloseRunTabs?.(run.id)}
                          className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-[#dadde1] bg-white px-2.5 py-1 text-[10px] font-medium text-[#65676b] hover:bg-[#f0f2f5] hover:text-[#050505] sm:px-3 sm:text-[11px]"
                        >
                          <PanelTopClose className="h-3 w-3 shrink-0" />
                          {t('campaigns.closeTabsBtn')}
                        </button>
                      )}
                      <ActionButton
                        type="button"
                        loading={controlBusyId === `del-${run.id}`}
                        progressText={t('campaigns.deleting')}
                        onClick={async () => {
                          setControlBusyId(`del-${run.id}`);
                          try {
                            await onDeleteRuns([run.id]);
                            setSelectedRunIds((prev) => prev.filter((id) => id !== run.id));
                            onNotify?.({
                              type: 'success',
                              title: t('campaigns.deleteRunBtn'),
                              message: run.campaign_title,
                            });
                          } catch (err) {
                            onNotify?.({
                              type: 'error',
                              title: t('campaigns.status.failed'),
                              rawError: err?.message,
                            });
                          } finally {
                            setControlBusyId(null);
                          }
                        }}
                        className="rounded-full border border-[#e41e3f]/30 bg-white px-2.5 py-1 text-[10px] font-semibold text-[#e41e3f] hover:bg-[#e41e3f]/10 sm:px-3 sm:text-[11px]"
                      >
                        <Trash2 className="mr-0.5 inline h-3 w-3" />
                        {t('campaigns.deleteRunBtn')}
                      </ActionButton>
                    </div>
                  </div>

                  {/* Per-group job_items (sorted: done -> running -> pending) with live Cooldown divider */}
                  <div className="divide-y divide-[#dadde1]">
                    {(() => {
                      const statusRank = {
                        success: 0,
                        failed: 1,
                        skipped: 1,
                        running: 2,
                        pending: 3,
                      };
                      const sortedItems = [...run.items].sort(
                        (a, b) => (statusRank[a.status] ?? 3) - (statusRank[b.status] ?? 3)
                      );
                      const activeCooldown =
                        cooldownState &&
                          cooldownState.runId === run.id &&
                          cooldownState.remainingSec > 0
                          ? cooldownState
                          : null;
                      const firstPendingIdx = sortedItems.findIndex(
                        (it) => it.status === 'pending'
                      );
                      const formatCountdown = (sec) => {
                        const s = Math.max(0, Math.round(Number(sec || 0)));
                        const m = Math.floor(s / 60);
                        const rem = s % 60;
                        return m > 0 ? `${m}:${String(rem).padStart(2, '0')}` : `${rem}s`;
                      };

                      return sortedItems.map((item, itemIdx) => {
                        const showCooldownBefore =
                          Boolean(activeCooldown) &&
                          run.status === 'running' &&
                          itemIdx === firstPendingIdx;
                        const itemBadge = STATUS_BADGE[item.status] || STATUS_BADGE.pending;
                        const ItemIcon = itemBadge.icon;
                        const translatedNote = translateSystemNote(item.error_note);
                        const logMeta = retryLogs.find((l) => l.job_item_id === item.id)?.payload;
                        const tplTitle = logMeta?.template_title || '';
                        const tplOrder = logMeta?.template_order || null;
                        const itemMediaKind = logMeta?.media_kind || null;
                        const isItemVideo = isVideoKind(itemMediaKind, logMeta?.has_video);
                        const isActiveVideoRow =
                          run.status === 'running' &&
                          item.status === 'running' &&
                          (isItemVideo || activeVideoGuard?.itemId === item.id);
                        return (
                          <React.Fragment key={item.id}>
                            {showCooldownBefore && (
                              <div className="flex items-center justify-center gap-2 bg-gradient-to-r from-[#fff8e1] via-[#fef0c7] to-[#fff8e1] px-3 py-2 text-center text-[11px] font-bold text-[#7a5400]">
                                <Clock className="h-3.5 w-3.5 shrink-0 animate-pulse text-[#b57c00]" />
                                <span>
                                  {activeCooldown.reason === 'batch_cooldown'
                                    ? t('campaigns.cooldownBatch', {
                                      count: activeCooldown.batchSize,
                                      time: formatCountdown(activeCooldown.remainingSec),
                                    })
                                    : t('campaigns.cooldownDelay', {
                                      time: formatCountdown(activeCooldown.remainingSec),
                                      min: activeCooldown.minDelaySec,
                                      max: activeCooldown.maxDelaySec,
                                    })}
                                </span>
                              </div>
                            )}
                            <div
                              id={`queue-item-${item.id}`}
                              className={`scroll-mt-24 flex flex-col gap-2 px-3 py-2.5 text-xs sm:flex-row sm:items-center sm:justify-between sm:px-4 ${isActiveVideoRow
                                ? 'bg-[#7c3aed]/[0.06] ring-1 ring-inset ring-[#7c3aed]/25'
                                : ''
                                }`}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {tplTitle && (
                                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#e7f3ff] px-2 py-0.5 text-[10px] font-semibold text-[#1877f2]">
                                      {tplOrder ? `#${tplOrder}` : ''} {tplTitle}
                                    </span>
                                  )}
                                  {itemMediaKind && (
                                    <MediaKindBadge
                                      kind={itemMediaKind}
                                      compact
                                      pulse={isActiveVideoRow}
                                    />
                                  )}
                                  {isActiveVideoRow && (
                                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#7c3aed] px-2 py-0.5 text-[10px] font-semibold text-white">
                                      {t('campaigns.videoGuardLocked')}
                                    </span>
                                  )}
                                  <a
                                    href={item.group_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex max-w-full items-center gap-1 text-[11px] font-semibold text-[#1877f2] hover:underline sm:text-xs"
                                  >
                                    <span className="truncate">{item.group_label || item.group_url}</span>
                                    <ExternalLink className="h-3 w-3 shrink-0 opacity-80" />
                                  </a>
                                </div>
                                <p className="truncate text-[10px] text-[#65676b] sm:text-[11px]">
                                  {item.rendered_text}
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0 sm:justify-end sm:gap-2">
                                {translatedNote.label && (
                                  <span
                                    title={translatedNote.raw || undefined}
                                    className={`max-w-full truncate rounded-full px-2 py-0.5 text-[10px] sm:max-w-[260px] sm:px-2.5 sm:text-[11px] ${item.status === 'failed'
                                      ? 'bg-[#e41e3f]/10 font-mono text-[#e41e3f]'
                                      : 'bg-[#f5b914]/15 text-[#9a6b00]'
                                      }`}
                                  >
                                    {translatedNote.label}
                                  </span>
                                )}
                                <span
                                  className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[10px] font-semibold sm:px-2.5 sm:text-[11px] ${itemBadge.cls}`}
                                >
                                  <ItemIcon
                                    className={`h-3 w-3 shrink-0 ${item.status === 'running' ? 'animate-spin' : ''
                                      }`}
                                  />
                                  {t(itemBadge.key)}
                                </span>

                                {item.status === 'pending' &&
                                  (run.status === 'running' || run.status === 'paused') && (
                                    <>
                                      <ActionButton
                                        type="button"
                                        loading={controlBusyId === `now-${item.id}`}
                                        progressText={t('campaigns.retryingBtn')}
                                        onClick={async () => {
                                          setControlBusyId(`now-${item.id}`);
                                          try {
                                            await onRunItemNow?.(run, item, antiSpam, dryRun);
                                          } finally {
                                            setControlBusyId(null);
                                          }
                                        }}
                                        className="rounded-full bg-[#1877f2] px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-[#166fe5]"
                                      >
                                        <Zap className="mr-1 inline h-3 w-3" />
                                        {t('campaigns.runItemNowBtn')}
                                      </ActionButton>

                                      <ActionButton
                                        type="button"
                                        loading={controlBusyId === `skip-${item.id}`}
                                        onClick={async () => {
                                          setControlBusyId(`skip-${item.id}`);
                                          try {
                                            await onSkipItem?.(run.id, item.id);
                                          } finally {
                                            setControlBusyId(null);
                                          }
                                        }}
                                        className="rounded-full border border-[#dadde1] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#65676b] hover:border-[#f5b914] hover:bg-[#f5b914]/15 hover:text-[#7a5400]"
                                      >
                                        <SkipForward className="mr-1 inline h-3 w-3" />
                                        {t('campaigns.skipBtn')}
                                      </ActionButton>
                                    </>
                                  )}

                                {isActiveVideoRow && onEmergencyStopVideo && (
                                  <ActionButton
                                    type="button"
                                    onClick={onEmergencyStopVideo}
                                    className="rounded-full bg-[#e41e3f] px-2.5 py-0.5 text-[10px] font-semibold text-white hover:bg-[#c81835] sm:text-[11px]"
                                  >
                                    <OctagonX className="mr-1 inline h-3 w-3" />
                                    {t('campaigns.videoGuardStopBtn')}
                                  </ActionButton>
                                )}

                                {!isActiveVideoRow && item.status === 'running' && (
                                  <ActionButton
                                    type="button"
                                    loading={controlBusyId === `stop-${run.id}`}
                                    onClick={async () => {
                                      setControlBusyId(`stop-${run.id}`);
                                      try {
                                        await onStopRun?.(run.id);
                                      } finally {
                                        setControlBusyId(null);
                                      }
                                    }}
                                    className="rounded-full bg-[#e41e3f] px-2.5 py-0.5 text-[10px] font-semibold text-white hover:bg-[#c81835] sm:text-[11px]"
                                  >
                                    <OctagonX className="mr-1 inline h-3 w-3" />
                                    {t('campaigns.killSwitch')}
                                  </ActionButton>
                                )}

                                {(item.status === 'failed' || item.status === 'skipped') && (
                                  <ActionButton
                                    type="button"
                                    loading={retryingItemId === item.id}
                                    progressText={t('campaigns.retryingBtn')}
                                    onClick={async () => {
                                      setRetryingItemId(item.id);
                                      try {
                                        await onRetryItem(run, item, antiSpam, dryRun);
                                      } finally {
                                        setRetryingItemId(null);
                                      }
                                    }}
                                    className="rounded-full border border-[#1877f2] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#1877f2] hover:bg-[#e7f3ff]"
                                  >
                                    <RotateCcw className="mr-1 inline h-3 w-3" />
                                    {t('campaigns.retryBtn')}
                                  </ActionButton>
                                )}
                              </div>
                            </div>
                          </React.Fragment>
                        );
                      });
                    })()}
                  </div>
                </div>
              );
            };

            return (
              <div className="space-y-6">
                {/* Active & Waiting Queue Section (FIFO) */}
                {queuedRuns.length > 0 && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-[#1877f2]" />
                        <h4 className="text-xs font-bold tracking-wide text-[#050505] sm:text-sm">
                          {t('campaigns.queueActiveTitle')}
                        </h4>
                        <span className="rounded-full bg-[#e7f3ff] px-2 py-0.5 text-[10px] font-bold text-[#1877f2]">
                          {queuedRuns.length}
                        </span>
                      </div>
                      <ActionButton
                        type="button"
                        loading={controlBusyId === 'stop-all'}
                        onClick={async () => {
                          setControlBusyId('stop-all');
                          try {
                            for (const qRun of queuedRuns) {
                              await onStopRun(qRun.id);
                            }
                          } finally {
                            setControlBusyId(null);
                          }
                        }}
                        className="rounded-full border border-[#e41e3f]/40 bg-[#e41e3f]/10 px-3 py-1 text-[10.5px] font-bold text-[#e41e3f] hover:bg-[#e41e3f] hover:text-white"
                      >
                        <OctagonX className="mr-1 inline h-3 w-3" />
                        {language === 'th'
                          ? `หยุดทั้งหมด (${queuedRuns.length})`
                          : language === 'lo'
                            ? `ຢຸດທັງໝົດ (${queuedRuns.length})`
                            : `Stop All (${queuedRuns.length})`}
                      </ActionButton>
                    </div>
                    <div className="space-y-3">
                      {queuedRuns.map((run, idx) => renderRunCard(run, idx + 1))}
                    </div>
                  </div>
                )}

                {/* Visual spacer / divider between Active Queue and History */}
                {queuedRuns.length > 0 && historyRuns.length > 0 && (
                  <div className="border-t-2 border-dashed border-[#dadde1] pt-5" />
                )}

                {/* Completed / Stopped / Failed History Section */}
                {historyRuns.length > 0 && (
                  <div className="space-y-3">
                    <h4 className="text-xs font-bold text-[#65676b] sm:text-sm">
                      {t('campaigns.queueHistoryTitle')} ({historyRuns.length})
                    </h4>
                    <div className="space-y-3">
                      {historyRuns.map((run) => renderRunCard(run, null))}
                    </div>
                  </div>
                )}
              </div>
            );
          })()
        )}
      </div>

      {/* Request / Retry Log (job_item_retries) */}
      <div className="space-y-3 rounded-[24px] border border-[#dadde1] bg-white p-5">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-[#1877f2]" />
          <h3 className="text-base font-bold text-[#050505]">
            {t('campaigns.retryLogTitle')}
          </h3>
          <span className="rounded-full bg-[#f0f2f5] px-2.5 py-0.5 text-xs font-medium text-[#65676b]">
            {t('campaigns.retryLogCount', { count: retryLogs.length })}
          </span>
        </div>

        {retryLogs.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#dadde1] py-8 text-center text-xs text-[#65676b]">
            {t('campaigns.noRetryLogs')}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-[#dadde1]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f0f2f5] text-[#65676b]">
                <tr>
                  <th className="px-3.5 py-2.5 font-semibold">{t('campaigns.colReqId')}</th>
                  <th className="px-3.5 py-2.5 font-semibold">{t('campaigns.colTime')}</th>
                  <th className="px-3.5 py-2.5 font-semibold">{t('campaigns.colAttempt')}</th>
                  <th className="px-3.5 py-2.5 font-semibold">{t('campaigns.colTarget')}</th>
                  <th className="px-3.5 py-2.5 font-semibold">{t('campaigns.colStatus')}</th>
                  <th className="px-3.5 py-2.5 font-semibold">{t('campaigns.colResponse')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#dadde1]">
                {retryLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#f0f2f5]/40">
                    <td className="px-3.5 py-2.5 font-mono text-[11px] text-[#050505]">
                      {log.request_id}
                    </td>
                    <td className="whitespace-nowrap px-3.5 py-2.5 text-[#65676b]">
                      {new Date(log.created_at).toLocaleString('th-TH')}
                    </td>
                    <td className="px-3.5 py-2.5 font-semibold text-[#050505]">
                      #{log.attempt_no}
                    </td>
                    <td className="max-w-[200px] truncate px-3.5 py-2.5 text-[#050505]">
                      {log.payload?.group_label || log.payload?.group_url || log.job_item_id}
                    </td>
                    <td className="px-3.5 py-2.5">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${log.status === 'success'
                          ? 'bg-[#31a24c]/15 text-[#31a24c]'
                          : log.status === 'failed'
                            ? 'bg-[#e41e3f]/10 text-[#e41e3f]'
                            : 'bg-[#e7f3ff] text-[#1877f2]'
                          }`}
                      >
                        {log.status}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-[11px] text-[#65676b]">
                      {log.response_note || '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Confirm Clear All Runs Modal */}
      {confirmClearModal && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setConfirmClearModal(false);
          }}
          className="animate-backdrop-fade fixed inset-0 z-[85] flex items-center justify-center bg-[#1c1e21]/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md space-y-4 rounded-[24px] border border-[#dadde1] bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-bold text-[#050505]">
                  {t('campaigns.clearModalTitle')}
                </h3>
                <p className="mt-1 text-xs text-[#65676b]">
                  {t('campaigns.clearModalDesc')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmClearModal(false)}
                className="rounded-full p-1 text-[#65676b] hover:bg-[#f0f2f5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={clearingAll}
                onClick={() => setConfirmClearModal(false)}
                className="rounded-full border border-[#dadde1] px-4 py-2 text-xs font-semibold text-[#050505] hover:bg-[#f0f2f5]"
              >
                {t('groups.cancel')}
              </button>
              <ActionButton
                type="button"
                loading={clearingAll}
                progressText={t('campaigns.clearing')}
                onClick={async () => {
                  setClearingAll(true);
                  try {
                    await onClearAllRuns();
                    setSelectedRunIds([]);
                    setConfirmClearModal(false);
                    onNotify?.({
                      type: 'success',
                      title: t('campaigns.confirmClearAll'),
                    });
                  } catch (err) {
                    onNotify?.({
                      type: 'error',
                      title: t('campaigns.status.failed'),
                      rawError: err?.message,
                    });
                  } finally {
                    setClearingAll(false);
                  }
                }}
                className="rounded-full bg-[#e41e3f] px-5 py-2 text-xs font-semibold text-white hover:bg-[#c81835]"
              >
                {t('campaigns.confirmClearAll')}
              </ActionButton>
            </div>
          </div>
        </div>
      )}

      <PostRunModal
        isOpen={Boolean(postRunTarget)}
        onClose={() => setPostRunTarget(null)}
        run={postRunTarget ? jobRuns.find((r) => r.id === postRunTarget.id) || postRunTarget : null}
        retryLogs={retryLogs}
        needsReviewTabMap={needsReviewTabMap}
        onScopedRerun={onScopedRerun}
        onPromoteToLive={onPromoteToLive}
        onFocusTab={onFocusReviewTab}
      />
    </div>
  );
}
