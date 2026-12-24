import React, { useMemo, useState, useEffect } from 'react';
import {
  X,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  RotateCcw,
  Rocket,
  FlaskConical,
  ListChecks,
  ExternalLink,
} from 'lucide-react';
import ActionButton from './ActionButton';
import MediaKindBadge from './MediaKindBadge';
import { useI18n } from '../contexts/I18nContext';

function classifyRunItems(run, retryLogs = [], needsReviewTabMap = {}) {
  const ready = [];
  const needsReview = [];
  const failedOrSkipped = [];

  for (const item of run?.items || []) {
    const note = String(item.error_note || '');
    const mapped = needsReviewTabMap[item.id];
    const logMeta = retryLogs.find((l) => l.job_item_id === item.id)?.payload;
    const enriched = {
      ...item,
      mediaKind: mapped?.mediaKind || logMeta?.media_kind || null,
      templateTitle: logMeta?.template_title || '',
    };

    if (item.status === 'failed' && (note.startsWith('needs_review:') || mapped)) {
      needsReview.push(enriched);
    } else if (item.status === 'success' || note === 'ready_to_submit') {
      ready.push(enriched);
    } else if (item.status === 'failed' || item.status === 'skipped') {
      failedOrSkipped.push(enriched);
    } else {
      needsReview.push(enriched);
    }
  }

  return {
    all: (run?.items || []).map((item) => {
      const logMeta = retryLogs.find((l) => l.job_item_id === item.id)?.payload;
      return {
        ...item,
        mediaKind: needsReviewTabMap[item.id]?.mediaKind || logMeta?.media_kind || null,
        templateTitle: logMeta?.template_title || '',
      };
    }),
    ready,
    needsReview,
    failedOrSkipped,
    issues: [...needsReview, ...failedOrSkipped],
  };
}

