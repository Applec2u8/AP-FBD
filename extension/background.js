/**
 * AP-FBD Background Service Worker (Queue Runner)
 * - Enforces Min >= 5s and Max = Min * 2 delay bounds
 * - Keeps opened Facebook Group tabs open after posting (both Dry-Run & Live)
 * - Recycles (closes) only old tabs belonging to the SAME scopeKey (template/rule) or retried group_url
 * - Supports manual `close_tabs` command for a specific runId
 */

const QUEUE_KEY = 'ap_fbo_active_queue';
const OPENED_TABS_KEY = 'ap_fbo_opened_tabs_v1';

// Strict Global FIFO queue — guarantees only ONE relay job runs at a time to prevent spam
const pendingJobsQueue = [];
let isQueueProcessing = false;
let activeDashboardWindowId = null;

// Focus guard active ONLY while a video/mixed row is uploading/processing
let activeVideoGuardState = {
  active: false,
  tabId: null,
  windowId: null,
  runId: null,
  itemId: null,
  requestId: null,
  dashboardTabId: null,
  refocusCount: 0,
  forceStopped: false,
  tabSwitched: false,
};

function clearVideoGuardState() {
  activeVideoGuardState = {
    active: false,
    tabId: null,
    windowId: null,
    runId: null,
    itemId: null,
    requestId: null,
    dashboardTabId: null,
    refocusCount: 0,
    forceStopped: false,
    tabSwitched: false,
  };
}

