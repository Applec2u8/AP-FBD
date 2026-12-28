/**
 * AP-FBD Dashboard <-> Extension Bridge (Content Script)
 * Relays messages between the Web Dashboard (window.postMessage) and background.js
 */
if (!window.__AP_FBO_BRIDGE_READY__) {
  window.__AP_FBO_BRIDGE_READY__ = true;

  const EXTENSION_VERSION = chrome.runtime.getManifest().version;
  const EXTENSION_ID = chrome.runtime.id;

  function postPong(queueState = null) {
    const payload = {
      source: 'AP_FBO_EXTENSION',
      type: 'AP_FBO_PONG',
      version: EXTENSION_VERSION,
      extensionId: EXTENSION_ID,
      queueState,
    };
    window.postMessage(payload, '*');
    window.dispatchEvent(
      new CustomEvent('AP_FBO_PONG', {
        detail: { version: EXTENSION_VERSION, extensionId: EXTENSION_ID, queueState },
      })
    );
  }

  function replyPong() {
    try {
      chrome.runtime.sendMessage({ type: 'GET_QUEUE_STATE' }, (resp) => {
        if (chrome.runtime.lastError || !resp?.ok) {
          postPong(null);
        } else {
          postPong({
            isQueueProcessing: Boolean(resp.isQueueProcessing),
            activeRunId: resp.activeRunId || null,
            paused: Boolean(resp.paused),
            stopped: Boolean(resp.stopped),
            pendingCount: Number(resp.pendingCount || 0),
          });
        }
      });
    } catch {
      postPong(null);
    }
  }

  // Announce presence immediately and once DOM is ready
  replyPong();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', replyPong);
  }

  window.addEventListener('AP_FBO_PING', () => {
    replyPong();
  });

  window.addEventListener('message', (event) => {
    if (event.source !== window || !event.data) return;
    if (event.data.source !== 'AP_FBO_DASHBOARD') return;

    if (event.data.type === 'AP_FBO_PING') {
      replyPong();
    } else if (event.data.type === 'AP_FBO_START_QUEUE') {
      const runId = event.data.payload?.runId;
      try {
        chrome.runtime.sendMessage(
          {
            type: 'START_QUEUE',
            payload: event.data.payload,
          },
          () => {
            if (chrome.runtime.lastError) {
              window.postMessage(
                {
                  source: 'AP_FBO_EXTENSION',
                  type: 'AP_FBO_JOB_UPDATE',
                  payload: {
                    runId,
                    runStatus: 'failed',
                    errorNote: `extension_bridge_error: ${chrome.runtime.lastError.message}`,
                  },
                },
                '*'
              );
            }
          }
        );
      } catch (err) {
        window.postMessage(
          {
            source: 'AP_FBO_EXTENSION',
            type: 'AP_FBO_JOB_UPDATE',
            payload: {
              runId,
              runStatus: 'failed',
              errorNote: `extension_bridge_error: ${err?.message || String(err)}`,
            },
          },
          '*'
        );
      }
    } else if (event.data.type === 'AP_FBO_CONTROL') {
      try {
        chrome.runtime.sendMessage({
          type: 'CONTROL_QUEUE',
          payload: event.data.payload,
        });
      } catch {
        // ignore
      }
    } else if (event.data.type === 'AP_FBO_SYNC_GROUP_NAMES') {
      try {
        chrome.runtime.sendMessage({
          type: 'SYNC_GROUP_NAMES',
          payload: event.data.payload,
        });
      } catch {
        // ignore
      }
    } else if (event.data.type === 'AP_FBO_LOCAL_MEDIA_CHUNK') {
      try {
        chrome.runtime.sendMessage({
          type: 'LOCAL_MEDIA_CHUNK',
          payload: event.data.payload,
        });
      } catch {
        // ignore
      }
    }
  });

  chrome.runtime.onMessage.addListener((message) => {
    if (message?.type === 'JOB_UPDATE') {
      window.postMessage(
        {
          source: 'AP_FBO_EXTENSION',
          type: 'AP_FBO_JOB_UPDATE',
          payload: message.payload,
        },
        '*'
      );
    } else if (message?.type === 'REQUEST_LOCAL_MEDIA') {
      window.postMessage(
        {
          source: 'AP_FBO_EXTENSION',
          type: 'AP_FBO_REQUEST_LOCAL_MEDIA',
          payload: message.payload,
        },
        '*'
      );
    } else if (message?.type === 'GROUP_NAME_UPDATE') {
      window.postMessage(
        {
          source: 'AP_FBO_EXTENSION',
          type: 'AP_FBO_GROUP_NAME_UPDATE',
          payload: message.payload,
        },
        '*'
      );
    }
  });
}
