/**
 * AP-FBD Dashboard <-> Extension Bridge (Content Script)
 * Relays messages between the Web Dashboard (window.postMessage) and background.js
 */
if (!window.__AP_FBO_BRIDGE_READY__) {
  window.__AP_FBO_BRIDGE_READY__ = true;

  const EXTENSION_VERSION = chrome.runtime.getManifest().version;
  const EXTENSION_ID = chrome.runtime.id;

  function replyPong() {
    window.postMessage(
      {
        source: 'AP_FBO_EXTENSION',
        type: 'AP_FBO_PONG',
        version: EXTENSION_VERSION,
        extensionId: EXTENSION_ID,
      },
      '*'
    );
    window.dispatchEvent(
      new CustomEvent('AP_FBO_PONG', {
        detail: { version: EXTENSION_VERSION, extensionId: EXTENSION_ID },
      })
    );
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
      chrome.runtime.sendMessage({
        type: 'START_QUEUE',
        payload: event.data.payload,
      });
    } else if (event.data.type === 'AP_FBO_CONTROL') {
      chrome.runtime.sendMessage({
        type: 'CONTROL_QUEUE',
        payload: event.data.payload,
      });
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
    }
  });
}