function isVideoItem(item) {
  if (!item) return false;
  if (item.has_video || item.media_kind === 'video' || item.media_kind === 'mixed') {
    return true;
  }
  const mediaList = Array.isArray(item.media) ? item.media : [];
  return mediaList.some(
    (m) =>
      String(m?.type || '').toLowerCase() === 'video' ||
      String(m?.mimeType || '').toLowerCase().startsWith('video/') ||
      /\.(mp4|mov|webm|mkv|m4v|avi)(\?|#|$)/i.test(`${m?.name || ''} ${m?.url || ''}`)
  );
}

// Guard against accidentally switching away from the Facebook Group tab during a video row
chrome.tabs.onActivated.addListener(async (activeInfo) => {
  if (!activeVideoGuardState.active) return;
  if (activeVideoGuardState.windowId && activeInfo.windowId !== activeVideoGuardState.windowId) {
    return;
  }
  if (activeInfo.tabId === activeVideoGuardState.tabId) return;

  if (activeVideoGuardState.refocusCount < 1 && activeVideoGuardState.tabId) {
    activeVideoGuardState.refocusCount += 1;
    try {
      await chrome.tabs.update(activeVideoGuardState.tabId, { active: true });
    } catch {
      // Tab may have been closed
    }
    return;
  }

  // User genuinely left the tab — release lock and mark row Paused (Tab Switched) so it's retryable
  const g = { ...activeVideoGuardState };
  activeVideoGuardState.tabSwitched = true;
  activeVideoGuardState.active = false;
  controlState.paused = true;

  if (g.tabId) {
    chrome.tabs.sendMessage(g.tabId, { type: 'RELEASE_VIDEO_GUARD' }).catch(() => {});
  }
  await notifyDashboard(g.dashboardTabId, {
    runId: g.runId,
    runStatus: 'paused',
    itemId: g.itemId,
    requestId: g.requestId,
    itemStatus: 'failed',
    errorNote: 'paused_tab_switched',
  });
});

async function enqueueJob(job, dashboardTabId, preferredWindowId = null) {
  if (!job || !job.runId) return;
  if (preferredWindowId) activeDashboardWindowId = preferredWindowId;

  // Recover cleanly from any stale lock if previous job was already stopped
  if (isQueueProcessing && controlState.stopped && !controlState.activeRunId) {
    isQueueProcessing = false;
  }

  // If resuming the SAME active run that is already in memory, wake it directly instead of duplicating it
  if (job.isResume && isQueueProcessing && controlState.activeRunId === job.runId) {
    controlState.paused = false;
    controlState.stopped = false;
    controlState.wakeNow = true;
    activeVideoGuardState.active = false;
    activeVideoGuardState.forceStopped = false;
    return;
  }

  pendingJobsQueue.push({ job, dashboardTabId, windowId: preferredWindowId });

  if (isQueueProcessing) {
    // Tell Dashboard this job is queued behind the currently active job
    await notifyDashboard(dashboardTabId, {
      runId: job.runId,
      runStatus: 'pending',
    });
    return;
  }

  // Set activeRunId synchronously BEFORE drainQueue yields so GET_QUEUE_STATE is never stale
  controlState.activeRunId = job.runId;
  drainQueue();
}

async function drainQueue() {
  if (isQueueProcessing) return;
  isQueueProcessing = true;
  try {
    while (pendingJobsQueue.length > 0) {
      const next = pendingJobsQueue.shift();
      if (!next || !next.job) continue;
      // Mark this job as actively running before executing
      await notifyDashboard(next.dashboardTabId, {
        runId: next.job.runId,
        runStatus: 'running',
      });
      await processQueue(next.job, next.dashboardTabId, next.windowId);
    }
  } finally {
    isQueueProcessing = false;
    controlState.activeRunId = null;
    clearVideoGuardState();
  }
}

/**
 * Always opens the Facebook Group tab inside the MAIN Chrome window
 * (side-by-side with the AP-FBD Side Panel). Never spawns a second Chrome window.
 */
async function getOrCreateMainWindowTab(url, preferredWindowId = null) {
  let targetWinId = preferredWindowId || activeDashboardWindowId || null;
  if (targetWinId) {
    try {
      const win = await chrome.windows.get(targetWinId);
      if (!win || !win.id) targetWinId = null;
    } catch {
      targetWinId = null;
    }
  }

  if (!targetWinId) {
    try {
      const focused = await chrome.windows.getLastFocused({ windowTypes: ['normal'] });
      if (focused && focused.id) targetWinId = focused.id;
    } catch {
      targetWinId = null;
    }
  }

  if (targetWinId) {
    return await chrome.tabs.create({ windowId: targetWinId, url, active: true });
  }
  return await chrome.tabs.create({ url, active: true });
}

let controlState = {
  paused: false,
  stopped: false,
  consecutiveFailures: 0,
  skippedItemIds: new Set(),
  wakeNow: false,
  activeRunId: null,
};

function sanitizeJobForStorage(job) {
  return {
    ...job,
    items: (job.items || []).map((it) => ({
      id: it.id,
      group_url: it.group_url,
      group_label: it.group_label,
      requestId: it.requestId,
      mediaSource: it.mediaSource || job.mediaSource || 'local',
      has_video: Boolean(it.has_video),
      media_kind: it.media_kind || 'none',
      media_count: Array.isArray(it.media) ? it.media.length : 0,
    })),
  };
}

function randomBetween(minSec, maxSec) {
  const min = Math.max(5, Number(minSec || 5));
  const max = Math.max(min * 2, Number(maxSec || min * 2));
  return Math.floor((min + Math.random() * (max - min)) * 1000);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function interruptibleSleep(totalMs, dashboardTabId, runId, meta = null) {
  const stepMs = 1000;
  let elapsed = 0;
  const totalSec = Math.max(1, Math.ceil(totalMs / 1000));

  const sendCooldownTick = async (remainingSec) => {
    if (!meta) return;
    await notifyDashboard(dashboardTabId, {
      runId,
      cooldown:
        remainingSec > 0
          ? {
              runId,
              nextItemId: meta.nextItemId || null,
              reason: meta.reason || 'delay', // 'delay' | 'batch_cooldown'
              remainingSec,
              totalSec,
              minDelaySec: meta.minDelaySec || 5,
              maxDelaySec: meta.maxDelaySec || 10,
              batchSize: meta.batchSize || 0,
            }
          : null,
    });
  };

  if (totalMs >= 1000 && meta) {
    await sendCooldownTick(totalSec);
  }

  while (elapsed < totalMs) {
    if (controlState.stopped || controlState.wakeNow) {
      controlState.wakeNow = false;
      await sendCooldownTick(0);
      return;
    }
    while (controlState.paused && !controlState.stopped && !controlState.wakeNow) {
      await sleep(400);
    }
    if (controlState.stopped || controlState.wakeNow) {
      controlState.wakeNow = false;
      await sendCooldownTick(0);
      return;
    }
    const chunk = Math.min(stepMs, totalMs - elapsed);
    await sleep(chunk);
    elapsed += chunk;

    const remainingSec = Math.max(0, Math.ceil((totalMs - elapsed) / 1000));
    if (meta) {
      await sendCooldownTick(remainingSec);
    }

    // Light heartbeat every 15s keeps MV3 service worker alive during long delays
    if (elapsed % 15000 === 0 && dashboardTabId && runId) {
      try {
        await chrome.storage.local.get(QUEUE_KEY);
      } catch {
        // ignore
      }
    }
  }
  await sendCooldownTick(0);
}

async function getTrackedTabs() {
  const data = await chrome.storage.local.get(OPENED_TABS_KEY);
  return Array.isArray(data[OPENED_TABS_KEY]) ? data[OPENED_TABS_KEY] : [];
}

async function saveTrackedTabs(list) {
  await chrome.storage.local.set({ [OPENED_TABS_KEY]: list });
}

async function recordOpenedTab({ tabId, itemId = null, groupUrl, runId, scopeKey }) {
  const list = await getTrackedTabs();
  const filtered = list.filter((t) => t.tabId !== tabId);
  filtered.push({ tabId, itemId, groupUrl, runId, scopeKey, createdAt: Date.now() });
  await saveTrackedTabs(filtered);
}

async function closeTabsMatching(predicate) {
  const list = await getTrackedTabs();
  const remaining = [];
  for (const entry of list) {
    if (predicate(entry)) {
      try {
        await chrome.tabs.remove(entry.tabId);
      } catch {
        // Tab may already be closed by user
      }
    } else {
      remaining.push(entry);
    }
  }
  await saveTrackedTabs(remaining);
}

const DASHBOARD_URL_PATTERNS = [
  'http://localhost/*',
  'http://127.0.0.1/*',
  'https://localhost/*',
  'https://127.0.0.1/*',
  'https://*.pages.dev/*',
];

async function notifyDashboard(dashboardTabId, payload) {
  const notifiedIds = new Set();
  if (dashboardTabId) {
    notifiedIds.add(dashboardTabId);
    try {
      await chrome.tabs.sendMessage(dashboardTabId, {
        type: 'JOB_UPDATE',
        payload,
      });
    } catch {
      // Dashboard tab may have been closed or reloaded
    }
  }
  // Broadcast to ALL other open AP-FBD dashboard tabs for real-time sync
  try {
    const tabs = await chrome.tabs.query({ url: DASHBOARD_URL_PATTERNS });
    for (const tab of tabs) {
      if (tab.id && !notifiedIds.has(tab.id)) {
        chrome.tabs
          .sendMessage(tab.id, { type: 'JOB_UPDATE', payload })
          .catch(() => {});
      }
    }
  } catch {
    // ignore tab query errors
  }
  // Also broadcast to Extension Side Panel (if open)
  try {
    chrome.runtime.sendMessage({ type: 'JOB_UPDATE', payload }).catch(() => {});
  } catch {
    // ignore if no extension page listening
  }
}

async function waitForTabComplete(tabId, timeoutMs = 25000) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(listener);
      resolve(false);
    }, timeoutMs);

    function listener(updatedId, info) {
      if (updatedId === tabId && info.status === 'complete') {
        clearTimeout(timer);
        chrome.tabs.onUpdated.removeListener(listener);
        resolve(true);
      }
    }
    chrome.tabs.onUpdated.addListener(listener);
  });
}

