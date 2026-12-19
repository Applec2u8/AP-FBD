import { useEffect, useState, useCallback } from 'react';

export function useExtensionBridge(onExtensionJobEvent) {
  const [connected, setConnected] = useState(false);
  const [extensionVersion, setExtensionVersion] = useState(null);

  const pingExtension = useCallback(() => {
    window.postMessage({ source: 'AP_FBO_DASHBOARD', type: 'AP_FBO_PING' }, '*');
    window.dispatchEvent(new CustomEvent('AP_FBO_PING'));
  }, []);

  useEffect(() => {
    function handleMessage(event) {
      if (event.source !== window) return;
      const data = event.data;
      if (!data || data.source !== 'AP_FBO_EXTENSION') return;

      if (data.type === 'AP_FBO_PONG') {
        setConnected(true);
        setExtensionVersion(data.version || '1.0.0');
      } else if (data.type === 'AP_FBO_JOB_UPDATE' && onExtensionJobEvent) {
        onExtensionJobEvent(data.payload);
      }
    }

    function handleCustomPong(event) {
      setConnected(true);
      setExtensionVersion(event.detail?.version || '1.0.0');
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

  const dispatchQueueToExtension = useCallback((jobPayload) => {
    window.postMessage(
      {
        source: 'AP_FBO_DASHBOARD',
        type: 'AP_FBO_START_QUEUE',
        payload: jobPayload,
      },
      '*'
    );
  }, []);

  const sendControlCommand = useCallback((command, runId) => {
    window.postMessage(
      {
        source: 'AP_FBO_DASHBOARD',
        type: 'AP_FBO_CONTROL',
        payload: { command, runId },
      },
      '*'
    );
  }, []);

  return {
    connected,
    extensionVersion,
    pingExtension,
    dispatchQueueToExtension,
    sendControlCommand,
  };
}
