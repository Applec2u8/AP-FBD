import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

interface PlanRequestItem {
  id: string;
  file_name: string;
  media_type?: string;
  file_size?: number;
  sort_order: number;
  content_sha256: string;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const { template_id, bucket = 'template-media', items = [] } = (await req.json()) as {
      template_id: string;
      bucket?: string;
      items: PlanRequestItem[];
    };

    if (!template_id) {
      return new Response(JSON.stringify({ error: 'template_id is required' }), {
        status: 400,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const supabase = createClient(supabaseUrl, serviceRoleKey);

    const hashes = items.map((i) => i.content_sha256).filter(Boolean);
    let existingRows: Array<{
      content_sha256: string;
      storage_path: string;
      public_url: string;
    }> = [];

    if (hashes.length > 0) {
      const { data, error } = await supabase
        .from('template_media_index')
        .select('content_sha256, storage_path, public_url')
        .eq('template_id', template_id)
        .in('content_sha256', hashes);

      if (error) {
        return new Response(JSON.stringify({ error: error.message }), {
          status: 500,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      existingRows = data || [];
    }

    const existingMap = new Map(existingRows.map((r) => [r.content_sha256, r]));
    const existing: Array<Record<string, unknown>> = [];
    const to_upload: Array<Record<string, unknown>> = [];

    for (const item of items) {
      const matched = existingMap.get(item.content_sha256);
      if (matched) {
        const publicUrl =
          matched.public_url ||
          supabase.storage.from(bucket).getPublicUrl(matched.storage_path).data.publicUrl;

        existing.push({
          ...item,
          storage_path: matched.storage_path,
          public_url: publicUrl,
        });
      } else {
        const safeName = (item.file_name || 'media').replace(/[^a-zA-Z0-9._-]/g, '_');
        const storage_path = `${template_id}/${item.content_sha256.slice(0, 16)}-${safeName}`;

        const { data: signedData, error: signErr } = await supabase.storage
          .from(bucket)
          .createSignedUploadUrl(storage_path, { upsert: true });

        if (signErr) {
          return new Response(JSON.stringify({ error: signErr.message }), {
            status: 500,
            headers: { ...corsHeaders, 'Content-Type': 'application/json' },
          });
        }

        const { data: pubData } = supabase.storage.from(bucket).getPublicUrl(storage_path);

        to_upload.push({
          ...item,
          storage_path,
          signed_upload_url: signedData.signedUrl,
          token: signedData.token,
          public_url: pubData.publicUrl,
        });
      }
    }

    return new Response(JSON.stringify({ template_id, bucket, existing, to_upload }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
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
});
