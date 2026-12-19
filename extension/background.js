/**
 * AP-FBO Background Service Worker (Queue Runner)
 * Stores active job queue in chrome.storage.local, opens/updates tabs sequentially,
 * honors randomized delays + batch cooldowns, and reports updates back to the Dashboard.
 */

const QUEUE_KEY = 'ap_fbo_active_queue';

let controlState = {
  paused: false,
  stopped: false,
  consecutiveFailures: 0,
};

function randomBetween(minSec, maxSec) {
  const min = Math.max(1, Number(minSec || 90));
  const max = Math.max(min, Number(maxSec || 210));
  return Math.floor((min + Math.random() * (max - min)) * 1000);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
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
  const { runId, items = [], antiSpam = {} } = job;
  controlState = { paused: false, stopped: false, consecutiveFailures: 0 };

  await chrome.storage.local.set({ [QUEUE_KEY]: job });

  let runnerTabId = null;
  const batchSize = Number(antiSpam.batchSize || 4);
  const cooldownMs = Number(antiSpam.cooldownMin || 15) * 60 * 1000;
  const maxFailures = Number(antiSpam.killSwitchMaxFailures || 3);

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
        errorNote: 'หยุดโดย Kill-Switch',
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
      if (!runnerTabId) {
        const createdTab = await chrome.tabs.create({ url: item.group_url, active: false });
        runnerTabId = createdTab.id;
      } else {
        await chrome.tabs.update(runnerTabId, { url: item.group_url });
      }

      await waitForTabComplete(runnerTabId);
      await sleep(2500); // Allow React DOM inside Facebook Group to hydrate

      const result = await chrome.tabs.sendMessage(runnerTabId, {
        type: 'EXECUTE_GROUP_POST',
        payload: {
          renderedText: item.rendered_text,
          media: item.media || [],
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
          errorNote: 'ตรวจพบหน้าต่างเตือนสแปม/ความปลอดภัย — Auto-Pause ทำงาน',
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
          errorNote: result.dryRun ? 'Dry-Run Mode (ไม่ได้กดโพสต์จริง)' : '',
        });
      } else {
        throw new Error(result?.error || 'ไม่สามารถเข้าถึงกล่องโพสต์ในกลุ่มได้');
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
      if ((i + 1) % batchSize === 0) {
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

chrome.runtime.onMessage.addListener((message, sender) => {
  if (message?.type === 'START_QUEUE') {
    processQueue(message.payload, sender.tab?.id);
  } else if (message?.type === 'CONTROL_QUEUE') {
    const cmd = message.payload?.command;
    if (cmd === 'pause') controlState.paused = true;
    if (cmd === 'resume') controlState.paused = false;
    if (cmd === 'stop') controlState.stopped = true;
  }
});
