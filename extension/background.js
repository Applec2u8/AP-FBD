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

  pendingJobsQueue.push({ job, dashboardTabId, windowId: preferredWindowId });

  if (isQueueProcessing) {
    // Tell Dashboard this job is queued behind the currently active job
    await notifyDashboard(dashboardTabId, {
      runId: job.runId,
      runStatus: 'pending',
    });
    return;
  }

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

async function recordOpenedTab({ tabId, groupUrl, runId, scopeKey }) {
  const list = await getTrackedTabs();
  const filtered = list.filter((t) => t.tabId !== tabId);
  filtered.push({ tabId, groupUrl, runId, scopeKey, createdAt: Date.now() });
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

async function processQueue(job, dashboardTabId, preferredWindowId = null) {
  const {
    runId,
    scopeKey = `run:${runId}`,
    isRetry = false,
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

  // Recycle old tabs ONLY for the same template/rule/retry group_url before opening new ones
  const targetUrls = new Set(items.map((it) => it.group_url));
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

  const antiSpamEnabled = antiSpam.enabled !== false;
  const batchCooldownEnabled = antiSpam.batchCooldownEnabled !== false;
  const batchSize = Number(antiSpam.batchSize || 4);
  const cooldownMs = Number(antiSpam.cooldownMin || 15) * 60 * 1000;
  const autoStopOnError = antiSpam.autoStopOnError !== false;
  const maxFailures = autoStopOnError
    ? Number(antiSpam.killSwitchMaxFailures || 3)
    : Number.MAX_SAFE_INTEGER;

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
      // Open group tab inside the MAIN Chrome window alongside the Side Panel
      const createdTab = await getOrCreateMainWindowTab(item.group_url, preferredWindowId);
      const groupTabId = createdTab.id;
      await recordOpenedTab({
        tabId: groupTabId,
        groupUrl: item.group_url,
        runId,
        scopeKey,
      });

      if (itemIsVideo) {
        activeVideoGuardState = {
          active: true,
          tabId: groupTabId,
          windowId: createdTab.windowId || preferredWindowId || activeDashboardWindowId || null,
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

      await waitForTabComplete(groupTabId);
      await sleep(2500); // Allow React DOM inside Facebook Group to hydrate

      if (activeVideoGuardState.forceStopped || activeVideoGuardState.tabSwitched) {
        throw new Error(
          activeVideoGuardState.forceStopped ? 'video_guard_force_stopped' : 'paused_tab_switched'
        );
      }

      const result = await chrome.tabs.sendMessage(groupTabId, {
        type: 'EXECUTE_GROUP_POST',
        payload: {
          renderedText: item.rendered_text,
          media: item.media || [],
          mediaSource: item.mediaSource || job.mediaSource || 'local',
          hasVideo: itemIsVideo,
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
        break;
      }

      if (result?.spamDetected) {
        controlState.stopped = true;
        await notifyDashboard(dashboardTabId, {
          runId,
          runStatus: 'stopped',
          itemId: item.id,
          requestId: item.requestId || job.requestId,
          itemStatus: 'failed',
          errorNote: msg.spam,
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
          errorNote: result.dryRun ? msg.dryRun : '',
        });
      } else {
        throw new Error(result?.error || msg.noComposer);
      }
    } catch (err) {
      if (activeVideoGuardState.tabSwitched) {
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
    if (i < items.length - 1 && !controlState.stopped) {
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

async function handleControlCommand(payload) {
  const { command, runId, itemId } = payload || {};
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
  if (command === 'resume') controlState.paused = false;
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
