import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  useCallback,
} from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';

const UPLOAD_STORAGE_KEY = 'ap_fbo_upload_jobs_v1';
const BUCKET_NAME = 'template-media';

const UploadManagerContext = createContext(null);

function loadPersistedJobs() {
  try {
    const raw = localStorage.getItem(UPLOAD_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((job) => ({
      ...job,
      items: (job.items || []).map((it) =>
        it.status === 'uploading' || it.status === 'queued'
          ? {
              ...it,
              status: 'interrupted',
              error: 'ค้างจากการรีเฟรชหน้าเว็บ — กรุณาเลือกไฟล์เดิมใหม่เพื่ออัปโหลดต่อ',
            }
          : it
      ),
    }));
  } catch {
    return [];
  }
}

async function computeFileSha256(file) {
  const buffer = await file.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

function uploadFileWithProgress({
  file,
  storagePath,
  signedUploadUrl,
  signal,
  onProgress,
}) {
  return new Promise((resolve, reject) => {
    const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
    const supabaseKey =
      import.meta.env.VITE_SUPABASE_ANON_KEY ||
      import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

    if (!isSupabaseConfigured || !supabase || !supabaseUrl || !supabaseKey) {
      reject(new Error('Supabase is not configured'));
      return;
    }

    const endpoint = signedUploadUrl
      ? signedUploadUrl
      : `${supabaseUrl.replace(/\/$/, '')}/storage/v1/object/${BUCKET_NAME}/${storagePath}`;
    const method = signedUploadUrl ? 'PUT' : 'POST';

    const xhr = new XMLHttpRequest();

    const onAbort = () => {
      xhr.abort();
      reject(new DOMException('Upload cancelled by user', 'AbortError'));
    };

    if (signal?.aborted) {
      onAbort();
      return;
    }
    signal?.addEventListener('abort', onAbort, { once: true });

    xhr.open(method, endpoint, true);
    if (!signedUploadUrl) {
      xhr.setRequestHeader('apikey', supabaseKey);
      xhr.setRequestHeader('Authorization', `Bearer ${supabaseKey}`);
      xhr.setRequestHeader('x-upsert', 'true');
    }
    if (file.type) {
      xhr.setRequestHeader('Content-Type', file.type);
    }

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && onProgress) {
        const pct = Math.min(99, Math.round((evt.loaded / evt.total) * 100));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      signal?.removeEventListener('abort', onAbort);
      if (xhr.status >= 200 && xhr.status < 300) {
        const { data } = supabase.storage.from(BUCKET_NAME).getPublicUrl(storagePath);
        onProgress?.(100);
        resolve(data.publicUrl);
      } else {
        let errText = xhr.responseText || `HTTP ${xhr.status}`;
        try {
          const parsed = JSON.parse(xhr.responseText);
          errText = parsed.message || parsed.error || errText;
        } catch {
          // keep raw text
        }
        reject(new Error(`Storage upload failed (${xhr.status}): ${errText}`));
      }
    };

    xhr.onerror = () => {
      signal?.removeEventListener('abort', onAbort);
      reject(new Error('Network error during file upload'));
    };

    xhr.send(file);
  });
}

async function dataUrlToFile(dataUrl, fileName) {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  return new File([blob], fileName || 'media.jpg', {
    type: blob.type || 'image/jpeg',
  });
}

/**
 * Calls Supabase Edge Function `template-media-plan` (with direct table fallback if Edge Function is not deployed yet)
 */
async function planTemplateMedia({ templateId, planItems }) {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase is not configured');
  }

  try {
    const { data, error } = await supabase.functions.invoke('template-media-plan', {
      body: {
        template_id: templateId,
        bucket: BUCKET_NAME,
        items: planItems,
      },
    });
    if (!error && data && Array.isArray(data.existing) && Array.isArray(data.to_upload)) {
      return data;
    }
  } catch {
    // Fall through to direct template_media_index lookup
  }

  // Fallback: query template_media_index directly for this template_id
  const hashes = planItems.map((i) => i.content_sha256).filter(Boolean);
  let existingRows = [];
  if (hashes.length > 0) {
    const { data } = await supabase
      .from('template_media_index')
      .select('content_sha256, storage_path, public_url')
      .eq('template_id', templateId)
      .in('content_sha256', hashes);
    existingRows = data || [];
  }

  const existingMap = new Map(existingRows.map((r) => [r.content_sha256, r]));
  const existing = [];
  const to_upload = [];

  for (const item of planItems) {
    const matched = existingMap.get(item.content_sha256);
    if (matched) {
      const public_url =
        matched.public_url ||
        supabase.storage.from(BUCKET_NAME).getPublicUrl(matched.storage_path).data.publicUrl;
      existing.push({ ...item, storage_path: matched.storage_path, public_url });
    } else {
      const safeName = (item.file_name || 'media').replace(/[^a-zA-Z0-9._-]/g, '_');
      const storage_path = `${templateId}/${item.content_sha256.slice(0, 16)}-${safeName}`;
      const { data: pubData } = supabase.storage.from(BUCKET_NAME).getPublicUrl(storage_path);
      to_upload.push({
        ...item,
        storage_path,
        signed_upload_url: null,
        public_url: pubData.publicUrl,
      });
    }
  }

  return { template_id: templateId, bucket: BUCKET_NAME, existing, to_upload };
}

