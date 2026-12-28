// Scoped per-user Job Queue for DB-First Device/License Identity background cascades.
// Calls Supabase Edge Function `cascade-device-identity` first, with a safe client-side
// DB fallback if the Edge Function has not been deployed yet.
// Tracks `previous_alias`, `previous_license`, `affected_ids`, `failed_ids`, and `snapshots`
// so partial/failed jobs can be RESUMED (remaining IDs only) or ROLLED BACK cleanly.

import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { resolveBrowserBrandKey } from './deviceIdentity';

const JOB_LOG_STORAGE_KEY = 'ap_fbd_cascade_job_logs_v1';

const listeners = new Set();
const jobs = new Map(); // jobId -> job snapshot
const runningScopes = new Map(); // `${userId}:${scope}` -> Promise

// Restore any incomplete/error job logs from localStorage on load
function loadPersistedJobLogs() {
  if (typeof localStorage === 'undefined') return;
  try {
    const raw = localStorage.getItem(JOB_LOG_STORAGE_KEY);
    if (!raw) return;
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return;
    for (const j of list) {
      if (j?.id && (j.status === 'error' || j.status === 'partial')) {
        jobs.set(j.id, j);
      }
    }
  } catch {
    // ignore storage parse errors
  }
}

function persistJobLogs() {
  if (typeof localStorage === 'undefined') return;
  try {
    const resumable = Array.from(jobs.values()).filter(
      (j) => j.status === 'error' || j.status === 'partial'
    );
    // Keep lightweight metadata (limit snapshots to avoid quota issues)
    const trimmed = resumable.slice(0, 10);
    localStorage.setItem(JOB_LOG_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore quota errors
  }
}

loadPersistedJobLogs();

function emit() {
  persistJobLogs();
  const snapshot = getCascadeJobs();
  for (const fn of listeners) {
    try {
      fn(snapshot);
    } catch {
      // ignore listener errors
    }
  }
}

export function subscribeCascadeJobs(listener) {
  listeners.add(listener);
  listener(getCascadeJobs());
  return () => listeners.delete(listener);
}

export function getCascadeJobs() {
  return Array.from(jobs.values()).sort((a, b) => b.createdAt - a.createdAt);
}

export function dismissCascadeJob(jobId) {
  if (jobs.delete(jobId)) {
    emit();
  }
}

export function isCascadeScopeRunning(userId, scope = 'templates') {
  const key = `${userId || 'guest'}:${scope}`;
  return runningScopes.has(key);
}

function isLocalItem(item) {
  const srcType = String(item?.source_type || item?.source || '').toLowerCase();
  if (srcType === 'url' || srcType === 'mega' || srcType === 'cloud') return false;
  const url = String(item?.url || '');
  if (
    srcType !== 'local' &&
    (url.startsWith('http://') || url.startsWith('https://'))
  ) {
    return false;
  }
  return srcType === 'local' || url.startsWith('local://');
}

async function runFallbackDbCascade({
  userId,
  mode = 'apply',
  identity,
  previousAlias = '',
  previousLicense = '',
  includeUntagged = false,
  onlyTemplateIds = null,
  rollbackSnapshots = [],
  onProgress,
}) {
  if (!userId || !isSupabaseConfigured || !supabase) {
    return {
      ok: true,
      partial: false,
      totalTemplates: 0,
      updatedTemplates: 0,
      updatedMediaItems: 0,
      affected_ids: [],
      failed_ids: [],
      snapshots: [],
    };
  }

  if (mode === 'rollback') {
    const snaps = Array.isArray(rollbackSnapshots) ? rollbackSnapshots : [];
    const restoredIds = [];
    const failedIds = [];
    onProgress?.(0, Math.max(snaps.length, 1));
    for (let i = 0; i < snaps.length; i++) {
      const snap = snaps[i];
      if (!snap?.template_id || !Array.isArray(snap.media)) continue;
      const { error: updError } = await supabase
        .from('templates')
        .update({ media: snap.media })
        .eq('id', snap.template_id)
        .eq('user_id', userId);
      if (updError) {
        failedIds.push(String(snap.template_id));
      } else {
        restoredIds.push(String(snap.template_id));
      }
      onProgress?.(i + 1, Math.max(snaps.length, 1));
    }
    return {
      ok: failedIds.length === 0,
      partial: restoredIds.length > 0 && failedIds.length > 0,
      mode: 'rollback',
      restoredIds,
      failed_ids: failedIds,
      totalTemplates: snaps.length,
      updatedTemplates: restoredIds.length,
      updatedMediaItems: 0,
      affected_ids: restoredIds,
      snapshots: [],
    };
  }

  let query = supabase.from('templates').select('id, media').eq('user_id', userId);
  if (mode === 'resume' && Array.isArray(onlyTemplateIds) && onlyTemplateIds.length > 0) {
    query = query.in('id', onlyTemplateIds);
  }

  const { data: templates, error } = await query;

  if (error) {
    return {
      ok: false,
      partial: false,
      error: error.message,
      affected_ids: [],
      failed_ids: Array.isArray(onlyTemplateIds) ? [...onlyTemplateIds] : [],
      snapshots: [],
    };
  }

  const rows = templates || [];
  const total = rows.length;
  onProgress?.(0, Math.max(total, 1));

  const targetBrowserKey = resolveBrowserBrandKey(identity.browser_key);
  const targetDeviceId = String(identity.device_id || '').trim();
  const prevAliasLower = String(previousAlias || '').trim().toLowerCase();
  const affectedIds = [];
  const failedIds = [];
  const snapshots = [];
  let updatedMediaItems = 0;
  let untaggedSkippedCount = 0;

  const { data: browserIdentities } = await supabase
    .from('browser_device_identities')
    .select('origin_hint, device_alias')
    .eq('user_id', userId)
    .eq('browser_key', targetBrowserKey);

  const knownAliases = new Set(
    (browserIdentities || [])
      .map((r) => String(r.device_alias || '').trim().toLowerCase())
      .filter(Boolean)
  );
  if (prevAliasLower) knownAliases.add(prevAliasLower);

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const media = Array.isArray(row.media) ? row.media : [];
    let changed = false;
    let rowCount = 0;

    const nextMedia = media.map((rawItem) => {
      if (!rawItem || !isLocalItem(rawItem)) return rawItem;

      const rawBrowserHint =
        rawItem.origin_browser_key || rawItem.origin_browser_short || rawItem.origin_browser || '';
      const itemBrowserKey = rawBrowserHint ? resolveBrowserBrandKey(rawBrowserHint) : '';
      const itemDeviceId = String(rawItem.origin_device_id || rawItem.identity_id || '').trim();
      const itemAlias = String(rawItem.origin_device_alias || '').trim().toLowerCase();
      const itemLicense = String(rawItem.origin_license || '').trim();

      if (!itemBrowserKey && !itemDeviceId) {
        if (!includeUntagged) {
          untaggedSkippedCount += 1;
          return rawItem;
        }
      } else {
        // STRICT cross-browser guard: NEVER overwrite a file belonging to a different browser!
        if (itemBrowserKey !== targetBrowserKey) return rawItem;
        if (itemDeviceId && targetDeviceId && itemDeviceId !== targetDeviceId) {
          const isKnownAliasForThisBrowser = Boolean(itemAlias && knownAliases.has(itemAlias));
          const singleIdentityForBrowser = (browserIdentities || []).length <= 1;
          if (!isKnownAliasForThisBrowser && !singleIdentityForBrowser) return rawItem;
        }
      }

      const alreadyUpToDate =
        itemBrowserKey === targetBrowserKey &&
        (!targetDeviceId || itemDeviceId === targetDeviceId) &&
        String(rawItem.origin_device_alias || '').trim() === identity.device_alias &&
        itemLicense === identity.origin_license &&
        String(rawItem.origin_browser_short || '').trim() === identity.browser_short_name;

      if (alreadyUpToDate) return rawItem;

      changed = true;
      rowCount += 1;
      return {
        ...rawItem,
        origin_device_id: targetDeviceId || itemDeviceId || undefined,
        origin_browser: rawItem.origin_browser || identity.browser_display_name,
        origin_browser_key: itemBrowserKey || targetBrowserKey,
        origin_browser_short: rawItem.origin_browser_short || identity.browser_short_name,
        origin_device_alias: identity.device_alias,
        origin_license: identity.origin_license,
      };
    });

    if (changed) {
      const { error: updError } = await supabase
        .from('templates')
        .update({ media: nextMedia })
        .eq('id', row.id)
        .eq('user_id', userId);
      if (updError) {
        failedIds.push(String(row.id));
      } else {
        affectedIds.push(String(row.id));
        snapshots.push({ template_id: String(row.id), media });
        updatedMediaItems += rowCount;
      }
    }

    onProgress?.(i + 1, Math.max(total, 1));
  }

  // Also cascade owner tag inside job_runs.campaign_title (`· [Browser • OldAlias]`)
  let updatedJobRuns = 0;
  const ownerMarkerRe = /\s*·\s*\[([^\]•|]+?)\s*•\s*([^\]]+?)\]\s*$/;
  const { data: userRuns } = await supabase
    .from('job_runs')
    .select('id, campaign_title')
    .eq('user_id', userId);
  for (const runRow of userRuns || []) {
    const title = String(runRow.campaign_title || '');
    const m = title.match(ownerMarkerRe);
    if (!m) continue;
    const runBrowserKey = resolveBrowserBrandKey(m[1]);
    const runAlias = String(m[2] || '').trim().toLowerCase();
    if (runBrowserKey !== targetBrowserKey) continue;
    if (runAlias === identity.device_alias.toLowerCase()) continue;
    if (prevAliasLower && runAlias !== prevAliasLower && !knownAliases.has(runAlias)) continue;
    const nextTitle = title.replace(ownerMarkerRe, ` · [${m[1].trim()} • ${identity.device_alias}]`);
    const { error: runUpdErr } = await supabase
      .from('job_runs')
      .update({ campaign_title: nextTitle })
      .eq('id', runRow.id)
      .eq('user_id', userId);
    if (!runUpdErr) updatedJobRuns += 1;
  }

  return {
    ok: failedIds.length === 0,
    partial: affectedIds.length > 0 && failedIds.length > 0,
    mode,
    previous_alias: previousAlias,
    previous_license: previousLicense,
    totalTemplates: total,
    updatedTemplates: affectedIds.length,
    updatedJobRuns,
    updatedMediaItems,
    untaggedSkippedCount,
    affected_ids: affectedIds,
    failed_ids: failedIds,
    snapshots,
  };
}

