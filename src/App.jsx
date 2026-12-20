import React, { useState, useCallback, useMemo, useEffect } from 'react';
import { AlertOctagon, CheckCircle2, X } from 'lucide-react';
import HeaderBar from './components/HeaderBar';
import HeroBanner from './components/HeroBanner';
import ExtensionModal from './components/ExtensionModal';
import PostPreviewModal from './components/PostPreviewModal';
import ToastContainer from './components/ToastContainer';
import UploadDrawer from './components/UploadDrawer';
import { UploadManagerProvider } from './contexts/UploadManagerContext';
import { useI18n } from './contexts/I18nContext';
import TemplatesTab from './components/tabs/TemplatesTab';
import GroupsTab from './components/tabs/GroupsTab';
import CampaignsTab from './components/tabs/CampaignsTab';
import RelayTab from './components/tabs/RelayTab';
import { useAppData } from './hooks/useAppData';
import { useExtensionBridge } from './hooks/useExtensionBridge';
import { resolveTemplateText } from './utils/templateEngine';

const VALID_TABS = new Set(['templates', 'groups', 'campaigns', 'relay']);

function getInitialTabFromUrl() {
  try {
    const params = new URLSearchParams(window.location.search);
    const tab = params.get('tab');
    if (tab && VALID_TABS.has(tab)) return tab;
  } catch {
    // ignore URL errors
  }
  return 'templates';
}

