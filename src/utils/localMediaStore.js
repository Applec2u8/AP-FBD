// Strict per-user IndexedDB store for Local-mode template media blobs + File System Access handles.
// Keeps large images/videos out of localStorage, persists real Blob/Binary data & handles in IndexedDB,
// requests navigator.storage.persist(), and detects origin mismatches vs permission loss vs deleted files.

const DB_NAME = 'ap_fbd_local_media_v1';
const STORE_NAME = 'media_blobs';
const HANDLES_STORE = 'fs_handles';
const DB_VERSION = 2;

let persistRequested = false;

function getCurrentOrigin() {
  if (typeof window === 'undefined' || !window.location) return '';
  return window.location.origin || '';
}

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not supported in this browser'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const mediaStore = db.createObjectStore(STORE_NAME, { keyPath: 'key' });
        mediaStore.createIndex('by_user', 'userId', { unique: false });
        mediaStore.createIndex('by_template', 'templateId', { unique: false });
      }
      if (!db.objectStoreNames.contains(HANDLES_STORE)) {
        const handleStore = db.createObjectStore(HANDLES_STORE, { keyPath: 'key' });
        handleStore.createIndex('by_user', 'userId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

function makeKey(userId, mediaId) {
  return `${userId || 'anon'}:${mediaId}`;
}

function makeDirHandleKey(userId, templateId) {
  return `${userId || 'anon'}:dir:${templateId || 'global'}`;
}

function makeFileHandleKey(userId, mediaId) {
  return `${userId || 'anon'}:file:${mediaId}`;
}

// ---------- Persistent Storage & Quota Helpers ----------

export async function requestPersistentStorage() {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
    return { supported: false, persisted: false };
  }
  try {
    const already = navigator.storage.persisted ? await navigator.storage.persisted() : false;
    if (already) {
      persistRequested = true;
      return { supported: true, persisted: true };
    }
    if (persistRequested) {
      return { supported: true, persisted: false };
    }
    persistRequested = true;
    const granted = await navigator.storage.persist();
    return { supported: true, persisted: Boolean(granted) };
  } catch {
    return { supported: true, persisted: false };
  }
}

export async function getStorageEstimate() {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
    return {
      supported: false,
      persisted: false,
      usageBytes: 0,
      quotaBytes: 0,
      remainingBytes: 0,
      usedPercent: 0,
    };
  }
  try {
    const [est, persisted] = await Promise.all([
      navigator.storage.estimate(),
      navigator.storage.persisted ? navigator.storage.persisted() : Promise.resolve(false),
    ]);
    const usageBytes = est?.usage || 0;
    const quotaBytes = est?.quota || 0;
    const remainingBytes = Math.max(0, quotaBytes - usageBytes);
    const usedPercent = quotaBytes > 0 ? Math.min(100, (usageBytes / quotaBytes) * 100) : 0;
    return {
      supported: true,
      persisted: Boolean(persisted),
      usageBytes,
      quotaBytes,
      remainingBytes,
      usedPercent,
    };
  } catch {
    return {
      supported: true,
      persisted: false,
      usageBytes: 0,
      quotaBytes: 0,
      remainingBytes: 0,
      usedPercent: 0,
    };
  }
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

// ---------- File System Access API Helpers ----------

export function isFileSystemAccessSupported() {
  return (
    typeof window !== 'undefined' &&
    typeof window.showDirectoryPicker === 'function'
  );
}

export async function verifyHandlePermission(handle, request = false) {
  if (!handle || typeof handle.queryPermission !== 'function') {
    return 'unsupported';
  }
  try {
    const opts = { mode: 'read' };
    const status = await handle.queryPermission(opts);
    if (status === 'granted') return 'granted';
    if (request && typeof handle.requestPermission === 'function') {
      const next = await handle.requestPermission(opts);
      return next || status;
    }
    return status;
  } catch {
    return 'denied';
  }
}

export async function saveDirectoryHandle(userId, templateId, dirHandle) {
  if (!dirHandle) return null;
  const db = await openDb();
  const key = makeDirHandleKey(userId, templateId);
  await new Promise((resolve, reject) => {
    const tx = db.transaction(HANDLES_STORE, 'readwrite');
    tx.objectStore(HANDLES_STORE).put({
      key,
      userId: userId || 'anon',
      templateId: templateId || 'global',
      kind: 'directory',
      name: dirHandle.name || 'Local Folder',
      origin: getCurrentOrigin(),
      handle: dirHandle,
      savedAt: Date.now(),
    });
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error || new Error('Failed to save folder handle'));
  });
  return key;
}

