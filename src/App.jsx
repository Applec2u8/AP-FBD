import React, { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import { AlertOctagon, CheckCircle2, X, Film } from 'lucide-react';
import HeaderBar from './components/HeaderBar';
import IdentityCascadeBanner from './components/IdentityCascadeBanner';
import HeroBanner from './components/HeroBanner';
import ExtensionModal from './components/ExtensionModal';
import PostPreviewModal from './components/PostPreviewModal';
import ToastContainer from './components/ToastContainer';
import UploadDrawer from './components/UploadDrawer';
import FloatingQueueProgress from './components/FloatingQueueProgress';
import PersistentBlockBanner from './components/PersistentBlockBanner';
import AuthGate from './components/AuthGate';
import { UploadManagerProvider } from './contexts/UploadManagerContext';
import { useI18n } from './contexts/I18nContext';
import { useAuth } from './contexts/AuthContext';
import { supabase, isSupabaseConfigured } from './lib/supabase';
import TemplatesTab from './components/tabs/TemplatesTab';
import GroupsTab from './components/tabs/GroupsTab';
import CampaignsTab from './components/tabs/CampaignsTab';
import RelayTab from './components/tabs/RelayTab';
import GuideTab from './components/tabs/GuideTab';
import { useAppData } from './hooks/useAppData';
import { useExtensionBridge } from './hooks/useExtensionBridge';
import { resolveTemplateText } from './utils/templateEngine';
import {
  getLocalMediaBlob,
  resolveLocalMediaItem,
  normalizeMediaSource,
  inferMediaSourceType,
  getMissingMediaPolicy,
} from './utils/localMediaStore';
import {
  getCategoryPref,
  selectGroupsByCategoryPref,
} from './utils/categoryPrefs';
import { isRunOwnedByCurrentBrowser } from './utils/runOwnership';
import { saveCachedGroupName } from './utils/groupNameCache';
import { detectMediaKind, isVideoKind } from './utils/mediaKind';

const VALID_TABS = new Set(['templates', 'groups', 'campaigns', 'relay', 'guide']);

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
  const { locale, t } = useI18n();
  const { user, authLoading, signOut } = useAuth();
  const [activeTab, setActiveTabState] = useState(getInitialTabFromUrl);
  const [extensionModalOpen, setExtensionModalOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [testingDb, setTestingDb] = useState(false);
  const [dbTestResult, setDbTestResult] = useState(null);
  const [cooldownState, setCooldownState] = useState(null);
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

  const mainRef = useRef(null);

  const setActiveTab = useCallback((nextTab, shouldScroll = false) => {
    const valid = VALID_TABS.has(nextTab) ? nextTab : 'templates';
    setActiveTabState(valid);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set('tab', valid);
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore history errors
    }
    if (shouldScroll && mainRef.current) {
      requestAnimationFrame(() => {
        mainRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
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

  const [needsReviewTabMap, setNeedsReviewTabMap] = useState({}); // itemId -> { tabId, groupUrl, groupLabel, mediaKind, reason, runId, itemId }
  const [blockAlert, setBlockAlert] = useState(() => {
    try {
      const saved = localStorage.getItem('ap_fbd_block_alert_v1');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const persistBlockAlert = useCallback((nextAlert) => {
    setBlockAlert(nextAlert);
    try {
      if (nextAlert) {
        localStorage.setItem('ap_fbd_block_alert_v1', JSON.stringify(nextAlert));
      } else {
        localStorage.removeItem('ap_fbd_block_alert_v1');
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleExtensionJobEvent = useCallback(
    async (payload) => {
      if (!payload) return;
      if ('cooldown' in payload) {
        setCooldownState(payload.cooldown || null);
      }
      const {
        runId,
        itemId,
        requestId,
        runStatus,
        itemStatus,
        errorNote,
        needsReview,
        blockedByFacebook,
        blockEvidence,
        tabId,
        groupUrl,
        groupLabel,
        mediaKind,
      } = payload;
      if (runId && (runStatus === 'completed' || runStatus === 'stopped' || runStatus === 'failed' || blockedByFacebook)) {
        setCooldownState((prev) => (prev?.runId === runId ? null : prev));
      }
      if (blockedByFacebook) {
        persistBlockAlert({
          ...(blockEvidence || {}),
          runId,
          itemId,
          tabId: tabId || blockEvidence?.tabId || null,
          group_url: groupUrl || blockEvidence?.group_url || '',
          group_label: groupLabel || blockEvidence?.group_label || '',
          reason: blockEvidence?.reason || 'spam_block',
          matched_text: blockEvidence?.matched_text || errorNote || '',
          timestamp: blockEvidence?.timestamp || Date.now(),
        });
      }
      if (runId && itemId && needsReview) {
        const cleanReason = String(errorNote || 'readiness_timeout').replace(/^needs_review:/, '');
        setNeedsReviewTabMap((prev) => ({
          ...prev,
          [itemId]: {
            runId,
            itemId,
            tabId: tabId || prev[itemId]?.tabId || null,
            groupUrl: groupUrl || prev[itemId]?.groupUrl || '',
            groupLabel: groupLabel || prev[itemId]?.groupLabel || '',
            mediaKind: mediaKind || prev[itemId]?.mediaKind || null,
            reason: cleanReason,
          },
        }));
        const reasonKey = `campaigns.needsReviewReasons.${cleanReason}`;
        const translatedReason = t(reasonKey);
        notify({
          type: 'warning',
          title: groupLabel ? `${groupLabel} — Needs Review` : 'Needs Review',
          message:
            translatedReason && translatedReason !== reasonKey ? translatedReason : cleanReason,
        });
        await updateJobItemStatus(runId, itemId, 'failed', `needs_review:${cleanReason}`);
      } else if (runId && itemId && itemStatus) {
        if (itemStatus === 'running') {
          const targetRun = jobRuns.find((r) => r.id === runId);
          if (targetRun?.status === 'stopped') {
            return;
          }
        }
        if (itemStatus === 'success') {
          setNeedsReviewTabMap((prev) => {
            if (!prev[itemId]) return prev;
            const next = { ...prev };
            delete next[itemId];
            return next;
          });
        }
        await updateJobItemStatus(runId, itemId, itemStatus, errorNote || '');
      }
      if (runId && runStatus) {
        await updateJobRunStatus(runId, runStatus);
      }
      if (requestId && itemStatus && itemStatus !== 'running') {
        await updateRetryAttempt(requestId, {
          status: itemStatus,
          responseNote: needsReview ? `needs_review:${errorNote || 'readiness_timeout'}` : (errorNote || itemStatus),
        });
      }
    },
    [jobRuns, persistBlockAlert, updateJobRunStatus, updateJobItemStatus, updateRetryAttempt, notify, t]
  );

  const [groupSyncState, setGroupSyncState] = useState({
    running: false,
    done: 0,
    total: 0,
    syncedCount: 0,
  });

  const handleGroupNameEvent = useCallback(
    async (payload) => {
      if (!payload) return;
      if (payload.finished) {
        setGroupSyncState((prev) => {
          notify({
            type: 'success',
            title: t('groups.syncDoneToast', { count: prev.syncedCount }),
          });
          return { running: false, done: 0, total: 0, syncedCount: 0 };
        });
        return;
      }

      const { id, url, name, ok, done, total } = payload;
      setGroupSyncState((prev) => ({
        ...prev,
        running: true,
        done: done ?? prev.done,
        total: total ?? prev.total,
        syncedCount: ok && name ? prev.syncedCount + 1 : prev.syncedCount,
      }));

      if (ok && name && id) {
        saveCachedGroupName(user?.id || null, url, name);
        const existingGroup = groups.find((g) => g.id === id);
        if (existingGroup) {
          try {
            await updateGroup({ ...existingGroup, label: name });
          } catch {
            // ignore individual update error
          }
        }
      }
    },
    [user?.id, groups, updateGroup, notify, t]
  );

  const {
    connected: extensionConnected,
    extensionVersion,
    detectedExtensionId,
    extensionQueueState,
    customExtensionId,
    setCustomExtensionId,
    pingExtension,
    dispatchQueueToExtension,
    sendControlCommand,
    syncGroupNamesViaExtension,
    focusOrOpenTab,
  } = useExtensionBridge(handleExtensionJobEvent, handleGroupNameEvent);

  const handleFocusReviewTab = useCallback(
    (entry) => {
      if (!entry) return;
      focusOrOpenTab({
        runId: entry.runId || null,
        tabId: entry.tabId || null,
        itemId: entry.itemId || entry.id || null,
        groupUrl: entry.groupUrl || entry.group_url,
        renderedText: entry.renderedText || entry.rendered_text || '',
        allowReopen: entry.allowReopen === true,
      });
    },
    [focusOrOpenTab]
  );

  const handleMarkReadyToSubmit = useCallback(
    async (runId, itemId) => {
      setNeedsReviewTabMap((prev) => {
        const next = { ...prev };
        delete next[itemId];
        return next;
      });
      await updateJobItemStatus(runId, itemId, 'pending', 'ready_to_submit');
    },
    [updateJobItemStatus]
  );

  const getFreshAuthPayload = useCallback(async () => {
    if (!supabase) return null;
    try {
      const { data } = await supabase.auth.getSession();
      let token = data?.session?.access_token || '';
      if (!token) {
        const refreshed = await supabase.auth.refreshSession();
        token = refreshed?.data?.session?.access_token || '';
      }
      const anonKey =
        import.meta.env.VITE_SUPABASE_ANON_KEY ||
        import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
        '';
      return token ? { accessToken: token, anonKey } : null;
    } catch {
      return null;
    }
  }, []);

  const requireAuth = useCallback(() => {
    if (isSupabaseConfigured && !user) {
      setAuthModalOpen(true);
      notify({
        type: 'warning',
        title: t('auth.signInNav'),
        message: t('auth.guestHint'),
      });
      return false;
    }
    return true;
  }, [user, notify, t]);

  const guarded = useCallback(
    (fn) =>
      async (...args) => {
        if (!requireAuth()) {
          throw new Error('UNAUTHORIZED: Please sign in first');
        }
        return fn(...args);
      },
    [requireAuth]
  );

  const guardedSaveTemplate = useMemo(() => guarded(saveTemplate), [guarded, saveTemplate]);
  const guardedDeleteTemplate = useMemo(() => guarded(deleteTemplate), [guarded, deleteTemplate]);
  const guardedAddCategory = useMemo(() => guarded(addCategory), [guarded, addCategory]);
  const guardedDeleteCategory = useMemo(() => guarded(deleteCategory), [guarded, deleteCategory]);
  const guardedAddGroupsBulk = useMemo(() => guarded(addGroupsBulk), [guarded, addGroupsBulk]);
  const guardedUpdateGroup = useMemo(() => guarded(updateGroup), [guarded, updateGroup]);
  const guardedDeleteGroup = useMemo(() => guarded(deleteGroup), [guarded, deleteGroup]);
  const guardedSaveRelayRule = useMemo(() => guarded(saveRelayRule), [guarded, saveRelayRule]);
  const guardedDeleteRelayRule = useMemo(() => guarded(deleteRelayRule), [guarded, deleteRelayRule]);
  const guardedDeleteJobRuns = useMemo(() => guarded(deleteJobRuns), [guarded, deleteJobRuns]);
  const guardedClearAllJobRuns = useMemo(() => guarded(clearAllJobRuns), [guarded, clearAllJobRuns]);

  // Respond to on-demand chunked Local Media requests from Chrome Extension (bridge.js)
  useEffect(() => {
    const CHUNK_BYTES = 3 * 1024 * 1024; // 3 MB raw bytes (~4 MB base64) safely under IPC limits

    const arrayBufferToBase64 = (buffer) => {
      const bytes = new Uint8Array(buffer);
      let binary = '';
      const step = 0x8000;
      for (let i = 0; i < bytes.length; i += step) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
      }
      return btoa(binary);
    };

    const onMessage = async (event) => {
      if (event.source !== window && event.source !== window.parent) return;
      if (!event.data) return;
      if (event.data.source !== 'AP_FBO_EXTENSION') return;
      if (event.data.type !== 'AP_FBO_REQUEST_LOCAL_MEDIA') return;

      const { requestId, mediaId } = event.data.payload || {};
      if (!requestId || !mediaId) return;

      try {
        const blob = await getLocalMediaBlob(user?.id || null, mediaId);
        if (!blob) {
          window.postMessage(
            {
              source: 'AP_FBO_DASHBOARD',
              type: 'AP_FBO_LOCAL_MEDIA_CHUNK',
              payload: {
                requestId,
                error: 'local_media_missing',
              },
            },
            '*'
          );
          return;
        }

        const totalSize = blob.size || 0;
        const totalChunks = Math.max(1, Math.ceil(totalSize / CHUNK_BYTES));
        const mimeType = blob.type || 'application/octet-stream';

        for (let idx = 0; idx < totalChunks; idx++) {
          const start = idx * CHUNK_BYTES;
          const end = Math.min(totalSize, start + CHUNK_BYTES);
          const slice = blob.slice(start, end);
          const buf = await slice.arrayBuffer();
          const b64 = arrayBufferToBase64(buf);
          window.postMessage(
            {
              source: 'AP_FBO_DASHBOARD',
              type: 'AP_FBO_LOCAL_MEDIA_CHUNK',
              payload: {
                requestId,
                mediaId,
                chunkIndex: idx,
                totalChunks,
                mimeType,
                data: b64,
              },
            },
            '*'
          );
        }
      } catch (err) {
        window.postMessage(
          {
            source: 'AP_FBO_DASHBOARD',
            type: 'AP_FBO_LOCAL_MEDIA_CHUNK',
            payload: {
              requestId,
              error: err?.message || 'local_media_read_failed',
            },
          },
          '*'
        );
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [user?.id]);

  const resolveMediaForDispatch = useCallback(
    async (rawMedia = [], mediaSource = 'local', options = {}) => {
      const { templateId = null } = options;
      const normalized = normalizeMediaSource(mediaSource);
      if (!Array.isArray(rawMedia) || rawMedia.length === 0) {
        return { ok: true, media: [], mediaSource: normalized, skippedCount: 0 };
      }

      const policy = getMissingMediaPolicy(user?.id || null, templateId);
      const resolved = [];
      let skippedCount = 0;

      for (const item of rawMedia) {
        // Check each item's TRUE source_type (url vs mega vs local)
        const srcType = inferMediaSourceType(item);

        // External Web URL / Google Drive — pass straight through to Extension; NEVER look in IndexedDB!
        if (srcType === 'url') {
          resolved.push({
            ...item,
            source: 'url',
            source_type: 'url',
            storage_provider: 'url',
          });
          continue;
        }

        // Cloud (MEGA) — pass straight through to Extension with cloud auth
        if (srcType === 'mega') {
          resolved.push({
            ...item,
            source: 'cloud',
            source_type: 'mega',
            storage_provider: 'mega',
          });
          continue;
        }

        // Genuine Local file — resolve from IndexedDB / FileSystemHandle
        const res = await resolveLocalMediaItem(user?.id || null, item, {
          templateId: templateId || item?.template_id || 'global',
        });
        if (res.status !== 'ok' || !res.blob) {
          if (policy === 'skip') {
            skippedCount += 1;
            continue;
          }
          return {
            ok: false,
            reason: res.status,
            savedOrigin: res.savedOrigin || null,
            missingName: item?.name || item?.id || 'unknown',
          };
        }
        const blob = res.blob;
        // Keep lightweight local:// reference; Extension streams chunks on-demand!
        resolved.push({
          id: item.id,
          name: item.name || blob.name || 'media',
          type: item.type || (blob.type?.startsWith('video/') ? 'video' : 'image'),
          order: item.order ?? resolved.length,
          size: blob.size || item.size || 0,
          mimeType: blob.type || '',
          url: `local://${item.id}`,
          source: 'local',
          source_type: 'local',
        });
      }

      if (skippedCount > 0) {
        notify({
          type: 'warning',
          title: t('mediaSource.missingSkippedNotice', { count: skippedCount }),
        });
      }

      const hasCloudItem = resolved.some((m) => m.source_type === 'mega');
      return {
        ok: true,
        media: resolved,
        mediaSource: hasCloudItem ? 'cloud' : normalized,
        skippedCount,
      };
    },
    [user?.id, notify, t]
  );

  const handleStartCampaign = useCallback(
    async ({
      relayRuleId = null,
      templateId = null,
      mediaSource = 'local',
      campaignTitle,
      items,
      antiSpam,
      dryRun = true,
    }) => {
      if (!requireAuth()) return;
      try {
        // Resolve media per template/item so mixed Local + Cloud multi-template runs work cleanly
        const resolvedCache = new Map();
        const itemMediaResults = [];
        for (const it of items) {
          const itemSrc = normalizeMediaSource(it.mediaSource || mediaSource);
          const cacheKey = `${it.templateId || templateId || 'default'}:${itemSrc}`;
          if (!resolvedCache.has(cacheKey)) {
            const res = await resolveMediaForDispatch(it.media || [], itemSrc, {
              templateId: it.templateId || templateId,
            });
            if (!res.ok) {
              notify({
                type: 'error',
                title: t('mediaSource.localMissingTitle'),
                message: t('mediaSource.localMissingError', {
                  name: res.missingName,
                }),
              });
              return;
            }
            resolvedCache.set(cacheKey, res);
          }
          itemMediaResults.push(resolvedCache.get(cacheKey));
        }
        const needsCloudAuth = Array.from(resolvedCache.values()).some(
          (r) => r.mediaSource === 'cloud'
        );

        const hasActiveJob = jobRuns.some(
          (r) => r.status === 'running' || r.status === 'paused' || r.status === 'pending'
        );
        const runRecord = await createJobRun({
          relayRuleId,
          campaignTitle,
          items,
          initialStatus: extensionConnected
            ? hasActiveJob
              ? 'pending'
              : 'running'
            : 'failed',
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
          const resolvedForItem = itemMediaResults[idx] || { media: [], mediaSource: 'local' };
          const sourceMedia = resolvedForItem.media;
          const requestId = crypto.randomUUID();
          const attemptNo =
            retryLogs.filter((l) => l.job_item_id === item.id).length + 1;

          const payload = {
            runId: runRecord.id,
            job_item_id: item.id,
            group_url: item.group_url,
            group_label: item.group_label,
            rendered_text: item.rendered_text,
            template_id: items[idx]?.templateId || templateId || null,
            template_title: items[idx]?.templateTitle || '',
            template_order: items[idx]?.templateOrder || null,
            media_source: resolvedForItem.mediaSource,
            media_count: sourceMedia.length,
            has_video: detectMediaKind(sourceMedia).has_video,
            media_kind: detectMediaKind(sourceMedia).media_kind,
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
            const kindInfo = detectMediaKind(sourceMedia);
            itemsWithReq.push({
              ...item,
              media: sourceMedia,
              mediaSource: resolvedForItem.mediaSource,
              has_video: kindInfo.has_video,
              media_kind: kindInfo.media_kind,
              requestId,
            });
          }
        }

        if (extensionConnected && itemsWithReq.length > 0) {
          const auth = needsCloudAuth ? await getFreshAuthPayload() : null;
          dispatchQueueToExtension({
            runId: runRecord.id,
            scopeKey,
            relayRuleId,
            templateId,
            mediaSource: needsCloudAuth ? 'cloud' : 'local',
            locale,
            auth,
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
      if (!requireAuth()) return;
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

        // Refresh auth session & pull latest template media before retrying so we never reuse stale 401 URL/token
        const linkedRule = relayRules.find((r) => r.id === run.relay_rule_id);
        const linkedTemplate = linkedRule
          ? templates.find((t) => t.id === linkedRule.template_id)
          : null;
        const tplMediaSource = normalizeMediaSource(linkedTemplate);
        const resolvedRetryMedia = await resolveMediaForDispatch(
          linkedTemplate?.media || item.media || [],
          tplMediaSource,
          { templateId: linkedTemplate?.id || null }
        );
        if (!resolvedRetryMedia.ok) {
          await updateJobItemStatus(run.id, item.id, 'failed', 'local_media_missing');
          await updateRetryAttempt(requestId, {
            status: 'failed',
            responseNote: `local_media_missing: ${resolvedRetryMedia.missingName}`,
          });
          notify({
            type: 'error',
            title: t('mediaSource.localMissingTitle'),
            message: t('mediaSource.localMissingError', {
              name: resolvedRetryMedia.missingName,
            }),
          });
          return;
        }
        const auth = tplMediaSource === 'cloud' ? await getFreshAuthPayload() : null;

        const retryKindInfo = detectMediaKind(resolvedRetryMedia.media);
        await updateRetryAttempt(requestId, {
          status: 'dispatched',
          responseNote: extensionConnected ? 'retry_sent_to_extension' : 'checking_bridge',
        });

        dispatchQueueToExtension({
          runId: run.id,
          scopeKey: run.relay_rule_id ? `rule:${run.relay_rule_id}` : `run:${run.id}`,
          isRetry: true,
          requestId,
          mediaSource: tplMediaSource,
          locale,
          auth,
          items: [
            {
              ...item,
              media: resolvedRetryMedia.media,
              mediaSource: tplMediaSource,
              has_video: retryKindInfo.has_video,
              media_kind: retryKindInfo.media_kind,
              requestId,
            },
          ],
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
      getFreshAuthPayload,
      relayRules,
      templates,
      locale,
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
    async (runId) => {
      const targetRun = jobRuns.find((r) => r.id === runId);
      const items = Array.isArray(targetRun?.items) ? targetRun.items : [];

      // Skip any item stuck in `running` when resuming so the queue never hangs;
      // `failed` / `paused` items stay untouched unless user explicitly clicks Retry.
      for (const it of items) {
        if (it.status === 'running') {
          await updateJobItemStatus(runId, it.id, 'skipped', 'skipped_stuck_on_resume');
        }
      }

      const pendingItems = items.filter((it) => it.status === 'pending');
      if (items.length > 0 && pendingItems.length === 0) {
        await updateJobRunStatus(runId, 'completed');
        notify({
          type: 'info',
          title: 'ไม่มีคิวที่รอดำเนินการต่อ — ข้ามรายการที่ค้าง/ล้มเหลวแล้ว',
        });
        return;
      }

      if (!extensionConnected) {
        notify({
          type: 'warning',
          title: 'Extension ยังไม่ได้เชื่อมต่อ — กรุณาเปิด/ตรวจสอบ Extension ก่อนกด Resume',
        });
        return;
      }

      await updateJobRunStatus(runId, 'running');

      // Re-dispatch remaining pending items into the Extension so Resume STILL WORKS
      // even after Chrome was closed/reopened or the MV3 service worker restarted!
      const linkedRule = relayRules.find((r) => r.id === targetRun?.relay_rule_id);
      const linkedTemplate = linkedRule
        ? templates.find((t) => t.id === linkedRule.template_id)
        : null;
      const tplMediaSource = normalizeMediaSource(linkedTemplate);
      const resolvedMedia = await resolveMediaForDispatch(
        linkedTemplate?.media || pendingItems[0]?.media || [],
        tplMediaSource,
        { templateId: linkedTemplate?.id || null }
      );
      const auth = tplMediaSource === 'cloud' ? await getFreshAuthPayload() : null;
      const kindInfo = detectMediaKind(resolvedMedia.ok ? resolvedMedia.media : []);
      const antiSpam = linkedRule?.anti_spam || {
        enabled: true,
        minDelaySec: 8,
        maxDelaySec: 15,
      };
      const dryRun = targetRun?.dry_run ?? linkedRule?.dry_run ?? true;

      // Clear any stale lock in background first, then enqueue remaining pending items
      sendControlCommand('resume', runId);

      dispatchQueueToExtension({
        runId,
        scopeKey: targetRun?.relay_rule_id ? `rule:${targetRun.relay_rule_id}` : `run:${runId}`,
        isRetry: false,
        isResume: true,
        mediaSource: tplMediaSource,
        locale,
        auth,
        items: pendingItems.map((it) => ({
          ...it,
          media: resolvedMedia.ok ? resolvedMedia.media : it.media || [],
          mediaSource: tplMediaSource,
          has_video: kindInfo.has_video,
          media_kind: kindInfo.media_kind,
        })),
        antiSpam,
        dryRun,
      });

      notify({
        type: 'info',
        title: `Resume: ส่งคิวที่เหลือ (${pendingItems.length} รายการ) เข้า Extension แล้ว`,
      });
    },
    [
      jobRuns,
      relayRules,
      templates,
      locale,
      updateJobRunStatus,
      updateJobItemStatus,
      resolveMediaForDispatch,
      getFreshAuthPayload,
      extensionConnected,
      sendControlCommand,
      dispatchQueueToExtension,
      notify,
    ]
  );

  const handleStopRun = useCallback(
    async (runId) => {
      const targetRun = jobRuns.find((r) => r.id === runId);
      await updateJobRunStatus(runId, 'stopped');
      if (targetRun && Array.isArray(targetRun.items)) {
        for (const it of targetRun.items) {
          if (it.status === 'pending' || it.status === 'running') {
            await updateJobItemStatus(runId, it.id, 'skipped', 'stopped_by_user');
          }
        }
      }
      if (extensionConnected) sendControlCommand('stop', runId);
    },
    [jobRuns, updateJobRunStatus, updateJobItemStatus, extensionConnected, sendControlCommand]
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

  const handleSkipItem = useCallback(
    async (runId, itemId) => {
      if (!requireAuth()) return;
      try {
        await updateJobItemStatus(runId, itemId, 'skipped', 'skipped_by_user');
        if (extensionConnected) {
          sendControlCommand('skip_item', runId, { itemId });
        }
        notify({
          type: 'info',
          title: t('campaigns.skippedNotice'),
        });
      } catch (err) {
        notify({
          type: 'error',
          title: t('campaigns.status.failed'),
          rawError: err?.message,
        });
      }
    },
    [requireAuth, updateJobItemStatus, extensionConnected, sendControlCommand, notify, t]
  );

  const handleRunItemNow = useCallback(
    async (run, item, antiSpam, dryRun = true) => {
      if (!requireAuth()) return;
      if (extensionConnected) {
        sendControlCommand('run_now', run.id, { itemId: item.id });
        notify({
          type: 'success',
          title: t('campaigns.runNowSent'),
          message: item.group_label || item.group_url,
        });
      } else {
        await handleRetryItem(run, item, antiSpam, dryRun);
      }
    },
    [requireAuth, extensionConnected, sendControlCommand, handleRetryItem, notify, t]
  );

  const handleRestartRun = useCallback(
    async (run, fallbackAntiSpam, fallbackDryRun = true) => {
      if (!requireAuth()) return;
      const linkedRule = relayRules.find((r) => r.id === run.relay_rule_id);
      const linkedTemplate = linkedRule
        ? templates.find((tpl) => tpl.id === linkedRule.template_id)
        : null;
      const mediaSource = normalizeMediaSource(linkedTemplate);
      const pendingOrFailed = (run.items || []).filter((it) => it.status !== 'success');
      const itemsToRun = pendingOrFailed.length > 0 ? pendingOrFailed : run.items || [];
      if (itemsToRun.length === 0) return;

      await handleStartCampaign({
        relayRuleId: run.relay_rule_id || null,
        templateId: linkedTemplate?.id || null,
        mediaSource,
        campaignTitle: run.campaign_title,
        items: itemsToRun.map((it) => ({
          group_url: it.group_url,
          group_label: it.group_label || it.group_url,
          rendered_text: it.rendered_text,
          media: linkedTemplate?.media || [],
        })),
        antiSpam: linkedRule?.anti_spam || fallbackAntiSpam,
        dryRun:
          linkedRule?.anti_spam?.dryRun !== undefined
            ? Boolean(linkedRule.anti_spam.dryRun)
            : Boolean(fallbackDryRun),
      });
    },
    [requireAuth, relayRules, templates, handleStartCampaign]
  );

  const handleScopedRerun = useCallback(
    async (run, targetItems, { scope } = {}) => {
      if (!requireAuth() || !run || !Array.isArray(targetItems) || targetItems.length === 0) return;
      const linkedRule = relayRules.find((r) => r.id === run.relay_rule_id);
      const linkedTemplate = linkedRule
        ? templates.find((tpl) => tpl.id === linkedRule.template_id)
        : null;
      const mediaSource = normalizeMediaSource(linkedTemplate);
      const dispatchItems = [];

      for (const it of targetItems) {
        const logMeta = retryLogs.find((l) => l.job_item_id === it.id)?.payload;
        const tpl =
          (logMeta?.template_id && templates.find((t) => t.id === logMeta.template_id)) ||
          linkedTemplate;
        const itemSource = tpl ? normalizeMediaSource(tpl) : mediaSource;
        const resolved = await resolveMediaForDispatch(tpl?.media || [], itemSource, {
          templateId: tpl?.id || null,
        });
        if (!resolved.ok) {
          notify({
            type: 'error',
            title: t('mediaSource.localMissingTitle'),
            message: t('mediaSource.localMissingError', { name: resolved.missingName }),
          });
          return;
        }
        const kind = detectMediaKind(resolved.media);
        await updateJobItemStatus(run.id, it.id, 'pending', '');
        dispatchItems.push({
          id: it.id,
          group_url: it.group_url,
          group_label: it.group_label || it.group_url,
          rendered_text: it.rendered_text,
          media: resolved.media,
          mediaSource: itemSource,
          has_video: kind.has_video,
          media_kind: kind.media_kind,
        });
      }

      const authPayload = await getFreshAuthPayload();
      await updateJobRunStatus(run.id, 'running');
      dispatchQueueToExtension({
        runId: run.id,
        scopeKey: linkedRule ? `rule:${linkedRule.id}` : `run:${run.id}`,
        isRetry: true,
        preserveExistingTabs: true,
        locale,
        items: dispatchItems,
        antiSpam: linkedRule?.anti_spam || DEFAULT_ANTI_SPAM,
        dryRun:
          linkedRule?.anti_spam?.dryRun !== undefined
            ? Boolean(linkedRule.anti_spam.dryRun)
            : true,
        auth: authPayload,
      });
      notify({
        type: 'success',
        title: t('campaigns.startScopedRerunBtn', { count: dispatchItems.length }),
        message: `${run.campaign_title} (${scope || 'scoped'})`,
      });
    },
    [
      requireAuth,
      relayRules,
      templates,
      retryLogs,
      resolveMediaForDispatch,
      getFreshAuthPayload,
      updateJobItemStatus,
      updateJobRunStatus,
      dispatchQueueToExtension,
      locale,
      notify,
      t,
    ]
  );

  const handlePromoteToLive = useCallback(
    async (run, readyItems) => {
      if (!requireAuth() || !run || !Array.isArray(readyItems) || readyItems.length === 0) return;
      const linkedRule = relayRules.find((r) => r.id === run.relay_rule_id);
      const linkedTemplate = linkedRule
        ? templates.find((tpl) => tpl.id === linkedRule.template_id)
        : null;
      const mediaSource = normalizeMediaSource(linkedTemplate);
      const dispatchItems = [];

      for (const it of readyItems) {
        const logMeta = retryLogs.find((l) => l.job_item_id === it.id)?.payload;
        const tpl =
          (logMeta?.template_id && templates.find((t) => t.id === logMeta.template_id)) ||
          linkedTemplate;
        const itemSource = tpl ? normalizeMediaSource(tpl) : mediaSource;
        const resolved = await resolveMediaForDispatch(tpl?.media || [], itemSource, {
          templateId: tpl?.id || null,
        });
        const kind = detectMediaKind(resolved.ok ? resolved.media : []);
        await updateJobItemStatus(run.id, it.id, 'pending', 'promoting_live');
        dispatchItems.push({
          id: it.id,
          group_url: it.group_url,
          group_label: it.group_label || it.group_url,
          rendered_text: it.rendered_text,
          media: resolved.ok ? resolved.media : [],
          mediaSource: itemSource,
          has_video: kind.has_video,
          media_kind: kind.media_kind,
          dryRun: false,
        });
      }

      const authPayload = await getFreshAuthPayload();
      await updateJobRunStatus(run.id, 'running');
      dispatchQueueToExtension({
        runId: run.id,
        scopeKey: linkedRule ? `rule:${linkedRule.id}` : `run:${run.id}`,
        promoteLive: true,
        reuseOpenTabs: true,
        locale,
        items: dispatchItems,
        antiSpam: linkedRule?.anti_spam || DEFAULT_ANTI_SPAM,
        dryRun: false,
        auth: authPayload,
      });
      notify({
        type: 'success',
        title: t('campaigns.promotedLiveSuccess', { count: dispatchItems.length }),
        message: run.campaign_title,
      });
    },
    [
      requireAuth,
      relayRules,
      templates,
      retryLogs,
      resolveMediaForDispatch,
      getFreshAuthPayload,
      updateJobItemStatus,
      updateJobRunStatus,
      dispatchQueueToExtension,
      locale,
      notify,
      t,
    ]
  );

  const handleRunRuleNow = useCallback(
    async (rule) => {
      if (!requireAuth()) return;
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

      const selectedTpls = ruleTplIds
        .map((id) => templates.find((tpl) => tpl.id === id))
        .filter(Boolean);
      const selectedCats = ruleCatIds
        .map((id) => categories.find((c) => c.id === id))
        .filter(Boolean);

      // Iterate per category (do NOT collapse URLs across different categories)
      // Within the same category, avoid duplicate URLs only once.
      const targetGroups = [];
      const sampledNotes = [];
      for (const cat of selectedCats) {
        const catGroupsRaw = groups.filter((g) => g.category_id === cat.id && g.enabled);
        const seenInCat = new Set();
        const catGroups = [];
        for (const g of catGroupsRaw) {
          if (!seenInCat.has(g.url)) {
            seenInCat.add(g.url);
            catGroups.push(g);
          }
        }
        const pref = getCategoryPref(user?.id || null, cat.id);
        const { selected: chosen, sampled, percent } = selectGroupsByCategoryPref(catGroups, pref);
        if (sampled) {
          sampledNotes.push(`${cat.name}: ${t('groups.randomBadge', { pct: percent })} ${chosen.length}/${catGroups.length}`);
        }
        for (const g of chosen) {
          targetGroups.push({ ...g, categoryName: cat.name });
        }
      }

      if (selectedTpls.length === 0 || targetGroups.length === 0) {
        notify({
          type: 'warning',
          title: selectedTpls.length === 0 ? t('relay.missingTpl') : t('campaigns.noCategories'),
        });
        return;
      }

      // Group-first, then Template 1 -> Template 2 -> ... in exact selected order
      const expandedItems = [];
      for (const grp of targetGroups) {
        for (let tIdx = 0; tIdx < selectedTpls.length; tIdx++) {
          const tpl = selectedTpls[tIdx];
          const tplKindInfo = detectMediaKind(tpl.media || []);
          expandedItems.push({
            templateId: tpl.id,
            templateTitle: tpl.title,
            templateOrder: tIdx + 1,
            categoryName: grp.categoryName || '',
            mediaSource: normalizeMediaSource(tpl),
            has_video: tplKindInfo.has_video,
            media_kind: tplKindInfo.media_kind,
            group_url: grp.url,
            group_label: grp.label || grp.url,
            rendered_text: resolveTemplateText(tpl, grp.label || 'กลุ่มเป้าหมาย'),
            media: tpl.media || [],
          });
        }
      }

      const tplNames = selectedTpls.map((tpl, idx) => `#${idx + 1} ${tpl.title}`).join(', ');
      const tplLabel =
        selectedTpls.length === 1
          ? selectedTpls[0].title
          : `${selectedTpls.length} Templates [${tplNames}]`;
      const catLabelBase =
        selectedCats.length === 1
          ? selectedCats[0].name
          : `${selectedCats.length} Categories (${selectedCats.map((c) => c.name).join(', ')})`;
      const catLabel =
        sampledNotes.length > 0
          ? `${catLabelBase} [${sampledNotes.join(', ')}]`
          : catLabelBase;

      return await handleStartCampaign({
        relayRuleId: rule.id,
        templateId: selectedTpls[0].id,
        mediaSource: normalizeMediaSource(selectedTpls[0]),
        campaignTitle: `${tplLabel} → ${catLabel}`,
        items: expandedItems,
        antiSpam: rule.anti_spam,
        dryRun: rule.anti_spam?.dryRun !== undefined ? Boolean(rule.anti_spam.dryRun) : true,
      });
    },
    [templates, categories, groups, handleStartCampaign, requireAuth, notify, t]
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

  // Detect ONLY actively running video/mixed row so image-only rows are never locked
  const activeVideoGuard = useMemo(() => {
    for (const run of jobRuns) {
      if (run.status !== 'running') continue;
      for (const item of run.items || []) {
        if (item.status !== 'running') continue;
        const logPayload = retryLogs.find((l) => l.job_item_id === item.id)?.payload;
        if (isVideoKind(logPayload?.media_kind, logPayload?.has_video)) {
          return {
            runId: run.id,
            itemId: item.id,
            campaignTitle: run.campaign_title,
            groupLabel: item.group_label || item.group_url,
            mediaKind: logPayload?.media_kind || 'video',
          };
        }
        // Fallback: check linked template if retryLog payload didn't carry media_kind yet
        if (!logPayload?.media_kind && run.relay_rule_id) {
          const linkedRule = relayRules.find((r) => r.id === run.relay_rule_id);
          const tplIds =
            Array.isArray(linkedRule?.anti_spam?.templateIds) &&
              linkedRule.anti_spam.templateIds.length > 0
              ? linkedRule.anti_spam.templateIds
              : linkedRule?.template_id
                ? [linkedRule.template_id]
                : [];
          const hasAnyVideo = tplIds.some((id) => {
            const tpl = templates.find((x) => x.id === id);
            return tpl ? detectMediaKind(tpl.media || []).has_video : false;
          });
          if (hasAnyVideo) {
            return {
              runId: run.id,
              itemId: item.id,
              campaignTitle: run.campaign_title,
              groupLabel: item.group_label || item.group_url,
              mediaKind: 'video',
            };
          }
        }
      }
    }
    return null;
  }, [jobRuns, retryLogs, relayRules, templates]);

  const handleEmergencyStopVideo = useCallback(async () => {
    if (!activeVideoGuard) return;
    const { runId, itemId } = activeVideoGuard;
    if (extensionConnected) {
      sendControlCommand('stop', runId);
    }
    await updateJobItemStatus(
      runId,
      itemId,
      'failed',
      'video_guard_emergency_stopped'
    );
    await updateJobRunStatus(runId, 'stopped');
    notify({
      type: 'warning',
      title: t('campaigns.videoGuardStopBtn'),
      message: t('campaigns.videoGuardStoppedNote'),
    });
  }, [
    activeVideoGuard,
    extensionConnected,
    sendControlCommand,
    updateJobItemStatus,
    updateJobRunStatus,
    notify,
    t,
  ]);

  // Pending-Stuck Watchdog: alert user if a running job has all items stuck in 'pending' for > 25s
  const stuckWarnedRunsRef = useRef(new Set());
  useEffect(() => {
    const runningJobs = jobRuns.filter(
      (r) =>
        r.status === 'running' &&
        Array.isArray(r.items) &&
        r.items.length > 0 &&
        r.items.every((i) => i.status === 'pending')
    );
    if (runningJobs.length === 0) return;

    const timer = setInterval(() => {
      const now = Date.now();
      for (const run of runningJobs) {
        if (stuckWarnedRunsRef.current.has(run.id)) continue;
        const ageMs = now - new Date(run.created_at).getTime();
        if (ageMs > 25000) {
          stuckWarnedRunsRef.current.add(run.id);
          notify({
            type: 'error',
            title: 'Queue stuck in Pending (>25s)',
            message: `${run.campaign_title} — Click Kill-Switch Stop then Retry/Resume, or reload Extension v1.2.2`,
          });
        }
      }
    }, 5000);

    return () => clearInterval(timer);
  }, [jobRuns, notify]);

  // Orphaned / Interrupted Run Auto-Recovery (e.g. Chrome closed mid-post):
  // Pass 1: Always clean up zombie `running` items on already-finished runs (completed/failed/stopped).
  // Pass 2: STRICTLY only recover a `running` run when ALL are true:
  //   - Extension is connected and reports `isQueueProcessing === false` AND `activeRunId === null`
  //   - The run genuinely has at least one item stuck in `running` (browser died mid-post)
  //   - Never triggered more than once per run.id (prevents any loop forever)
  //   - Never calls `releaseAllActiveGuardsAndLocks` or interrupts an active/delaying run!
  const autoRecoveredRunsRef = useRef(new Set());
  const zombieCleanedItemsRef = useRef(new Set());
  useEffect(() => {
    // Only ever clean up / recover runs owned by THIS browser/device — NEVER touch another browser's run!
    if (!extensionConnected || !extensionQueueState) return;
    if (extensionQueueState.isQueueProcessing || extensionQueueState.activeRunId) return;
    if (cooldownState) return;

    const now = Date.now();

    // Pass 1: Cleanup zombie `running` items on already-finished runs owned by THIS browser
    const finishedWithZombie = jobRuns.filter((r) => {
      if (!isRunOwnedByCurrentBrowser(r, user?.id)) return false;
      if (r.status !== 'completed' && r.status !== 'failed' && r.status !== 'stopped') return false;
      const ageMs = now - new Date(r.created_at).getTime();
      if (ageMs < 15000) return false; // Wait for any in-flight `success` updates
      return (
        Array.isArray(r.items) &&
        r.items.some((it) => it.status === 'running' && !zombieCleanedItemsRef.current.has(it.id))
      );
    });
    if (finishedWithZombie.length > 0) {
      (async () => {
        for (const run of finishedWithZombie) {
          for (const it of run.items) {
            if (it.status === 'running' && !zombieCleanedItemsRef.current.has(it.id)) {
              zombieCleanedItemsRef.current.add(it.id);
              await updateJobItemStatus(
                run.id,
                it.id,
                'failed',
                run.status === 'stopped' ? 'stopped_by_user' : 'interrupted_browser_closed'
              );
            }
          }
        }
      })();
    }

    // Pass 2: STRICT idle-only recovery for runs owned by THIS browser
    const orphanedRuns = jobRuns.filter((r) => {
      if (!isRunOwnedByCurrentBrowser(r, user?.id)) return false;
      if (r.status !== 'running') return false;
      if (autoRecoveredRunsRef.current.has(r.id)) return false;
      const items = Array.isArray(r.items) ? r.items : [];
      // Must have at least one item genuinely stuck mid-post in `running`
      if (!items.some((it) => it.status === 'running')) return false;
      const ageMs = now - new Date(r.created_at).getTime();
      return ageMs > 15000;
    });

    if (orphanedRuns.length === 0) return;

    (async () => {
      for (const run of orphanedRuns) {
        autoRecoveredRunsRef.current.add(run.id);
        const items = Array.isArray(run.items) ? run.items : [];
        let failedStuckCount = 0;

        // Mark every interrupted `running` item as `failed` so user can Retry it later
        for (const it of items) {
          if (it.status === 'running') {
            failedStuckCount += 1;
            zombieCleanedItemsRef.current.add(it.id);
            await updateJobItemStatus(
              run.id,
              it.id,
              'failed',
              'interrupted_browser_closed'
            );
          }
        }

        const pendingItems = items.filter((it) => it.status === 'pending');

        if (pendingItems.length === 0) {
          const allFailed =
            items.length > 0 &&
            items.every((it) => it.status === 'failed' || it.status === 'running');
          await updateJobRunStatus(run.id, allFailed ? 'failed' : 'completed');
          notify({
            type: 'warning',
            title: 'ตรวจพบคิวค้างจากการปิดเบราว์เซอร์',
            message: `${run.campaign_title} — ทำเครื่องหมายรายการที่ค้าง (${failedStuckCount}) เป็นมีปัญหาแล้ว (กด Retry ย้อนหลังได้)`,
          });
          continue;
        }

        // Do NOT auto-continue after browser close! Pause the run and let the user click Resume manually.
        await updateJobRunStatus(run.id, 'paused');

        notify({
          type: 'warning',
          title: 'หยุดคิวชั่วคราว (Paused) — เบราว์เซอร์ถูกปิดระหว่างดำเนินการ',
          message: `${run.campaign_title} — ทำเครื่องหมาย ${failedStuckCount} รายการที่ค้างเป็นผิดพลาดแล้ว และพักคิวที่เหลือ (${pendingItems.length}) ไว้ให้กด Resume เองเมื่อพร้อม`,
        });
      }
    })();
  }, [
    extensionConnected,
    extensionQueueState,
    cooldownState,
    jobRuns,
    user?.id,
    updateJobItemStatus,
    updateJobRunStatus,
    notify,
  ]);

  // When closing/leaving the browser/tab of the owning device, pause active owned runs immediately
  // so reopening Chrome shows them cleanly as Paused instead of continuing or spinning forever.
  useEffect(() => {
    const ownedRunning = jobRuns.filter(
      (r) => r.status === 'running' && isRunOwnedByCurrentBrowser(r, user?.id)
    );
    if (ownedRunning.length === 0) return;

    const handlePageHide = () => {
      for (const run of ownedRunning) {
        if (extensionConnected) {
          sendControlCommand('pause', run.id);
        }
        updateJobRunStatus(run.id, 'paused');
      }
    };

    window.addEventListener('pagehide', handlePageHide);
    return () => window.removeEventListener('pagehide', handlePageHide);
  }, [jobRuns, user?.id, extensionConnected, sendControlCommand, updateJobRunStatus]);

  // Remote Pause/Stop Sync: if another logged-in browser changes an owned run's DB status
  // to `paused` or `stopped`, immediately forward the command to THIS browser's Extension.
  useEffect(() => {
    if (!extensionConnected || !extensionQueueState?.activeRunId) return;
    const activeRun = jobRuns.find((r) => r.id === extensionQueueState.activeRunId);
    if (!activeRun || !isRunOwnedByCurrentBrowser(activeRun, user?.id)) return;
    if (activeRun.status === 'paused' && !extensionQueueState.paused) {
      sendControlCommand('pause', activeRun.id);
    } else if (activeRun.status === 'stopped' && !extensionQueueState.stopped) {
      sendControlCommand('stop', activeRun.id);
    }
  }, [jobRuns, user?.id, extensionConnected, extensionQueueState, sendControlCommand]);

  // Warn before closing Dashboard tab ONLY while a video row is actively running
  useEffect(() => {
    if (!activeVideoGuard) return;
    const onBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = '';
      return '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [activeVideoGuard]);

  const todayPostedCount = useMemo(() => {
    const todayStr = new Date().toDateString();
    return jobRuns.reduce((sum, run) => {
      if (new Date(run.created_at).toDateString() !== todayStr) return sum;
      return sum + run.items.filter((i) => i.status === 'success').length;
    }, 0);
  }, [jobRuns]);

  return (
    <UploadManagerProvider onSaveTemplateRecord={guardedSaveTemplate} onNotify={notify}>
      <div className="min-h-screen overflow-x-clip bg-[#f0f2f5] pt-[calc(var(--site-header-height,84px)+10px)] pb-24 lg:pb-12">
        <HeaderBar
          activeTab={activeTab}
          onTabChange={setActiveTab}
          extensionConnected={extensionConnected}
          extensionVersion={extensionVersion}
          onOpenExtensionModal={() => setExtensionModalOpen(true)}
          syncStatus={syncStatus}
          onTestDbConnection={handleTestDb}
          testingDb={testingDb}
          userEmail={user?.email || ''}
          onOpenAuthModal={() => setAuthModalOpen(true)}
          onSignOut={user ? signOut : undefined}
        />

        {/* Subtle Guest Preview Banner (Soft Auth Gate) */}
        {!authLoading && isSupabaseConfigured && !user && (
          <div className="mx-auto mt-3 max-w-[1320px] px-2.5 sm:px-5">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#1877f2]/25 bg-gradient-to-r from-[#e7f3ff] via-white to-[#e7f3ff] px-4 py-2.5 text-xs shadow-2xs">
              <p className="font-medium text-[#0b1d3a]">{t('auth.guestBanner')}</p>
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="shrink-0 rounded-full bg-[#0b1d3a] px-3.5 py-1.5 text-[11px] font-semibold text-white transition hover:bg-[#13428c]"
              >
                {t('auth.signInNav')}
              </button>
            </div>
          </div>
        )}

        {/* Raw DB Error / Test DB Connection Diagnostic Banner */}
        {(dbError || dbTestResult) && (
          <div className="mx-auto mt-3 max-w-[1320px] px-3 sm:px-5">
            <div
              className={`rounded-2xl border p-4 text-xs shadow-xs ${dbError || dbTestResult?.ok === false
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
          onQuickLaunch={() => setActiveTab('campaigns', true)}
        />

        {/* Video Queue Guard Banner (Active ONLY while a video/mixed row is actively running) */}
        {activeVideoGuard && (
          <div className="mx-auto mt-3 max-w-[1320px] px-2.5 sm:px-5">
            <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[#7c3aed]/40 bg-[#7c3aed]/10 px-4 py-2.5 text-xs text-[#4c1d95] shadow-xs">
              <div className="flex min-w-0 items-start gap-2.5">
                <div className="mt-0.5 flex h-7 w-7 shrink-0 animate-pulse items-center justify-center rounded-xl bg-[#7c3aed] text-white">
                  <Film className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="font-bold">
                    {t('campaigns.videoGuardTitle')} — {activeVideoGuard.groupLabel}
                  </p>
                  <p className="text-[11px] leading-relaxed text-[#5b21b6]">
                    {t('campaigns.videoGuardDesc')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleEmergencyStopVideo}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#e41e3f] px-3.5 py-1.5 text-[11px] font-semibold text-white shadow-xs transition hover:bg-[#c81835]"
              >
                <AlertOctagon className="h-3.5 w-3.5" />
                {t('campaigns.videoGuardStopBtn')}
              </button>
            </div>
          </div>
        )}

        {/* Main Workspace Panel */}
        <IdentityCascadeBanner />

        <main
          ref={mainRef}
          className="mx-auto mt-3 max-w-[1320px] scroll-mt-24 px-2.5 sm:mt-4 sm:px-5 lg:scroll-mt-24"
        >
          <div className="rounded-[22px] border border-[#dadde1] bg-white p-3.5 shadow-xs sm:rounded-[28px] sm:p-6">
            {activeTab === 'templates' && (
              <TemplatesTab
                templates={templates}
                onSaveTemplate={guardedSaveTemplate}
                onDeleteTemplate={guardedDeleteTemplate}
                onOpenPreview={openPreview}
                onNotify={notify}
              />
            )}

            {activeTab === 'groups' && (
              <GroupsTab
                categories={categories}
                groups={groups}
                extensionConnected={extensionConnected}
                groupSyncState={groupSyncState}
                onSyncGroupNames={(items) => {
                  if (!requireAuth()) return;
                  if (!extensionConnected) {
                    notify({
                      type: 'warning',
                      title: t('groups.syncExtRequired'),
                    });
                    return;
                  }
                  if (!Array.isArray(items) || items.length === 0) return;
                  setGroupSyncState({ running: true, done: 0, total: items.length, syncedCount: 0 });
                  syncGroupNamesViaExtension(items.map((g) => ({ id: g.id, url: g.url })));
                }}
                onAddCategory={guardedAddCategory}
                onDeleteCategory={guardedDeleteCategory}
                onAddGroupsBulk={guardedAddGroupsBulk}
                onUpdateGroup={guardedUpdateGroup}
                onDeleteGroup={guardedDeleteGroup}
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
                onSkipItem={handleSkipItem}
                onRunItemNow={handleRunItemNow}
                onRestartRun={handleRestartRun}
                onScopedRerun={handleScopedRerun}
                onPromoteToLive={handlePromoteToLive}
                onPauseRun={handlePauseRun}
                onResumeRun={handleResumeRun}
                onStopRun={handleStopRun}
                onDeleteRuns={guardedDeleteJobRuns}
                onClearAllRuns={guardedClearAllJobRuns}
                onCloseRunTabs={handleCloseRunTabs}
                onEmergencyStopVideo={handleEmergencyStopVideo}
                needsReviewTabMap={needsReviewTabMap}
                onFocusReviewTab={handleFocusReviewTab}
                onMarkReadyToSubmit={handleMarkReadyToSubmit}
                activeVideoGuard={activeVideoGuard}
                cooldownState={cooldownState}
                onNotify={notify}
              />
            )}

            {activeTab === 'relay' && (
              <RelayTab
                templates={templates}
                categories={categories}
                groups={groups}
                relayRules={relayRules}
                jobRuns={jobRuns}
                onOpenPreview={openPreview}
                onSaveRelayRule={guardedSaveRelayRule}
                onDeleteRelayRule={guardedDeleteRelayRule}
                onRunRuleNow={handleRunRuleNow}
                onNotify={notify}
              />
            )}

            {activeTab === 'guide' && (
              <GuideTab onNavigateTab={(tabId) => setActiveTab(tabId, true)} />
            )}
          </div>
        </main>

        <ToastContainer toasts={toasts} onDismiss={dismissToast} />

        <AuthGate
          isOpen={authModalOpen}
          onClose={() => setAuthModalOpen(false)}
        />

        <ExtensionModal
          isOpen={extensionModalOpen}
          onClose={() => {
            if (!activeVideoGuard) setExtensionModalOpen(false);
          }}
          connected={extensionConnected}
          extensionVersion={extensionVersion}
          detectedExtensionId={detectedExtensionId}
          customExtensionId={customExtensionId}
          onChangeCustomExtensionId={setCustomExtensionId}
          onPing={pingExtension}
          locked={Boolean(activeVideoGuard)}
        />

        <PostPreviewModal
          isOpen={previewState.isOpen}
          onClose={() => {
            if (!activeVideoGuard) setPreviewState((s) => ({ ...s, isOpen: false }));
          }}
          template={previewState.template}
          sampleGroupName={previewState.groupName}
          locked={Boolean(activeVideoGuard)}
        />

        <UploadDrawer />

        <FloatingQueueProgress
          jobRuns={jobRuns}
          cooldownState={cooldownState}
          onJumpToQueue={() => setActiveTab('campaigns', true)}
        />

        <PersistentBlockBanner
          alert={blockAlert}
          onAcknowledge={() => persistBlockAlert(null)}
          onFocusTab={handleFocusReviewTab}
          onResume={async (ev) => {
            persistBlockAlert(null);
            const targetRun = jobRuns.find((r) => r.id === ev.runId);
            if (!targetRun) return;
            const unfinished = (targetRun.items || []).filter(
              (it) => it.status !== 'success' && it.id !== ev.itemId
            );
            if (unfinished.length > 0) {
              await handleScopedRerun(targetRun, unfinished, { scope: 'issues' });
            } else {
              await handleResumeRun(ev.runId);
            }
          }}
        />

        <footer className="mx-auto mt-6 flex max-w-[1320px] flex-wrap items-center justify-between gap-2 border-t border-[#dadde1] px-4 pt-4 pb-24 text-[11px] text-[#65676b] lg:pb-8">
          <span>© 2026 AP-FBD — Facebook Group Relay & Automation</span>
          <a
            href="/privacy"
            className="font-medium text-[#1877f2] hover:underline"
          >
            Privacy Policy
          </a>
        </footer>
      </div>
    </UploadManagerProvider>
  );
}
