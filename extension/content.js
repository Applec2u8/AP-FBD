/**
 * AP-FBD Facebook Group Content Script
 * Safely locates ONLY the Group Composer above the feed, scopes all text/media/submit
 * actions strictly inside the active Composer Dialog, preserves newlines, clears selection,
 * and verifies media preview before posting.
 */

const DEFAULT_DRY_RUN_MODE = true;
const DEBUG_MODE = true;

const FB_SELECTORS = {
  composerTriggerPhrases: [
    'เขียนอะไรสักหน่อย',
    'เขียนอะไรบางอย่าง',
    'สร้างโพสต์สาธารณะ',
    'write something',
    'create a public post',
  ],
  blockedButtonKeywords: [
    'เชิญ',
    'invite',
    'แชร์',
    'share',
    'แสดงความคิดเห็น',
    'comment',
    'ถูกใจ',
    'like',
  ],
  feedPostSelectors: [
    'div[role="feed"] div[role="article"]',
    'div[role="main"] div[role="article"]',
  ],
  composerDialog: 'div[role="dialog"]',
  composerTextbox: 'div[role="textbox"][contenteditable="true"]',
  fileInput: 'input[type="file"]',
  photoVideoButtons: [
    '[aria-label*="รูปภาพ/วิดีโอ"]',
    '[aria-label*="Photo/video"]',
    '[aria-label*="รูปภาพ"]',
    '[aria-label*="Photo"]',
  ],
  mediaPreviewSelectors: [
    'img[src^="blob:"]',
    'video[src^="blob:"]',
    '[aria-label*="ลบ"]',
    '[aria-label*="Remove"]',
    '[aria-label*="แก้ไขทั้งหมด"]',
    '[aria-label*="Edit all"]',
  ],
  submitButtons: [
    'div[aria-label="โพสต์"][role="button"]',
    'div[aria-label="Post"][role="button"]',
    'button[type="submit"]',
  ],
  spamOrSecurityKeywords: [
    'คุณถูกบล็อกชั่วคราว',
    'temporarily blocked',
    'we limit how often',
    'กรุณาเข้าสู่ระบบ',
    'log in to continue',
    'account restricted',
  ],
};

