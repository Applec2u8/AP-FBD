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

const BLOCK_DETECTION_RULES = {
  rate_limit: [
    'we limit how often',
    'try again later',
    'too many times',
    'slow down',
    'จำกัดความถี่',
    'ลองอีกครั้งในภายหลัง',
    'ลองใหม่อีกครั้งในภายหลัง',
    'จຳກັດຄວາມຖີ່',
    'ລອງໃໝ່ອີກຄັ້ງພາຍຫຼັງ',
  ],
  spam_block: [
    "can't use this feature",
    'cannot use this feature',
    'temporarily blocked',
    'community standards',
    'protect the community from spam',
    'account restricted',
    'you’re temporarily blocked',
    "you're temporarily blocked",
    'ไม่สามารถใช้ฟีเจอร์นี้',
    'ถูกบล็อกชั่วคราว',
    'มาตรฐานชุมชน',
    'ป้องกันชุมชนจากสแปม',
    'บัญชีถูกจำกัด',
    'ບໍ່ສາມາດໃຊ້ຟີເຈີນີ້',
    'ຖືກບລັອກຊົ່ວຄາວ',
    'ມາດຕະຖານຊຸມຊົນ',
    'ບັນຊີຖືກຈຳກັດ',
  ],
  dialog_error: [
    "couldn't post",
    'post failed',
    'something went wrong',
    'โพสต์ไม่สำเร็จ',
    'เกิดข้อผิดพลาด',
    'ไม่สามารถโพสต์ได้',
    'ໂພສບໍ່ສຳເລັດ',
    'ເກີດຂໍ້ຜິດພາດ',
  ],
};

function isWarningColor(colorStr) {
  if (!colorStr) return false;
  const match = String(colorStr).match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (!match) return false;
  const r = Number(match[1]);
  const g = Number(match[2]);
  const b = Number(match[3]);
  // Facebook red/orange warning text (e.g. #f02849, #e41e3f, #d97706, #ea580c, #d96b43)
  return r >= 175 && g <= 165 && b <= 130 && r - b >= 55;
}

function classifyBlockText(rawText) {
  const lower = String(rawText || '').toLowerCase();
  if (!lower.trim()) return null;
  for (const [reason, phrases] of Object.entries(BLOCK_DETECTION_RULES)) {
    for (const phrase of phrases) {
      if (lower.includes(phrase.toLowerCase())) {
        return {
          reason,
          matchedPhrase: phrase,
        };
      }
    }
  }
  return null;
}

function trimEvidenceText(text) {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
}

/**
 * Multi-Signal Rate-Limit / Spam Block detector.
 * Strictly avoids scanning `div[role="feed"]` posts so normal group content cannot cause false positives.
 */
function detectBlockSignal({ dialog = null, submitBtn = null } = {}) {
  // 1) Inspect active Composer Dialog (especially inline warning text right below the Post button)
  if (dialog && document.body.contains(dialog)) {
    const dialogText = String(dialog.innerText || '');
    const hit = classifyBlockText(dialogText);
    if (hit) {
      return {
        blocked: true,
        reason: hit.reason,
        matched_text: trimEvidenceText(
          extractSnippetAroundPhrase(dialogText, hit.matchedPhrase)
        ),
        group_url: location.href,
        timestamp: Date.now(),
      };
    }

    // Visual/structural signal: red/orange warning text positioned below the submit button
    if (submitBtn && document.body.contains(submitBtn)) {
      const btnRect = submitBtn.getBoundingClientRect();
      const candidates = dialog.querySelectorAll('span, div, p');
      for (const el of candidates) {
        if (el.children.length > 3) continue;
        const txt = String(el.innerText || '').trim();
        if (txt.length < 16 || txt.length > 350) continue;
        const rect = el.getBoundingClientRect();
        if (rect.top < btnRect.bottom - 4) continue;
        const style = window.getComputedStyle(el);
        if (isWarningColor(style.color)) {
          const lower = txt.toLowerCase();
          if (
            lower.includes('give feedback') ||
            lower.includes('learn more') ||
            lower.includes('limit') ||
            lower.includes('spam') ||
            lower.includes('blocked') ||
            lower.includes('try again') ||
            lower.includes('ส่งข้อเสนอแนะ') ||
            lower.includes('จำกัด') ||
            lower.includes('สแปม') ||
            lower.includes('บล็อก')
          ) {
            return {
              blocked: true,
              reason: lower.includes('limit') || lower.includes('try again') ? 'rate_limit' : 'spam_block',
              matched_text: trimEvidenceText(txt),
              group_url: location.href,
              timestamp: Date.now(),
            };
          }
        }
      }
    }
  }

  // 2) Inspect alert dialogs, alerts, and toast/status overlays outside the feed
  const alertContainers = document.querySelectorAll(
    'div[role="alertdialog"], div[role="alert"], div[role="dialog"]'
  );
  for (const el of alertContainers) {
    if (el === dialog || isInsideFeedPost(el)) continue;
    const text = String(el.innerText || '').trim();
    if (!text) continue;
    const hit = classifyBlockText(text);
    if (hit) {
      return {
        blocked: true,
        reason: hit.reason,
        matched_text: trimEvidenceText(
          extractSnippetAroundPhrase(text, hit.matchedPhrase)
        ),
        group_url: location.href,
        timestamp: Date.now(),
      };
    }
  }

  return null;
}