export async function getDirectoryHandleRecord(userId, templateId) {
  try {
    const db = await openDb();
    const key = makeDirHandleKey(userId, templateId);
    const rec = await new Promise((resolve, reject) => {
      const tx = db.transaction(HANDLES_STORE, 'readonly');
      const req = tx.objectStore(HANDLES_STORE).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    if (rec?.handle) return rec;
    if (templateId && templateId !== 'global') {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(HANDLES_STORE, 'readonly');
        const req = tx.objectStore(HANDLES_STORE).get(makeDirHandleKey(userId, 'global'));
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    }
    return null;
  } catch {
    return null;
  }
}

export async function saveFileHandle(userId, mediaId, fileHandle, meta = {}) {
  if (!fileHandle) return null;
  const db = await openDb();
  const key = makeFileHandleKey(userId, mediaId);
  await new Promise((resolve, reject) => {
    const tx = db.transaction(HANDLES_STORE, 'readwrite');
    tx.objectStore(HANDLES_STORE).put({
      key,
      userId: userId || 'anon',
      templateId: meta.templateId || null,
      mediaId,
      kind: 'file',
      name: fileHandle.name || meta.name || 'media',
      origin: getCurrentOrigin(),
      handle: fileHandle,
      savedAt: Date.now(),
    });
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error || new Error('Failed to save file handle'));
  });
  return key;
}

export async function getFileHandleRecord(userId, mediaId) {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(HANDLES_STORE, 'readonly');
      const req = tx.objectStore(HANDLES_STORE).get(makeFileHandleKey(userId, mediaId));
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function pickLocalMediaWithFileSystem() {
  if (typeof window === 'undefined' || typeof window.showOpenFilePicker !== 'function') {
    return null;
  }
  const handles = await window.showOpenFilePicker({
    multiple: true,
    types: [
      {
        description: 'Images & Videos',
        accept: {
          'image/*': ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'],
          'video/*': ['.mp4', '.mov', '.webm', '.mkv', '.avi'],
        },
      },
    ],
  });
  const results = [];
  for (const handle of handles) {
    const file = await handle.getFile();
    results.push({ file, handle });
  }
  return results;
}

export async function pickLocalDirectory() {
  if (typeof window === 'undefined' || typeof window.showDirectoryPicker !== 'function') {
    return null;
  }
  return await window.showDirectoryPicker({ mode: 'read' });
}

export async function matchFilesInDirectory(dirHandle, targetNames = []) {
  const wanted = new Set(targetNames.map((n) => String(n || '').toLowerCase()));
  const matched = new Map();
  if (!dirHandle || wanted.size === 0) return matched;

  for await (const entry of dirHandle.values()) {
    if (entry.kind === 'file') {
      const lower = entry.name.toLowerCase();
      if (wanted.has(lower)) {
        matched.set(lower, entry);
      }
    }
  }
  return matched;
}

// ---------- Core IndexedDB Blob Store ----------

export async function saveLocalMediaBlob(userId, mediaId, blob, meta = {}) {
  if (!(blob instanceof Blob)) {
    throw new Error('Only real Blob/File objects can be saved in Local Media storage');
  }
  // Proactively request persistent storage once per session
  requestPersistentStorage().catch(() => {});

  const db = await openDb();
  const origin = meta.origin || getCurrentOrigin();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.put({
      key: makeKey(userId, mediaId),
      userId: userId || 'anon',
      templateId: meta.templateId || null,
      mediaId,
      blob,
      origin,
      relativeName: meta.relativeName || meta.name || blob.name || 'media',
      dirHandleKey: meta.dirHandleKey || null,
      name: meta.name || blob.name || 'media',
      type: meta.type || (blob.type?.startsWith('video/') ? 'video' : 'image'),
      mimeType: blob.type || meta.mimeType || '',
      size: blob.size || 0,
      savedAt: Date.now(),
    });
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error || new Error('Failed to save local media'));
  });

  if (meta.fileHandle) {
    saveFileHandle(userId, mediaId, meta.fileHandle, {
      templateId: meta.templateId || null,
      name: meta.name || blob.name || 'media',
    }).catch(() => {});
  }
  return true;
}

