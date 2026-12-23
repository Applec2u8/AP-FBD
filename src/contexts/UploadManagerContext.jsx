import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  useCallback,
} from 'react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { useAuth } from './AuthContext';

const UploadManagerContext = createContext(null);

function getUploadStorageKey(userId) {
  return userId ? `ap_fbd_u_${userId}_upload_jobs_v1` : null;
}

function loadPersistedJobs(userId) {
  const key = getUploadStorageKey(userId);
  if (!key) return [];
  try {
    const raw = localStorage.getItem(key);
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

function uploadFileToMegaWithProgress({
  file,
  templateId,
  contentSha256,
  sortOrder,
  mediaType,
  accessToken,
  uploadEndpoint,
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
    if (!accessToken) {
      reject(new Error('UNAUTHORIZED: Missing user session token'));
      return;
    }

    const maxBytes = 25 * 1024 * 1024;
    if (file.size > maxBytes) {
      reject(
        new Error(
          `ไฟล์ขนาด ${(file.size / 1024 / 1024).toFixed(1)} MB เกินลิมิต Edge Function ฟรี (สูงสุด 25 MB ต่อไฟล์) — แนะนำให้บีบอัดวิดีโอก่อนอัปโหลด`
        )
      );
      return;
    }

    const baseEndpoint =
      uploadEndpoint || `${supabaseUrl.replace(/\/$/, '')}/functions/v1/mega-storage`;
    const params = new URLSearchParams({
      template_id: templateId,
      content_sha256: contentSha256,
      sort_order: String(sortOrder ?? 0),
      media_type: mediaType || 'image',
      file_name: file.name || 'media',
    });
    const endpoint = `${baseEndpoint}?${params.toString()}`;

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

    xhr.open('POST', endpoint, true);
    xhr.setRequestHeader('apikey', supabaseKey);
    xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && onProgress) {
        const pct = Math.min(95, Math.round((evt.loaded / evt.total) * 100));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      signal?.removeEventListener('abort', onAbort);
      let parsed = null;
      try {
        parsed = JSON.parse(xhr.responseText);
      } catch {
        parsed = null;
      }

      if (xhr.status >= 200 && xhr.status < 300 && parsed?.ok) {
        onProgress?.(100);
        resolve(parsed);
      } else {
        const errText =
          parsed?.error || parsed?.message || xhr.responseText || `HTTP ${xhr.status}`;
        reject(new Error(`MEGA upload failed (${xhr.status}): ${errText}`));
      }
    };

    xhr.onerror = () => {
      signal?.removeEventListener('abort', onAbort);
      reject(new Error('Network error during MEGA upload via Edge Function'));
    };

    xhr.send(file);
  });
}

/**
 * Calls Supabase Edge Function `template-media-plan` strictly authenticated as current user.
 * Falls back to direct RLS-scoped `template_media_index` lookup for this user_id + template_id.
 */
async function planTemplateMedia({ userId, templateId, planItems }) {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase is not configured');
  }

  try {
    const { data, error } = await supabase.functions.invoke('template-media-plan', {
      body: {
        template_id: templateId,
        items: planItems,
      },
    });
    if (!error && data && Array.isArray(data.existing) && Array.isArray(data.to_upload)) {
      return data;
    }
  } catch {
    // Fall through to RLS-scoped direct index query
  }

  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
  const hashes = planItems.map((i) => i.content_sha256).filter(Boolean);
  let allRows = [];
  if (hashes.length > 0 && userId) {
    const { data } = await supabase
      .from('template_media_index')
      .select('content_sha256, storage_path, mega_node_handle, public_url, file_name, version')
      .eq('user_id', userId)
      .eq('template_id', templateId)
      .eq('storage_provider', 'mega');
    allRows = data || [];
  }

  const byHash = new Map(allRows.map((r) => [r.content_sha256, r]));
  const byName = new Map();
  for (const r of allRows) {
    const k = (r.file_name || '').toLowerCase();
    if (!k) continue;
    const prev = byName.get(k);
    if (!prev || Number(r.version || 1) >= Number(prev.version || 1)) {
      byName.set(k, r);
    }
  }

  const existing = [];
  const to_upload = [];
  const defaultEndpoint = `${(supabaseUrl || '').replace(/\/$/, '')}/functions/v1/mega-storage`;

  for (const item of planItems) {
    const matched = byHash.get(item.content_sha256);
    if (matched) {
      existing.push({
        ...item,
        action: 'reused',
        storage_provider: 'mega',
        storage_path: matched.storage_path,
        mega_node_handle: matched.mega_node_handle,
        public_url: matched.public_url,
        version: Number(matched.version || 1),
      });
    } else {
      const sameName = byName.get((item.file_name || '').toLowerCase());
      const isReplacement = Boolean(
        sameName && sameName.content_sha256 !== item.content_sha256
      );
      const safeName = (item.file_name || 'media').replace(/[^a-zA-Z0-9._-]/g, '_');
      const storage_path = `AP-FBD/users/${userId}/templates/${templateId}/${item.content_sha256.slice(
        0,
        16
      )}-${safeName}`;
      to_upload.push({
        ...item,
        action: isReplacement ? 'replace' : 'new',
        is_replacement: isReplacement,
        next_version: isReplacement ? Number(sameName?.version || 1) + 1 : 1,
        storage_provider: 'mega',
        storage_path,
        upload_endpoint: defaultEndpoint,
      });
    }
  }

  return {
    user_id: userId,
    template_id: templateId,
    storage_provider: 'mega',
    existing,
    to_upload,
  };
}

