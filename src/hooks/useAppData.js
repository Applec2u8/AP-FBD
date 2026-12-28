import { useEffect, useState, useCallback } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { formatTitleWithOwner, markRunOwnedByCurrentBrowser } from '../utils/runOwnership';
import { useAuth } from '../contexts/AuthContext';

function formatRawError(err) {
  if (!err) return 'Unknown error';
  if (typeof err === 'string') return err;
  return JSON.stringify(
    {
      message: err.message || String(err),
      code: err.code || null,
      details: err.details || null,
      hint: err.hint || null,
    },
    null,
    2
  );
}

export function useAppData() {
  const { user, authLoading } = useAuth();
  const userId = user?.id || null;

  const [templates, setTemplates] = useState([]);
  const [categories, setCategories] = useState([]);
  const [groups, setGroups] = useState([]);
  const [relayRules, setRelayRules] = useState([]);
  const [jobRuns, setJobRuns] = useState([]);
  const [retryLogs, setRetryLogs] = useState([]);
  const [storageSettings, setStorageSettings] = useState(null);
  const [syncStatus, setSyncStatus] = useState(
    isSupabaseConfigured ? 'connecting' : 'unconfigured'
  );
  const [dbError, setDbError] = useState(null);
  const [isLoading, setIsLoading] = useState(isSupabaseConfigured);

  const hydrateAppData = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) {
      setSyncStatus('unconfigured');
      setIsLoading(false);
      return;
    }

    if (authLoading) {
      return;
    }

    if (!userId) {
      // Strictly clear RAM cache when logged out or switching accounts
      setTemplates([]);
      setCategories([]);
      setGroups([]);
      setRelayRules([]);
      setJobRuns([]);
      setRetryLogs([]);
      setStorageSettings(null);
      setDbError(null);
      setIsLoading(false);
      try {
        const { error } = await supabase
          .from('templates')
          .select('id', { count: 'exact', head: true });
        if (error) {
          setSyncStatus('error');
          setDbError(formatRawError(error));
        } else {
          setSyncStatus('connected');
        }
      } catch (err) {
        setSyncStatus('error');
        setDbError(formatRawError(err));
      }
      return;
    }

    setIsLoading(true);
    setDbError(null);
    try {
      const [tplRes, catRes, grpRes, ruleRes, runRes, itemRes, retryRes, storageRes] =
        await Promise.all([
          supabase.from('templates').select('*').eq('user_id', userId).order('updated_at', { ascending: false }),
          supabase.from('group_categories').select('*').eq('user_id', userId).order('created_at', { ascending: true }),
          supabase.from('facebook_groups').select('*').eq('user_id', userId).order('created_at', { ascending: true }),
          supabase.from('relay_rules').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
          supabase.from('job_runs').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(30),
          supabase.from('job_items').select('*').eq('user_id', userId).order('updated_at', { ascending: true }),
          supabase
            .from('job_item_retries')
            .select('*')
            .eq('user_id', userId)
            .order('created_at', { ascending: false })
            .limit(100),
          supabase.from('user_storage_settings').select('*').eq('user_id', userId).maybeSingle(),
        ]);

      const tableErrors = [
        tplRes.error && { table: 'templates', error: tplRes.error },
        catRes.error && { table: 'group_categories', error: catRes.error },
        grpRes.error && { table: 'facebook_groups', error: grpRes.error },
        ruleRes.error && { table: 'relay_rules', error: ruleRes.error },
        runRes.error && { table: 'job_runs', error: runRes.error },
        itemRes.error && { table: 'job_items', error: itemRes.error },
        retryRes.error && { table: 'job_item_retries', error: retryRes.error },
      ].filter(Boolean);

      if (!tplRes.error) setTemplates(tplRes.data || []);
      if (!catRes.error) setCategories(catRes.data || []);
      if (!grpRes.error) setGroups(grpRes.data || []);
      if (!ruleRes.error) setRelayRules(ruleRes.data || []);

      if (!runRes.error) {
        const itemsByRun = (!itemRes.error ? itemRes.data || [] : []).reduce(
          (acc, item) => {
            acc[item.job_run_id] = acc[item.job_run_id] || [];
            acc[item.job_run_id].push(item);
            return acc;
          },
          {}
        );
        setJobRuns(
          (runRes.data || []).map((r) => ({ ...r, items: itemsByRun[r.id] || [] }))
        );
      }

      if (!retryRes.error) setRetryLogs(retryRes.data || []);
      if (!storageRes.error) setStorageSettings(storageRes.data || null);

      if (tableErrors.length > 0) {
        setSyncStatus('error');
        setDbError(JSON.stringify(tableErrors, null, 2));
      } else {
        setSyncStatus('connected');
      }
    } catch (err) {
      setSyncStatus('error');
      setDbError(formatRawError(err));
    } finally {
      setIsLoading(false);
    }
  }, [userId, authLoading]);

  useEffect(() => {
    hydrateAppData();
  }, [hydrateAppData]);

  // Live optimistic update when user renames device alias on HeaderBar (browser/device-scoped only)
  // + full DB re-sync when background cascade finishes.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onAliasUpdated = (ev) => {
      const id = ev?.detail?.identity;
      if (!id?.browser_key || !id?.device_alias) return;
      setTemplates((prev) =>
        prev.map((tpl) => {
          const media = Array.isArray(tpl.media) ? tpl.media : [];
          let changed = false;
          const nextMedia = media.map((m) => {
            if (!m) return m;
            const srcType = String(m.source_type || m.source || '').toLowerCase();
            if (srcType !== 'local') return m;
            const mBrowser = String(m.origin_browser_key || m.origin_browser_short || '').toLowerCase();
            if (!mBrowser || !mBrowser.includes(id.browser_key)) return m;
            if (m.origin_device_id && id.device_id && m.origin_device_id !== id.device_id) {
              return m;
            }
            changed = true;
            return {
              ...m,
              origin_device_id: m.origin_device_id || id.device_id,
              origin_device_alias: id.device_alias,
              origin_license: id.origin_license || m.origin_license,
            };
          });
          return changed ? { ...tpl, media: nextMedia } : tpl;
        })
      );
      // Also live-update owner badges on jobRuns (`· [Browser • OldAlias]` -> `· [Browser • NewAlias]`)
      // strictly for the same browser_key!
      const ownerRe = /\s*·\s*\[([^\]•|]+?)\s*•\s*([^\]]+?)\]\s*$/;
      setJobRuns((prev) =>
        prev.map((r) => {
          const title = String(r.campaign_title || '');
          const m = title.match(ownerRe);
          if (!m) return r;
          const runBrowser = m[1].trim().toLowerCase();
          if (!runBrowser.includes(id.browser_key)) return r;
          const nextTitle = title.replace(ownerRe, ` · [${m[1].trim()} • ${id.device_alias}]`);
          return nextTitle === title ? r : { ...r, campaign_title: nextTitle };
        })
      );
    };
    const onCascadeDone = () => {
      hydrateAppData();
    };
    window.addEventListener('ap-fbd:identity-alias-updated', onAliasUpdated);
    window.addEventListener('ap-fbd:identity-cascade-done', onCascadeDone);
    return () => {
      window.removeEventListener('ap-fbd:identity-alias-updated', onAliasUpdated);
      window.removeEventListener('ap-fbd:identity-cascade-done', onCascadeDone);
    };
  }, [hydrateAppData]);

  // Real-time sync across Web Dashboard tab & Extension Side Panel (strictly scoped by user_id)
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase || !userId) return;

    const channel = supabase
      .channel(`ap_fbd_realtime_${userId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'job_runs', filter: `user_id=eq.${userId}` },
        (payload) => {
          if (payload.eventType === 'INSERT' && payload.new) {
            setJobRuns((prev) => {
              if (prev.some((r) => r.id === payload.new.id)) return prev;
              return [{ ...payload.new, items: [] }, ...prev];
            });
          } else if (payload.eventType === 'UPDATE' && payload.new) {
            setJobRuns((prev) =>
              prev.map((r) => (r.id === payload.new.id ? { ...r, ...payload.new } : r))
            );
          } else if (payload.eventType === 'DELETE' && payload.old) {
            setJobRuns((prev) => prev.filter((r) => r.id !== payload.old.id));
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'job_items', filter: `user_id=eq.${userId}` },
        (payload) => {
          if (payload.eventType === 'INSERT' && payload.new) {
            setJobRuns((prev) =>
              prev.map((r) => {
                if (r.id !== payload.new.job_run_id) return r;
                if ((r.items || []).some((it) => it.id === payload.new.id)) return r;
                return { ...r, items: [...(r.items || []), payload.new] };
              })
            );
          } else if (payload.eventType === 'UPDATE' && payload.new) {
            setJobRuns((prev) =>
              prev.map((r) =>
                r.id !== payload.new.job_run_id
                  ? r
                  : {
                      ...r,
                      items: (r.items || []).map((it) =>
                        it.id === payload.new.id ? { ...it, ...payload.new } : it
                      ),
                    }
              )
            );
          } else if (payload.eventType === 'DELETE' && payload.old) {
            setJobRuns((prev) =>
              prev.map((r) => ({
                ...r,
                items: (r.items || []).filter((it) => it.id !== payload.old.id),
              }))
            );
          }
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'job_item_retries', filter: `user_id=eq.${userId}` },
        (payload) => {
          if (payload.eventType === 'INSERT' && payload.new) {
            setRetryLogs((prev) => {
              if (prev.some((l) => l.id === payload.new.id || l.request_id === payload.new.request_id)) {
                return prev;
              }
              return [payload.new, ...prev].slice(0, 100);
            });
          } else if (payload.eventType === 'UPDATE' && payload.new) {
            setRetryLogs((prev) =>
              prev.map((l) => (l.id === payload.new.id ? { ...l, ...payload.new } : l))
            );
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId]);

  // Cross-device / Side Panel fallback sync: poll queue tables lightly every 3s while visible
  // so mobile, other PCs, other browsers, and Side Panel always stay up-to-date even without Realtime publication.
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase || !userId) return;

    let cancelled = false;
    let inFlight = false;

    const syncQueues = async () => {
      if (cancelled || inFlight || document.visibilityState === 'hidden') return;
      inFlight = true;
      try {
        const [runRes, itemRes, retryRes] = await Promise.all([
          supabase
            .from('job_runs')
            .select('*')
            .eq('user_id', userId)
            .order('created_at', { ascending: false })
            .limit(30),
          supabase
            .from('job_items')
            .select('*')
            .eq('user_id', userId)
            .order('updated_at', { ascending: true }),
          supabase
            .from('job_item_retries')
            .select('*')
            .eq('user_id', userId)
            .order('created_at', { ascending: false })
            .limit(100),
        ]);

        if (cancelled) return;

        if (!runRes.error) {
          const itemsByRun = (!itemRes.error ? itemRes.data || [] : []).reduce(
            (acc, item) => {
              acc[item.job_run_id] = acc[item.job_run_id] || [];
              acc[item.job_run_id].push(item);
              return acc;
            },
            {}
          );
          setJobRuns(
            (runRes.data || []).map((r) => ({ ...r, items: itemsByRun[r.id] || [] }))
          );
        }

        if (!retryRes.error) {
          setRetryLogs(retryRes.data || []);
        }
      } catch {
        // ignore transient network errors during background sync
      } finally {
        inFlight = false;
      }
    };

    const intervalId = setInterval(syncQueues, 3000);
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        syncQueues();
      }
    };
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);

    return () => {
      cancelled = true;
      clearInterval(intervalId);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [userId]);

  const testDbConnection = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) {
      const msg = 'Supabase not configured: missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY / VITE_SUPABASE_PUBLISHABLE_KEY';
      setSyncStatus('unconfigured');
      setDbError(msg);
      return { ok: false, rawError: msg };
    }

    const tableNames = [
      'templates',
      'group_categories',
      'facebook_groups',
      'relay_rules',
      'job_runs',
      'job_items',
      'job_item_retries',
      'template_media_index',
      'user_storage_settings',
    ];

    try {
      const results = await Promise.all(
        tableNames.map(async (table) => {
          const { count, error } = await supabase
            .from(table)
            .select('*', { count: 'exact', head: true });
          return { table, count: count ?? 0, error };
        })
      );

      const failed = results.filter((r) => r.error);
      if (failed.length > 0) {
        const rawError = JSON.stringify(
          failed.map((f) => ({ table: f.table, error: f.error })),
          null,
          2
        );
        setSyncStatus('error');
        setDbError(rawError);
        return { ok: false, rawError, results };
      }

      setSyncStatus('connected');
      setDbError(null);
      if (userId) {
        await hydrateAppData();
      }
      return { ok: true, results };
    } catch (err) {
      const rawError = formatRawError(err);
      setSyncStatus('error');
      setDbError(rawError);
      return { ok: false, rawError };
    }
  }, [hydrateAppData, userId]);

  const assertSupabase = () => {
    if (!isSupabaseConfigured || !supabase) {
      const msg = 'Supabase is not configured in .env.local';
      setDbError(msg);
      throw new Error(msg);
    }
    if (!userId) {
      const msg = 'UNAUTHORIZED: Please sign in first';
      setDbError(msg);
      throw new Error(msg);
    }
  };

  const saveTemplate = useCallback(async (tpl) => {
    assertSupabase();
    const isNew = !tpl.id;
    const record = {
      ...tpl,
      id: tpl.id || crypto.randomUUID(),
      user_id: userId,
      media_source: tpl.media_source === 'cloud' ? 'cloud' : 'local',
      updated_at: new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from('templates')
      .upsert(record)
      .select()
      .single();

    if (error) {
      setDbError(formatRawError(error));
      throw error;
    }

    setTemplates((prev) =>
      isNew ? [data, ...prev] : prev.map((t) => (t.id === data.id ? data : t))
    );
    return data;
  }, [userId]);

  const deleteTemplate = useCallback(async (id) => {
    assertSupabase();
    const { error } = await supabase.from('templates').delete().eq('id', id);
    if (error) {
      setDbError(formatRawError(error));
      throw error;
    }
    setTemplates((prev) => prev.filter((t) => t.id !== id));
  }, [userId]);

  const addCategory = useCallback(async (name) => {
    assertSupabase();
    const record = {
      id: crypto.randomUUID(),
      user_id: userId,
      name: name.trim(),
      created_at: new Date().toISOString(),
    };
    const { data, error } = await supabase
      .from('group_categories')
      .insert(record)
      .select()
      .single();
    if (error) {
      setDbError(formatRawError(error));
      throw error;
    }
    setCategories((prev) => [...prev, data]);
    return data;
  }, [userId]);

  const deleteCategory = useCallback(async (id) => {
    assertSupabase();
    const { error } = await supabase.from('group_categories').delete().eq('id', id);
    if (error) {
      setDbError(formatRawError(error));
      throw error;
    }
    setCategories((prev) => prev.filter((c) => c.id !== id));
    setGroups((prev) => prev.filter((g) => g.category_id !== id));
  }, [userId]);

  const addGroupsBulk = useCallback(async (categoryId, items) => {
    assertSupabase();
    const records = items.map((item) => ({
      id: crypto.randomUUID(),
      user_id: userId,
      category_id: categoryId,
      url: item.url.trim(),
      label: item.label?.trim() || '',
      notes: item.notes?.trim() || '',
      requires_approval: Boolean(item.requires_approval),
      enabled: item.enabled !== false,
      created_at: new Date().toISOString(),
    }));
    if (records.length === 0) return [];

    const { data, error } = await supabase
      .from('facebook_groups')
      .insert(records)
      .select();
    if (error) {
      setDbError(formatRawError(error));
      throw error;
    }
    setGroups((prev) => [...prev, ...(data || records)]);
    return data || records;
  }, [userId]);

  const updateGroup = useCallback(async (group) => {
    assertSupabase();
    const { data, error } = await supabase
      .from('facebook_groups')
      .update(group)
      .eq('id', group.id)
      .select()
      .single();
    if (error) {
      setDbError(formatRawError(error));
      throw error;
    }
    setGroups((prev) => prev.map((g) => (g.id === group.id ? data : g)));
    return data;
  }, [userId]);

  const deleteGroup = useCallback(async (id) => {
    assertSupabase();
    const { error } = await supabase.from('facebook_groups').delete().eq('id', id);
    if (error) {
      setDbError(formatRawError(error));
      throw error;
    }
    setGroups((prev) => prev.filter((g) => g.id !== id));
  }, [userId]);

  const saveRelayRule = useCallback(async (rule) => {
    assertSupabase();
    const isNew = !rule.id;
    const record = {
      ...rule,
      id: rule.id || crypto.randomUUID(),
      user_id: userId,
      run_at: rule.schedule_type === 'now' ? null : (rule.run_at || null),
      created_at: rule.created_at || new Date().toISOString(),
    };
    const { data, error } = await supabase
      .from('relay_rules')
      .upsert(record)
      .select()
      .single();
    if (error) {
      setDbError(formatRawError(error));
      throw error;
    }
    setRelayRules((prev) =>
      isNew ? [data, ...prev] : prev.map((r) => (r.id === data.id ? data : r))
    );
    return data;
  }, [userId]);

  const deleteRelayRule = useCallback(async (id) => {
    assertSupabase();
    const { error } = await supabase.from('relay_rules').delete().eq('id', id);
    if (error) {
      setDbError(formatRawError(error));
      throw error;
    }
    setRelayRules((prev) => prev.filter((r) => r.id !== id));
  }, [userId]);

  const createJobRun = useCallback(
    async ({ relayRuleId = null, campaignTitle, items, initialStatus = 'running' }) => {
      assertSupabase();
      const runId = crypto.randomUUID();
      const now = new Date().toISOString();
      const taggedTitle = formatTitleWithOwner(campaignTitle, userId);

      const { data: runData, error: runError } = await supabase
        .from('job_runs')
        .insert({
          id: runId,
          user_id: userId,
          relay_rule_id: relayRuleId,
          campaign_title: taggedTitle,
          status: initialStatus,
          created_at: now,
        })
        .select()
        .single();

      if (runError) {
        setDbError(formatRawError(runError));
        throw runError;
      }

      markRunOwnedByCurrentBrowser(runId);

      const jobItemsPayload = items.map((item) => ({
        id: crypto.randomUUID(),
        user_id: userId,
        job_run_id: runId,
        group_url: item.group_url,
        group_label: item.group_label || '',
        rendered_text: item.rendered_text,
        status: item.status || 'pending',
        error_note: item.error_note || '',
        updated_at: now,
      }));

      let insertedItems = [];
      if (jobItemsPayload.length > 0) {
        const { data: itemsData, error: itemsError } = await supabase
          .from('job_items')
          .insert(jobItemsPayload)
          .select();
        if (itemsError) {
          setDbError(formatRawError(itemsError));
          throw itemsError;
        }
        insertedItems = itemsData || jobItemsPayload;
      }

      const runRecord = { ...runData, items: insertedItems };
      setJobRuns((prev) => [runRecord, ...prev]);
      return runRecord;
    },
    [userId]
  );

  const updateJobRunStatus = useCallback(async (runId, status) => {
    assertSupabase();
    const { error } = await supabase
      .from('job_runs')
      .update({ status })
      .eq('id', runId);
    if (error) {
      setDbError(formatRawError(error));
      throw error;
    }
    setJobRuns((prev) => prev.map((r) => (r.id === runId ? { ...r, status } : r)));
  }, [userId]);

  const updateJobItemStatus = useCallback(async (runId, itemId, status, errorNote = '') => {
    assertSupabase();
    const updated_at = new Date().toISOString();
    const { error } = await supabase
      .from('job_items')
      .update({ status, error_note: errorNote, updated_at })
      .eq('id', itemId);
    if (error) {
      setDbError(formatRawError(error));
      throw error;
    }
    setJobRuns((prev) =>
      prev.map((r) => {
        if (r.id !== runId) return r;
        return {
          ...r,
          items: r.items.map((it) =>
            it.id === itemId ? { ...it, status, error_note: errorNote, updated_at } : it
          ),
        };
      })
    );
  }, [userId]);

  const logRetryAttempt = useCallback(
    async ({ jobItemId, requestId, attemptNo, payload, status, responseNote = '' }) => {
      assertSupabase();
      const record = {
        id: crypto.randomUUID(),
        user_id: userId,
        attempt_no: attemptNo,
        job_item_id: jobItemId,
        request_id: requestId,
        payload,
        status,
        response_note: responseNote,
        created_at: new Date().toISOString(),
      };
      const { data, error } = await supabase
        .from('job_item_retries')
        .insert(record)
        .select()
        .single();
      if (error) {
        setDbError(formatRawError(error));
        throw error;
      }
      setRetryLogs((prev) => [data, ...prev]);
      return data;
    },
    [userId]
  );

  const updateRetryAttempt = useCallback(async (requestId, { status, responseNote }) => {
    assertSupabase();
    const { data, error } = await supabase
      .from('job_item_retries')
      .update({ status, response_note: responseNote })
      .eq('request_id', requestId)
      .select();
    if (error) {
      setDbError(formatRawError(error));
      throw error;
    }
    setRetryLogs((prev) =>
      prev.map((log) =>
        log.request_id === requestId
          ? { ...log, status, response_note: responseNote }
          : log
      )
    );
    return data;
  }, [userId]);

  const deleteJobRuns = useCallback(
    async (runIds) => {
      assertSupabase();
      const ids = (runIds || []).filter(Boolean);
      if (ids.length === 0) return;

      const removedItemIds = new Set(
        jobRuns
          .filter((r) => ids.includes(r.id))
          .flatMap((r) => (r.items || []).map((it) => it.id))
      );

      const { data, error } = await supabase
        .from('job_runs')
        .delete()
        .in('id', ids)
        .select('id');

      if (error) {
        setDbError(formatRawError(error));
        throw error;
      }

      if (!data || data.length === 0) {
        const msg =
          'ลบใน Supabase ไม่สำเร็จ (0 rows deleted — กรุณาตรวจสอบ RLS DELETE policy ของตาราง job_runs)';
        setDbError(msg);
        throw new Error(msg);
      }

      const deletedIds = new Set(data.map((d) => d.id));
      setJobRuns((prev) => prev.filter((r) => !deletedIds.has(r.id)));
      setRetryLogs((prev) => prev.filter((l) => !removedItemIds.has(l.job_item_id)));
    },
    [jobRuns, userId]
  );

  const clearAllJobRuns = useCallback(async () => {
    assertSupabase();
    const currentIds = jobRuns.map((r) => r.id);
    if (currentIds.length === 0) {
      setJobRuns([]);
      setRetryLogs([]);
      return;
    }

    const { data, error } = await supabase
      .from('job_runs')
      .delete()
      .in('id', currentIds)
      .select('id');

    if (error) {
      setDbError(formatRawError(error));
      throw error;
    }

    if (!data || data.length === 0) {
      const msg =
        'เคลียร์ใน Supabase ไม่สำเร็จ (0 rows deleted — กรุณาตรวจสอบ RLS DELETE policy ของตาราง job_runs)';
      setDbError(msg);
      throw new Error(msg);
    }

    const deletedIds = new Set(data.map((d) => d.id));
    setJobRuns((prev) => prev.filter((r) => !deletedIds.has(r.id)));
    if (deletedIds.size === currentIds.length) {
      setRetryLogs([]);
    } else {
      await hydrateAppData();
    }
  }, [jobRuns, hydrateAppData, userId]);

  return {
    templates,
    categories,
    groups,
    relayRules,
    jobRuns,
    retryLogs,
    storageSettings,
    syncStatus,
    dbError,
    isLoading,
    reloadAll: hydrateAppData,
    hydrateAppData,
    testDbConnection,
    saveTemplate,
    deleteTemplate,
    addCategory,
    deleteCategory,
    addGroupsBulk,
    updateGroup,
    deleteGroup,
    saveRelayRule,
    deleteRelayRule,
    createJobRun,
    updateJobRunStatus,
    updateJobItemStatus,
    logRetryAttempt,
    updateRetryAttempt,
    deleteJobRuns,
    clearAllJobRuns,
  };
}