async function sendExecuteWithInjectFallback(tabId, message) {
  try {
    return await chrome.tabs.sendMessage(tabId, message);
  } catch (err) {
    const msg = String(err?.message || '');
    if (msg.includes('Receiving end does not exist') || msg.includes('Could not establish connection')) {
      // Tab predates extension reload — inject content.js fresh and retry once!
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ['content.js'],
      });
      await sleep(300);
      return await chrome.tabs.sendMessage(tabId, message);
    }
    throw err;
  }
}

async function processQueue(job, dashboardTabId, preferredWindowId = null) {
  const {
    runId,
    scopeKey = `run:${runId}`,
    isRetry = false,
    promoteLive = false,
    reuseOpenTabs = false,
    preserveExistingTabs = false,
    locale = 'th',
    items = [],
    antiSpam = {},
    dryRun = true,
  } = job;

  const msg = {
    en: {
      stopped: 'Stopped by Kill-Switch',
      spam: 'Spam/Security dialog detected — Auto-Pause triggered',
      dryRun: 'Dry-Run Mode (Post button not clicked)',
      noComposer: 'Could not access group composer',
    },
    th: {
      stopped: 'หยุดโดย Kill-Switch',
      spam: 'ตรวจพบหน้าต่างเตือนสแปม/ความปลอดภัย — Auto-Pause ทำงาน',
      dryRun: 'Dry-Run Mode (ไม่ได้กดโพสต์จริง)',
      noComposer: 'ไม่สามารถเข้าถึงกล่องโพสต์ในกลุ่มได้',
    },
    lo: {
      stopped: 'ຢຸດໂດຍ Kill-Switch',
      spam: 'ກວດພົບໜ້າຕ່າງເຕືອນສະແປມ/ຄວາມປອດໄພ — Auto-Pause ເຮັດວຽກ',
      dryRun: 'Dry-Run Mode (ບໍ່ໄດ້ກົດໂພສຈິງ)',
      noComposer: 'ບໍ່ສາມາດເຂົ້າເຖິງກ່ອງໂພສໃນກຸ່ມໄດ້',
    },
  }[locale] || {
    stopped: 'หยุดโดย Kill-Switch',
    spam: 'ตรวจพบหน้าต่างเตือนสแปม/ความปลอดภัย — Auto-Pause ทำงาน',
    dryRun: 'Dry-Run Mode (ไม่ได้กดโพสต์จริง)',
    noComposer: 'ไม่สามารถเข้าถึงกล่องโพสต์ในกลุ่มได้',
  };
  controlState = {
    paused: false,
    stopped: false,
    consecutiveFailures: 0,
    skippedItemIds: new Set(),
    wakeNow: false,
    activeRunId: runId,
  };

  // Store only lightweight metadata so huge Local data: URLs never hit chrome.storage 10MB quota
  try {
    await chrome.storage.local.set({ [QUEUE_KEY]: sanitizeJobForStorage(job) });
  } catch (storageErr) {
    console.warn('[AP-FBD] storage.local metadata save skipped:', storageErr?.message);
  }

  // Recycle old tabs ONLY when starting a fresh full run (never on promote/reuse/preserveExistingTabs)
  const targetUrls = new Set(items.map((it) => it.group_url));
  if (!promoteLive && !reuseOpenTabs && !preserveExistingTabs) {
    if (isRetry) {
      await closeTabsMatching(
        (entry) =>
          (entry.scopeKey === scopeKey || entry.runId === runId) &&
          targetUrls.has(entry.groupUrl)
      );
    } else {
      await closeTabsMatching(
        (entry) => entry.scopeKey === scopeKey && targetUrls.has(entry.groupUrl)
      );
    }
  }

  const antiSpamEnabled = antiSpam.enabled !== false;
  const batchCooldownEnabled = antiSpam.batchCooldownEnabled !== false;
  const batchSize = Number(antiSpam.batchSize || 4);
  const cooldownMs = Number(antiSpam.cooldownMin || 15) * 60 * 1000;
  const autoStopOnError = antiSpam.autoStopOnError !== false;
  const maxFailures = autoStopOnError
    ? Number(antiSpam.killSwitchMaxFailures || 3)
    : Number.MAX_SAFE_INTEGER;

  const usedPromoteTabIds = new Set();
  for (let i = 0; i < items.length; i++) {
    const item = items[i];

    while (controlState.paused && !controlState.stopped) {
      await sleep(500);
    }

    if (controlState.stopped) {
      await notifyDashboard(dashboardTabId, {
        runId,
        itemId: item.id,
        requestId: item.requestId || job.requestId,
        itemStatus: 'skipped',
        errorNote: msg.stopped,
      });
      continue;
    }

    if (controlState.skippedItemIds.has(item.id)) {
      await notifyDashboard(dashboardTabId, {
        runId,
        itemId: item.id,
        requestId: item.requestId || job.requestId,
        itemStatus: 'skipped',
        errorNote: 'skipped_by_user',
      });
      continue;
    }

    await notifyDashboard(dashboardTabId, {
      runId,
      itemId: item.id,
      requestId: item.requestId || job.requestId,
      itemStatus: 'running',
    });

    const itemIsVideo = isVideoItem(item);

    try {
      let groupTabId = null;
      let groupWindowId = preferredWindowId || activeDashboardWindowId || null;
      let reusedExisting = false;

      if (promoteLive || reuseOpenTabs) {
        const tracked = await getTrackedTabs();
        const normUrl = (u) => String(u || '').replace(/\/+$/, '').toLowerCase();
        const targetNorm = normUrl(item.group_url);

        // 0) Exact match by ACTUAL composer dialog text across open Chrome tabs for this group URL
        if (item.rendered_text) {
          try {
            const openFbTabs = await chrome.tabs.query({
              url: ['*://*.facebook.com/groups/*'],
            });
            const candidates = openFbTabs.filter(
              (t) =>
                t.id &&
                !usedPromoteTabIds.has(t.id) &&
                normUrl(t.url).startsWith(targetNorm)
            );
            const matchedByText = await findBestMatchingOpenTab({
              candidateTabs: candidates,
              renderedText: item.rendered_text,
            });
            if (matchedByText?.id) {
              groupTabId = matchedByText.id;
              groupWindowId = matchedByText.windowId || groupWindowId;
              reusedExisting = true;
              usedPromoteTabIds.add(matchedByText.id);
              await recordOpenedTab({
                tabId: matchedByText.id,
                itemId: item.id,
                groupUrl: item.group_url,
                runId,
                scopeKey,
              });
              if (matchedByText.windowId) {
                await chrome.windows.update(matchedByText.windowId, { focused: true }).catch(() => {});
              }
              await chrome.tabs.update(matchedByText.id, { active: true });
            }
          } catch {
            // ignore text scan error and fall back to tracked tabId matching
          }
        }

        // 1) Exact match by itemId (distinguishes multiple templates on the same group!)
        let match = groupTabId
          ? null
          : tracked.find(
              (entry) =>
                entry.itemId &&
                item.id &&
                entry.itemId === item.id &&
                !usedPromoteTabIds.has(entry.tabId)
            );
        // 2) Fallback match by runId + groupUrl
        if (!groupTabId && !match) {
          match = tracked.find(
            (entry) =>
              entry.runId === runId &&
              normUrl(entry.groupUrl) === targetNorm &&
              !usedPromoteTabIds.has(entry.tabId)
          );
        }
        // 3) Fallback match by groupUrl only
        if (!groupTabId && !match) {
          match = tracked.find(
            (entry) =>
              normUrl(entry.groupUrl) === targetNorm &&
              !usedPromoteTabIds.has(entry.tabId)
          );
        }

        if (match?.tabId) {
          try {
            const existing = await chrome.tabs.get(match.tabId);
            if (existing?.id) {
              groupTabId = existing.id;
              groupWindowId = existing.windowId || groupWindowId;
              reusedExisting = true;
              usedPromoteTabIds.add(existing.id);
              if (existing.windowId) {
                await chrome.windows.update(existing.windowId, { focused: true }).catch(() => {});
              }
              await chrome.tabs.update(existing.id, { active: true });
            }
          } catch {
            // Tab was closed
          }
        }

        // 4) Last-resort fallback: scan currently open Chrome Facebook group tabs
        if (!groupTabId) {
          try {
            const openFbTabs = await chrome.tabs.query({
              url: ['*://*.facebook.com/groups/*'],
            });
            const foundOpen = openFbTabs.find(
              (t) =>
                t.id &&
                !usedPromoteTabIds.has(t.id) &&
                normUrl(t.url).startsWith(targetNorm)
            );
            if (foundOpen?.id) {
              groupTabId = foundOpen.id;
              groupWindowId = foundOpen.windowId || groupWindowId;
              reusedExisting = true;
              usedPromoteTabIds.add(foundOpen.id);
              if (foundOpen.windowId) {
                await chrome.windows.update(foundOpen.windowId, { focused: true }).catch(() => {});
              }
              await chrome.tabs.update(foundOpen.id, { active: true });
            }
          } catch {
            // ignore query error
          }
        }

        // For Promote to Live: NEVER open a brand-new tab & reload when no prepared tab exists — skip cleanly!
        if (!groupTabId && promoteLive) {
          await notifyDashboard(dashboardTabId, {
            runId,
            itemId: item.id,
            requestId: item.requestId || job.requestId,
            itemStatus: 'failed',
            needsReview: true,
            groupUrl: item.group_url,
            groupLabel: item.group_label,
            mediaKind: item.media_kind || (itemIsVideo ? 'video' : 'image'),
            errorNote: 'ready_tab_closed',
          });
          continue;
        }
      }

      if (!groupTabId) {
        // Open group tab inside the MAIN Chrome window alongside the Side Panel
        const createdTab = await getOrCreateMainWindowTab(item.group_url, preferredWindowId);
        groupTabId = createdTab.id;
        groupWindowId = createdTab.windowId || groupWindowId;
        await recordOpenedTab({
          tabId: groupTabId,
          itemId: item.id,
          groupUrl: item.group_url,
          runId,
          scopeKey,
        });
      }

      if (itemIsVideo) {
        activeVideoGuardState = {
          active: true,
          tabId: groupTabId,
          windowId: groupWindowId,
          runId,
          itemId: item.id,
          requestId: item.requestId || job.requestId,
          dashboardTabId,
          refocusCount: 0,
          forceStopped: false,
          tabSwitched: false,
        };
      } else {
        clearVideoGuardState();
      }

      if (reusedExisting) {
        await sleep(500);
      } else {
        await waitForTabComplete(groupTabId);
        await sleep(2500); // Allow React DOM inside Facebook Group to hydrate
      }

      if (controlState.stopped) {
        await notifyDashboard(dashboardTabId, {
          runId,
          runStatus: 'stopped',
          itemId: item.id,
          requestId: item.requestId || job.requestId,
          itemStatus: 'skipped',
          errorNote: 'stopped_by_user',
        });
        break;
      }

      if (activeVideoGuardState.forceStopped || activeVideoGuardState.tabSwitched) {
        throw new Error(
          activeVideoGuardState.forceStopped ? 'video_guard_force_stopped' : 'paused_tab_switched'
        );
      }

      const result = await sendExecuteWithInjectFallback(groupTabId, {
        type: 'EXECUTE_GROUP_POST',
        payload: {
          renderedText: item.rendered_text,
          media: item.media || [],
          mediaSource: item.mediaSource || job.mediaSource || 'local',
          hasVideo: itemIsVideo,
          submitExistingOnly: Boolean(reusedExisting && promoteLive),
          locale,
          auth: job.auth || null,
          dryRun: item.dryRun !== undefined ? Boolean(item.dryRun) : Boolean(dryRun),
        },
      });

      if (result?.forceStopped || activeVideoGuardState.forceStopped) {
        controlState.stopped = true;
        await notifyDashboard(dashboardTabId, {
          runId,
          runStatus: 'stopped',
          itemId: item.id,
          requestId: item.requestId || job.requestId,
          itemStatus: 'failed',
          errorNote: 'video_guard_force_stopped',
        });
        break;
      }

      if (activeVideoGuardState.tabSwitched) {
        controlState.stopped = true;
        break;
      }

      if (result?.spamDetected) {
        // Hard Pause immediately — NEVER auto-retry and NEVER continue to the next group item!
        controlState.paused = true;
        controlState.stopped = true;
        const ev = result.blockEvidence || {
          blocked: true,
          reason: 'spam_block',
          matched_text: msg.spam,
          group_url: item.group_url,
          timestamp: Date.now(),
        };
        const reasonCode = ev.reason || 'spam_block';
        const snippet = String(ev.matched_text || '').replace(/\|/g, ' ').slice(0, 180);
        await notifyDashboard(dashboardTabId, {
          runId,
          runStatus: 'paused',
          itemId: item.id,
          requestId: item.requestId || job.requestId,
          itemStatus: 'failed',
          blockedByFacebook: true,
          tabId: groupTabId,
          groupUrl: item.group_url,
          groupLabel: item.group_label,
          blockEvidence: {
            ...ev,
            group_url: ev.group_url || item.group_url,
            group_label: item.group_label || item.group_url,
            tabId: groupTabId,
            runId,
            itemId: item.id,
          },
          errorNote: `failed_blocked:${reasonCode}|${snippet}`,
        });
        break;
      }

      if (result?.ok) {
        controlState.consecutiveFailures = 0;
        await notifyDashboard(dashboardTabId, {
          runId,
          itemId: item.id,
          requestId: item.requestId || job.requestId,
          itemStatus: 'success',
          tabId: groupTabId,
          groupUrl: item.group_url,
          groupLabel: item.group_label,
          mediaKind: item.media_kind || (itemIsVideo ? 'video' : 'image'),
          errorNote: result.dryRun ? msg.dryRun : '',
        });
      } else if (result?.needsReview) {
        // Multi-Signal Readiness Gate failed -> do NOT force-click Submit; send to Needs Review Jump List!
        await notifyDashboard(dashboardTabId, {
          runId,
          itemId: item.id,
          requestId: item.requestId || job.requestId,
          itemStatus: 'failed',
          needsReview: true,
          tabId: groupTabId,
          groupUrl: item.group_url,
          groupLabel: item.group_label,
          mediaKind: item.media_kind || (itemIsVideo ? 'video' : 'image'),
          errorNote: result.error || 'readiness_timeout',
          signals: result.signals || null,
        });
      } else {
        throw new Error(result?.error || msg.noComposer);
      }
    } catch (err) {
      if (activeVideoGuardState.tabSwitched) {
        controlState.stopped = true;
        break;
      }
      controlState.consecutiveFailures += 1;
      await notifyDashboard(dashboardTabId, {
        runId,
        itemId: item.id,
        requestId: item.requestId || job.requestId,
        itemStatus: 'failed',
        errorNote: err.message,
      });

      if (controlState.consecutiveFailures >= maxFailures) {
        controlState.stopped = true;
        await notifyDashboard(dashboardTabId, {
          runId,
          runStatus: 'stopped',
        });
        break;
      }
    } finally {
      if (itemIsVideo && activeVideoGuardState.tabId) {
        chrome.tabs
          .sendMessage(activeVideoGuardState.tabId, { type: 'RELEASE_VIDEO_GUARD' })
          .catch(() => {});
      }
      clearVideoGuardState();
    }

    // Randomized Delay + Batch Cooldown before next group (interruptible by Now / Skip / Stop)
    // Skip delay immediately when resuming/recovering from an interrupted queue so it advances right away
    if (i < items.length - 1 && !controlState.stopped) {
      if (job.skipInitialDelay && i === 0) {
        continue;
      }
      if (antiSpam.skipCooldownOnResume && job.isResume) {
        await interruptibleSleep(300, dashboardTabId, runId, null);
        continue;
      }
      const nextItemId = items[i + 1]?.id || null;
      const minD = Math.max(5, Number(antiSpam.minDelaySec || 5));
      const maxD = Math.max(minD * 2, Number(antiSpam.maxDelaySec || minD * 2));
      if (!antiSpamEnabled) {
        await interruptibleSleep(350, dashboardTabId, runId, null);
      } else if (batchCooldownEnabled && (i + 1) % batchSize === 0) {
        await interruptibleSleep(Math.min(cooldownMs, 1000 * 60 * 20), dashboardTabId, runId, {
          nextItemId,
          reason: 'batch_cooldown',
          minDelaySec: minD,
          maxDelaySec: maxD,
          batchSize,
        });
      } else {
        await interruptibleSleep(randomBetween(minD, maxD), dashboardTabId, runId, {
          nextItemId,
          reason: 'delay',
          minDelaySec: minD,
          maxDelaySec: maxD,
          batchSize,
        });
      }
    }
  }

  if (!controlState.stopped) {
    await notifyDashboard(dashboardTabId, { runId, runStatus: 'completed' });
  }
  await chrome.storage.local.remove(QUEUE_KEY);
}

