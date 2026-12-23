import {
  corsHeaders,
  authenticateRequest,
  verifyUserOwnershipPath,
} from '../_shared/mega.ts';

interface PlanRequestItem {
  id: string;
  file_name: string;
  media_type?: string;
  file_size?: number;
  sort_order: number;
  content_sha256: string;
}

const PROVIDER = 'mega';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const { user, supabaseAdmin, supabaseUrl } = await authenticateRequest(req);
    const { template_id, items = [] } = (await req.json()) as {
      template_id: string;
      items: PlanRequestItem[];
    };

    if (!template_id) {
      return new Response(JSON.stringify({ error: 'template_id is required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const rootFolderName = (Deno.env.get('MEGA_ROOT_FOLDER') || 'AP-FBD').trim() || 'AP-FBD';

    // Load all index entries for THIS user_id + template_id + provider='mega'
    const { data: allRows, error } = await supabaseAdmin
      .from('template_media_index')
      .select('id, content_sha256, storage_path, mega_node_handle, public_url, file_name, version, updated_at')
      .eq('user_id', user.id)
      .eq('template_id', template_id)
      .eq('storage_provider', PROVIDER);

    if (error) {
      return new Response(JSON.stringify({ error: error.message }), {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const rows = allRows || [];
    const byHash = new Map(rows.map((r) => [r.content_sha256, r]));
    const byFileName = new Map<string, typeof rows[number]>();
    for (const r of rows) {
      const key = (r.file_name || '').toLowerCase();
      if (!key) continue;
      const prev = byFileName.get(key);
      if (!prev || Number(r.version || 1) >= Number(prev.version || 1)) {
        byFileName.set(key, r);
      }
    }

    const existing: Array<Record<string, unknown>> = [];
    const to_upload: Array<Record<string, unknown>> = [];
    const uploadEndpoint = `${supabaseUrl.replace(/\/$/, '')}/functions/v1/mega-storage`;

    for (const item of items) {
      const matchedHash = byHash.get(item.content_sha256);
      if (matchedHash && verifyUserOwnershipPath(matchedHash.storage_path, user.id)) {
        // Case 2: Exact same SHA-256 -> reuse existing MEGA node
        existing.push({
          ...item,
          action: 'reused',
          storage_provider: PROVIDER,
          storage_path: matchedHash.storage_path,
          mega_node_handle: matchedHash.mega_node_handle,
          public_url: matchedHash.public_url,
          version: Number(matchedHash.version || 1),
        });
        continue;
      }

      // Case 3 vs Case 1: Check if same filename exists with a DIFFERENT hash
      const sameNameRow = byFileName.get((item.file_name || '').toLowerCase());
      const isReplacement = Boolean(
        sameNameRow && sameNameRow.content_sha256 !== item.content_sha256
      );
      const nextVersion = isReplacement ? Number(sameNameRow?.version || 1) + 1 : 1;

      const safeName = (item.file_name || 'media').replace(/[^a-zA-Z0-9._-]/g, '_');
      const storage_path = `${rootFolderName}/users/${user.id}/templates/${template_id}/${item.content_sha256.slice(
        0,
        16
      )}-${safeName}`;

      to_upload.push({
        ...item,
        action: isReplacement ? 'replace' : 'new',
        is_replacement: isReplacement,
        previous_sha256: isReplacement ? sameNameRow?.content_sha256 : null,
        next_version: nextVersion,
        storage_provider: PROVIDER,
        storage_path,
        upload_endpoint: uploadEndpoint,
      });
    }

    return new Response(
      JSON.stringify({
        user_id: user.id,
        template_id,
        storage_provider: PROVIDER,
        existing,
        to_upload,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const status = msg.startsWith('UNAUTHORIZED') ? 401 : 500;
    return new Response(JSON.stringify({ error: msg }), {
      status,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