function extractSnippetAroundPhrase(fullText, phrase) {
  const raw = String(fullText || '').replace(/\s+/g, ' ').trim();
  const idx = raw.toLowerCase().indexOf(String(phrase || '').toLowerCase());
  if (idx === -1) return raw.slice(0, 180);
  const start = Math.max(0, idx - 24);
  const end = Math.min(raw.length, idx + phrase.length + 140);
  return raw.slice(start, end);
}

function showFacebookBlockBanner(evidence, locale = 'th') {
  const existing = document.getElementById('ap-fbd-block-alert-banner');
  if (existing) existing.remove();

  const titles = {
    en: 'Facebook Rate-Limit / Spam Block Detected — Queue Paused',
    th: 'Facebook ติดลิมิต/สแปม — หยุดคิวอัตโนมัติแล้ว',
    lo: 'Facebook ຕິດລິມິດ/ສະແປມ — ຢຸດຄິວອັດຕະໂນມັດແລ້ວ',
  };
  const closeLabels = { en: 'Dismiss', th: 'ปิดแจ้งเตือน', lo: 'ປິດແຈ້ງເຕືອນ' };

  const banner = document.createElement('div');
  banner.id = 'ap-fbd-block-alert-banner';
  banner.style.cssText =
    'position:fixed;top:16px;left:50%;transform:translateX(-50%);z-index:2147483646;display:flex;align-items:flex-start;gap:12px;max-width:560px;width:calc(100% - 24px);padding:12px 16px;border-radius:16px;background:#b91c1c;color:#fff;font-family:system-ui,-apple-system,sans-serif;font-size:12px;box-shadow:0 16px 40px rgba(0,0,0,0.45);border:1px solid rgba(255,255,255,0.28);';

  const body = document.createElement('div');
  body.style.cssText = 'flex:1;min-width:0;line-height:1.4;';
  const titleEl = document.createElement('strong');
  titleEl.textContent = titles[locale] || titles.th;
  titleEl.style.cssText = 'display:block;font-size:13px;font-weight:700;margin-bottom:2px;';
  const textEl = document.createElement('span');
  textEl.textContent = evidence?.matched_text || evidence?.reason || '';
  textEl.style.cssText = 'display:block;font-size:11px;opacity:0.95;word-break:break-word;';
  body.appendChild(titleEl);
  body.appendChild(textEl);

  const dismissBtn = document.createElement('button');
  dismissBtn.type = 'button';
  dismissBtn.textContent = closeLabels[locale] || closeLabels.th;
  dismissBtn.style.cssText =
    'flex-shrink:0;border:none;border-radius:999px;background:rgba(255,255,255,0.22);color:#fff;font-size:11px;font-weight:700;padding:5px 11px;cursor:pointer;white-space:nowrap;';
  dismissBtn.addEventListener('click', () => banner.remove());

  banner.appendChild(body);
  banner.appendChild(dismissBtn);
  document.body.appendChild(banner);
}

/**
 * Watches the DOM immediately after clicking Post using BOTH MutationObserver + short polling
 * to catch Facebook rate-limit / spam-block / dialog errors before ever marking success.
 */
