/**
 * AP-FBD Background Service Worker (Queue Runner)
 * - Enforces Min >= 5s and Max = Min * 2 delay bounds
 * - Keeps opened Facebook Group tabs open after posting (both Dry-Run & Live)
 * - Recycles (closes) only old tabs belonging to the SAME scopeKey (template/rule) or retried group_url
 * - Supports manual `close_tabs` command for a specific runId
 */

const QUEUE_KEY = 'ap_fbo_active_queue';
const OPENED_TABS_KEY = 'ap_fbo_opened_tabs_v1';

let controlState = {
  paused: false,
  stopped: false,
  consecutiveFailures: 0,
};

function randomBetween(minSec, maxSec) {
  const min = Math.max(5, Number(minSec || 5));
  const max = Math.max(min * 2, Number(maxSec || min * 2));
  return Math.floor((min + Math.random() * (max - min)) * 1000);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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

async function notifyDashboard(dashboardTabId, payload) {
  if (!dashboardTabId) return;
  try {
    await chrome.tabs.sendMessage(dashboardTabId, {
      type: 'JOB_UPDATE',
      payload,
    });
  } catch {
    // Dashboard tab may have been closed or reloaded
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

async function processQueue(job, dashboardTabId) {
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
  controlState = { paused: false, stopped: false, consecutiveFailures: 0 };

  await chrome.storage.local.set({ [QUEUE_KEY]: job });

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

    await notifyDashboard(dashboardTabId, {
      runId,
      itemId: item.id,
      requestId: item.requestId || job.requestId,
      itemStatus: 'running',
    });

    try {
      // Open a dedicated tab for this group and KEEP IT OPEN after posting so user can inspect it
      const createdTab = await chrome.tabs.create({ url: item.group_url, active: false });
      const groupTabId = createdTab.id;
      await recordOpenedTab({
        tabId: groupTabId,
        groupUrl: item.group_url,
        runId,
        scopeKey,
      });

      await waitForTabComplete(groupTabId);
      await sleep(2500); // Allow React DOM inside Facebook Group to hydrate

      const result = await chrome.tabs.sendMessage(groupTabId, {
        type: 'EXECUTE_GROUP_POST',
        payload: {
          renderedText: item.rendered_text,
          media: item.media || [],
          dryRun: item.dryRun !== undefined ? Boolean(item.dryRun) : Boolean(dryRun),
        },
      });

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
    }

    // Randomized Delay + Batch Cooldown before next group
    if (i < items.length - 1 && !controlState.stopped) {
      if (!antiSpamEnabled) {
        await sleep(350);
      } else if (batchCooldownEnabled && (i + 1) % batchSize === 0) {
        await sleep(Math.min(cooldownMs, 1000 * 60 * 20));
      } else {
        await sleep(randomBetween(antiSpam.minDelaySec, antiSpam.maxDelaySec));
      }
    }
  }

  if (!controlState.stopped) {
    await notifyDashboard(dashboardTabId, { runId, runStatus: 'completed' });
  }
  await chrome.storage.local.remove(QUEUE_KEY);
}

async function handleControlCommand(payload) {
  const { command, runId } = payload || {};
  if (command === 'pause') controlState.paused = true;
  if (command === 'resume') controlState.paused = false;
  if (command === 'stop') controlState.stopped = true;
  if (command === 'close_tabs' && runId) {
    await closeTabsMatching((entry) => entry.runId === runId);
  }
}

chrome.runtime.onInstalled.addListener(async () => {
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

chrome.runtime.onMessage.addListener((message, sender) => {
  if (message?.type === 'START_QUEUE') {
    processQueue(message.payload, sender.tab?.id);
  } else if (message?.type === 'CONTROL_QUEUE') {
    handleControlCommand(message.payload);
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
    processQueue(message.payload, sender.tab?.id);
    sendResponse({ ok: true });
    return true;
  }
  if (message?.type === 'AP_FBO_CONTROL') {
    handleControlCommand(message.payload);
    sendResponse({ ok: true });
    return true;
  }
});