function executeScopedJob({
  jobId,
  userId,
  scope,
  mode,
  identity,
  previousAlias = '',
  previousLicense = '',
  onlyTemplateIds = null,
  rollbackSnapshots = [],
}) {
  const scopeKey = `${userId}:${scope}`;
  const prevPromise = runningScopes.get(scopeKey) || Promise.resolve();

  const runPromise = prevPromise
    .catch(() => {})
    .then(async () => {
      const updateJob = (patch) => {
        const cur = jobs.get(jobId);
        if (!cur) return;
        jobs.set(jobId, { ...cur, ...patch });
        emit();
      };

      updateJob({ status: 'running', mode, error: null });

      let result = null;
      let executionMode = 'edge_function';
      let fallbackReason = '';
      try {
        const { data, error } = await supabase.functions.invoke('cascade-device-identity', {
          body: {
            mode,
            device_id: identity?.device_id,
            browser_key: identity?.browser_key,
            browser_display_name: identity?.browser_display_name,
            browser_short_name: identity?.browser_short_name,
            device_alias: identity?.device_alias,
            origin_license: identity?.origin_license,
            previous_alias: previousAlias,
            previous_license: previousLicense,
            include_untagged: false,
            only_template_ids: onlyTemplateIds || undefined,
            rollback_snapshots: mode === 'rollback' ? rollbackSnapshots : undefined,
          },
        });
        if (!error && data && typeof data.ok === 'boolean') {
          result = data;
        } else {
          executionMode = 'fallback';
          fallbackReason = error?.message || data?.error || 'Edge Function unavailable';
        }
      } catch (err) {
        executionMode = 'fallback';
        fallbackReason = err?.message || 'Edge Function unreachable';
      }

      if (!result) {
        updateJob({ executionMode: 'fallback', fallbackReason });
        result = await runFallbackDbCascade({
          userId,
          mode,
          identity,
          previousAlias,
          previousLicense,
          includeUntagged: false,
          onlyTemplateIds,
          rollbackSnapshots,
          onProgress: (completed, total) => {
            updateJob({ completed, total: Math.max(total, 1) });
          },
        });
      } else {
        updateJob({ executionMode: 'edge_function', fallbackReason: '' });
      }

      const cur = jobs.get(jobId) || {};
      const mergedAffected = Array.from(
        new Set([...(cur.affectedIds || []), ...(result?.affected_ids || [])])
      );
      const mergedSnapshots = (() => {
        const map = new Map();
        for (const s of [...(cur.snapshots || []), ...(result?.snapshots || [])]) {
          if (s?.template_id && !map.has(s.template_id)) {
            map.set(s.template_id, s);
          }
        }
        return Array.from(map.values());
      })();
      const failedIds = Array.isArray(result?.failed_ids) ? result.failed_ids : [];
      const finalTotal = Math.max(result?.totalTemplates || cur.total || 0, 1);

      if (!result?.ok) {
        updateJob({
          status: result?.partial ? 'partial' : 'error',
          completed: mergedAffected.length || 0,
          total: finalTotal,
          updatedTemplates: mergedAffected.length,
          updatedMediaItems: (cur.updatedMediaItems || 0) + (result?.updatedMediaItems || 0),
          affectedIds: mergedAffected,
          failedIds,
          snapshots: mergedSnapshots,
          error:
            result?.error ||
            (failedIds.length > 0
              ? `${failedIds.length} template(s) failed`
              : 'Cascade failed'),
        });
      } else {
        updateJob({
          status: mode === 'rollback' ? 'rolled_back' : 'done',
          executionMode,
          fallbackReason,
          completed: finalTotal,
          total: finalTotal,
          updatedTemplates:
            mode === 'rollback' ? result?.updatedTemplates || 0 : mergedAffected.length,
          updatedMediaItems:
            (cur.updatedMediaItems || 0) +
            (result?.updated_count ?? result?.updatedMediaItems ?? 0),
          untaggedSkippedCount: result?.untaggedSkippedCount || 0,
          matchedMediaCount: result?.matched_media_count ?? null,
          skippedReasons: result?.skipped_reasons || null,
          affectedIds: mode === 'rollback' ? [] : mergedAffected,
          failedIds: [],
          snapshots: mode === 'rollback' ? [] : mergedSnapshots,
          error: null,
        });

        // Keep visible longer (8s) so fast jobs can still be inspected clearly
        setTimeout(() => {
          jobs.delete(jobId);
          emit();
        }, 8000);
      }

      // Notify App / useAppData to re-sync templates from DB
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('ap-fbd:identity-cascade-done', {
            detail: { userId, scope, mode, identity, result },
          })
        );
      }

      return result;
    })
    .finally(() => {
      if (runningScopes.get(scopeKey) === runPromise) {
        runningScopes.delete(scopeKey);
      }
    });

  runningScopes.set(scopeKey, runPromise);
  return runPromise;
}