// Track Side Panel connection so closing/reloading it cleans up any orphaned lock/guard
let activeSidePanelPort = null;

chrome.runtime.onConnect.addListener((port) => {
  if (port.name === 'ap_fbd_sidepanel') {
    activeSidePanelPort = port;
    port.onDisconnect.addListener(() => {
      if (activeSidePanelPort === port) {
        activeSidePanelPort = null;
      }
      // Release orphaned Video Guard overlay so the user is never stuck if Side Panel closes/reloads
      if (activeVideoGuardState.active && activeVideoGuardState.tabId) {
        chrome.tabs
          .sendMessage(activeVideoGuardState.tabId, { type: 'RELEASE_VIDEO_GUARD' })
          .catch(() => {});
      }
      clearVideoGuardState();
      controlState.paused = false;
    });
  }
});

async function releaseAllActiveGuardsAndLocks(runId = null) {
  if (activeVideoGuardState.tabId) {
    chrome.tabs
      .sendMessage(activeVideoGuardState.tabId, { type: 'RELEASE_VIDEO_GUARD' })
      .catch(() => {});
  }
  clearVideoGuardState();
  controlState.paused = false;
  controlState.stopped = true;
  controlState.wakeNow = true;
  if (!runId) {
    pendingJobsQueue.length = 0;
    isQueueProcessing = false;
    controlState.activeRunId = null;
  }
  try {
    await chrome.storage.local.remove(QUEUE_KEY);
  } catch {
    // ignore
  }
}