function watchPostResult(dialog, submitBtn, isVideoQueue, locale) {
  return new Promise((resolve) => {
    const maxMs = isVideoQueue ? 22000 : 12000;
    const startAt = Date.now();
    let settled = false;
    let observer = null;
    let timer = null;

    const finish = (outcome) => {
      if (settled) return;
      settled = true;
      try {
        observer?.disconnect();
      } catch {
        // ignore
      }
      if (timer) clearInterval(timer);
      resolve(outcome);
    };

    const inspect = () => {
      if (videoGuardForceStopped) {
        finish({ ok: false, forceStopped: true });
        return;
      }

      const block = detectBlockSignal({ dialog, submitBtn });
      if (block) {
        showFacebookBlockBanner(block, locale);
        finish({ ok: false, spamDetected: true, blockEvidence: block });
        return;
      }

      if (!document.body.contains(dialog)) {
        // Wait 600ms after dialog closes to verify no post-close alert/toast pops up
        setTimeout(() => {
          const postBlock = detectBlockSignal({ dialog: null, submitBtn: null });
          if (postBlock) {
            showFacebookBlockBanner(postBlock, locale);
            finish({ ok: false, spamDetected: true, blockEvidence: postBlock });
          } else {
            finish({ ok: true, closed: true });
          }
        }, 600);
        return;
      }

      if (Date.now() - startAt >= maxMs) {
        finish({ ok: true, closed: false });
      }
    };

    try {
      observer = new MutationObserver(() => {
        inspect();
      });
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        characterData: true,
      });
    } catch {
      // MutationObserver fallback handled by polling interval below
    }

    timer = setInterval(inspect, 300);
    inspect();
  });
}