export default function PostRunModal({
  isOpen,
  onClose,
  run,
  retryLogs = [],
  needsReviewTabMap = {},
  onScopedRerun,
  onPromoteToLive,
  onFocusTab,
}) {
  const { t } = useI18n();
  const [scope, setScope] = useState('issues'); // 'all' | 'issues' | 'suspect'
  const [selectedIds, setSelectedIds] = useState([]);
  const [selectedPromoteIds, setSelectedPromoteIds] = useState([]);
  const [busyAction, setBusyAction] = useState(null);

  const stats = useMemo(
    () => classifyRunItems(run, retryLogs, needsReviewTabMap),
    [run, retryLogs, needsReviewTabMap]
  );

  useEffect(() => {
    if (!isOpen || !run) return;
    setSelectedPromoteIds(stats.ready.map((i) => i.id));
    if (stats.issues.length > 0) {
      setScope('issues');
      setSelectedIds(stats.issues.map((i) => i.id));
    } else {
      setScope('all');
      setSelectedIds(stats.all.map((i) => i.id));
    }
  }, [isOpen, run?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!isOpen || !run) return null;

  const isDryRunRound = (run.items || []).some((it) =>
    String(it.error_note || '').toLowerCase().includes('dry-run')
  );

  const selectedPromoteItems = stats.ready.filter((i) => selectedPromoteIds.includes(i.id));
  const allPromoteSelected =
    stats.ready.length > 0 && selectedPromoteIds.length === stats.ready.length;

  const togglePromoteItem = (id) => {
    setSelectedPromoteIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleAllPromote = () => {
    if (allPromoteSelected) {
      setSelectedPromoteIds([]);
    } else {
      setSelectedPromoteIds(stats.ready.map((i) => i.id));
    }
  };

  const targetRerunItems =
    scope === 'all'
      ? stats.all
      : scope === 'issues'
        ? stats.issues
        : stats.all.filter((i) => selectedIds.includes(i.id));

  const toggleItem = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleRerun = async () => {
    if (targetRerunItems.length === 0 || busyAction) return;
    setBusyAction('rerun');
    try {
      await onScopedRerun?.(run, targetRerunItems, { scope });
      onClose();
    } finally {
      setBusyAction(null);
    }
  };

  const handlePromote = async () => {
    if (selectedPromoteItems.length === 0 || busyAction) return;
    setBusyAction('promote');
    try {
      await onPromoteToLive?.(run, selectedPromoteItems);
      onClose();
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget && !busyAction) onClose();
      }}
      className="animate-backdrop-fade fixed inset-0 z-[95] flex items-end justify-center bg-[#1c1e21]/65 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="animate-sheet-up flex max-h-[90dvh] w-full flex-col overflow-hidden rounded-t-[28px] border-t border-[#dadde1] bg-white shadow-[0_-12px_40px_rgba(0,0,0,0.25)] sm:max-h-[90vh] sm:max-w-2xl sm:rounded-[24px] sm:border sm:shadow-2xl sm:animate-none">
        {/* Mobile drag handle indicator */}
        <div className="flex shrink-0 justify-center pt-2 pb-0.5 sm:hidden">
          <div className="h-1 w-10 rounded-full bg-[#dadde1]" />
        </div>
        {/* Header */}
        <div className="flex items-start justify-between gap-2 border-b border-[#dadde1] px-3.5 py-2.5 sm:px-4 sm:py-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h2 className="text-xs font-bold text-[#050505] sm:text-sm">
                {t('campaigns.postRunModalTitle')}
              </h2>
              {isDryRunRound && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#f5b914]/20 px-2 py-0.5 text-[9px] font-bold text-[#7a5400]">
                  <FlaskConical className="h-2.5 w-2.5" />
                  {t('campaigns.postRunDryRunBadge')}
                </span>
              )}
            </div>
            <p className="mt-0.5 truncate text-[11px] text-[#65676b]">
              {run.campaign_title}
            </p>
          </div>
          <button
            type="button"
            disabled={Boolean(busyAction)}
            onClick={onClose}
            className="shrink-0 rounded-full p-1 text-[#65676b] hover:bg-[#f0f2f5] hover:text-[#050505]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-3 overflow-y-auto p-3 sm:space-y-3.5 sm:p-4">
          {/* Compact 4-column Summary Strip */}
          <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
            <div className="rounded-xl border border-[#dadde1] bg-[#f0f2f5]/60 px-1.5 py-2 text-center">
              <p className="truncate text-[9px] font-semibold text-[#65676b] sm:text-[10px]">
                {t('campaigns.postRunTotalLabel')}
              </p>
              <p className="mt-0.5 text-sm font-bold text-[#050505] sm:text-base">{stats.all.length}</p>
            </div>
            <div className="rounded-xl border border-[#31a24c]/35 bg-[#31a24c]/10 px-1.5 py-2 text-center">
              <p className="truncate text-[9px] font-semibold text-[#1b6e2d] sm:text-[10px]">
                {t('campaigns.postRunReadyLabel')}
              </p>
              <p className="mt-0.5 text-sm font-bold text-[#1b6e2d] sm:text-base">{stats.ready.length}</p>
            </div>
            <div className="rounded-xl border border-[#f59e0b]/45 bg-[#fffbeb] px-1.5 py-2 text-center">
              <p className="truncate text-[9px] font-semibold text-[#92400e] sm:text-[10px]">
                {t('campaigns.postRunNeedsReviewLabel')}
              </p>
              <p className="mt-0.5 text-sm font-bold text-[#b45309] sm:text-base">{stats.needsReview.length}</p>
            </div>
            <div className="rounded-xl border border-[#e41e3f]/30 bg-[#e41e3f]/5 px-1.5 py-2 text-center">
              <p className="truncate text-[9px] font-semibold text-[#c81835] sm:text-[10px]">
                {t('campaigns.postRunFailedLabel')}
              </p>
              <p className="mt-0.5 text-sm font-bold text-[#e41e3f] sm:text-base">
                {stats.failedOrSkipped.length}
              </p>
            </div>
          </div>

          {/* Section 1: Promote to Live */}
          <div className="space-y-2 rounded-2xl border border-[#31a24c]/40 bg-[#31a24c]/[0.04] p-2.5 sm:p-3">
            <div className="flex items-start gap-1.5">
              <Rocket className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1b6e2d]" />
              <div className="min-w-0">
                <h3 className="text-[11px] font-bold text-[#1b6e2d] sm:text-xs">
                  {t('campaigns.promoteTitle')}
                </h3>
                <p className="text-[10px] leading-snug text-[#1b6e2d]/85">
                  {t('campaigns.promoteDesc')}
                </p>
              </div>
            </div>

            {stats.ready.length === 0 ? (
              <p className="rounded-lg bg-white px-2.5 py-1.5 text-[10px] text-[#65676b]">
                {t('campaigns.promoteNoReady')}
              </p>
            ) : (
              <div className="space-y-1.5 rounded-xl border border-[#31a24c]/25 bg-white p-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex cursor-pointer items-center gap-1.5 text-[10px] font-bold text-[#1b6e2d]">
                    <input
                      type="checkbox"
                      checked={allPromoteSelected}
                      onChange={toggleAllPromote}
                      className="h-3.5 w-3.5 shrink-0 accent-[#31a24c]"
                    />
                    <span>
                      {t('campaigns.promoteReadyListLabel', {
                        count: `${selectedPromoteItems.length}/${stats.ready.length}`,
                      })}
                    </span>
                  </label>
                </div>
                <div className="max-h-32 space-y-1 overflow-y-auto pr-1">
                  {stats.ready.map((item) => {
                    const checked = selectedPromoteIds.includes(item.id);
                    return (
                      <div
                        key={item.id}
                        className={`flex items-center justify-between gap-2 rounded-lg px-1.5 py-1 text-[10px] transition sm:text-[11px] ${
                          checked ? 'bg-[#31a24c]/[0.07]' : 'bg-[#f8fafc] opacity-75'
                        }`}
                      >
                        <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-[#050505]">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => togglePromoteItem(item.id)}
                            className="h-3.5 w-3.5 shrink-0 accent-[#31a24c]"
                          />
                          {item.templateTitle && (
                            <span className="shrink-0 rounded-full bg-[#e7f3ff] px-1.5 py-0.5 text-[9px] font-semibold text-[#1877f2]">
                              {item.templateTitle}
                            </span>
                          )}
                          {item.mediaKind && <MediaKindBadge kind={item.mediaKind} compact />}
                          <span className="truncate font-medium">
                            {item.group_label || item.group_url}
                          </span>
                        </label>
                        {onFocusTab && (
                          <button
                            type="button"
                            onClick={() =>
                              onFocusTab({
                                runId: run.id,
                                tabId: needsReviewTabMap[item.id]?.tabId || null,
                                itemId: item.id,
                                groupUrl: item.group_url,
                                renderedText: item.rendered_text || '',
                                allowReopen: false,
                              })
                            }
                            className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#1877f2]/40 bg-white px-2 py-0.5 text-[9.5px] font-semibold text-[#1877f2] hover:bg-[#e7f3ff]"
                          >
                            <ExternalLink className="h-2.5 w-2.5" />
                            <span>{t('campaigns.goToTabBtn')}</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {stats.needsReview.length > 0 && (
              <div className="space-y-1 rounded-xl border border-[#f59e0b]/35 bg-[#fffbeb] p-2">
                <div className="text-[9px] font-bold text-[#92400e] sm:text-[10px]">
                  {t('campaigns.promoteReviewListLabel', { count: stats.needsReview.length })}
                </div>
                <div className="max-h-20 space-y-1 overflow-y-auto pr-1">
                  {stats.needsReview.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-1.5 text-[10px] text-[#92400e]"
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        <AlertTriangle className="h-3 w-3 shrink-0 text-[#d97706]" />
                        <span className="truncate font-medium">
                          {item.group_label || item.group_url}
                        </span>
                      </div>
                      {onFocusTab && (
                        <button
                          type="button"
                          onClick={() =>
                            onFocusTab({
                              runId: run.id,
                              tabId: needsReviewTabMap[item.id]?.tabId || null,
                              itemId: item.id,
                              groupUrl: item.group_url,
                              renderedText: item.rendered_text || '',
                              allowReopen: false,
                            })
                          }
                          className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-white px-2 py-0.5 text-[9px] font-semibold text-[#b45309] ring-1 ring-[#f59e0b]/40 hover:bg-[#fef3c7]"
                        >
                          <ExternalLink className="h-2.5 w-2.5" />
                          <span>{t('campaigns.goToTabBtn')}</span>
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <ActionButton
              type="button"
              loading={busyAction === 'promote'}
              disabled={selectedPromoteItems.length === 0 || Boolean(busyAction)}
              onClick={handlePromote}
              className="flex w-full items-center justify-center rounded-xl bg-[#31a24c] px-3 py-2 text-[11px] font-bold text-white shadow-xs hover:bg-[#2a8f42] disabled:opacity-45 sm:text-xs"
            >
              <Rocket className="mr-1.5 inline h-3.5 w-3.5" />
              {t('campaigns.promoteConfirmBtn', { count: selectedPromoteItems.length })}
            </ActionButton>
          </div>

          {/* Section 2: Scoped Re-run */}
          <div className="space-y-2 rounded-2xl border border-[#dadde1] bg-[#f8fafc] p-2.5 sm:p-3">
            <div className="flex items-center gap-1.5">
              <ListChecks className="h-3.5 w-3.5 text-[#1877f2]" />
              <h3 className="text-[11px] font-bold text-[#050505] sm:text-xs">
                {t('campaigns.scopedRerunTitle')}
              </h3>
            </div>

            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
              {[
                {
                  id: 'all',
                  title: t('campaigns.scopeAllTitle', { count: stats.all.length }),
                  desc: t('campaigns.scopeAllDesc'),
                },
                {
                  id: 'issues',
                  title: t('campaigns.scopeIssuesTitle', { count: stats.issues.length }),
                  desc: t('campaigns.scopeIssuesDesc'),
                },
                {
                  id: 'suspect',
                  title: t('campaigns.scopeSuspectTitle', { count: selectedIds.length }),
                  desc: t('campaigns.scopeSuspectDesc'),
                },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setScope(opt.id);
                    if (opt.id === 'issues') {
                      setSelectedIds(stats.issues.map((i) => i.id));
                    } else if (opt.id === 'all') {
                      setSelectedIds(stats.all.map((i) => i.id));
                    }
                  }}
                  className={`rounded-xl border p-2 text-left transition ${
                    scope === opt.id
                      ? 'border-[#1877f2] bg-[#e7f3ff] ring-1 ring-[#1877f2]/30'
                      : 'border-[#dadde1] bg-white hover:border-[#1877f2]/40'
                  }`}
                >
                  <p className="text-[11px] font-bold text-[#050505]">{opt.title}</p>
                  <p className="mt-0.5 text-[9.5px] leading-snug text-[#65676b]">{opt.desc}</p>
                </button>
              ))}
            </div>

            {scope === 'suspect' ? (
              <div className="max-h-44 space-y-1.5 overflow-y-auto rounded-xl border border-[#dadde1] bg-white p-2.5">
                {stats.all.map((item) => {
                  const checked = selectedIds.includes(item.id);
                  const isReady = item.status === 'success';
                  return (
                    <label
                      key={item.id}
                      className="flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-[11px] hover:bg-[#f0f2f5]"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleItem(item.id)}
                          className="h-3.5 w-3.5 shrink-0 accent-[#1877f2]"
                        />
                        {item.templateTitle && (
                          <span className="shrink-0 rounded-full bg-[#e7f3ff] px-1.5 py-0.5 text-[9px] font-semibold text-[#1877f2]">
                            {item.templateTitle}
                          </span>
                        )}
                        {item.mediaKind && <MediaKindBadge kind={item.mediaKind} compact />}
                        <span className="truncate font-medium text-[#050505]">
                          {item.group_label || item.group_url}
                        </span>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          isReady
                            ? 'bg-[#31a24c]/15 text-[#1b6e2d]'
                            : item.status === 'failed'
                              ? 'bg-[#e41e3f]/10 text-[#e41e3f]'
                              : 'bg-[#f0f2f5] text-[#65676b]'
                        }`}
                      >
                        {item.status === 'failed' ? (
                          <XCircle className="mr-0.5 inline h-2.5 w-2.5" />
                        ) : null}
                        {item.status}
                      </span>
                    </label>
                  );
                })}
              </div>
            ) : targetRerunItems.length > 0 ? (
              <div className="space-y-1.5 rounded-xl border border-[#1877f2]/25 bg-white p-2.5">
                <div className="flex items-center justify-between text-[10px] font-bold text-[#1877f2]">
                  <span>
                    {scope === 'issues'
                      ? t('campaigns.scopeIssuesTitle', { count: targetRerunItems.length })
                      : t('campaigns.scopeAllTitle', { count: targetRerunItems.length })}
                  </span>
                  <span className="font-normal text-[#65676b]">
                    {t('campaigns.postRunReadyLabel')}: {stats.ready.length} (keep tabs open)
                  </span>
                </div>
                <div className="max-h-40 space-y-1 overflow-y-auto pr-1">
                  {targetRerunItems.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded-lg bg-[#f8fafc] px-2 py-1 text-[11px]"
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        {item.templateTitle && (
                          <span className="shrink-0 rounded-full bg-[#e7f3ff] px-1.5 py-0.5 text-[9px] font-semibold text-[#1877f2]">
                            {item.templateTitle}
                          </span>
                        )}
                        {item.mediaKind && <MediaKindBadge kind={item.mediaKind} compact />}
                        <span className="truncate font-medium text-[#050505]">
                          {item.group_label || item.group_url}
                        </span>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          item.status === 'failed'
                            ? 'bg-[#e41e3f]/10 text-[#e41e3f]'
                            : item.status === 'success'
                              ? 'bg-[#31a24c]/15 text-[#1b6e2d]'
                              : 'bg-[#f0f2f5] text-[#65676b]'
                        }`}
                      >
                        {item.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <ActionButton
              type="button"
              loading={busyAction === 'rerun'}
              disabled={targetRerunItems.length === 0 || Boolean(busyAction)}
              onClick={handleRerun}
              className="flex w-full items-center justify-center rounded-xl bg-[#1877f2] px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-[#166fe5] disabled:opacity-45"
            >
              <RotateCcw className="mr-1.5 inline h-3.5 w-3.5" />
              {t('campaigns.startScopedRerunBtn', { count: targetRerunItems.length })}
            </ActionButton>
          </div>
        </div>
      </div>
    </div>
  );
}
