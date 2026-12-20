import { useEffect, useState, useCallback } from 'react';

const EXT_ID_STORAGE_KEY = 'ap_fbo_custom_extension_id';

export function useExtensionBridge(onExtensionJobEvent) {
  const [connected, setConnected] = useState(false);
  const [extensionVersion, setExtensionVersion] = useState(null);
  const [detectedExtensionId, setDetectedExtensionId] = useState(null);
  const [customExtensionId, setCustomExtensionIdState] = useState(() => {
    try {
      return localStorage.getItem(EXT_ID_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });

  const setCustomExtensionId = useCallback((id) => {
    const trimmed = (id || '').trim();
    setCustomExtensionIdState(trimmed);
    try {
      if (trimmed) localStorage.setItem(EXT_ID_STORAGE_KEY, trimmed);
      else localStorage.removeItem(EXT_ID_STORAGE_KEY);
    } catch {
      // ignore
    }
  }, []);

  const pingExtension = useCallback(() => {
    // 1. Primary: window.postMessage via bridge.js (no hardcoded ID needed)
    window.postMessage({ source: 'AP_FBO_DASHBOARD', type: 'AP_FBO_PING' }, '*');
    window.dispatchEvent(new CustomEvent('AP_FBO_PING'));

    // 2. Optional fallback: externally_connectable using user-configured Extension ID
    if (customExtensionId && window.chrome?.runtime?.sendMessage) {
      try {
        window.chrome.runtime.sendMessage(
          customExtensionId,
          { type: 'AP_FBO_PING' },
          (res) => {
            if (window.chrome?.runtime?.lastError) return;
            if (res?.ok) {
              setConnected(true);
              setExtensionVersion(res.version || '1.0.1');
              setDetectedExtensionId(res.extensionId || customExtensionId);
            }
          }
        );
      } catch {
        // ignore external messaging errors
      }
    }
  }, [customExtensionId]);

  useEffect(() => {
    function handleMessage(event) {
      if (event.source !== window) return;
      const data = event.data;
      if (!data || data.source !== 'AP_FBO_EXTENSION') return;

      if (data.type === 'AP_FBO_PONG') {
        setConnected(true);
        setExtensionVersion(data.version || '1.0.1');
        if (data.extensionId) setDetectedExtensionId(data.extensionId);
      } else if (data.type === 'AP_FBO_JOB_UPDATE' && onExtensionJobEvent) {
        onExtensionJobEvent(data.payload);
      }
    }

    function handleCustomPong(event) {
      setConnected(true);
      setExtensionVersion(event.detail?.version || '1.0.1');
      if (event.detail?.extensionId) setDetectedExtensionId(event.detail.extensionId);
    }

    window.addEventListener('message', handleMessage);
    window.addEventListener('AP_FBO_PONG', handleCustomPong);

    pingExtension();
    const interval = setInterval(pingExtension, 4000);

    return () => {
      window.removeEventListener('message', handleMessage);
      window.removeEventListener('AP_FBO_PONG', handleCustomPong);
      clearInterval(interval);
    };
  }, [pingExtension, onExtensionJobEvent]);

  const dispatchQueueToExtension = useCallback(
    (jobPayload) => {
      window.postMessage(
        {
          source: 'AP_FBO_DASHBOARD',
          type: 'AP_FBO_START_QUEUE',
          payload: jobPayload,
        },
        '*'
      );
      if (customExtensionId && window.chrome?.runtime?.sendMessage) {
        try {
          window.chrome.runtime.sendMessage(customExtensionId, {
            type: 'AP_FBO_START_QUEUE',
            payload: jobPayload,
          });
        } catch {
          // ignore
        }
      }
    },
    [customExtensionId]
  );

  const sendControlCommand = useCallback(
    (command, runId) => {
      window.postMessage(
        {
          source: 'AP_FBO_DASHBOARD',
          type: 'AP_FBO_CONTROL',
          payload: { command, runId },
        },
        '*'
      );
      if (customExtensionId && window.chrome?.runtime?.sendMessage) {
        try {
          window.chrome.runtime.sendMessage(customExtensionId, {
            type: 'AP_FBO_CONTROL',
            payload: { command, runId },
          });
        } catch {
          // ignore
        }
      }
    },
    [customExtensionId]
  );

  return {
    connected,
    extensionVersion,
    detectedExtensionId,
    customExtensionId,
    setCustomExtensionId,
    pingExtension,
    dispatchQueueToExtension,
    sendControlCommand,
  };
}
