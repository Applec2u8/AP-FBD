import { useEffect, useState, useCallback } from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';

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
  const [templates, setTemplates] = useState([]);
  const [categories, setCategories] = useState([]);
  const [groups, setGroups] = useState([]);
  const [relayRules, setRelayRules] = useState([]);
  const [jobRuns, setJobRuns] = useState([]);
  const [retryLogs, setRetryLogs] = useState([]);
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

    setIsLoading(true);
    setDbError(null);
    try {
      const [tplRes, catRes, grpRes, ruleRes, runRes, itemRes, retryRes] =
        await Promise.all([
          supabase.from('templates').select('*').order('updated_at', { ascending: false }),
          supabase.from('group_categories').select('*').order('created_at', { ascending: true }),
          supabase.from('facebook_groups').select('*').order('created_at', { ascending: true }),
          supabase.from('relay_rules').select('*').order('created_at', { ascending: false }),
          supabase.from('job_runs').select('*').order('created_at', { ascending: false }).limit(30),
          supabase.from('job_items').select('*').order('updated_at', { ascending: true }),
          supabase
            .from('job_item_retries')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(100),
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
  }, []);

  useEffect(() => {
    hydrateAppData();
  }, [hydrateAppData]);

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

      await hydrateAppData();
      return { ok: true, results };
    } catch (err) {
      const rawError = formatRawError(err);
      setSyncStatus('error');
      setDbError(rawError);
      return { ok: false, rawError };
    }
  }, [hydrateAppData]);

  const assertSupabase = () => {
    if (!isSupabaseConfigured || !supabase) {
      const msg = 'Supabase is not configured in .env.local';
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
  }, []);

  const deleteTemplate = useCallback(async (id) => {
    assertSupabase();
    const { error } = await supabase.from('templates').delete().eq('id', id);
    if (error) {
      setDbError(formatRawError(error));
      throw error;
    }
    setTemplates((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addCategory = useCallback(async (name) => {
    assertSupabase();
    const record = {
      id: crypto.randomUUID(),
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
  }, []);

  const deleteCategory = useCallback(async (id) => {
    assertSupabase();
    const { error } = await supabase.from('group_categories').delete().eq('id', id);
    if (error) {
      setDbError(formatRawError(error));
      throw error;
    }
    setCategories((prev) => prev.filter((c) => c.id !== id));
    setGroups((prev) => prev.filter((g) => g.category_id !== id));
  }, []);

  const addGroupsBulk = useCallback(async (categoryId, items) => {
    assertSupabase();
    const records = items.map((item) => ({
      id: crypto.randomUUID(),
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
  }, []);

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
  }, []);

  const deleteGroup = useCallback(async (id) => {
    assertSupabase();
    const { error } = await supabase.from('facebook_groups').delete().eq('id', id);
    if (error) {
      setDbError(formatRawError(error));
      throw error;
    }
    setGroups((prev) => prev.filter((g) => g.id !== id));
  }, []);

  const saveRelayRule = useCallback(async (rule) => {
    assertSupabase();
    const isNew = !rule.id;
    const record = {
      ...rule,
      id: rule.id || crypto.randomUUID(),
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
  }, []);

  const deleteRelayRule = useCallback(async (id) => {
    assertSupabase();
    const { error } = await supabase.from('relay_rules').delete().eq('id', id);
    if (error) {
      setDbError(formatRawError(error));
      throw error;
    }
    setRelayRules((prev) => prev.filter((r) => r.id !== id));
  }, []);

  const createJobRun = useCallback(
    async ({ relayRuleId = null, campaignTitle, items, initialStatus = 'running' }) => {
      assertSupabase();
      const runId = crypto.randomUUID();
      const now = new Date().toISOString();

      const { data: runData, error: runError } = await supabase
        .from('job_runs')
        .insert({
          id: runId,
          relay_rule_id: relayRuleId,
          campaign_title: campaignTitle,
          status: initialStatus,
          created_at: now,
        })
        .select()
        .single();

      if (runError) {
        setDbError(formatRawError(runError));
        throw runError;
      }

      const jobItemsPayload = items.map((item) => ({
        id: crypto.randomUUID(),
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
    []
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
  }, []);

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
  }, []);

  const logRetryAttempt = useCallback(
    async ({ jobItemId, requestId, attemptNo, payload, status, responseNote = '' }) => {
      assertSupabase();
      const record = {
        id: crypto.randomUUID(),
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
    []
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
  }, []);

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
    [jobRuns]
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
  }, [jobRuns, hydrateAppData]);

  return {
    templates,
    categories,
    groups,
    relayRules,
    jobRuns,
    retryLogs,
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
