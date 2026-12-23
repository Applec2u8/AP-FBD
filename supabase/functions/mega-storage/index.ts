import {
  corsHeaders,
  authenticateRequest,
  connectMega,
  ensurePerUserTemplateFolder,
  verifyUserOwnershipPath,
} from '../_shared/mega.ts';

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB safe ceiling for Edge Function upload
const PROVIDER = 'mega';

function guessContentType(fileName = '', mediaType = 'image') {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.mov')) return 'video/quicktime';
  if (lower.endsWith('.mp4') || mediaType === 'video') return 'video/mp4';
  return 'image/jpeg';
}

function megaNodeToReadableStream(megaFile: any, start?: number, end?: number) {
  const opts: Record<string, number> = { maxConnections: 1 };
  if (typeof start === 'number') opts.start = start;
  if (typeof end === 'number') opts.end = end;

  const nodeStream = megaFile.download(opts);

  return new ReadableStream<Uint8Array>({
    start(controller) {
      nodeStream.on('data', (chunk: Uint8Array) => {
        try {
          controller.enqueue(
            chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk)
          );
        } catch {
          nodeStream.destroy?.();
        }
      });
      nodeStream.on('end', () => {
        try {
          controller.close();
        } catch {
          // already closed
        }
      });
      nodeStream.on('error', (err: unknown) => {
        try {
          controller.error(err);
        } catch {
          // already errored
        }
      });
    },
    cancel() {
      nodeStream.destroy?.();
    },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  // GET / HEAD: Stream media directly from MEGA (zero full-file RAM buffering) with HTTP Range support
  if (req.method === 'GET' || req.method === 'HEAD') {
    try {
      const url = new URL(req.url);
      const handle = url.searchParams.get('handle')?.trim();
      const uid = url.searchParams.get('uid')?.trim();

      if (!handle || !uid) {
        return new Response(JSON.stringify({ error: 'handle and uid are required' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
      const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
      const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
      const supabaseAdmin = createClient(supabaseUrl, serviceRoleKey);

      const { data: idxRow, error: idxErr } = await supabaseAdmin
        .from('template_media_index')
        .select('storage_path, file_name, media_type, file_size, user_id')
        .eq('user_id', uid)
        .eq('storage_provider', PROVIDER)
        .eq('mega_node_handle', handle)
        .limit(1)
        .maybeSingle();

      if (idxErr || !idxRow || !verifyUserOwnershipPath(idxRow.storage_path, uid)) {
        return new Response(JSON.stringify({ error: 'FORBIDDEN_OR_NOT_FOUND' }), {
          status: 403,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      let { storage } = await connectMega();
      let megaFile = storage.files[handle];
      if (!megaFile) {
        // Retry once with fresh MEGA session in case cached tree is stale
        ({ storage } = await connectMega(true));
        megaFile = storage.files[handle];
      }
      if (!megaFile) {
        return new Response(JSON.stringify({ error: 'MEGA_NODE_NOT_FOUND' }), {
          status: 404,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }

      const totalSize = Number(megaFile.size || idxRow.file_size || 0);
      const contentType = guessContentType(idxRow.file_name, idxRow.media_type);
      const baseHeaders: Record<string, string> = {
        ...corsHeaders,
        'Content-Type': contentType,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'public, max-age=86400, immutable',
      };

      if (req.method === 'HEAD') {
        if (totalSize > 0) baseHeaders['Content-Length'] = String(totalSize);
        return new Response(null, { status: 200, headers: baseHeaders });
      }

      // Parse HTTP Range header for smooth video seeking & low memory
      const rangeHeader = req.headers.get('range');
      if (rangeHeader && totalSize > 0) {
        const match = /bytes=(\d*)-(\d*)/.exec(rangeHeader);
        if (match) {
          const start = match[1] ? parseInt(match[1], 10) : 0;
          const requestedEnd = match[2] ? parseInt(match[2], 10) : totalSize - 1;
          const end = Math.min(requestedEnd, totalSize - 1);

          if (start <= end && start < totalSize) {
            const chunkLength = end - start + 1;
            const stream = megaNodeToReadableStream(megaFile, start, end);
            return new Response(stream, {
              status: 206,
              headers: {
                ...baseHeaders,
                'Content-Range': `bytes ${start}-${end}/${totalSize}`,
                'Content-Length': String(chunkLength),
              },
            });
          }
        }
      }

      // Full streaming response (never buffers full file into RAM)
      const stream = megaNodeToReadableStream(megaFile);
      if (totalSize > 0) baseHeaders['Content-Length'] = String(totalSize);

      return new Response(stream, {
        status: 200,
        headers: baseHeaders,
      });
    } catch (err) {
      return new Response(
        JSON.stringify({ error: err instanceof Error ? err.message : String(err) }),
        {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        }
      );
    }
  }

  // POST: Low-memory raw binary upload into AP-FBD/users/<user_id>/templates/<template_id>/
  if (req.method === 'POST') {
    try {
      const { user, supabaseAdmin, supabaseUrl } = await authenticateRequest(req);
      const url = new URL(req.url);
      const contentType = req.headers.get('content-type') || '';

      let templateId = '';
      let contentSha256 = '';
      let sortOrder = 0;
      let mediaType = 'image';
      let fileName = 'media';
      let bytes: Uint8Array | null = null;

      if (contentType.includes('multipart/form-data')) {
        const formData = await req.formData();
        const file = formData.get('file') as File | null;
        if (file && file.size > MAX_UPLOAD_BYTES) {
          return new Response(
            JSON.stringify({
              error: `FILE_TOO_LARGE: ไฟล์ขนาด ${(file.size / 1024 / 1024).toFixed(1)} MB เกินลิมิต Edge Function (25 MB)`,
            }),
            { status: 413, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
        templateId = String(formData.get('template_id') || '').trim();
        contentSha256 = String(formData.get('content_sha256') || '').trim();
        sortOrder = Number(formData.get('sort_order') || 0);
        mediaType = String(formData.get('media_type') || 'image');
        fileName = file?.name || 'media';
        if (file) {
          bytes = new Uint8Array(await file.arrayBuffer());
        }
      } else {
        const declaredLen = Number(req.headers.get('content-length') || 0);
        if (declaredLen > MAX_UPLOAD_BYTES) {
          return new Response(
            JSON.stringify({
              error: `FILE_TOO_LARGE: ไฟล์ขนาด ${(declaredLen / 1024 / 1024).toFixed(1)} MB เกินลิมิต Edge Function (25 MB)`,
            }),
            { status: 413, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
        templateId = url.searchParams.get('template_id')?.trim() || '';
        contentSha256 = url.searchParams.get('content_sha256')?.trim() || '';
        sortOrder = Number(url.searchParams.get('sort_order') || 0);
        mediaType = url.searchParams.get('media_type') || 'image';
        fileName = url.searchParams.get('file_name') || 'media';
        bytes = new Uint8Array(await req.arrayBuffer());
        if (bytes.byteLength > MAX_UPLOAD_BYTES) {
          return new Response(
            JSON.stringify({
              error: `FILE_TOO_LARGE: ไฟล์ขนาด ${(bytes.byteLength / 1024 / 1024).toFixed(1)} MB เกินลิมิต Edge Function (25 MB)`,
            }),
            { status: 413, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          );
        }
      }

      if (!bytes || bytes.byteLength === 0 || !templateId || !contentSha256) {
        return new Response(
          JSON.stringify({ error: 'file body, template_id, and content_sha256 are required' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const { storage, rootFolderName, rootNodeId } = await connectMega();

      const { data: existingHit } = await supabaseAdmin
        .from('template_media_index')
        .select('storage_path, mega_node_handle, public_url, version')
        .eq('user_id', user.id)
        .eq('template_id', templateId)
        .eq('storage_provider', PROVIDER)
        .eq('content_sha256', contentSha256)
        .maybeSingle();

      if (
        existingHit &&
        verifyUserOwnershipPath(existingHit.storage_path, user.id) &&
        existingHit.mega_node_handle &&
        storage.files[existingHit.mega_node_handle]
      ) {
        return new Response(
          JSON.stringify({
            ok: true,
            reused: true,
            action: 'reused',
            storage_provider: PROVIDER,
            storage_path: existingHit.storage_path,
            mega_node_handle: existingHit.mega_node_handle,
            public_url: existingHit.public_url,
            version: Number(existingHit.version || 1),
          }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        );
      }

      const { data: sameNameRows } = await supabaseAdmin
        .from('template_media_index')
        .select('id, content_sha256, version')
        .eq('user_id', user.id)
        .eq('template_id', templateId)
        .eq('storage_provider', PROVIDER)
        .eq('file_name', fileName);

      const isReplacement = Boolean(
        (sameNameRows || []).some((r) => r.content_sha256 !== contentSha256)
      );
      const maxPrevVersion = Math.max(
        0,
        ...(sameNameRows || []).map((r) => Number(r.version || 1)),
        Number(existingHit?.version || 0)
      );
      const nextVersion = isReplacement || existingHit ? maxPrevVersion + 1 : 1;

      const folderInfo = await ensurePerUserTemplateFolder(
        storage,
        rootFolderName,
        rootNodeId,
        user.id,
        templateId
      );

      await supabaseAdmin.from('user_storage_settings').upsert({
        user_id: user.id,
        provider: PROVIDER,
        mega_root_folder: folderInfo.rootFolderName,
        mega_user_folder_path: folderInfo.userFolderPath,
        mega_user_folder_handle: folderInfo.userFolderHandle,
        updated_at: new Date().toISOString(),
      });

      const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
      const remoteFileName = `${contentSha256.slice(0, 16)}-${safeName}`;
      const storagePath = `${folderInfo.templateFolderPath}/${remoteFileName}`;

      if (!verifyUserOwnershipPath(storagePath, user.id)) {
        throw new Error('OWNERSHIP_CHECK_FAILED');
      }

      const uploadedNode = await folderInfo.templateDir.upload(
        { name: remoteFileName, size: bytes.byteLength },
        bytes
      ).complete;

      const megaNodeHandle = String(uploadedNode.nodeId || '');
      const publicUrl = `${supabaseUrl.replace(/\/$/, '')}/functions/v1/mega-storage?handle=${encodeURIComponent(
        megaNodeHandle
      )}&uid=${encodeURIComponent(user.id)}&v=${nextVersion}`;

      const nowIso = new Date().toISOString();
      const { error: upsertErr } = await supabaseAdmin
        .from('template_media_index')
        .upsert(
          {
            user_id: user.id,
            template_id: templateId,
            storage_provider: PROVIDER,
            content_sha256: contentSha256,
            storage_path: storagePath,
            mega_node_handle: megaNodeHandle,
            mega_folder_path: folderInfo.templateFolderPath,
            public_url: publicUrl,
            file_name: fileName || remoteFileName,
            media_type: mediaType,
            file_size: bytes.byteLength,
            sort_order: sortOrder,
            version: nextVersion,
            updated_at: nowIso,
          },
          { onConflict: 'user_id,template_id,storage_provider,content_sha256' }
        );

      if (upsertErr) {
        throw new Error(`Index upsert failed: ${upsertErr.message}`);
      }

      return new Response(
        JSON.stringify({
          ok: true,
          reused: false,
          action: isReplacement ? 'replaced' : existingHit ? 'reused_repaired' : 'uploaded',
          storage_provider: PROVIDER,
          storage_path: storagePath,
          mega_node_handle: megaNodeHandle,
          mega_folder_path: folderInfo.templateFolderPath,
          public_url: publicUrl,
          version: nextVersion,
        }),
        { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const status = msg.startsWith('UNAUTHORIZED') ? 401 : 500;
      return new Response(JSON.stringify({ error: msg }), {
        status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
  }

  return new Response(JSON.stringify({ error: 'Method not allowed' }), {
    status: 405,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
});