function normalizeMatchText(raw) {
  return String(raw || '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function buildTextSignature(renderedText) {
  const norm = normalizeMatchText(renderedText);
  if (!norm) return '';
  // Use up to 3 distinctive fragments (unique numbers/codes + start/end) to match the exact composer tab
  return norm;
}

async function readComposerTextFromTab(tabId) {
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        const dialogs = Array.from(document.querySelectorAll('div[role="dialog"]'));
        for (const dlg of dialogs) {
          const tb = dlg.querySelector('div[role="textbox"][contenteditable="true"]');
          if (tb) {
            return (tb.innerText || tb.textContent || '').trim();
          }
        }
        return '';
      },
    });
    return normalizeMatchText(results?.[0]?.result || '');
  } catch {
    return '';
  }
}

function scoreTextMatch(composerText, targetText) {
  if (!composerText || !targetText) return 0;
  if (composerText === targetText) return 100;
  if (composerText.includes(targetText) || targetText.includes(composerText)) return 90;

  // Match distinctive tokens (4+ char numbers/hashtags/words like "7147", "7378", "#two", "#test")
  const targetTokens = Array.from(
    new Set(
      targetText
        .split(/\s+/)
        .map((w) => w.replace(/^[.,!?:;()]+|[.,!?:;()]+$/g, ''))
        .filter((w) => w.length >= 3)
    )
  );
  if (targetTokens.length === 0) return 0;
  let hits = 0;
  let uniqueNumberBonus = 0;
  for (const tok of targetTokens) {
    if (composerText.includes(tok)) {
      hits += 1;
      if (/^\d{3,}$/.test(tok)) uniqueNumberBonus += 2;
    }
  }
  return Math.round(((hits + uniqueNumberBonus) / (targetTokens.length + uniqueNumberBonus)) * 85);
}