export function enqueueIdentityCascadeJob({
  userId,
  scope = 'templates',
  identity,
  previousAlias = '',
  previousLicense = '',
}) {
  if (!userId || !isSupabaseConfigured || !supabase || !identity) {
    return Promise.resolve({ ok: true, skipped: true });
  }

  const jobId = `cascade-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  jobs.set(jobId, {
    id: jobId,
    userId,
    scope,
    mode: 'apply',
    label: `${identity.browser_short_name} • ${identity.device_alias}`,
    identity,
    previousAlias,
    previousLicense: previousLicense || identity.origin_license || '',
    status: 'queued',
    completed: 0,
    total: 1,
    updatedTemplates: 0,
    updatedMediaItems: 0,
    affectedIds: [],
    failedIds: [],
    snapshots: [],
    error: null,
    createdAt: Date.now(),
  });
  emit();

  return executeScopedJob({
    jobId,
    userId,
    scope,
    mode: 'apply',
    identity,
    previousAlias,
    previousLicense: previousLicense || identity.origin_license || '',
  });
}

export function resumeCascadeJob(jobId) {
  const job = jobs.get(jobId);
  if (!job || !job.userId || !job.identity) return Promise.resolve({ ok: false });
  return executeScopedJob({
    jobId,
    userId: job.userId,
    scope: job.scope || 'templates',
    mode: 'resume',
    identity: job.identity,
    previousAlias: job.previousAlias || '',
    previousLicense: job.previousLicense || '',
    onlyTemplateIds: job.failedIds?.length ? job.failedIds : null,
  });
}

export function rollbackCascadeJob(jobId) {
  const job = jobs.get(jobId);
  if (!job || !job.userId || !job.snapshots?.length) {
    return Promise.resolve({ ok: false, error: 'No snapshots available' });
  }
  return executeScopedJob({
    jobId,
    userId: job.userId,
    scope: job.scope || 'templates',
    mode: 'rollback',
    identity: job.identity,
    previousAlias: job.previousAlias || '',
    previousLicense: job.previousLicense || '',
    rollbackSnapshots: job.snapshots,
  });
}