export async function getLocalMediaRecord(userId, mediaId) {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(makeKey(userId, mediaId));
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

export async function resolveLocalMediaItem(userId, item, options = {}) {
  const { templateId = null, requestPermission = false } = options;
  const mediaId = typeof item === 'string' ? item : item?.id;
  const currentOrigin = getCurrentOrigin();
  const savedOrigin = (typeof item === 'object' ? item?.saved_origin : null) || null;
  const targetName = (typeof item === 'object' ? item?.name : null) || '';

  if (!mediaId) {
    return {
      status: 'file_deleted_from_disk',
      blob: null,
      source: null,
      savedOrigin,
      currentOrigin,
      handleName: null,
    };
  }

  // 1) Try IndexedDB Blob directly (fastest & most persistent)
  const rec = await getLocalMediaRecord(userId, mediaId);
  if (rec?.blob instanceof Blob && rec.blob.size > 0) {
    return {
      status: 'ok',
      blob: rec.blob,
      source: 'blob',
      savedOrigin: rec.origin || savedOrigin,
      currentOrigin,
      handleName: null,
    };
  }

  // 2) Try saved FileSystemFileHandle
  const fileRec = await getFileHandleRecord(userId, mediaId);
  if (fileRec?.handle) {
    const perm = await verifyHandlePermission(fileRec.handle, requestPermission);
    if (perm === 'granted') {
      try {
        const file = await fileRec.handle.getFile();
        // Re-cache real blob in IndexedDB so future loads are instant
        saveLocalMediaBlob(userId, mediaId, file, {
          templateId: templateId || fileRec.templateId || rec?.templateId || null,
          name: file.name || targetName || fileRec.name,
          origin: fileRec.origin || currentOrigin,
        }).catch(() => {});
        return {
          status: 'ok',
          blob: file,
          source: 'file_handle',
          savedOrigin: fileRec.origin || savedOrigin,
          currentOrigin,
          handleName: fileRec.name || file.name,
        };
      } catch (err) {
        if (err?.name === 'NotFoundError') {
          return {
            status: 'file_deleted_from_disk',
            blob: null,
            source: 'file_handle',
            savedOrigin: fileRec.origin || savedOrigin,
            currentOrigin,
            handleName: fileRec.name || targetName,
          };
        }
      }
    } else {
      return {
        status: 'permission_required',
        blob: null,
        source: 'file_handle',
        savedOrigin: fileRec.origin || savedOrigin,
        currentOrigin,
        handleName: fileRec.name || targetName,
      };
    }
  }

  // 3) Try saved FileSystemDirectoryHandle for this template (or global fallback)
  const dirRec = await getDirectoryHandleRecord(userId, templateId || rec?.templateId || 'global');
  if (dirRec?.handle && targetName) {
    const perm = await verifyHandlePermission(dirRec.handle, requestPermission);
    if (perm === 'granted') {
      try {
        const fh = await dirRec.handle.getFileHandle(rec?.relativeName || targetName);
        const file = await fh.getFile();
        saveLocalMediaBlob(userId, mediaId, file, {
          templateId: templateId || dirRec.templateId || null,
          name: file.name || targetName,
          origin: dirRec.origin || currentOrigin,
          fileHandle: fh,
          dirHandleKey: dirRec.key,
        }).catch(() => {});
        return {
          status: 'ok',
          blob: file,
          source: 'dir_handle',
          savedOrigin: dirRec.origin || savedOrigin,
          currentOrigin,
          handleName: dirRec.name,
        };
      } catch (err) {
        if (err?.name !== 'NotFoundError') {
          return {
            status: 'permission_required',
            blob: null,
            source: 'dir_handle',
            savedOrigin: dirRec.origin || savedOrigin,
            currentOrigin,
            handleName: dirRec.name,
          };
        }
      }
    } else {
      return {
        status: 'permission_required',
        blob: null,
        source: 'dir_handle',
        savedOrigin: dirRec.origin || savedOrigin,
        currentOrigin,
        handleName: dirRec.name,
      };
    }
  }

  // 4) Check origin mismatch (e.g. saved on localhost:5173 vs opened on ap-fbd.pages.dev)
  const effectiveSavedOrigin = savedOrigin || rec?.origin || null;
  if (effectiveSavedOrigin && currentOrigin && effectiveSavedOrigin !== currentOrigin) {
    return {
      status: 'missing_origin_mismatch',
      blob: null,
      source: null,
      savedOrigin: effectiveSavedOrigin,
      currentOrigin,
      handleName: null,
    };
  }

  // 5) Genuine missing / deleted file
  return {
    status: 'file_deleted_from_disk',
    blob: null,
    source: null,
    savedOrigin: effectiveSavedOrigin,
    currentOrigin,
    handleName: null,
  };
}

export async function getLocalMediaBlob(userId, mediaId, options = {}) {
  const res = await resolveLocalMediaItem(userId, { id: mediaId }, options);
  return res.blob || null;
}

export async function deleteLocalMediaBlob(userId, mediaId) {
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction([STORE_NAME, HANDLES_STORE], 'readwrite');
      tx.objectStore(STORE_NAME).delete(makeKey(userId, mediaId));
      tx.objectStore(HANDLES_STORE).delete(makeFileHandleKey(userId, mediaId));
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore cleanup error
  }
}