async function findBestMatchingOpenTab({ candidateTabs, renderedText }) {
  if (!Array.isArray(candidateTabs) || candidateTabs.length === 0) return null;
  if (candidateTabs.length === 1 && !renderedText) return candidateTabs[0];

  const targetSig = buildTextSignature(renderedText);
  if (!targetSig) return candidateTabs[0];

  let bestTab = null;
  let bestScore = 0;
  for (const tab of candidateTabs) {
    if (!tab?.id) continue;
    const composerText = await readComposerTextFromTab(tab.id);
    const score = scoreTextMatch(composerText, targetSig);
    if (score > bestScore) {
      bestScore = score;
      bestTab = tab;
    }
  }
  return bestScore >= 40 ? bestTab : null;
}

async function handleControlCommand(payload) {
  const {
    command,
    runId,
    itemId,
    tabId,
    groupUrl,
    renderedText = '',
    allowReopen = false,
  } = payload || {};
  if (command === 'focus_tab') {
    const normUrl = (u) => String(u || '').replace(/\/+$/, '').toLowerCase();
    const targetNorm = normUrl(groupUrl);
    const tracked = await getTrackedTabs();

    const focusTabObj = async (t) => {
      if (t.windowId) {
        await chrome.windows.update(t.windowId, { focused: true }).catch(() => {});
      }
      await chrome.tabs.update(t.id, { active: true });
      return { ok: true, focused: true, tabId: t.id };
    };

    // Collect ALL currently open Chrome Facebook group tabs matching this URL
    let matchingOpenTabs = [];
    if (targetNorm) {
      try {
        const openTabs = await chrome.tabs.query({
          url: ['*://*.facebook.com/groups/*'],
        });
        matchingOpenTabs = openTabs.filter(
          (t) => t.id && normUrl(t.url).startsWith(targetNorm)
        );
      } catch {
        // ignore query errors
      }
    }

    // 1) If we have renderedText AND matching open tabs, match by ACTUAL composer dialog content!
    //    This guarantees multiple templates targeting the SAME Facebook group ALWAYS jump to the exact right tab.
    if (renderedText && matchingOpenTabs.length > 0) {
      const exactByText = await findBestMatchingOpenTab({
        candidateTabs: matchingOpenTabs,
        renderedText,
      });
      if (exactByText?.id) {
        if (itemId) {
          await recordOpenedTab({
            tabId: exactByText.id,
            itemId,
            groupUrl,
            runId,
            scopeKey: runId ? `run:${runId}` : 'manual',
          });
        }
        return await focusTabObj(exactByText);
      }
    }

    // 2) Try exact tracked match by itemId
    let targetTabId = tabId ? Number(tabId) : null;
    if (!targetTabId && itemId) {
      const byItem = tracked.find((entry) => entry.itemId === itemId);
      if (byItem?.tabId) targetTabId = Number(byItem.tabId);
    }

    // 3) Try focusing the explicit targetTabId if still alive
    if (targetTabId) {
      try {
        const existing = await chrome.tabs.get(targetTabId);
        if (existing?.id) {
          return await focusTabObj(existing);
        }
      } catch {
        // Tab was closed
      }
    }

    // 4) Fallback: pick matching open tab (avoiding jumping blindly to a tab with a different itemId)
    if (matchingOpenTabs.length > 0) {
      const unassigned = matchingOpenTabs.find((t) => {
        const rec = tracked.find((e) => e.tabId === t.id);
        return !rec?.itemId || rec.itemId === itemId;
      });
      return await focusTabObj(unassigned || matchingOpenTabs[0]);
    }

    // 5) Only create a new tab if explicitly requested (allowReopen === true)
    if (allowReopen && groupUrl) {
      const reopened = await getOrCreateMainWindowTab(groupUrl);
      return { ok: true, reopened: true, tabId: reopened?.id || null };
    }
    return { ok: false, error: 'tab_not_open' };
  }

  if (command === 'close_tabs' && runId) {
    await closeTabsMatching((entry) => entry.runId === runId);
    return;
  }

  if (command === 'reset_lock') {
    await releaseAllActiveGuardsAndLocks(null);
    return;
  }

  // If stopping a job that is still waiting in the FIFO queue, remove it cleanly
  if (command === 'stop' && runId && controlState.activeRunId !== runId) {
    const idx = pendingJobsQueue.findIndex((entry) => entry.job?.runId === runId);
    if (idx !== -1) {
      const [removed] = pendingJobsQueue.splice(idx, 1);
      await notifyDashboard(removed.dashboardTabId, {
        runId,
        runStatus: 'stopped',
      });
      for (const it of removed.job?.items || []) {
        await notifyDashboard(removed.dashboardTabId, {
          runId,
          itemId: it.id,
          requestId: it.requestId || removed.job?.requestId,
          itemStatus: 'skipped',
          errorNote: 'Stopped while queued',
        });
      }
      return;
    }
    // Stale/unknown runId stop request — always clear lock so next run on Web/Side Panel works immediately
    await releaseAllActiveGuardsAndLocks(null);
    return;
  }

  // Only affect controlState if targeting the active job (or no runId specified)
  if (runId && controlState.activeRunId && controlState.activeRunId !== runId) {
    return;
  }

  if (command === 'pause') controlState.paused = true;
  if (command === 'resume') {
    controlState.paused = false;
    controlState.stopped = false;
    controlState.wakeNow = true;
    activeVideoGuardState.active = false;
    activeVideoGuardState.forceStopped = false;
    // Never wipe/close active tabs or pending queues on resume!
  }
  if (command === 'stop') {
    await releaseAllActiveGuardsAndLocks(runId);
  }
  if (command === 'skip_item' && itemId) {
    controlState.skippedItemIds.add(itemId);
    controlState.wakeNow = true;
  }
  if (command === 'run_now') {
    controlState.paused = false;
    controlState.wakeNow = true;
  }
}