export function UploadManagerProvider({ children, onSaveTemplateRecord, onNotify }) {
  const [jobs, setJobs] = useState(loadPersistedJobs);
  const [drawerOpen, setDrawerOpen] = useState(() => loadPersistedJobs().length > 0);
  const [drawerMinimized, setDrawerMinimized] = useState(false);

  const fileMapRef = useRef(new Map());
  const abortMapRef = useRef(new Map());
  const templateSnapRef = useRef(new Map());
  const callbackRef = useRef(new Map());

  useEffect(() => {
    try {
      localStorage.setItem(UPLOAD_STORAGE_KEY, JSON.stringify(jobs.slice(0, 20)));
    } catch {
      // ignore quota errors
    }
  }, [jobs]);

  const hasActiveUploads = jobs.some((j) =>
    j.items.some((it) => it.status === 'uploading' || it.status === 'queued')
  );

  useEffect(() => {
    if (!hasActiveUploads) return;
    const handleBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = 'กำลังอัปโหลดไฟล์สื่ออยู่ หากปิดหน้าต่างอาจทำให้งานค้าง';
      return e.returnValue;
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasActiveUploads]);

  const registerFile = useCallback((mediaId, file) => {
    if (mediaId && file) {
      fileMapRef.current.set(mediaId, file);
    }
  }, []);

  const updateJobItem = useCallback((jobId, itemId, patch) => {
    setJobs((prev) =>
      prev.map((j) => {
        if (j.id !== jobId) return j;
        return {
          ...j,
          items: j.items.map((it) => (it.id === itemId ? { ...it, ...patch } : it)),
        };
      })
    );
  }, []);

  const mergeAndSaveTemplateMedia = useCallback(
    async (templateId, resolvedItemsById) => {
      const tpl = templateSnapRef.current.get(templateId);
      if (!tpl || !onSaveTemplateRecord) return null;

      const mergedMedia = (tpl.media || [])
        .map((m) => {
          const resolved = resolvedItemsById.get(m.id);
          if (resolved) {
            return {
              id: m.id,
              name: m.name,
              type: m.type,
              url: resolved.public_url,
              storage_path: resolved.storage_path,
              content_sha256: resolved.content_sha256,
              order: m.order ?? 0,
            };
          }
          return m;
        })
        .filter((m) => /^https?:\/\//i.test(m.url || ''))
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

      const nextTpl = { ...tpl, media: mergedMedia };
      const saved = await onSaveTemplateRecord(nextTpl);
      templateSnapRef.current.set(saved.id, { ...saved, media: tpl.media });
      const cb = callbackRef.current.get(templateId);
      cb?.(saved);
      return saved;
    },
    [onSaveTemplateRecord]
  );

  const processSingleUploadItem = useCallback(
    async (jobId, templateId, item, resolvedItemsById) => {
      const controller = new AbortController();
      abortMapRef.current.set(item.id, controller);

      updateJobItem(jobId, item.id, {
        status: 'uploading',
        progress: 5,
        error: '',
      });

      try {
        let fileToUpload = fileMapRef.current.get(item.id);
        if (!fileToUpload && item.dataUrlBackup) {
          fileToUpload = await dataUrlToFile(item.dataUrlBackup, item.fileName);
        }
        if (!fileToUpload) {
          throw new Error('ไม่พบไฟล์ต้นฉบับในหน่วยความจำ — กรุณากดเลือกไฟล์ใหม่เพื่อ Retry');
        }

        const sha256 = item.contentSha256 || (await computeFileSha256(fileToUpload));
        const safeName = (item.fileName || 'file').replace(/[^a-zA-Z0-9._-]/g, '_');
        const storagePath =
          item.storagePath || `${templateId}/${sha256.slice(0, 16)}-${safeName}`;

        const publicUrl = await uploadFileWithProgress({
          file: fileToUpload,
          storagePath,
          signedUploadUrl: item.signedUploadUrl,
          signal: controller.signal,
          onProgress: (pct) => {
            updateJobItem(jobId, item.id, { progress: pct });
          },
        });

        // Upsert into template_media_index
        if (isSupabaseConfigured && supabase) {
          const { error: idxError } = await supabase.from('template_media_index').upsert(
            {
              template_id: templateId,
              content_sha256: sha256,
              storage_path: storagePath,
              public_url: publicUrl,
              file_name: item.fileName,
              media_type: item.fileType || 'image',
              file_size: fileToUpload.size || 0,
              sort_order: item.order ?? 0,
            },
            { onConflict: 'template_id,content_sha256' }
          );
          if (idxError) {
            throw new Error(`Index upsert failed: ${idxError.message}`);
          }
        }

        const resolved = {
          public_url: publicUrl,
          storage_path: storagePath,
          content_sha256: sha256,
        };
        resolvedItemsById.set(item.id, resolved);

        updateJobItem(jobId, item.id, {
          status: 'success',
          progress: 100,
          url: publicUrl,
          storagePath,
          contentSha256: sha256,
          error: '',
        });

        fileMapRef.current.delete(item.id);
        return true;
      } catch (err) {
        if (err.name === 'AbortError') {
          updateJobItem(jobId, item.id, {
            status: 'cancelled',
            error: 'ยกเลิกโดยผู้ใช้',
          });
          return false;
        }
        updateJobItem(jobId, item.id, {
          status: 'failed',
          error: err.message || 'อัปโหลดล้มเหลว',
        });
        return false;
      } finally {
        abortMapRef.current.delete(item.id);
      }
    },
    [updateJobItem]
  );

  const enqueueTemplateSaveWithUploads = useCallback(
    async ({ template, onTemplateSynced }) => {
      const targetId = template.id || crypto.randomUUID();
      const baseTemplate = { ...template, id: targetId };

      const existingRemoteMedia = (baseTemplate.media || []).filter((m) =>
        /^https?:\/\//i.test(m.url || '')
      );
      const pendingMedia = (baseTemplate.media || []).filter(
        (m) => !/^https?:\/\//i.test(m.url || '')
      );

      // Save text/metadata + already-remote media first so template_id exists for FK
      const initialSaved = await onSaveTemplateRecord({
        ...baseTemplate,
        media: existingRemoteMedia,
      });

      templateSnapRef.current.set(initialSaved.id, {
        ...initialSaved,
        media: baseTemplate.media || [],
      });
      if (onTemplateSynced) {
        callbackRef.current.set(initialSaved.id, onTemplateSynced);
        onTemplateSynced(initialSaved);
      }

      if (pendingMedia.length === 0) {
        onNotify?.({
          type: 'success',
          title: 'บันทึกเทมเพลตสำเร็จ',
          message: `บันทึก "${initialSaved.title}" ลง Supabase แล้ว`,
        });
        return initialSaved;
      }

      // 1. Compute SHA-256 for every pending file
      const planItems = [];
      for (const m of pendingMedia) {
        let file = fileMapRef.current.get(m.id);
        if (!file && m.url?.startsWith('data:')) {
          file = await dataUrlToFile(m.url, m.name);
          fileMapRef.current.set(m.id, file);
        }
        const sha256 = file ? await computeFileSha256(file) : m.id;
        planItems.push({
          id: m.id,
          file_name: m.name || 'media',
          media_type: m.type || 'image',
          file_size: file?.size || 0,
          sort_order: m.order ?? 0,
          content_sha256: sha256,
        });
      }

      // 2. Call template-media-plan to split into `existing` vs `to_upload`
      const plan = await planTemplateMedia({
        templateId: initialSaved.id,
        planItems,
      });

      const existingMap = new Map(plan.existing.map((e) => [e.id, e]));
      const toUploadMap = new Map(plan.to_upload.map((u) => [u.id, u]));

      const resolvedItemsById = new Map();
      const jobItems = pendingMedia.map((m) => {
        const hit = existingMap.get(m.id);
        if (hit) {
          resolvedItemsById.set(m.id, {
            public_url: hit.public_url,
            storage_path: hit.storage_path,
            content_sha256: hit.content_sha256,
          });
          fileMapRef.current.delete(m.id);
          return {
            id: m.id,
            fileName: m.name || 'media',
            fileType: m.type || 'image',
            order: m.order ?? 0,
            status: 'deduped',
            progress: 100,
            url: hit.public_url,
            storagePath: hit.storage_path,
            contentSha256: hit.content_sha256,
            error: '',
          };
        }

        const planned = toUploadMap.get(m.id);
        return {
          id: m.id,
          fileName: m.name || 'media',
          fileType: m.type || 'image',
          order: m.order ?? 0,
          status: 'queued',
          progress: 0,
          url: '',
          storagePath: planned?.storage_path || '',
          signedUploadUrl: planned?.signed_upload_url || null,
          contentSha256: planned?.content_sha256 || '',
          error: '',
          dataUrlBackup: m.url?.startsWith('data:') ? m.url : null,
        };
      });

      const jobId = crypto.randomUUID();
      const newJob = {
        id: jobId,
        templateId: initialSaved.id,
        templateTitle: initialSaved.title,
        createdAt: new Date().toISOString(),
        items: jobItems,
      };

      setJobs((prev) => [newJob, ...prev]);
      setDrawerOpen(true);
      setDrawerMinimized(false);

      // 3. Upload ONLY `to_upload` items
      let uploadedCount = 0;
      let failCount = 0;
      for (const item of jobItems) {
        if (item.status === 'deduped') continue;
        const ok = await processSingleUploadItem(
          jobId,
          initialSaved.id,
          item,
          resolvedItemsById
        );
        if (ok) uploadedCount++;
        else failCount++;
      }

      // 4. Combine `existing` + newly uploaded items in sort_order and update templates.media
      const finalSaved = await mergeAndSaveTemplateMedia(initialSaved.id, resolvedItemsById);

      const dedupCount = plan.existing.length;
      if (failCount === 0) {
        onNotify?.({
          type: 'success',
          title: 'บันทึกเทมเพลตและสื่อสำเร็จ',
          message:
            dedupCount > 0
              ? `อัปโหลดใหม่ ${uploadedCount} ไฟล์, ใช้ไฟล์เดิมจาก Index ${dedupCount} ไฟล์`
              : `อัปโหลดครบ ${uploadedCount} ไฟล์`,
        });
      } else {
        onNotify?.({
          type: 'warning',
          title: `อัปโหลดเสร็จบางส่วน (${uploadedCount}/${plan.to_upload.length})`,
          message: `มี ${failCount} ไฟล์ที่ไม่สำเร็จ — กด Retry ใน Upload Drawer ได้เลย`,
        });
      }

      return finalSaved || initialSaved;
    },
    [onSaveTemplateRecord, onNotify, processSingleUploadItem, mergeAndSaveTemplateMedia]
  );

  const cancelItemUpload = useCallback(
    (jobId, itemId) => {
      const controller = abortMapRef.current.get(itemId);
      if (controller) {
        controller.abort();
      } else {
        updateJobItem(jobId, itemId, {
          status: 'cancelled',
          error: 'ยกเลิกโดยผู้ใช้',
        });
      }
    },
    [updateJobItem]
  );

  const cancelJob = useCallback((jobId) => {
    setJobs((prev) =>
      prev.map((j) => {
        if (j.id !== jobId) return j;
        return {
          ...j,
          items: j.items.map((it) => {
            if (it.status === 'uploading') {
              abortMapRef.current.get(it.id)?.abort();
              return { ...it, status: 'cancelled', error: 'ยกเลิกโดยผู้ใช้' };
            }
            if (it.status === 'queued') {
              return { ...it, status: 'cancelled', error: 'ยกเลิกโดยผู้ใช้' };
            }
            return it;
          }),
        };
      })
    );
  }, []);

  const retryItemUpload = useCallback(
    async (jobId, itemId, reselectedFile = null) => {
      const job = jobs.find((j) => j.id === jobId);
      const item = job?.items.find((i) => i.id === itemId);
      if (!job || !item) return;

      if (reselectedFile) {
        fileMapRef.current.set(itemId, reselectedFile);
      }

      const resolvedItemsById = new Map();
      for (const it of job.items) {
        if ((it.status === 'success' || it.status === 'deduped') && it.url) {
          resolvedItemsById.set(it.id, {
            public_url: it.url,
            storage_path: it.storagePath,
            content_sha256: it.contentSha256,
          });
        }
      }

      const ok = await processSingleUploadItem(
        jobId,
        job.templateId,
        item,
        resolvedItemsById
      );
      if (ok) {
        await mergeAndSaveTemplateMedia(job.templateId, resolvedItemsById);
      }
    },
    [jobs, processSingleUploadItem, mergeAndSaveTemplateMedia]
  );

  const clearCompletedJobs = useCallback(() => {
    setJobs((prev) =>
      prev.filter((j) =>
        j.items.some((it) => it.status === 'uploading' || it.status === 'queued')
      )
    );
  }, []);

  return (
    <UploadManagerContext.Provider
      value={{
        jobs,
        drawerOpen,
        setDrawerOpen,
        drawerMinimized,
        setDrawerMinimized,
        hasActiveUploads,
        registerFile,
        enqueueTemplateSaveWithUploads,
        cancelItemUpload,
        cancelJob,
        retryItemUpload,
        clearCompletedJobs,
      }}
    >
      {children}
    </UploadManagerContext.Provider>
  );
}

export function useUploadManager() {
  const ctx = useContext(UploadManagerContext);
  if (!ctx) {
    throw new Error('useUploadManager must be used within UploadManagerProvider');
  }
  return ctx;
}
