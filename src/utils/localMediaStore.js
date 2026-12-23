// Strict per-user IndexedDB store for Local-mode template media blobs.
// Keeps large images/videos out of localStorage and never uploads them to MEGA.

const DB_NAME = 'ap_fbd_local_media_v1';
const STORE_NAME = 'media_blobs';
const DB_VERSION = 1;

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
        db.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

function makeKey(userId, mediaId) {
  return `${userId || 'anon'}:${mediaId}`;
}

export async function saveLocalMediaBlob(userId, mediaId, blob, meta = {}) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.put({
      key: makeKey(userId, mediaId),
      userId: userId || 'anon',
      mediaId,
      blob,
      name: meta.name || blob.name || 'media',
      type: meta.type || (blob.type?.startsWith('video/') ? 'video' : 'image'),
      mimeType: blob.type || '',
      size: blob.size || 0,
      savedAt: Date.now(),
    });
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error || new Error('Failed to save local media'));
  });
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

export async function getLocalMediaBlob(userId, mediaId) {
  const rec = await getLocalMediaRecord(userId, mediaId);
  return rec?.blob || null;
}

export async function deleteLocalMediaBlob(userId, mediaId) {
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(makeKey(userId, mediaId));
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore cleanup error
  }
}

export async function purgeLocalMediaExcept(keepUserId = null) {
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.openCursor();
      req.onsuccess = (evt) => {
        const cursor = evt.target.result;
        if (!cursor) return;
        const val = cursor.value;
        if (!keepUserId || val?.userId !== keepUserId) {
          cursor.delete();
        }
        cursor.continue();
      };
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore IndexedDB cleanup errors
  }
}

export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error || new Error('Failed to read local blob'));
    reader.readAsDataURL(blob);
  });
}

export function hasMegaCloudMedia(tpl) {
  const items = tpl?.media;
  if (!Array.isArray(items) || items.length === 0) return false;
  return items.some((m) => {
    const provider = String(m?.storage_provider || '').toLowerCase();
    const url = String(m?.url || '');
    const storagePath = String(m?.storage_path || '');
    return (
      provider === 'mega' ||
      m?.source === 'cloud' ||
      url.includes('/functions/v1/mega-storage') ||
      storagePath.startsWith('AP-FBD/')
    );
  });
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
  // Existing templates created before media_source migration were backfilled as 'local'
  // even though their media array points to MEGA cloud storage.
  if (hasMegaCloudMedia(tplOrSource)) {
    return 'cloud';
  }
  return 'local';
}