function enableSidePanelOnClick() {
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  }
}

enableSidePanelOnClick();

// On every browser startup, clear any leftover in-memory/storage queue state so
// reopening Chrome never falsely appears "still running" or auto-continues old jobs.
chrome.runtime.onStartup.addListener(async () => {
  enableSidePanelOnClick();
  try {
    pendingJobsQueue.length = 0;
    isQueueProcessing = false;
    controlState.activeRunId = null;
    controlState.paused = true;
    controlState.stopped = false;
    clearVideoGuardState();
    await chrome.storage.local.remove(QUEUE_KEY);
  } catch {
    // ignore
  }
});

chrome.runtime.onInstalled.addListener(async () => {
  enableSidePanelOnClick();
  try {
    const tabs = await chrome.tabs.query({
      url: [
        'http://localhost/*',
        'http://127.0.0.1/*',
        'https://localhost/*',
        'https://127.0.0.1/*',
        'https://*.pages.dev/*',
      ],
    });
    for (const tab of tabs) {
      if (tab.id) {
        chrome.scripting
          .executeScript({ target: { tabId: tab.id }, files: ['bridge.js'] })
          .catch(() => { });
      }
    }
  } catch {
    // ignore
  }
});

async function processGroupNameSync(payload, dashboardTabId) {
  const { items = [] } = payload || {};
  const notifySync = async (data) => {
    if (dashboardTabId) {
      try {
        await chrome.tabs.sendMessage(dashboardTabId, {
          type: 'GROUP_NAME_UPDATE',
          payload: data,
        });
      } catch {
        // ignore if dashboard closed
      }
    }
    try {
      chrome.runtime.sendMessage({ type: 'GROUP_NAME_UPDATE', payload: data }).catch(() => {});
    } catch {
      // ignore if side panel closed
    }
  };

  const usedPromoteTabIds = new Set();
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    let tempTabId = null;
    try {
      const created = await chrome.tabs.create({ url: item.url, active: false });
      tempTabId = created.id;
      await waitForTabComplete(tempTabId, 20000);
      await sleep(1800);

      let resolvedName = '';
      try {
        const res = await chrome.tabs.sendMessage(tempTabId, { type: 'READ_GROUP_NAME' });
        if (res?.ok && res.name) {
          resolvedName = res.name;
        }
      } catch {
        // Fallback: read tab.title directly if content script wasn't ready
      }

      if (!resolvedName && tempTabId) {
        try {
          const tabInfo = await chrome.tabs.get(tempTabId);
          resolvedName = String(tabInfo?.title || '')
            .replace(/^\(\d+\)\s*/, '')
            .replace(/\s*[|\-–]\s*Facebook.*$/i, '')
            .trim();
        } catch {
          // ignore
        }
      }

      await notifySync({
        id: item.id,
        url: item.url,
        name: resolvedName || '',
        ok: Boolean(resolvedName),
        done: i + 1,
        total: items.length,
      });
    } catch (err) {
      await notifySync({
        id: item.id,
        url: item.url,
        name: '',
        ok: false,
        error: err?.message || 'sync_failed',
        done: i + 1,
        total: items.length,
      });
    } finally {
      if (tempTabId) {
        try {
          await chrome.tabs.remove(tempTabId);
        } catch {
          // ignore
        }
      }
    }

    // Polite randomized delay between group name fetches
    if (i < items.length - 1) {
      await sleep(1500 + Math.floor(Math.random() * 1500));
    }
  }

  await notifySync({ finished: true, done: items.length, total: items.length });
}