function debugLog(step, details) {
  if (!DEBUG_MODE) return;
  console.log(`[AP-FBD Debug] ${step}:`, details);
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function composePostText({ renderedText = '', opening_text, description, hashtags }) {
  if (opening_text || description || hashtags) {
    const tagStr = Array.isArray(hashtags) ? hashtags.join(' ') : hashtags || '';
    return [opening_text, description, tagStr]
      .map((s) => (s || '').trim())
      .filter(Boolean)
      .join('\n\n');
  }
  return String(renderedText || '').replace(/\r\n/g, '\n').trim();
}

function isBlockedElement(el) {
  if (!el) return true;
  const label = (el.getAttribute?.('aria-label') || '').toLowerCase();
  const text = (el.innerText || el.textContent || '').toLowerCase();
  const combined = `${label} ${text}`;
  return FB_SELECTORS.blockedButtonKeywords.some((kw) =>
    combined.includes(kw.toLowerCase())
  );
}

function isInsideFeedPost(el) {
  return Boolean(el?.closest?.('div[role="article"], div[role="feed"]'));
}

function getFirstFeedPost() {
  for (const sel of FB_SELECTORS.feedPostSelectors) {
    const post = document.querySelector(sel);
    if (post) return post;
  }
  return null;
}

function isAboveFirstFeedPost(el, firstPost) {
  if (!firstPost) return true;
  if (isInsideFeedPost(el)) return false;
  const pos = el.compareDocumentPosition(firstPost);
  const domOrderBefore = Boolean(pos & Node.DOCUMENT_POSITION_FOLLOWING);
  const rectEl = el.getBoundingClientRect();
  const rectPost = firstPost.getBoundingClientRect();
  return domOrderBefore && rectEl.top <= rectPost.top;
}

function findGroupComposerTrigger() {
  const triedSelectors = [];
  const firstPost = getFirstFeedPost();
  const mainRoot = document.querySelector('div[role="main"]') || document.body;

  for (const phrase of FB_SELECTORS.composerTriggerPhrases) {
    const sel = `[role="button"][aria-label*="${phrase}" i]`;
    triedSelectors.push(sel);
    const candidates = Array.from(mainRoot.querySelectorAll(sel));
    for (const el of candidates) {
      if (isBlockedElement(el)) continue;
      if (!isAboveFirstFeedPost(el, firstPost)) continue;
      debugLog('Matched Composer Trigger (aria-label)', {
        selector: sel,
        ariaLabel: el.getAttribute('aria-label'),
        text: (el.innerText || '').trim(),
      });
      return { element: el, triedSelectors };
    }
  }

  const btnSelector = 'div[role="main"] div[role="button"]';
  triedSelectors.push(btnSelector);
  const buttons = Array.from(document.querySelectorAll(btnSelector));
  for (const btn of buttons) {
    if (isBlockedElement(btn)) continue;
    if (!isAboveFirstFeedPost(btn, firstPost)) continue;

    const text = (btn.innerText || btn.textContent || '').trim().toLowerCase();
    const aria = (btn.getAttribute('aria-label') || '').trim().toLowerCase();
    const matchedPhrase = FB_SELECTORS.composerTriggerPhrases.find(
      (p) => text.includes(p.toLowerCase()) || aria.includes(p.toLowerCase())
    );

    if (matchedPhrase) {
      debugLog('Matched Composer Trigger (text)', {
        matchedPhrase,
        ariaLabel: btn.getAttribute('aria-label'),
        text: (btn.innerText || '').trim(),
      });
      return { element: btn, triedSelectors };
    }
  }

  debugLog('Composer Trigger NOT FOUND', { triedSelectors });
  return { element: null, triedSelectors };
}

function findActiveComposerDialog() {
  const dialogs = Array.from(document.querySelectorAll(FB_SELECTORS.composerDialog));
  for (const dlg of dialogs) {
    if (isInsideFeedPost(dlg)) continue;
    const tb = dlg.querySelector(FB_SELECTORS.composerTextbox);
    if (tb) {
      return { dialog: dlg, textbox: tb };
    }
  }
  return { dialog: null, textbox: null };
}

function detectSpamOrLogoutDialog() {
  const bodyText = (document.body?.innerText || '').toLowerCase();
  return FB_SELECTORS.spamOrSecurityKeywords.some((kw) =>
    bodyText.includes(kw.toLowerCase())
  );
}

/**
 * Inserts multi-line text into Facebook's Lexical/Draft.js editor preserving \n\n,
 * then clears selection/focus so no highlight stays on the last hashtag.
 */
async function insertTextIntoComposer(textbox, text) {
  textbox.focus();
  await sleep(150);

  // Clear existing content if any
  const sel = window.getSelection();
  if (sel) {
    sel.selectAllChildren(textbox);
    sel.deleteFromDocument();
  }

  // Primary: ClipboardEvent paste preserves \n\n paragraphs in Facebook Lexical editor
  const dt = new DataTransfer();
  dt.setData('text/plain', text);
  const pasteEvent = new ClipboardEvent('paste', {
    clipboardData: dt,
    bubbles: true,
    cancelable: true,
  });
  textbox.dispatchEvent(pasteEvent);
  await sleep(450);

  // Fallback if paste was blocked/ignored (common when browser window is unfocused)
  let currentText = (textbox.innerText || '').trim();
  if (!currentText && text.trim()) {
    textbox.focus();
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].length > 0) {
        document.execCommand('insertText', false, lines[i]);
      }
      if (i < lines.length - 1) {
        document.execCommand('insertParagraph', false);
      }
    }
    textbox.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
    await sleep(350);
  }

  // Collapse and clear selection + blur so hashtag is NOT left highlighted
  const afterSel = window.getSelection();
  if (afterSel) {
    afterSel.collapseToEnd();
    afterSel.removeAllRanges();
  }
  textbox.blur();
}

/**
 * Loads media in exact `order`, attaches to input[type="file"] inside dialog,
 * and waits for preview thumbnails to appear. Fails loudly on any error.
 */