function detectSpamOrLogoutDialog() {
  const block = detectBlockSignal();
  if (block) return true;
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
      if (attempt < maxAttempts && !isTimeout) {
        await sleep(800);
        continue;
      }
      // Fallback: ask Extension background worker to fetch URL (bypasses Facebook page CORS)
      try {
        const bgRes = await new Promise((resolve) => {
          const fallbackTimer = setTimeout(
            () => resolve({ ok: false, error: 'bg_fetch_timeout' }),
            isVideo ? 65000 : 25000
          );
          chrome.runtime.sendMessage(
            { type: 'FETCH_REMOTE_MEDIA', payload: { url, isVideo, label } },
            (resp) => {
              clearTimeout(fallbackTimer);
              if (chrome.runtime.lastError) {
                resolve({ ok: false, error: chrome.runtime.lastError.message });
              } else {
                resolve(resp || { ok: false, error: 'empty_bg_response' });
              }
            }
          );
        });
        if (bgRes?.ok && bgRes.base64) {
          const binStr = atob(bgRes.base64);
          const bytes = new Uint8Array(binStr.length);
          for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
          return {
            ok: true,
            blob: new Blob([bytes], { type: bgRes.mimeType || (isVideo ? 'video/mp4' : 'image/png') }),
          };
        }
      } catch {
        // Fall through to clear error below
      }
      return {
        ok: false,
        error: isTimeout
          ? `media_${kindLabel}_timeout (ดึง${isVideo ? 'วิดีโอ' : 'รูป'} ${label} เกิน ${timeoutMs / 1000}s — ลองอัปโหลดไฟล์ Local แทน)`
          : `media_load_error (${label}): ${err.message} (ลิงก์อาจติด CORS/บล็อกข้ามโดเมน — แนะนำให้อัปโหลดไฟล์ Local แทน)`,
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
    const isExternalUrl =
      item.source_type === 'url' ||
      item.source === 'url' ||
      (typeof item.url === 'string' && /^https?:\/\//i.test(item.url) && !item.url.includes('/functions/v1/mega-storage'));
    const isLocalMode =
      !isExternalUrl &&
      (item.source_type === 'local' || item.source === 'local' || (typeof item.url === 'string' && item.url.startsWith('local://')));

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

function detectActiveUploadIndicators(dialog) {
  if (!dialog) return false;
  const progressBars = dialog.querySelectorAll('[role="progressbar"], [aria-busy="true"]');
  for (const el of progressBars) {
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      return true;
    }
  }
  const text = String(dialog.innerText || '').toLowerCase();
  const busyKeywords = [
    'กำลังอัปโหลด',
    'กำลังประมวลผล',
    'กำลังเตรียมวิดีโอ',
    'uploading',
    'processing',
    'preparing video',
    'almost ready',
    'ກຳລັງອັບໂຫຼດ',
    'ກຳລັງປະມວນຜົນ',
  ];
  if (busyKeywords.some((kw) => text.includes(kw))) {
    return true;
  }
  // Check for upload percentage text like "45%" / "99%"
  if (/(?:upload|process|อัปโหลด|ประมวลผล|ອັບໂຫຼດ)[^\n]{0,24}\b\d{1,3}%|\b\d{1,2}%\s*(?:complete|เสร็จ|uploaded)/i.test(text)) {
    return true;
  }
  return false;
}

function inspectMediaPreviews(dialog, mediaList) {
  const expectedCount = Array.isArray(mediaList) ? mediaList.length : 0;
  const expectsVideo = (mediaList || []).some(
    (m) =>
      String(m?.type || '').toLowerCase() === 'video' ||
      String(m?.mimeType || '').toLowerCase().startsWith('video/') ||
      /\.(mp4|mov|webm|mkv|m4v|avi)(\?|#|$)/i.test(`${m?.name || ''} ${m?.url || ''}`)
  );

  // Exclude small UI icons/avatars by checking reasonable preview size or blob: src
  const videos = Array.from(dialog.querySelectorAll('video')).filter((v) => {
    const src = String(v.getAttribute('src') || v.currentSrc || '');
    const rect = v.getBoundingClientRect();
    return src.startsWith('blob:') || src.includes('fbcdn') || rect.width >= 60 || v.readyState >= 1;
  });

  const images = Array.from(dialog.querySelectorAll('img')).filter((img) => {
    const src = String(img.getAttribute('src') || img.currentSrc || '');
    const rect = img.getBoundingClientRect();
    if (rect.width > 0 && rect.width < 56 && rect.height < 56) return false;
    return src.startsWith('blob:') || (img.complete && img.naturalWidth >= 100 && src.includes('fbcdn'));
  });

  const removeBtns = Array.from(
    dialog.querySelectorAll(
      '[aria-label*="ลบ" i], [aria-label*="Remove" i], [aria-label*="แก้ไข" i], [aria-label*="Edit" i]'
    )
  ).filter((btn) => {
    const label = (btn.getAttribute('aria-label') || '').toLowerCase();
    return !label.includes('ปิด') && !label.includes('close');
  });

  const renderedCount = Math.max(videos.length + images.length, removeBtns.length);
  const countOk = expectedCount === 0 || renderedCount >= expectedCount;
  const hasVideoIdentity =
    !expectsVideo ||
    videos.length > 0 ||
    images.length > 0 ||
    removeBtns.length > 0; // FB sometimes renders video poster card with Edit/Remove controls
  const hasAnyRealIdentity =
    expectedCount === 0 ||
    videos.some((v) => v.readyState >= 1 || String(v.getAttribute('src') || '').startsWith('blob:') || v.videoWidth > 0) ||
    images.some((img) => img.complete && img.naturalWidth > 0) ||
    removeBtns.length > 0;

  return {
    expectedCount,
    renderedCount,
    videosCount: videos.length,
    imagesCount: images.length,
    countOk,
    hasRealMediaIdentity: hasVideoIdentity && hasAnyRealIdentity,
  };
}

function findDialogSubmitButton(dialog) {
  for (const sel of FB_SELECTORS.submitButtons) {
    const candidate = dialog.querySelector(sel);
    if (candidate && !isBlockedElement(candidate)) {
      return candidate;
    }
  }
  return null;
}

function isSubmitButtonEnabled(btn) {
  if (!btn) return false;
  return (
    !btn.disabled &&
    btn.getAttribute('aria-disabled') !== 'true' &&
    btn.getAttribute('tabindex') !== '-1'
  );
}

/**
 * Multi-Signal Readiness Gate (for Live mode & video/mixed queues)
 * Refuses to click Submit until ALL 4 signals pass stably for 2 consecutive checks.
 * Returns { ok: true, submitBtn } or { ok: false, needsReview: true, reason, signals }.
 */
async function waitForMultiSignalReadiness(dialog, mediaList, isVideoQueue, locale = 'th') {
  const maxSeconds = isVideoQueue ? 90 : 30;
  const maxPolls = maxSeconds * 2; // 500ms per poll
  let stableStreak = 0;
  let lastSnapshot = null;

  // Lightweight live status pill on the Facebook tab so the user ALWAYS sees what's happening + can Stop!
  let statusPill = document.getElementById('ap-fbd-readiness-pill');
  if (!statusPill) {
    statusPill = document.createElement('div');
    statusPill.id = 'ap-fbd-readiness-pill';
    statusPill.style.cssText =
      'position:fixed;bottom:20px;left:50%;transform:translateX(-50%);z-index:2147483645;display:flex;align-items:center;gap:10px;padding:9px 16px;border-radius:999px;background:#0f172a;color:#fff;font-family:system-ui,-apple-system,sans-serif;font-size:12px;font-weight:600;box-shadow:0 12px 32px rgba(0,0,0,0.4);border:1px solid rgba(255,255,255,0.18);';
    const textSpan = document.createElement('span');
    textSpan.id = 'ap-fbd-readiness-text';
    const stopBtn = document.createElement('button');
    stopBtn.type = 'button';
    stopBtn.textContent = locale === 'en' ? 'Stop' : locale === 'lo' ? 'ຢຸດ' : 'หยุด';
    stopBtn.style.cssText =
      'border:none;border-radius:999px;background:#e41e3f;color:#fff;font-size:11px;font-weight:700;padding:4px 11px;cursor:pointer;white-space:nowrap;';
    stopBtn.addEventListener('click', (evt) => {
      evt.preventDefault();
      evt.stopPropagation();
      videoGuardForceStopped = true;
      try {
        chrome.runtime.sendMessage({ type: 'FORCE_STOP_VIDEO_GUARD' });
      } catch {
        // ignore
      }
      statusPill?.remove();
    });
    statusPill.appendChild(textSpan);
    statusPill.appendChild(stopBtn);
    document.body.appendChild(statusPill);
  }
  const textEl = document.getElementById('ap-fbd-readiness-text');

  try {
    for (let i = 0; i < maxPolls; i++) {
      if (videoGuardForceStopped) {
        return { ok: false, forceStopped: true, reason: 'video_guard_force_stopped' };
      }
      if (!document.body.contains(dialog)) {
        return { ok: false, needsReview: true, reason: 'composer_dialog_closed_unexpectedly' };
      }

      const preview = inspectMediaPreviews(dialog, mediaList);
      const uploading = detectActiveUploadIndicators(dialog);
      const submitBtn = findDialogSubmitButton(dialog);
      const submitReady = isSubmitButtonEnabled(submitBtn);

      lastSnapshot = {
        ...preview,
        uploading,
        submitReady,
      };

      const elapsedSec = Math.floor(i / 2);
      if (textEl) {
        const prefix =
          locale === 'en'
            ? 'AP-FBD checking readiness'
            : locale === 'lo'
              ? 'AP-FBD ກຳລັງກວດຄວາມພ້ອມ'
              : 'AP-FBD กำลังตรวจสอบความพร้อมก่อนโพสต์';
        textEl.textContent = `${prefix}... ${elapsedSec}s [${preview.countOk ? '✓' : '…'} สื่อ ${!uploading ? '✓' : '…'} อัปโหลด ${submitReady ? '✓' : '…'} ปุ่มโพสต์]`;
      }

      const allReady =
        preview.countOk &&
        !uploading &&
        preview.hasRealMediaIdentity &&
        submitReady;

      if (allReady) {
        stableStreak += 1;
        if (stableStreak >= 2) {
          debugLog('Multi-Signal Readiness Gate PASSED', lastSnapshot);
          return { ok: true, submitBtn, signals: lastSnapshot };
        }
      } else {
        stableStreak = 0;
      }

      await sleep(500);
    }
  } finally {
    statusPill?.remove();
  }

  let reason = 'readiness_timeout';
  if (lastSnapshot) {
    if (lastSnapshot.uploading) {
      reason = 'media_still_processing';
    } else if (!lastSnapshot.countOk) {
      reason = 'media_count_mismatch';
    } else if (!lastSnapshot.hasRealMediaIdentity) {
      reason = 'media_preview_missing';
    } else if (!lastSnapshot.submitReady) {
      reason = 'submit_button_disabled';
    }
  }

  debugLog('Multi-Signal Readiness Gate FAILED -> needs_review', { reason, lastSnapshot });
  return {
    ok: false,
    needsReview: true,
    reason,
    signals: lastSnapshot,
  };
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
    submitExistingOnly = false,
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

  const preBlock = detectBlockSignal();
  if (preBlock) {
    showFacebookBlockBanner(preBlock, locale);
    return { ok: false, spamDetected: true, blockEvidence: preBlock };
  }
  if (detectSpamOrLogoutDialog()) {
    return {
      ok: false,
      spamDetected: true,
      blockEvidence: {
        blocked: true,
        reason: 'spam_block',
        matched_text: 'Security or spam warning detected on page',
        group_url: location.href,
        timestamp: Date.now(),
      },
    };
  }

  // Activate beforeunload + guard overlay ONLY for video / mixed rows
  if (isVideoQueue) {
    activateVideoPageGuard(locale);
  }

  try {

  // 1. Locate & open Group Composer Dialog
  let { dialog, textbox } = findActiveComposerDialog();
  let triedSelectors = [];

  // Promote-to-Live fast path: use the ALREADY-PREPARED Composer Dialog without wiping text or re-uploading media!
  // If the user closed the dialog with X, Facebook still keeps the draft — click the composer trigger once to reopen & verify it.
  if (submitExistingOnly) {
    if (!dialog || !textbox) {
      const found = findGroupComposerTrigger();
      if (found.element) {
        debugLog('Reopening minimized Facebook composer draft for Promote-to-Live', {
          ariaLabel: found.element.getAttribute('aria-label'),
          text: (found.element.innerText || '').trim(),
        });
        found.element.click();
        for (let attempt = 0; attempt < 8; attempt++) {
          await sleep(450);
          const active = findActiveComposerDialog();
          if (active.dialog && active.textbox) {
            dialog = active.dialog;
            textbox = active.textbox;
            break;
          }
        }
      }
    }

    if (!dialog || !textbox) {
      return {
        ok: false,
        needsReview: true,
        error: 'composer_not_open_in_ready_tab',
      };
    }

    // Wait briefly for Facebook to rehydrate draft media thumbnails after reopening
    await sleep(600);
    const existingText = String(textbox.innerText || textbox.textContent || '').trim();
    const existingPreview = inspectMediaPreviews(dialog, media);
    if (!existingText && existingPreview.renderedCount === 0) {
      return {
        ok: false,
        needsReview: true,
        error: 'composer_not_open_in_ready_tab',
      };
    }
  } else {
    if (!dialog || !textbox) {
      const found = findGroupComposerTrigger();
      triedSelectors = found.triedSelectors;

      if (!found.element) {
        return {
          ok: false,
          needsReview: true,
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
        needsReview: true,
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
      return {
        ok: false,
        needsReview: isVideoQueue || !isDryRun,
        error: mediaResult.error,
      };
    }
  }

  const preBlock = detectBlockSignal();
  if (preBlock) {
    showFacebookBlockBanner(preBlock, locale);
    return { ok: false, spamDetected: true, blockEvidence: preBlock };
  }
  if (detectSpamOrLogoutDialog()) {
    return {
      ok: false,
      spamDetected: true,
      blockEvidence: {
        blocked: true,
        reason: 'spam_block',
        matched_text: 'Security or spam warning detected on page',
        group_url: location.href,
        timestamp: Date.now(),
      },
    };
  }

  // 4. Submit post strictly inside the Composer Dialog (skipped when isDryRun is true)
  if (!isDryRun) {
    const gate = await waitForMultiSignalReadiness(dialog, media, isVideoQueue, locale);
    if (gate.forceStopped) {
      return { ok: false, forceStopped: true, error: 'video_guard_force_stopped' };
    }
    if (!gate.ok) {
      return {
        ok: false,
        needsReview: true,
        error: gate.reason || 'readiness_timeout',
        signals: gate.signals || null,
      };
    }

    const submitBtn = gate.submitBtn;
    debugLog('Clicking Submit Button (Multi-Signal Ready)', {
      ariaLabel: submitBtn.getAttribute('aria-label'),
      text: (submitBtn.innerText || '').trim(),
    });
    submitBtn.click();

    // Watch DOM with MutationObserver + short polling for rate-limit / spam-block / dialog errors
    const outcome = await watchPostResult(dialog, submitBtn, isVideoQueue, locale);
    if (outcome.forceStopped) {
      return { ok: false, forceStopped: true, error: 'video_guard_force_stopped' };
    }
    if (outcome.spamDetected) {
      return {
        ok: false,
        spamDetected: true,
        blockEvidence: outcome.blockEvidence,
      };
    }

    if (!outcome.closed && isVideoQueue) {
      return {
        ok: false,
        needsReview: true,
        error: 'post_submit_unconfirmed',
      };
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