let activeDashboardTabId = null;
const localMediaRequesterTabs = new Map(); // requestId -> groupTabId

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'GET_QUEUE_STATE') {
    sendResponse?.({
      ok: true,
      isQueueProcessing,
      activeRunId: controlState.activeRunId || null,
      paused: Boolean(controlState.paused),
      stopped: Boolean(controlState.stopped),
      pendingCount: pendingJobsQueue.length,
    });
    return true;
  }
  if (message?.type === 'FETCH_REMOTE_MEDIA') {
    const { url, isVideo, label } = message.payload || {};
    const timeoutMs = isVideo ? 60000 : 20000;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    fetch(url, { signal: controller.signal })
      .then(async (res) => {
        clearTimeout(timer);
        if (!res.ok) {
          sendResponse({ ok: false, error: `HTTP ${res.status}` });
          return;
        }
        const buf = await res.arrayBuffer();
        const bytes = new Uint8Array(buf);
        let binary = '';
        const chunkSize = 0x8000;
        for (let i = 0; i < bytes.length; i += chunkSize) {
          binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
        }
        const base64 = btoa(binary);
        const mimeType = res.headers.get('content-type') || (isVideo ? 'video/mp4' : 'image/png');
        sendResponse({ ok: true, base64, mimeType });
      })
      .catch((err) => {
        clearTimeout(timer);
        const isTimeout = err?.name === 'AbortError';
        sendResponse({
          ok: false,
          error: isTimeout
            ? `timeout_${timeoutMs / 1000}s`
            : err?.message || `fetch_failed (${label || url})`,
        });
      });
    return true;
  }
  if (message?.type === 'START_QUEUE') {
    if (sender.tab?.id) activeDashboardTabId = sender.tab.id;
    if (sender.tab?.windowId) activeDashboardWindowId = sender.tab.windowId;
    enqueueJob(message.payload, sender.tab?.id, sender.tab?.windowId || null);
    sendResponse?.({ ok: true });
    return true;
  } else if (message?.type === 'FORCE_STOP_VIDEO_GUARD') {
    activeVideoGuardState.forceStopped = true;
    activeVideoGuardState.active = false;
    controlState.stopped = true;
    controlState.wakeNow = true;
    const g = { ...activeVideoGuardState };
    if (g.runId && g.itemId) {
      notifyDashboard(g.dashboardTabId || activeDashboardTabId, {
        runId: g.runId,
        runStatus: 'stopped',
        itemId: g.itemId,
        requestId: g.requestId,
        itemStatus: 'failed',
        errorNote: 'video_guard_force_stopped',
      });
    }
    sendResponse?.({ ok: true });
    return true;
  } else if (message?.type === 'SYNC_GROUP_NAMES') {
    if (sender.tab?.id) activeDashboardTabId = sender.tab.id;
    processGroupNameSync(message.payload, sender.tab?.id);
    sendResponse?.({ ok: true });
    return true;
  } else if (message?.type === 'CONTROL_QUEUE') {
    handleControlCommand(message.payload);
    sendResponse?.({ ok: true });
    return true;
  } else if (message?.type === 'GET_LOCAL_MEDIA') {
    const { requestId, mediaId } = message.payload || {};
    if (requestId && sender.tab?.id) {
      localMediaRequesterTabs.set(requestId, sender.tab.id);
    }
    if (requestId && mediaId) {
      if (activeDashboardTabId) {
        chrome.tabs
          .sendMessage(activeDashboardTabId, {
            type: 'REQUEST_LOCAL_MEDIA',
            payload: { requestId, mediaId },
          })
          .catch(() => {});
      }
      // Also forward to Side Panel iframe if active
      try {
        chrome.runtime
          .sendMessage({
            type: 'REQUEST_LOCAL_MEDIA',
            payload: { requestId, mediaId },
          })
          .catch(() => {});
      } catch {
        // ignore
      }
    } else if (sender.tab?.id && requestId) {
      chrome.tabs
        .sendMessage(sender.tab.id, {
          type: 'LOCAL_MEDIA_CHUNK',
          payload: { requestId, error: 'dashboard_tab_unavailable' },
        })
        .catch(() => {});
    }
    sendResponse?.({ ok: true });
    return true;
  } else if (message?.type === 'LOCAL_MEDIA_CHUNK') {
    const { requestId, chunkIndex, totalChunks, error } = message.payload || {};
    const targetTab = localMediaRequesterTabs.get(requestId);
    if (targetTab) {
      chrome.tabs
        .sendMessage(targetTab, {
          type: 'LOCAL_MEDIA_CHUNK',
          payload: message.payload,
        })
        .catch(() => {});
      if (error || chunkIndex >= totalChunks - 1) {
        localMediaRequesterTabs.delete(requestId);
      }
    }
    sendResponse?.({ ok: true });
    return true;
  }
});

chrome.runtime.onMessageExternal.addListener((message, sender, sendResponse) => {
  if (message?.type === 'AP_FBO_PING') {
    sendResponse({
      ok: true,
      version: chrome.runtime.getManifest().version,
      extensionId: chrome.runtime.id,
    });
    return true;
  }
  if (message?.type === 'AP_FBO_START_QUEUE') {
    enqueueJob(message.payload, sender.tab?.id);
    sendResponse({ ok: true });
    return true;
  }
  if (message?.type === 'AP_FBO_CONTROL') {
    handleControlCommand(message.payload);
    sendResponse({ ok: true });
    return true;
  }
});
