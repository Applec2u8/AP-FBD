import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { purgeLocalMediaExcept } from '../utils/localMediaStore';

const AuthContext = createContext(null);

const PRESERVED_KEYS = new Set(['ap_fbo_locale_v1']);

export async function purgeClientCaches(keepUserId = null) {
  try {
    const keepPrefix = keepUserId ? `ap_fbd_u_${keepUserId}_` : null;
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || PRESERVED_KEYS.has(key)) continue;
      if (key.startsWith('ap_fbo_') || key.startsWith('ap_fbd_')) {
        if (!keepPrefix || !key.startsWith(keepPrefix)) {
          keysToRemove.push(key);
        }
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore storage errors
  }

  // Strictly isolate IndexedDB per user WITHOUT deleting the logged-in user's Local media on refresh
  try {
    if (keepUserId) {
      await purgeLocalMediaExcept(keepUserId);
    } else if (typeof indexedDB !== 'undefined' && typeof indexedDB.databases === 'function') {
      const dbs = await indexedDB.databases();
      for (const db of dbs) {
        if (db?.name) {
          indexedDB.deleteDatabase(db.name);
        }
      }
    }
  } catch {
    // ignore IndexedDB errors
  }
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(isSupabaseConfigured);
  const prevUserIdRef = useRef(null);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setAuthLoading(false);
      return;
    }

    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      const nextSession = data?.session || null;
      const nextUser = nextSession?.user || null;
      prevUserIdRef.current = nextUser?.id || null;
      if (nextUser?.id) {
        purgeClientCaches(nextUser.id);
      }
      setSession(nextSession);
      setUser(nextUser);
      setAuthLoading(false);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      const nextUser = nextSession?.user || null;
      const nextId = nextUser?.id || null;

      if (prevUserIdRef.current !== nextId) {
        purgeClientCaches(nextId);
        prevUserIdRef.current = nextId;
      }

      setSession(nextSession);
      setUser(nextUser);
      setAuthLoading(false);
    });

    return () => {
      mounted = false;
      subscription?.unsubscribe();
    };
  }, []);

  const signIn = useCallback(async (email, password) => {
    if (!supabase) throw new Error('Supabase is not configured');
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return data;
  }, []);

  const signUp = useCallback(async (email, password) => {
    if (!supabase) throw new Error('Supabase is not configured');
    const { data, error } = await supabase.auth.signUp({ email, password });
    if (error) throw error;
    return data;
  }, []);

  const resendConfirmationEmail = useCallback(async (email) => {
    if (!supabase) throw new Error('Supabase is not configured');
    const { data, error } = await supabase.auth.resend({
      type: 'signup',
      email,
    });
    if (error) throw error;
    return data;
  }, []);

  const signOut = useCallback(async () => {
    await purgeClientCaches(null);
    prevUserIdRef.current = null;
    if (supabase) {
      await supabase.auth.signOut();
    }
    setSession(null);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        authLoading,
        signIn,
        signUp,
        resendConfirmationEmail,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