// Re-check a template's saved directory handle permission (for the 1-click banner)
export async function getTemplateFolderStatus(userId, templateId) {
  const dirRec = await getDirectoryHandleRecord(userId, templateId);
  if (!dirRec?.handle) {
    return { hasFolder: false, permission: 'none', name: null, origin: null };
  }
  const perm = await verifyHandlePermission(dirRec.handle, false);
  return {
    hasFolder: true,
    permission: perm,
    name: dirRec.name || dirRec.handle.name || 'Local Folder',
    origin: dirRec.origin || null,
    handle: dirRec.handle,
    key: dirRec.key,
  };
}

// NOTE: Never wipe another user's or the current user's IndexedDB database on sign-out/token refresh.
// Every record is already strictly isolated by userId key prefix.
export async function purgeLocalMediaExcept(_keepUserId = null) {
  // Intentionally a no-op for persistent local media so closing the browser,
  // session expiry, or signing out & back in never destroys the user's saved Local blobs/handles.
  return true;
}

export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error('Failed to read local blob'));
    reader.readAsDataURL(blob);
  });
}

export function inferMediaSourceType(item) {
  if (!item || typeof item !== 'object') return 'local';
  const explicit = String(item.source_type || '').toLowerCase().trim();
  const provider = String(item.storage_provider || '').toLowerCase().trim();
  const source = String(item.source || '').toLowerCase().trim();
  const url = String(item.url || '').trim();
  const storagePath = String(item.storage_path || '').trim();

  // 1) MEGA / Cloud storage
  if (
    explicit === 'mega' ||
    explicit === 'cloud' ||
    provider === 'mega' ||
    source === 'mega' ||
    source === 'cloud' ||
    url.includes('/functions/v1/mega-storage') ||
    storagePath.startsWith('AP-FBD/')
  ) {
    return 'mega';
  }

  // 2) External web URL / Google Drive (even when Template primary mode is Local!)
  if (explicit === 'url' || provider === 'url' || source === 'url') {
    return 'url';
  }
  if (/^https?:\/\//i.test(url)) {
    return 'url';
  }

  // 3) Local browser file (IndexedDB blob / FileSystemHandle / local:// / blob:)
  return 'local';
}