export default function App() {
  const { locale } = useI18n();
  const [activeTab, setActiveTabState] = useState(getInitialTabFromUrl);
  const [extensionModalOpen, setExtensionModalOpen] = useState(false);
  const [testingDb, setTestingDb] = useState(false);
  const [dbTestResult, setDbTestResult] = useState(null);
  const [toasts, setToasts] = useState([]);
  const [previewState, setPreviewState] = useState({
    isOpen: false,
    template: null,
    groupName: 'ตลาดไอโฟนมือสอง ประเทศไทย',
  });

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((toast) => {
    const id = crypto.randomUUID();
    setToasts((prev) => [...prev.slice(-4), { id, ...toast }]);
    const ttl = toast.type === 'error' ? 12000 : 5000;
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, ttl);
  }, []);

  const setActiveTab = useCallback((nextTab) => {
    const valid = VALID_TABS.has(nextTab) ? nextTab : 'templates';
    setActiveTabState(valid);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', valid);
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore history errors
    }
  }, []);

  useEffect(() => {
    // Ensure initial ?tab= is reflected in URL and listen to popstate
    try {
      const url = new URL(window.location.href);
      if (url.searchParams.get('tab') !== activeTab) {
        url.searchParams.set('tab', activeTab);
        window.history.replaceState({}, '', url.toString());
      }
    } catch {
      // ignore
    }
    const onPopState = () => setActiveTabState(getInitialTabFromUrl());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [activeTab]);

  const {
    templates,
    categories,
    groups,
    relayRules,
    jobRuns,
    retryLogs,
    syncStatus,
    dbError,
    testDbConnection,
    saveTemplate,
    deleteTemplate,
    addCategory,
    deleteCategory,
    addGroupsBulk,
    updateGroup,
    deleteGroup,
    saveRelayRule,
    deleteRelayRule,
    createJobRun,
    updateJobRunStatus,
    updateJobItemStatus,
    logRetryAttempt,
    updateRetryAttempt,
    deleteJobRuns,
    clearAllJobRuns,
  } = useAppData();

  const handleTestDb = useCallback(async () => {
    setTestingDb(true);
    const res = await testDbConnection();
    setDbTestResult(res);
    setTestingDb(false);
    if (res.ok) {
      notify({
        type: 'success',
        title: 'เชื่อมต่อ Supabase สำเร็จ',
        message: 'ตรวจสอบครบทั้ง 7 ตารางแล้ว',
      });
    } else {
      notify({
        type: 'error',
        title: 'Test DB Connection ล้มเหลว',
        rawError: res.rawError,
      });
    }
  }, [testDbConnection, notify]);

  const handleExtensionJobEvent = useCallback(
    async (payload) => {
      if (!payload) return;
      const { runId, itemId, requestId, runStatus, itemStatus, errorNote } = payload;
      if (runId && runStatus) {
        await updateJobRunStatus(runId, runStatus);
      }
      if (runId && itemId && itemStatus) {
        await updateJobItemStatus(runId, itemId, itemStatus, errorNote || '');
      }
      if (requestId && itemStatus && itemStatus !== 'running') {
        await updateRetryAttempt(requestId, {
          status: itemStatus,
          responseNote: errorNote || itemStatus,
        });
      }
    },
    [updateJobRunStatus, updateJobItemStatus, updateRetryAttempt]
  );

  const {
    connected: extensionConnected,
    extensionVersion,
    detectedExtensionId,
    customExtensionId,
    setCustomExtensionId,
    pingExtension,
    dispatchQueueToExtension,
    sendControlCommand,
  } = useExtensionBridge(handleExtensionJobEvent);

  const handleStartCampaign = useCallback(
    async ({ relayRuleId = null, templateId = null, campaignTitle, items, antiSpam, dryRun = true }) => {
      try {
        const runRecord = await createJobRun({
          relayRuleId,
          campaignTitle,
          items,
          initialStatus: extensionConnected ? 'running' : 'failed',
        });

        const scopeKey = relayRuleId
          ? `rule:${relayRuleId}`
          : templateId
            ? `tpl:${templateId}`
            : `run:${runRecord.id}`;

        const itemsWithReq = [];

        // Log every request_id to job_item_retries BEFORE dispatching to Extension bridge
        for (let idx = 0; idx < runRecord.items.length; idx++) {
          const item = runRecord.items[idx];
          const sourceMedia = items[idx]?.media || [];
          const requestId = crypto.randomUUID();
          const attemptNo =
            retryLogs.filter((l) => l.job_item_id === item.id).length + 1;

          const payload = {
            runId: runRecord.id,
            job_item_id: item.id,
            group_url: item.group_url,
            group_label: item.group_label,
            rendered_text: item.rendered_text,
            media_count: sourceMedia.length,
          };

          await logRetryAttempt({
            jobItemId: item.id,
            requestId,
            attemptNo,
            payload,
            status: 'dispatched',
            responseNote: extensionConnected ? 'sent_to_extension_bridge' : 'checking_bridge',
          });

          if (!extensionConnected) {
            await updateJobItemStatus(
              runRecord.id,
              item.id,
              'failed',
              'extension_not_connected'
            );
            await updateRetryAttempt(requestId, {
              status: 'failed',
              responseNote: 'extension_not_connected',
            });
          } else {
            itemsWithReq.push({ ...item, media: sourceMedia, requestId });
          }
        }

        if (extensionConnected && itemsWithReq.length > 0) {
          dispatchQueueToExtension({
            runId: runRecord.id,
            scopeKey,
            relayRuleId,
            templateId,
            locale,
            items: itemsWithReq,
            antiSpam,
            dryRun,
          });
          notify({
            type: 'success',
            title: 'ส่งคิวเข้า Extension สำเร็จ',
            message: `${itemsWithReq.length} กลุ่มกำลังทำงาน`,
          });
        } else {
          notify({
            type: 'error',
            title: 'ส่งคิวล้มเหลว (extension_not_connected)',
            message: 'บันทึกสถานะ failed และ Request Log ลง Supabase แล้ว',
          });
        }

        setActiveTab('campaigns');
      } catch (err) {
        notify({
          type: 'error',
          title: 'สร้างแคมเปญล้มเหลว',
          rawError: err?.message || JSON.stringify(err),
        });
      }
    },
    [
      createJobRun,
      extensionConnected,
      retryLogs,
      logRetryAttempt,
      updateJobItemStatus,
      updateRetryAttempt,
      dispatchQueueToExtension,
      setActiveTab,
      notify,
    ]
  );

  const handleRetryItem = useCallback(
    async (run, item, antiSpam, dryRun = true) => {
      try {
        const requestId = crypto.randomUUID();
        const attemptNo =
          retryLogs.filter((l) => l.job_item_id === item.id).length + 1;

        const payload = {
          runId: run.id,
          job_item_id: item.id,
          group_url: item.group_url,
          group_label: item.group_label,
          rendered_text: item.rendered_text,
        };

        await logRetryAttempt({
          jobItemId: item.id,
          requestId,
          attemptNo,
          payload,
          status: 'dispatched',
          responseNote: extensionConnected ? 'retry_sent_to_extension' : 'checking_bridge',
        });

        if (!extensionConnected) {
          await updateJobItemStatus(run.id, item.id, 'failed', 'extension_not_connected');
          await updateRetryAttempt(requestId, {
            status: 'failed',
            responseNote: 'extension_not_connected',
          });
          notify({
            type: 'error',
            title: `Retry #${attemptNo} ล้มเหลว`,
            message: 'extension_not_connected (บันทึก Log แล้ว)',
          });
          return;
        }

        await updateJobRunStatus(run.id, 'running');
        await updateJobItemStatus(run.id, item.id, 'pending', '');
        dispatchQueueToExtension({
          runId: run.id,
          scopeKey: run.relay_rule_id ? `rule:${run.relay_rule_id}` : `run:${run.id}`,
          isRetry: true,
          requestId,
          locale,
          items: [{ ...item, requestId }],
          antiSpam,
          dryRun,
        });
        notify({
          type: 'success',
          title: `ส่ง Retry #${attemptNo} เข้า Extension แล้ว`,
          message: `Request ID: ${requestId.slice(0, 8)}...`,
        });
      } catch (err) {
        notify({
          type: 'error',
          title: 'Retry ล้มเหลว',
          rawError: err?.message || JSON.stringify(err),
        });
      }
    },
    [
      retryLogs,
      logRetryAttempt,
      extensionConnected,
      updateJobItemStatus,
      updateRetryAttempt,
      updateJobRunStatus,
      dispatchQueueToExtension,
      notify,
    ]
  );

  const handlePauseRun = useCallback(
    (runId) => {
      updateJobRunStatus(runId, 'paused');
      if (extensionConnected) sendControlCommand('pause', runId);
    },
    [updateJobRunStatus, extensionConnected, sendControlCommand]
  );

  const handleResumeRun = useCallback(
    (runId) => {
      updateJobRunStatus(runId, 'running');
      if (extensionConnected) sendControlCommand('resume', runId);
    },
    [updateJobRunStatus, extensionConnected, sendControlCommand]
  );

  const handleStopRun = useCallback(
    (runId) => {
      updateJobRunStatus(runId, 'stopped');
      if (extensionConnected) sendControlCommand('stop', runId);
    },
    [updateJobRunStatus, extensionConnected, sendControlCommand]
  );

  const handleCloseRunTabs = useCallback(
    (runId) => {
      if (extensionConnected) {
        sendControlCommand('close_tabs', runId);
        notify({
          type: 'success',
          title: 'ส่งคำสั่งปิดแท็บกลุ่มของรอบนี้แล้ว',
        });
      }
    },
    [extensionConnected, sendControlCommand, notify]
  );

  const handleRunRuleNow = useCallback(
    (rule) => {
      const tpl = templates.find((t) => t.id === rule.template_id);
      const cat = categories.find((c) => c.id === rule.group_category_id);
      const targetGroups = groups.filter(
        (g) => g.category_id === rule.group_category_id && g.enabled
      );
      if (!tpl || targetGroups.length === 0) return;

      handleStartCampaign({
        relayRuleId: rule.id,
        templateId: tpl.id,
        campaignTitle: `${tpl.title} → ${cat?.name || 'กลุ่มเป้าหมาย'}`,
        items: targetGroups.map((grp) => ({
          group_url: grp.url,
          group_label: grp.label || grp.url,
          rendered_text: resolveTemplateText(tpl, grp.label || 'กลุ่มเป้าหมาย'),
          media: tpl.media || [],
        })),
        antiSpam: rule.anti_spam,
        dryRun: rule.anti_spam?.dryRun !== undefined ? Boolean(rule.anti_spam.dryRun) : true,
      });
    },
    [templates, categories, groups, handleStartCampaign]
  );

  const openPreview = (template, groupName) => {
    const firstEnabledGroup = groups.find((g) => g.enabled)?.label;
    setPreviewState({
      isOpen: true,
      template,
      groupName: groupName || firstEnabledGroup || 'ตลาดไอโฟนมือสอง ประเทศไทย',
    });
  };

  const enabledGroupsCount = useMemo(
    () => groups.filter((g) => g.enabled).length,
    [groups]
  );

  const activeRunsCount = useMemo(
    () => jobRuns.filter((r) => r.status === 'running' || r.status === 'paused').length,
    [jobRuns]
  );

  const todayPostedCount = useMemo(() => {
    const todayStr = new Date().toDateString();
    return jobRuns.reduce((sum, run) => {
      if (new Date(run.created_at).toDateString() !== todayStr) return sum;
      return sum + run.items.filter((i) => i.status === 'success').length;
    }, 0);
  }, [jobRuns]);

  return (
    <UploadManagerProvider onSaveTemplateRecord={saveTemplate} onNotify={notify}>
      <div className="min-h-screen bg-[#f0f2f5] pb-12">
      <HeaderBar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        extensionConnected={extensionConnected}
        extensionVersion={extensionVersion}
        onOpenExtensionModal={() => setExtensionModalOpen(true)}
        syncStatus={syncStatus}
        onTestDbConnection={handleTestDb}
        testingDb={testingDb}
      />

      {/* Raw DB Error / Test DB Connection Diagnostic Banner */}
      {(dbError || dbTestResult) && (
        <div className="mx-auto mt-3 max-w-[1320px] px-3 sm:px-5">
          <div
            className={`rounded-2xl border p-4 text-xs shadow-xs ${
              dbError || dbTestResult?.ok === false
                ? 'border-[#e41e3f]/40 bg-[#e41e3f]/5 text-[#e41e3f]'
                : 'border-[#31a24c]/40 bg-[#31a24c]/10 text-[#1b6e2d]'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                {dbError || dbTestResult?.ok === false ? (
                  <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <div className="space-y-1.5">
                  <p className="font-bold">
                    {dbError || dbTestResult?.ok === false
                      ? 'Supabase Connection / Query Error (Raw Output)'
                      : 'Supabase DB Connection OK — ตารางทั้งหมดพร้อมใช้งาน'}
                  </p>
                  {dbTestResult?.ok && dbTestResult.results && (
                    <div className="flex flex-wrap gap-2">
                      {dbTestResult.results.map((r) => (
                        <span
                          key={r.table}
                          className="rounded-full bg-white px-2.5 py-0.5 font-mono text-[11px] text-[#050505] shadow-2xs"
                        >
                          {r.table}: {r.count} rows
                        </span>
                      ))}
                    </div>
                  )}
                  {(dbError || dbTestResult?.rawError) && (
                    <pre className="max-h-48 overflow-auto rounded-xl bg-white p-3 font-mono text-[11px] text-[#e41e3f] border border-[#e41e3f]/20">
                      {dbTestResult?.rawError || dbError}
                    </pre>
                  )}
                </div>
              </div>
              {dbTestResult && (
                <button
                  type="button"
                  onClick={() => setDbTestResult(null)}
                  className="rounded-full p-1 hover:bg-black/5"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <HeroBanner
        templatesCount={templates.length}
        enabledGroupsCount={enabledGroupsCount}
        totalGroupsCount={groups.length}
        activeRunsCount={activeRunsCount}
        todayPostedCount={todayPostedCount}
        extensionConnected={extensionConnected}
        onQuickLaunch={() => setActiveTab('campaigns')}
      />

      {/* Main Workspace Panel */}
      <main className="mx-auto mt-4 max-w-[1320px] px-3 sm:px-5">
        <div className="rounded-[28px] border border-[#dadde1] bg-white p-4 shadow-xs sm:p-6">
          {activeTab === 'templates' && (
            <TemplatesTab
              templates={templates}
              onSaveTemplate={saveTemplate}
              onDeleteTemplate={deleteTemplate}
              onOpenPreview={openPreview}
              onNotify={notify}
            />
          )}

          {activeTab === 'groups' && (
            <GroupsTab
              categories={categories}
              groups={groups}
              onAddCategory={addCategory}
              onDeleteCategory={deleteCategory}
              onAddGroupsBulk={addGroupsBulk}
              onUpdateGroup={updateGroup}
              onDeleteGroup={deleteGroup}
              onNotify={notify}
            />
          )}

          {activeTab === 'campaigns' && (
            <CampaignsTab
              templates={templates}
              categories={categories}
              groups={groups}
              jobRuns={jobRuns}
              retryLogs={retryLogs}
              extensionConnected={extensionConnected}
              onOpenPreview={openPreview}
              onStartCampaign={handleStartCampaign}
              onRetryItem={handleRetryItem}
              onPauseRun={handlePauseRun}
              onResumeRun={handleResumeRun}
              onStopRun={handleStopRun}
              onDeleteRuns={deleteJobRuns}
              onClearAllRuns={clearAllJobRuns}
              onCloseRunTabs={handleCloseRunTabs}
              onNotify={notify}
            />
          )}

          {activeTab === 'relay' && (
            <RelayTab
              templates={templates}
              categories={categories}
              relayRules={relayRules}
              onSaveRelayRule={saveRelayRule}
              onDeleteRelayRule={deleteRelayRule}
              onRunRuleNow={handleRunRuleNow}
              onNotify={notify}
            />
          )}
        </div>
      </main>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />

      <ExtensionModal
        isOpen={extensionModalOpen}
        onClose={() => setExtensionModalOpen(false)}
        connected={extensionConnected}
        extensionVersion={extensionVersion}
        detectedExtensionId={detectedExtensionId}
        customExtensionId={customExtensionId}
        onChangeCustomExtensionId={setCustomExtensionId}
        onPing={pingExtension}
      />

      <PostPreviewModal
        isOpen={previewState.isOpen}
        onClose={() => setPreviewState((s) => ({ ...s, isOpen: false }))}
        template={previewState.template}
        sampleGroupName={previewState.groupName}
      />

      <UploadDrawer />
    </div>
    </UploadManagerProvider>
  );
}
