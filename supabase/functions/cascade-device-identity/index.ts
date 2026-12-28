import { corsHeaders, authenticateRequest } from '../_shared/mega.ts';

interface RollbackSnapshot {
  template_id: string;
  media: Record<string, unknown>[];
}

interface CascadePayload {
  mode?: 'apply' | 'resume' | 'rollback';
  device_id?: string;
  browser_key?: string;
  browser_display_name?: string;
  browser_short_name?: string;
  device_alias?: string;
  origin_license?: string;
  previous_alias?: string;
  previous_license?: string;
  include_untagged?: boolean;
  only_template_ids?: string[];
  rollback_snapshots?: RollbackSnapshot[];
}

function isLocalMediaItem(item: Record<string, unknown>): boolean {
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

function resolveBrowserKey(raw: unknown): string {
  const s = String(raw || '')
    .toLowerCase()
    .replace(/[\s_-]+/g, '');
  if (!s) return '';
  if (s.includes('samsung') || s.includes('samsungbrowser')) return 'samsung';
  if (s.includes('edge') || s.includes('msedge') || s.includes('edgios') || s.includes('edga') || s.includes('edg')) return 'edge';
  if (s.includes('brave')) return 'brave';
  if (s.includes('firefox') || s.includes('fxios') || s.includes('fx')) return 'firefox';
  if (s.includes('opera') || s.includes('opr') || s.includes('opt')) return 'opera';
  if (s.includes('chrome') || s.includes('googlechrome') || s.includes('crios') || s.includes('chromium')) {
    return 'chrome';
  }
  if (s.includes('safari')) return 'safari';
  return s;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const { user, supabaseAdmin } = await authenticateRequest(req);
    const body = (await req.json()) as CascadePayload;
    const mode = body.mode || 'apply';

    // Mode: ROLLBACK — restore original media arrays from snapshots strictly scoped to user.id
    if (mode === 'rollback') {
      const snapshots = Array.isArray(body.rollback_snapshots) ? body.rollback_snapshots : [];
      if (snapshots.length === 0) {
        return new Response(
          JSON.stringify({ ok: false, error: 'rollback_snapshots is empty' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const restoredIds: string[] = [];
      const failedIds: string[] = [];

      for (const snap of snapshots) {
        if (!snap?.template_id || !Array.isArray(snap.media)) continue;
        const { error: updError } = await supabaseAdmin
          .from('templates')
          .update({ media: snap.media })
          .eq('id', snap.template_id)
          .eq('user_id', user.id);
        if (updError) {
          failedIds.push(snap.template_id);
        } else {
          restoredIds.push(snap.template_id);
        }
      }

      return new Response(
        JSON.stringify({
          ok: failedIds.length === 0,
          partial: restoredIds.length > 0 && failedIds.length > 0,
          mode: 'rollback',
          restoredIds,
          failed_ids: failedIds,
          totalTemplates: snapshots.length,
          updatedTemplates: restoredIds.length,
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Mode: APPLY / RESUME
    const targetBrowserKey = resolveBrowserKey(body.browser_key);
    const targetDeviceId = String(body.device_id || '').trim();
    const deviceAlias = String(body.device_alias || '').trim().slice(0, 24);
    const browserDisplay = String(body.browser_display_name || targetBrowserKey).trim();
    const browserShort = String(body.browser_short_name || browserDisplay).trim();
    const originLicense = String(body.origin_license || '').trim();
    const previousAlias = String(body.previous_alias || '').trim().toLowerCase();
    const previousLicense = String(body.previous_license || '').trim();
    const includeUntagged = Boolean(body.include_untagged);
    const onlyIds =
      mode === 'resume' && Array.isArray(body.only_template_ids) && body.only_template_ids.length > 0
        ? new Set(body.only_template_ids.map(String))
        : null;

    if (!targetBrowserKey || !deviceAlias) {
      return new Response(
        JSON.stringify({ error: 'browser_key and device_alias are required' }),
        { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    // Sweep templates belonging strictly to this authenticated user
    let query = supabaseAdmin
      .from('templates')
      .select('id, media')
      .eq('user_id', user.id);

    if (onlyIds) {
      query = query.in('id', Array.from(onlyIds));
    }

    const { data: templates, error: loadError } = await query;

    if (loadError) {
      return new Response(JSON.stringify({ error: loadError.message }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const rows = templates || [];
    const affectedIds: string[] = [];
    const failedIds: string[] = [];
    const snapshots: RollbackSnapshot[] = [];
    const sampleKeys: Array<{ browser_key: string; device_id: string; has_license: boolean }> = [];
    let updatedMediaItems = 0;
    let matchedMediaCount = 0;
    let untaggedSkippedCount = 0;
    const skippedReasons = {
      other_browser: 0,
      other_device: 0,
      missing_key: 0,
      already_current: 0,
    };

    // Look up whether this user has multiple distinct origins/identities for the same browser_key
    // so we can distinguish a genuinely different machine from an old/reset localStorage device_id.
    const { data: browserIdentities } = await supabaseAdmin
      .from('browser_device_identities')
      .select('origin_hint, device_alias')
      .eq('user_id', user.id)
      .eq('browser_key', targetBrowserKey);

    const knownAliases = new Set(
      (browserIdentities || [])
        .map((r: Record<string, unknown>) => String(r.device_alias || '').trim().toLowerCase())
        .filter(Boolean)
    );
    if (previousAlias) knownAliases.add(previousAlias);

    for (const row of rows) {
      const media = Array.isArray(row.media) ? (row.media as Record<string, unknown>[]) : [];
      if (media.length === 0) continue;

      let changed = false;
      let rowUpdatedCount = 0;
      const nextMedia = media.map((rawItem: Record<string, unknown>) => {
        if (!rawItem || !isLocalMediaItem(rawItem)) return rawItem;

        const rawBrowserHint =
          rawItem.origin_browser_key || rawItem.origin_browser_short || rawItem.origin_browser || '';
        const itemBrowserKey = rawBrowserHint ? resolveBrowserKey(rawBrowserHint) : '';
        const itemDeviceId = String(rawItem.origin_device_id || rawItem.identity_id || '').trim();
        const itemAlias = String(rawItem.origin_device_alias || '').trim().toLowerCase();
        const itemLicense = String(rawItem.origin_license || '').trim();

        if (sampleKeys.length < 10) {
          sampleKeys.push({
            browser_key: itemBrowserKey || '(empty)',
            device_id: itemDeviceId ? itemDeviceId.slice(0, 8) : '(empty)',
            has_license: Boolean(itemLicense),
          });
        }

        // Untouched/untagged legacy item: NEVER sweep automatically unless explicitly opted in
        if (!itemBrowserKey && !itemDeviceId) {
          if (!includeUntagged) {
            untaggedSkippedCount += 1;
            skippedReasons.missing_key += 1;
            return rawItem;
          }
        } else {
          // STRICT cross-browser guard: NEVER overwrite a file belonging to a different browser!
          if (itemBrowserKey !== targetBrowserKey) {
            skippedReasons.other_browser += 1;
            return rawItem;
          }
          // Same user_id + same normalized browser_key:
          // If itemDeviceId differs from targetDeviceId, check if it matches a known/previous alias
          // for this user+browser (e.g. localStorage reset or origin change). If not, still reconcile
          // when this user only has <= 1 distinct browser_device_identities row for this browser_key.
          if (itemDeviceId && targetDeviceId && itemDeviceId !== targetDeviceId) {
            const isKnownAliasForThisBrowser = Boolean(itemAlias && knownAliases.has(itemAlias));
            const singleIdentityForBrowser = (browserIdentities || []).length <= 1;
            if (!isKnownAliasForThisBrowser && !singleIdentityForBrowser) {
              skippedReasons.other_device += 1;
              return rawItem;
            }
          }
        }

        matchedMediaCount += 1;

        const alreadyUpToDate =
          itemBrowserKey === targetBrowserKey &&
          (!targetDeviceId || itemDeviceId === targetDeviceId) &&
          String(rawItem.origin_device_alias || '').trim() === deviceAlias &&
          itemLicense === originLicense &&
          String(rawItem.origin_browser_short || '').trim() === browserShort;

        if (alreadyUpToDate) {
          skippedReasons.already_current += 1;
          return rawItem;
        }

        changed = true;
        rowUpdatedCount += 1;
        return {
          ...rawItem,
          origin_device_id: targetDeviceId || itemDeviceId || undefined,
          origin_browser: rawItem.origin_browser || browserDisplay,
          origin_browser_key: itemBrowserKey || targetBrowserKey,
          origin_browser_short: rawItem.origin_browser_short || browserShort,
          origin_device_alias: deviceAlias,
          origin_license: originLicense,
        };
      });

      if (changed) {
        const { error: updError } = await supabaseAdmin
          .from('templates')
          .update({ media: nextMedia })
          .eq('id', row.id)
          .eq('user_id', user.id);

        if (updError) {
          failedIds.push(String(row.id));
        } else {
          affectedIds.push(String(row.id));
          snapshots.push({ template_id: String(row.id), media });
          updatedMediaItems += rowUpdatedCount;
        }
      }
    }

    // Also cascade owner tag inside job_runs.campaign_title (`· [Browser • OldAlias]`)
    // strictly scoped to user_id + matching browser_key + known/previous alias!
    let updatedJobRuns = 0;
    const ownerMarkerRe = /\s*·\s*\[([^\]•|]+?)\s*•\s*([^\]]+?)\]\s*$/;
    const { data: userRuns } = await supabaseAdmin
      .from('job_runs')
      .select('id, campaign_title')
      .eq('user_id', user.id);

    for (const runRow of userRuns || []) {
      const title = String(runRow.campaign_title || '');
      const m = title.match(ownerMarkerRe);
      if (!m) continue;
      const runBrowserKey = resolveBrowserKey(m[1]);
      const runAlias = String(m[2] || '').trim().toLowerCase();
      if (runBrowserKey !== targetBrowserKey) continue;
      if (runAlias === deviceAlias.toLowerCase()) continue;
      if (previousAlias && runAlias !== previousAlias && !knownAliases.has(runAlias)) continue;
      const nextTitle = title.replace(ownerMarkerRe, ` · [${m[1].trim()} • ${deviceAlias}]`);
      const { error: runUpdErr } = await supabaseAdmin
        .from('job_runs')
        .update({ campaign_title: nextTitle })
        .eq('id', runRow.id)
        .eq('user_id', user.id);
      if (!runUpdErr) updatedJobRuns += 1;
    }

    if (matchedMediaCount === 0) {
      console.log('[cascade-device-identity] 0 matches diagnostic', {
        user_id: user.id,
        targetBrowserKey,
        targetDeviceId,
        previousAlias,
        skippedReasons,
        sampleKeys,
      });
    }

    return new Response(
      JSON.stringify({
        ok: failedIds.length === 0,
        partial: affectedIds.length > 0 && failedIds.length > 0,
        mode,
        user_id: user.id,
        browser_key: targetBrowserKey,
        device_id: targetDeviceId || null,
        previous_alias: body.previous_alias || '',
        previous_license: previousLicense,
        scanned_templates: rows.length,
        matched_media_count: matchedMediaCount,
        updated_count: updatedMediaItems,
        totalTemplates: rows.length,
        updatedTemplates: affectedIds.length,
        updatedJobRuns,
        updatedMediaItems,
        untaggedSkippedCount,
        skipped_reasons: skippedReasons,
        sample_keys: matchedMediaCount === 0 ? sampleKeys : undefined,
        filter: {
          user_id: user.id,
          browser_key: targetBrowserKey,
          device_id: targetDeviceId || null,
        },
        affected_ids: affectedIds,
        failed_ids: failedIds,
        snapshots,
      }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return new Response(JSON.stringify({ ok: false, error: message }), {
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