async function fetchMediaWithTimeoutAndRetry(url, headers, isVideo, label) {
  const timeoutMs = isVideo ? 90000 : 20000; // 90s for video, 20s for image
  const kindLabel = isVideo ? 'video' : 'image';
  const maxAttempts = 2;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(url, { headers, signal: controller.signal });
      clearTimeout(timer);

      if (res.ok) {
        return { ok: true, blob: await res.blob() };
      }

      if (res.status === 401) {
        return {
          ok: false,
          error: `media_auth_401 (ยืนยันตัวตนไม่ผ่าน HTTP 401 สำหรับ ${label})`,
        };
      }
      if (res.status === 403) {
        return {
          ok: false,
          error: `media_forbidden_403 (สิทธิ์ user_id ไม่ตรงกับไฟล์ ${label})`,
        };
      }
      if (res.status === 404) {
        return {
          ok: false,
          error: `media_not_found_404 (ไม่พบไฟล์ ${label} บน MEGA)`,
        };
      }

      // Retry transient 5xx / 546 once
      if ((res.status === 546 || res.status >= 500) && attempt < maxAttempts) {
        await sleep(1200);
        continue;
      }

      if (res.status === 546) {
        return {
          ok: false,
          error: `media_${kindLabel}_546 (Edge Function RAM/CPU เต็มขณะดึง${isVideo ? 'วิดีโอ' : 'รูป'} ${label} — ไฟล์ยังอยู่บน MEGA ไม่ต้องอัปโหลดใหม่)`,
        };
      }

      return {
        ok: false,
        error: `media_fetch_failed (HTTP ${res.status} for ${label})`,
      };
    } catch (err) {
      clearTimeout(timer);
      const isTimeout = err?.name === 'AbortError';
      if (attempt < maxAttempts) {
        await sleep(1000);
        continue;
      }
      return {
        ok: false,
        error: isTimeout
          ? `media_${kindLabel}_timeout (ดึง${isVideo ? 'วิดีโอ' : 'รูป'} ${label} เกิน ${timeoutMs / 1000}s)`
          : `media_load_error (${label}): ${err.message}`,
      };
    }
  }

  return { ok: false, error: `media_fetch_failed (${label})` };
}

const pendingLocalMedia = new Map(); // requestId -> { resolve, reject, chunks, mimeType, totalChunks, timer }

chrome.runtime.onMessage.addListener((message) => {
  if (message?.type === 'LOCAL_MEDIA_CHUNK') {
    const { requestId, chunkIndex, totalChunks, mimeType, data, error } = message.payload || {};
    const entry = pendingLocalMedia.get(requestId);
    if (!entry) return;
    if (error) {
      clearTimeout(entry.timer);
      pendingLocalMedia.delete(requestId);
      entry.reject(new Error(error));
      return;
    }
    if (mimeType) entry.mimeType = mimeType;
    if (totalChunks) entry.totalChunks = totalChunks;
    entry.chunks[chunkIndex] = data;
    entry.received += 1;

    if (entry.received >= entry.totalChunks) {
      clearTimeout(entry.timer);
      pendingLocalMedia.delete(requestId);
      try {
        const byteArrays = [];
        for (let i = 0; i < entry.totalChunks; i++) {
          const b64 = entry.chunks[i] || '';
          const binary = atob(b64);
          const bytes = new Uint8Array(binary.length);
          for (let j = 0; j < binary.length; j++) {
            bytes[j] = binary.charCodeAt(j);
          }
          byteArrays.push(bytes);
        }
        entry.resolve(new Blob(byteArrays, { type: entry.mimeType || 'application/octet-stream' }));
      } catch (err) {
        entry.reject(err);
      }
    }
  }
});