export function UploadManagerProvider({ children, onSaveTemplateRecord, onNotify }) {
  const { user, session } = useAuth();
  const userId = user?.id || null;
  const accessToken = session?.access_token || null;

  const [jobs, setJobs] = useState(() => loadPersistedJobs(userId));
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerMinimized, setDrawerMinimized] = useState(false);

  const fileMapRef = useRef(new Map());
  const abortMapRef = useRef(new Map());
  const templateSnapRef = useRef(new Map());
  const callbackRef = useRef(new Map());
  const prevUserIdRef = useRef(userId);

  // Immediately abort active uploads and clear RAM/state caches when user logs out or switches
  useEffect(() => {
    if (prevUserIdRef.current === userId) return;
    prevUserIdRef.current = userId;

    for (const controller of abortMapRef.current.values()) {
      try {
        controller.abort();
      } catch {
        // ignore
      }
    }
    abortMapRef.current.clear();
    fileMapRef.current.clear();
    templateSnapRef.current.clear();
    callbackRef.current.clear();

    const restored = loadPersistedJobs(userId);
    setJobs(restored);
    setDrawerOpen(restored.some((j) => j.items.some((it) => it.status === 'interrupted' || it.status === 'failed')));
  }, [userId]);

  // Persist ONLY small metadata (never raw binary or base64 dataURLs) under user-prefixed key
  useEffect(() => {
    const key = getUploadStorageKey(userId);
    if (!key) return;
    try {
      const sanitized = jobs.slice(0, 20).map((job) => ({
        ...job,
        items: (job.items || []).map(({ dataUrlBackup: _drop, ...meta }) => meta),
      }));
      localStorage.setItem(key, JSON.stringify(sanitized));
    } catch {
      // ignore quota errors
    }
  }, [jobs, userId]);

  const hasActiveUploads = jobs.some((j) =>
    j.items.some((it) => it.status === 'uploading' || it.status === 'queued')
  );

  useEffect(() => {
    if (!hasActiveUploads) return;
    const handleBeforeUnload = (e) => {
      e.preventDefault();
      e.returnValue = 'กำลังอัปโหลดไฟล์สื่อขึ้น MEGA อยู่ หากปิดหน้าต่างอาจทำให้งานค้าง';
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
              storage_provider: 'mega',
              storage_path: resolved.storage_path,
              mega_node_handle: resolved.mega_node_handle || '',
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
        const fileToUpload = fileMapRef.current.get(item.id);
        if (!fileToUpload) {
          throw new Error('ไม่พบไฟล์ต้นฉบับในหน่วยความจำ — กรุณากดเลือกไฟล์ใหม่เพื่อ Retry');
        }

        const sha256 = item.contentSha256 || (await computeFileSha256(fileToUpload));
        const res = await uploadFileToMegaWithProgress({
          file: fileToUpload,
          templateId,
          contentSha256: sha256,
          sortOrder: item.order ?? 0,
          mediaType: item.fileType || 'image',
          accessToken,
          uploadEndpoint: item.uploadEndpoint,
          signal: controller.signal,
          onProgress: (pct) => {
            updateJobItem(jobId, item.id, { progress: pct });
          },
        });

        const resolved = {
          public_url: res.public_url,
          storage_path: res.storage_path,
          mega_node_handle: res.mega_node_handle || '',
          content_sha256: sha256,
          version: Number(res.version || 1),
        };
        resolvedItemsById.set(item.id, resolved);

        const nextStatus = res.reused
          ? 'deduped'
          : res.action === 'replaced' || item.isReplacement
            ? 'replaced'
            : 'success';

        updateJobItem(jobId, item.id, {
          status: nextStatus,
          progress: 100,
          url: res.public_url,
          storagePath: res.storage_path,
          megaNodeHandle: res.mega_node_handle || '',
          contentSha256: sha256,
          version: Number(res.version || 1),
          error: '',
        });

        // Release binary File object from RAM immediately after upload finishes
        fileMapRef.current.delete(item.id);
        return nextStatus;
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
          error: err.message || 'อัปโหลดขึ้น MEGA ล้มเหลว',
        });
        return false;
      } finally {
        abortMapRef.current.delete(item.id);
      }
    },
    [accessToken, updateJobItem]
  );

  const enqueueTemplateSaveWithUploads = useCallback(
    async ({ template, onTemplateSynced }) => {
      if (!userId || !accessToken) {
        throw new Error('UNAUTHORIZED: กรุณาเข้าสู่ระบบก่อนบันทึกเทมเพลต');
      }

      const targetId = template.id || crypto.randomUUID();
      const baseTemplate = { ...template, id: targetId };

      const existingRemoteMedia = (baseTemplate.media || []).filter((m) =>
        /^https?:\/\//i.test(m.url || '')
      );
      const pendingMedia = (baseTemplate.media || []).filter(
        (m) => !/^https?:\/\//i.test(m.url || '')
      );

      // Save text/metadata + already-uploaded remote media first so template_id exists for FK
      const initialSaved = await onSaveTemplateRecord({
        ...baseTemplate,
        media: existingRemoteMedia,
      });

      // Keep temporary blob previews visible with `uploading: true` while uploads are in flight
      const visiblePendingMedia = (baseTemplate.media || []).map((m) =>
        !/^https?:\/\//i.test(m.url || '') ? { ...m, uploading: true } : m
      );
      templateSnapRef.current.set(initialSaved.id, {
        ...initialSaved,
        media: visiblePendingMedia,
      });
      if (onTemplateSynced) {
        callbackRef.current.set(initialSaved.id, onTemplateSynced);
        onTemplateSynced({ ...initialSaved, media: visiblePendingMedia });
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
        const file = fileMapRef.current.get(m.id);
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

      // 2. Call template-media-plan strictly scoped to current user_id + template_id
      const plan = await planTemplateMedia({
        userId,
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
            mega_node_handle: hit.mega_node_handle || '',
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
            megaNodeHandle: hit.mega_node_handle || '',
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
          uploadEndpoint: planned?.upload_endpoint || '',
          contentSha256: planned?.content_sha256 || '',
          isReplacement: Boolean(planned?.is_replacement),
          version: Number(planned?.next_version || 1),
          error: '',
        };
      });

      const jobId = crypto.randomUUID();
      const newJob = {
        id: jobId,
        templateId: initialSaved.id,
        templateTitle: initialSaved.title,
        storageProvider: 'mega',
        createdAt: new Date().toISOString(),
        items: jobItems,
      };

      setJobs((prev) => [newJob, ...prev]);
      setDrawerOpen(true);
      setDrawerMinimized(false);

      // 3. Upload ONLY `to_upload` items to MEGA under AP-FBD/users/<user_id>/templates/<template_id>/
      let uploadedCount = 0;
      let replacedCount = 0;
      let reusedCount = plan.existing.length;
      const failedItems = [];
      for (const item of jobItems) {
        if (item.status === 'deduped') continue;
        const outcome = await processSingleUploadItem(
          jobId,
          initialSaved.id,
          item,
          resolvedItemsById
        );
        if (outcome === 'success') uploadedCount++;
        else if (outcome === 'replaced') replacedCount++;
        else if (outcome === 'deduped') reusedCount++;
        else {
          failedItems.push({
            id: item.id,
            name: item.fileName,
            type: item.fileType,
            error: item.error || 'upload_failed',
          });
        }
      }

      // 4. Combine `existing` + newly uploaded items in sort_order and update templates.media
      // Failed items are excluded from persisted media, and returned separately for the summary banner
      const finalSaved = await mergeAndSaveTemplateMedia(initialSaved.id, resolvedItemsById);
      const failCount = failedItems.length;

      const summaryMsg = `ใหม่ ${uploadedCount} / ใช้ซ้ำ ${reusedCount} / อัปเดตทับ ${replacedCount}`;
      if (failCount === 0) {
        onNotify?.({
          type: 'success',
          title: 'อัปโหลดขึ้น MEGA และบันทึกเทมเพลตสำเร็จ',
          message: summaryMsg,
        });
      } else {
        onNotify?.({
          type: 'warning',
          title: `อัปโหลดเสร็จบางส่วน (ล้มเหลว ${failCount} ไฟล์)`,
          message: `${summaryMsg} — กด Retry ใน Upload Drawer ได้เลย`,
        });
      }

      return { ...(finalSaved || initialSaved), failedMediaItems: failedItems };
    },
    [userId, accessToken, onSaveTemplateRecord, onNotify, processSingleUploadItem, mergeAndSaveTemplateMedia]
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
        if (
          (it.status === 'success' || it.status === 'deduped' || it.status === 'replaced') &&
          it.url
        ) {
          resolvedItemsById.set(it.id, {
            public_url: it.url,
            storage_path: it.storagePath,
            mega_node_handle: it.megaNodeHandle || '',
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
