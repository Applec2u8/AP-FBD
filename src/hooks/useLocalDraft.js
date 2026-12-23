import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../contexts/AuthContext';

export function useLocalDraft(baseKey, initialValue) {
  const { user } = useAuth();
  const userId = user?.id || 'anon';
  const storageKey = `ap_fbd_u_${userId}_${baseKey}`;
  const prevKeyRef = useRef(storageKey);

  const [value, setValue] = useState(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw !== null) {
        return JSON.parse(raw);
      }
    } catch {
      // ignore parse errors
    }
    return typeof initialValue === 'function' ? initialValue() : initialValue;
  });

  // Reload draft whenever user changes so accounts never leak drafts
  useEffect(() => {
    if (prevKeyRef.current === storageKey) return;
    prevKeyRef.current = storageKey;
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw !== null) {
        setValue(JSON.parse(raw));
        return;
      }
    } catch {
      // ignore
    }
    setValue(typeof initialValue === 'function' ? initialValue() : initialValue);
  }, [storageKey]);

  useEffect(() => {
    if (!user?.id) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(value));
    } catch {
      // ignore quota errors
    }
  }, [storageKey, value, user?.id]);

  return [value, setValue];
}
