import React, { useMemo, useState } from 'react';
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
} from 'lucide-react';
import AntiSpamGuard from '../AntiSpamGuard';
import ActionButton from '../ActionButton';
import { DEFAULT_ANTI_SPAM } from '../../data/mockData';
import { evaluateAntiSpamRisk, resolveTemplateText } from '../../utils/templateEngine';
import { useLocalDraft } from '../../hooks/useLocalDraft';
import { useI18n } from '../../contexts/I18nContext';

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
  onPauseRun,
  onResumeRun,
  onStopRun,
  onDeleteRuns,
  onClearAllRuns,
  onCloseRunTabs,
  onNotify,
}) {
  const { t, translateSystemNote } = useI18n();
  const [dispatching, setDispatching] = useState(false);
  const [retryingItemId, setRetryingItemId] = useState(null);
  const [controlBusyId, setControlBusyId] = useState(null);
  const [selectedRunIds, setSelectedRunIds] = useState([]);
  const [deletingSelected, setDeletingSelected] = useState(false);
  const [confirmClearModal, setConfirmClearModal] = useState(false);
  const [clearingAll, setClearingAll] = useState(false);

  const [draft, setDraft] = useLocalDraft('ap_fbo_campaign_draft', {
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
    antiSpam: { ...DEFAULT_ANTI_SPAM },
    dryRun: true,
  });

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

      const items = targetGroups.map((grp) => ({
        group_url: grp.url,
        group_label: grp.label || grp.url,
        rendered_text: resolveTemplateText(activeTemplate, grp.label || 'กลุ่มเป้าหมาย'),
        media: activeTemplate.media || [],
      }));

      await onStartCampaign({
        campaignTitle: `${activeTemplate.title || 'One-Off Post'} → ${categoryName}`,
        templateId: activeTemplate.id || 'oneoff',
        items,
        antiSpam,
        dryRun,
      });
    } finally {
      setDispatching(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Composer + Anti-Spam Gate */}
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
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  mode === 'template' ? 'bg-[#1877f2] text-white' : 'text-[#65676b]'
                }`}
              >
                {t('campaigns.useTemplate')}
              </button>
              <button
                type="button"
                onClick={() => setField('mode', 'oneoff')}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  mode === 'oneoff' ? 'bg-[#1877f2] text-white' : 'text-[#65676b]'
                }`}
              >
                {t('campaigns.oneOff')}
              </button>
            </div>
          </div>

          {mode === 'template' ? (
            <div>
              <label className="text-xs font-semibold text-[#050505]">{t('campaigns.selectTemplate')}</label>
              <select
                value={effectiveTemplateId}
                onChange={(e) => setField('selectedTemplateId', e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#dadde1] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#1877f2]"
              >
                {templates.length === 0 && <option value="">{t('campaigns.noTemplates')}</option>}
                {templates.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    [{tpl.category}] {tpl.title} ({t('campaigns.mediaFiles', { count: tpl.media?.length || 0 })})
                  </option>
                ))}
              </select>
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
          <div className="space-y-4">
            {jobRuns.map((run) => {
              const badge = STATUS_BADGE[run.status] || STATUS_BADGE.pending;
              const BadgeIcon = badge.icon;
              const successCount = run.items.filter((i) => i.status === 'success').length;

              return (
                <div
                  key={run.id}
                  className="overflow-hidden rounded-2xl border border-[#dadde1] bg-[#f0f2f5]/40"
                >
                  {/* Run Header */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#dadde1] bg-white px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2.5">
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
                        className="h-4 w-4 accent-[#1877f2]"
                      />
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${badge.cls}`}
                      >
                        <BadgeIcon
                          className={`h-3.5 w-3.5 ${
                            run.status === 'running' ? 'animate-spin' : ''
                          }`}
                        />
                        {t(badge.key)}
                      </span>
                      <span className="text-sm font-semibold text-[#050505]">
                        {run.campaign_title}
                      </span>
                      <span className="text-xs text-[#65676b]">
                        {t('campaigns.successRatio', { ok: successCount, total: run.items.length })}
                      </span>
                    </div>

                    {/* Manual Controls */}
                    <div className="flex items-center gap-2">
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
                          className="rounded-full border border-[#f5b914] bg-[#f5b914]/15 px-3 py-1 text-xs font-semibold text-[#9a6b00] hover:bg-[#f5b914]/25"
                        >
                          <Pause className="mr-1 inline h-3.5 w-3.5" />
                          {t('campaigns.pause')}
                        </ActionButton>
                      )}
                      {run.status === 'paused' && (
                        <ActionButton
                          type="button"
                          loading={controlBusyId === `resume-${run.id}`}
                          onClick={async () => {
                            setControlBusyId(`resume-${run.id}`);
                            try {
                              await onResumeRun(run.id);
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
                      {(run.status === 'running' || run.status === 'paused') && (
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
                          className="rounded-full bg-[#e41e3f] px-3 py-1 text-xs font-semibold text-white hover:bg-[#c81835]"
                        >
                          <OctagonX className="mr-1 inline h-3.5 w-3.5" />
                          {t('campaigns.killSwitch')}
                        </ActionButton>
                      )}
                      {extensionConnected && (
                        <button
                          type="button"
                          onClick={() => onCloseRunTabs?.(run.id)}
                          className="inline-flex items-center gap-1 rounded-full border border-[#dadde1] bg-white px-3 py-1 text-xs font-medium text-[#65676b] hover:bg-[#f0f2f5] hover:text-[#050505]"
                        >
                          <PanelTopClose className="h-3.5 w-3.5" />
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
                        className="rounded-full border border-[#e41e3f]/30 bg-white px-3 py-1 text-xs font-semibold text-[#e41e3f] hover:bg-[#e41e3f]/10"
                      >
                        <Trash2 className="mr-1 inline h-3.5 w-3.5" />
                        {t('campaigns.deleteRunBtn')}
                      </ActionButton>
                    </div>
                  </div>

                  {/* Per-group job_items */}
                  <div className="divide-y divide-[#dadde1]">
                    {run.items.map((item) => {
                      const itemBadge = STATUS_BADGE[item.status] || STATUS_BADGE.pending;
                      const ItemIcon = itemBadge.icon;
                      const translatedNote = translateSystemNote(item.error_note);
                      return (
                        <div
                          key={item.id}
                          className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold text-[#050505] truncate">
                              {item.group_label || item.group_url}
                            </p>
                            <p className="truncate text-[11px] text-[#65676b]">
                              {item.rendered_text}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            {translatedNote.label && (
                              <span
                                title={translatedNote.raw || undefined}
                                className={`rounded-full px-2.5 py-0.5 text-[11px] ${
                                  item.status === 'failed'
                                    ? 'bg-[#e41e3f]/10 font-mono text-[#e41e3f]'
                                    : 'bg-[#f5b914]/15 text-[#9a6b00]'
                                }`}
                              >
                                {translatedNote.label}
                              </span>
                            )}
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold ${itemBadge.cls}`}
                            >
                              <ItemIcon
                                className={`h-3 w-3 ${
                                  item.status === 'running' ? 'animate-spin' : ''
                                }`}
                              />
                              {t(itemBadge.key)}
                            </span>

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
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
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
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          log.status === 'success'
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1c1e21]/60 p-4 backdrop-blur-xs">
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
    </div>
  );
}