function fetchLocalMediaViaBridge(mediaId, label, timeoutMs = 60000) {
  return new Promise((resolve, reject) => {
    const requestId = `lm-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    const timer = setTimeout(() => {
      pendingLocalMedia.delete(requestId);
      reject(new Error(`local_media_timeout (ดึงไฟล์ ${label} จากเครื่องเกิน ${timeoutMs / 1000}s)`));
    }, timeoutMs);

    pendingLocalMedia.set(requestId, {
      resolve,
      reject,
      chunks: [],
      mimeType: '',
      totalChunks: 1,
      received: 0,
      timer,
    });

    try {
      chrome.runtime.sendMessage({
        type: 'GET_LOCAL_MEDIA',
        payload: { requestId, mediaId },
      });
    } catch (err) {
      clearTimeout(timer);
      pendingLocalMedia.delete(requestId);
      reject(err);
    }
  });
}

function resolveValidMimeType(rawType, fileName, isVideo) {
  const lower = String(rawType || '').toLowerCase().trim();
  if (lower && lower !== 'application/octet-stream') {
    if ((isVideo && lower.startsWith('video/')) || (!isVideo && lower.startsWith('image/'))) {
      return lower;
    }
  }
  const name = String(fileName || '').toLowerCase();
  if (name.endsWith('.mov')) return 'video/quicktime';
  if (name.endsWith('.webm')) return 'video/webm';
  if (name.endsWith('.mkv')) return 'video/x-matroska';
  if (name.endsWith('.mp4')) return 'video/mp4';
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.webp')) return 'image/webp';
  if (name.endsWith('.gif')) return 'image/gif';
  if (name.endsWith('.jpg') || name.endsWith('.jpeg')) return 'image/jpeg';
  return isVideo ? 'video/mp4' : 'image/jpeg';
}

async function attachMediaToComposer(dialog, mediaList, auth = null, mediaSource = 'local') {
  const sortedMedia = [...mediaList].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  if (sortedMedia.length === 0) return { ok: true };

  let fileInput = dialog.querySelector(FB_SELECTORS.fileInput);

  if (!fileInput) {
    for (const sel of FB_SELECTORS.photoVideoButtons) {
      const btn = dialog.querySelector(sel);
      if (btn && !isBlockedElement(btn)) {
        debugLog('Clicking Photo/Video button to reveal file input', { selector: sel });
        btn.click();
        break;
      }
    }
    for (let i = 0; i < 6; i++) {
      await sleep(350);
      fileInput = dialog.querySelector(FB_SELECTORS.fileInput);
      if (fileInput) break;
    }
  }

  if (!fileInput) {
    return { ok: false, error: 'media_input_not_found_in_dialog' };
  }

  const dt = new DataTransfer();
  for (let i = 0; i < sortedMedia.length; i++) {
    const item = sortedMedia[i];
    const headers = {};
    if (
      auth?.accessToken &&
      typeof item.url === 'string' &&
      item.url.includes('/functions/v1/')
    ) {
      headers.Authorization = `Bearer ${auth.accessToken}`;
      if (auth.anonKey) {
        headers.apikey = auth.anonKey;
      }
    }

    const isVideo =
      item.type === 'video' || /\.(mp4|mov|webm)(\?|$)/i.test(item.name || item.url || '');
    const label = item.name || i + 1;
    const isLocalMode = mediaSource === 'local' || item.source === 'local';

    let blob = null;
    if (typeof item.url === 'string' && item.url.startsWith('data:')) {
      // Fast Local path: already resolved data URL
      const res = await fetch(item.url);
      blob = await res.blob();
    } else if (typeof item.url === 'string' && item.url.startsWith('local://')) {
      // Stream Local IndexedDB file on-demand in safe 3 MB chunks from Dashboard tab
      const mediaId = item.id || item.url.slice('local://'.length);
      try {
        blob = await fetchLocalMediaViaBridge(mediaId, label, isVideo ? 120000 : 30000);
      } catch (localErr) {
        return {
          ok: false,
          error: `local_media_failed (${localErr.message})`,
        };
      }
    } else if (isLocalMode && !item.url) {
      return {
        ok: false,
        error: `local_media_missing (ไม่พบไฟล์ Local ${label} ในเครื่องนี้ — กรุณาเลือกไฟล์ใหม่ในหน้า Templates)`,
      };
    } else {
      const fetched = await fetchMediaWithTimeoutAndRetry(item.url, headers, isVideo, label);
      if (!fetched.ok) {
        return { ok: false, error: fetched.error };
      }
      blob = fetched.blob;
    }

    const mimeType = resolveValidMimeType(blob.type || item.mimeType, item.name || item.url, isVideo);
    const ext = mimeType.split('/')[1]?.replace('quicktime', 'mov') || (isVideo ? 'mp4' : 'jpg');
    const file = new File([blob], item.name || `media-${i + 1}.${ext}`, {
      type: mimeType,
    });
    debugLog('Prepared media file for Facebook composer', {
      name: file.name,
      type: file.type,
      size: file.size,
      rawBlobType: blob.type,
    });
    dt.items.add(file);
  }

  if (dt.files.length === 0) {
    return { ok: false, error: 'media_datatransfer_empty' };
  }

  fileInput.files = dt.files;
  fileInput.dispatchEvent(new Event('change', { bubbles: true }));
  fileInput.dispatchEvent(new Event('input', { bubbles: true }));

  // Wait up to 8 seconds for media preview to render inside the dialog
  const previewQuery = FB_SELECTORS.mediaPreviewSelectors.join(', ');
  let previewReady = false;
  for (let attempt = 0; attempt < 16; attempt++) {
    await sleep(500);
    const previews = dialog.querySelectorAll(previewQuery);
    if (previews.length > 0) {
      previewReady = true;
      break;
    }
  }

  if (!previewReady) {
    return { ok: false, error: 'media_preview_timeout' };
  }

  debugLog('Media attached and preview verified', { count: dt.files.length });
  return { ok: true };
}

// ---- Video Queue Guard (Active ONLY on video / mixed rows) ----
let videoGuardActive = false;
let videoGuardForceStopped = false;
let videoGuardOverlayEl = null;

function handleVideoBeforeUnload(e) {
  if (!videoGuardActive) return;
  e.preventDefault();
  e.returnValue = '';
  return '';
}

function activateVideoPageGuard(locale = 'th') {
  videoGuardActive = true;
  videoGuardForceStopped = false;
  window.addEventListener('beforeunload', handleVideoBeforeUnload);

  if (videoGuardOverlayEl) return;

  const labels = {
    en: {
      title: 'Video Guard Active',
      desc: 'Uploading/processing video — please stay on this tab until finished.',
      forceStop: 'Force Stop / Unlock',
    },
    lo: {
      title: 'Video Guard Active',
      desc: 'ກຳລັງນຳເຂົ້າ/ອັບໂຫຼດວິດີໂອ — ກະລຸນາຢູ່ໜ້ານີ້ຈົນກວ່າຈະສຳເລັດ',
      forceStop: 'Force Stop / ປົດລັອກສຸກເສີນ',
    },
    th: {
      title: 'Video Guard Active',
      desc: 'กำลังนำเข้า/อัปโหลดวิดีโอ — กรุณาอยู่หน้านี้และอย่าปิดแท็บจนกว่าจะเสร็จ',
      forceStop: 'Force Stop / ปลดล็อกฉุกเฉิน',
    },
  };
  const copy = labels[locale] || labels.th;

  const wrapper = document.createElement('div');
  wrapper.id = 'ap-fbd-video-guard-overlay';
  wrapper.style.cssText =
    'position:fixed;inset:0;z-index:2147483640;background:rgba(15,23,42,0.18);pointer-events:auto;display:flex;align-items:flex-start;justify-content:center;padding-top:16px;';

  const banner = document.createElement('div');
  banner.style.cssText =
    'pointer-events:auto;display:flex;flex-wrap:wrap;align-items:center;gap:10px;max-width:640px;margin:0 12px;padding:10px 16px;border-radius:999px;background:#4c1d95;color:#fff;font-family:system-ui,-apple-system,sans-serif;font-size:12px;box-shadow:0 12px 32px rgba(0,0,0,0.35);border:1px solid rgba(255,255,255,0.22);';

  const textWrap = document.createElement('div');
  textWrap.style.cssText = 'display:flex;flex-direction:column;line-height:1.3;';
  const titleEl = document.createElement('strong');
  titleEl.textContent = copy.title;
  titleEl.style.cssText = 'font-size:12px;font-weight:700;';
  const descEl = document.createElement('span');
  descEl.textContent = copy.desc;
  descEl.style.cssText = 'font-size:11px;opacity:0.9;';
  textWrap.appendChild(titleEl);
  textWrap.appendChild(descEl);

  const stopBtn = document.createElement('button');
  stopBtn.type = 'button';
  stopBtn.textContent = copy.forceStop;
  stopBtn.style.cssText =
    'border:none;border-radius:999px;background:#e41e3f;color:#fff;font-size:11px;font-weight:700;padding:6px 12px;cursor:pointer;white-space:nowrap;';
  stopBtn.addEventListener('click', (evt) => {
    evt.preventDefault();
    evt.stopPropagation();
    videoGuardForceStopped = true;
    releaseVideoPageGuard();
    try {
      chrome.runtime.sendMessage({ type: 'FORCE_STOP_VIDEO_GUARD' });
    } catch {
      // ignore
    }
  });

  banner.appendChild(textWrap);
  banner.appendChild(stopBtn);
  wrapper.appendChild(banner);
  document.body.appendChild(wrapper);
  videoGuardOverlayEl = wrapper;
}

function releaseVideoPageGuard() {
  videoGuardActive = false;
  window.removeEventListener('beforeunload', handleVideoBeforeUnload);
  if (videoGuardOverlayEl) {
    try {
      videoGuardOverlayEl.remove();
    } catch {
      // ignore
    }
    videoGuardOverlayEl = null;
  }
}

async function handleExecuteGroupPost(payload) {
  const {
    renderedText,
    opening_text,
    description,
    hashtags,
    media = [],
    mediaSource = 'local',
    hasVideo = false,
    locale = 'th',
    auth = null,
    dryRun,
  } = payload || {};
  const isDryRun = dryRun !== undefined ? Boolean(dryRun) : DEFAULT_DRY_RUN_MODE;
  const finalPostText = composePostText({ renderedText, opening_text, description, hashtags });
  const isVideoQueue =
    Boolean(hasVideo) ||
    media.some(
      (m) =>
        String(m?.type || '').toLowerCase() === 'video' ||
        String(m?.mimeType || '').toLowerCase().startsWith('video/') ||
        /\.(mp4|mov|webm|mkv|m4v|avi)(\?|#|$)/i.test(`${m?.name || ''} ${m?.url || ''}`)
    );

  if (detectSpamOrLogoutDialog()) {
    return { ok: false, spamDetected: true };
  }

  // Activate beforeunload + guard overlay ONLY for video / mixed rows
  if (isVideoQueue) {
    activateVideoPageGuard(locale);
  }

  try {

  // 1. Locate & open Group Composer Dialog
  let { dialog, textbox } = findActiveComposerDialog();
  let triedSelectors = [];

  if (!dialog || !textbox) {
    const found = findGroupComposerTrigger();
    triedSelectors = found.triedSelectors;

    if (!found.element) {
      return {
        ok: false,
        error: `composer_not_found (checked: ${triedSelectors.join(' | ')})`,
      };
    }

    debugLog('Clicking Composer Trigger', {
      tag: found.element.tagName,
      ariaLabel: found.element.getAttribute('aria-label'),
      text: (found.element.innerText || '').trim(),
    });
    found.element.click();

    for (let attempt = 0; attempt < 6; attempt++) {
      await sleep(500);
      const active = findActiveComposerDialog();
      if (active.dialog && active.textbox) {
        dialog = active.dialog;
        textbox = active.textbox;
        break;
      }
    }
  }

  if (!dialog || !textbox) {
    return {
      ok: false,
      error: `composer_not_found (dialog_did_not_open; tried: ${triedSelectors.join(' | ')})`,
    };
  }

  // 2. Insert text preserving newlines & clear selection
  await insertTextIntoComposer(textbox, finalPostText);

  // 3. Attach media in exact `order` and wait for preview (fail loudly if error)
  const mediaResult = await attachMediaToComposer(dialog, media, auth, mediaSource);
  if (videoGuardForceStopped) {
    return { ok: false, forceStopped: true, error: 'video_guard_force_stopped' };
  }
  if (!mediaResult.ok) {
    return { ok: false, error: mediaResult.error };
  }

  if (detectSpamOrLogoutDialog()) {
    return { ok: false, spamDetected: true };
  }

  // 4. Submit post strictly inside the Composer Dialog (skipped when isDryRun is true)
  if (!isDryRun) {
    let submitBtn = null;
    for (const sel of FB_SELECTORS.submitButtons) {
      const candidate = dialog.querySelector(sel);
      if (candidate && !isBlockedElement(candidate)) {
        submitBtn = candidate;
        break;
      }
    }
    if (!submitBtn) {
      return { ok: false, error: 'composer_submit_not_found' };
    }

    // Wait up to 45s for Facebook to finish preparing media & enable the Post button
    const maxWaitSteps = media.some((m) => m.type === 'video' || /\.mp4|\.mov|\.webm/i.test(m.name || '')) ? 90 : 30;
    for (let s = 0; s < maxWaitSteps; s++) {
      const disabled =
        submitBtn.disabled ||
        submitBtn.getAttribute('aria-disabled') === 'true' ||
        submitBtn.getAttribute('tabindex') === '-1';
      if (!disabled) break;
      await sleep(500);
    }

    if (
      submitBtn.disabled ||
      submitBtn.getAttribute('aria-disabled') === 'true'
    ) {
      return { ok: false, error: 'composer_submit_still_disabled (media still processing)' };
    }

    debugLog('Clicking Submit Button', {
      ariaLabel: submitBtn.getAttribute('aria-label'),
      text: (submitBtn.innerText || '').trim(),
    });
    submitBtn.click();

    // Wait briefly for the posting dialog to close or show completion
    for (let w = 0; w < 20; w++) {
      if (videoGuardForceStopped) {
        return { ok: false, forceStopped: true, error: 'video_guard_force_stopped' };
      }
      await sleep(500);
      if (!document.body.contains(dialog)) break;
    }
  }

  return { ok: true, dryRun: isDryRun };
  } finally {
    if (isVideoQueue) {
      releaseVideoPageGuard();
    }
  }
}

function readGroupNameFromPage() {
  const cleanTitle = (raw) => {
    if (!raw) return '';
    return String(raw)
      .replace(/^\(\d+\)\s*/, '')
      .replace(/\s*[|\-–]\s*Facebook.*$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
  };

  const invalidNames = new Set(['facebook', 'notifications', 'chats', 'groups', 'watch', 'marketplace', '']);

  // 1. Primary: main heading inside Facebook Group page
  const mainEl = document.querySelector('[role="main"]') || document.body;
  const h1s = mainEl.querySelectorAll('h1');
  for (const h1 of h1s) {
    const candidate = cleanTitle(h1.innerText || h1.textContent || '');
    if (candidate && !invalidNames.has(candidate.toLowerCase()) && candidate.length <= 160) {
      return candidate;
    }
  }

  // 2. Secondary: OpenGraph title meta tag
  const ogTitle = document.querySelector('meta[property="og:title"]')?.getAttribute('content');
  const cleanedOg = cleanTitle(ogTitle);
  if (cleanedOg && !invalidNames.has(cleanedOg.toLowerCase())) {
    return cleanedOg;
  }

  // 3. Fallback: document.title
  const cleanedDoc = cleanTitle(document.title);
  if (cleanedDoc && !invalidNames.has(cleanedDoc.toLowerCase())) {
    return cleanedDoc;
  }

  return '';
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'EXECUTE_GROUP_POST') {
    handleExecuteGroupPost(message.payload)
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }
  if (message?.type === 'READ_GROUP_NAME') {
    const name = readGroupNameFromPage();
    sendResponse({ ok: Boolean(name), name });
    return true;
  }
  if (message?.type === 'RELEASE_VIDEO_GUARD') {
    releaseVideoPageGuard();
    sendResponse({ ok: true });
    return true;
  }
});