const MISSING_POLICY_PREFIX = 'ap_fbd_missing_policy_v1';

function getMissingPolicyStorageKey(userId, templateId) {
  return `${userId ? `ap_fbd_u_${userId}_` : ''}${MISSING_POLICY_PREFIX}_${templateId || 'default'}`;
}

export function getMissingMediaPolicy(userId, templateId) {
  if (typeof localStorage === 'undefined' || !templateId) return 'pause';
  try {
    const val = localStorage.getItem(getMissingPolicyStorageKey(userId, templateId));
    return val === 'skip' ? 'skip' : 'pause';
  } catch {
    return 'pause';
  }
}

export function setMissingMediaPolicy(userId, templateId, policy) {
  if (typeof localStorage === 'undefined' || !templateId) return;
  try {
    const normalized = policy === 'skip' ? 'skip' : 'pause';
    localStorage.setItem(getMissingPolicyStorageKey(userId, templateId), normalized);
  } catch {
    // ignore storage errors
  }
}

export function hasMegaCloudMedia(tpl) {
  const items = tpl?.media;
  if (!Array.isArray(items) || items.length === 0) return false;
  return items.some((m) => inferMediaSourceType(m) === 'mega');
}

export function buildLocalFileMetadata(file, existing = {}) {
  return {
    file_name: file?.name || existing.file_name || existing.name || 'media',
    file_size: Number(file?.size ?? existing.file_size ?? existing.size ?? 0),
    last_modified: Number(file?.lastModified ?? existing.last_modified ?? 0) || null,
    relative_path:
      file?.webkitRelativePath || existing.relative_path || null,
    mimeType: file?.type || existing.mimeType || '',
  };
}

/**
 * Matches a candidate picked File against a template media item by fingerprint:
 *   1. Exact match: file_name + file_size + last_modified
 *   2. Strong match: file_name + file_size
 *   3. Legacy fallback: exact file_name (for templates saved before size/lastModified were recorded)
 */
export function matchMediaItemFingerprint(file, item) {
  if (!file || !item) return 0;
  const fName = String(file.name || '').trim().toLowerCase();
  const iName = String(item.file_name || item.name || '').trim().toLowerCase();
  if (!fName || !iName || fName !== iName) return 0;

  const fSize = Number(file.size || 0);
  const iSize = Number(item.file_size || item.size || 0);
  const fMod = Number(file.lastModified || 0);
  const iMod = Number(item.last_modified || 0);

  if (iSize > 0 && fSize === iSize && iMod > 0 && fMod === iMod) {
    return 100;
  }
  if (iSize > 0 && fSize === iSize) {
    return 80;
  }
  if (iSize === 0) {
    return 50;
  }
  return 0;
}

export function normalizeMediaSource(tplOrSource) {
  if (typeof tplOrSource === 'string') {
    return tplOrSource === 'cloud' ? 'cloud' : 'local';
  }
  if (!tplOrSource || typeof tplOrSource !== 'object') {
    return 'local';
  }
  if (tplOrSource.media_source === 'cloud') {
    return 'cloud';
  }
  if (hasMegaCloudMedia(tplOrSource)) {
    return 'cloud';
  }
  return 'local';
}
