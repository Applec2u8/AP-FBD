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
  await sleep(350);

  // Fallback if paste was blocked/ignored by browser
  const currentText = (textbox.innerText || '').trim();
  if (!currentText) {
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].length > 0) {
        document.execCommand('insertText', false, lines[i]);
      }
      if (i < lines.length - 1) {
        document.execCommand('insertParagraph', false);
      }
    }
    textbox.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(300);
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
async function attachMediaToComposer(dialog, mediaList) {
  const sortedMedia = [...mediaList].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  if (sortedMedia.length === 0) return { ok: true };

  let fileInput = dialog.querySelector(FB_SELECTORS.fileInput);

  // If fileInput isn't mounted yet, click the Photo/Video icon inside the dialog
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
    try {
      const res = await fetch(item.url);
      if (!res.ok) {
        return { ok: false, error: `media_fetch_failed (HTTP ${res.status} for ${item.name || i + 1})` };
      }
      const blob = await res.blob();
      const ext = blob.type?.split('/')[1] || 'jpg';
      const file = new File([blob], item.name || `media-${i + 1}.${ext}`, {
        type: blob.type || 'image/jpeg',
      });
      dt.items.add(file);
    } catch (err) {
      return { ok: false, error: `media_load_error (${item.name || item.url}): ${err.message}` };
    }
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

async function handleExecuteGroupPost(payload) {
  const { renderedText, opening_text, description, hashtags, media = [], dryRun } = payload || {};
  const isDryRun = dryRun !== undefined ? Boolean(dryRun) : DEFAULT_DRY_RUN_MODE;
  const finalPostText = composePostText({ renderedText, opening_text, description, hashtags });

  if (detectSpamOrLogoutDialog()) {
    return { ok: false, spamDetected: true };
  }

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
  const mediaResult = await attachMediaToComposer(dialog, media);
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
    debugLog('Clicking Submit Button', {
      ariaLabel: submitBtn.getAttribute('aria-label'),
      text: (submitBtn.innerText || '').trim(),
    });
    submitBtn.click();
    await sleep(2000);
  }

  return { ok: true, dryRun: isDryRun };
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'EXECUTE_GROUP_POST') {
    handleExecuteGroupPost(message.payload)
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true;
  }
});
