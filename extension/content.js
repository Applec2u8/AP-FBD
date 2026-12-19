/**
 * AP-FBO Facebook Group Content Script
 * Detects Facebook Group composer DOM, inserts rendered text, attaches media in exact order,
 * and watches for Facebook spam/logout warning dialogs to trigger the Kill-Switch.
 */

// Safe Dry-Run mode: set to false when ready to click the final "Post" button automatically
const DRY_RUN_MODE = true;

// Isolated Selector Config — easy to maintain if Facebook updates class names
const FB_SELECTORS = {
  composerTrigger: [
    '[role="button"][aria-label*="เขียนอะไรบางอย่าง"]',
    '[role="button"][aria-label*="Write something"]',
    'div[role="main"] div[role="button"] span',
  ],
  composerTextbox: [
    'div[role="dialog"] div[role="textbox"][contenteditable="true"]',
    'div[role="textbox"][contenteditable="true"]',
  ],
  fileInput: [
    'div[role="dialog"] input[type="file"]',
    'input[type="file"][accept*="image"]',
  ],
  submitButton: [
    'div[role="dialog"] div[aria-label="โพสต์"][role="button"]',
    'div[role="dialog"] div[aria-label="Post"][role="button"]',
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

function queryFirst(selectors) {
  for (const sel of selectors) {
    const el = document.querySelector(sel);
    if (el) return el;
  }
  return null;
}

function detectSpamOrLogoutDialog() {
  const bodyText = (document.body?.innerText || '').toLowerCase();
  return FB_SELECTORS.spamOrSecurityKeywords.some((kw) =>
    bodyText.includes(kw.toLowerCase())
  );
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function handleExecuteGroupPost({ renderedText, media = [] }) {
  if (detectSpamOrLogoutDialog()) {
    return { ok: false, spamDetected: true };
  }

  // 1. Open composer modal if not already open
  let textbox = queryFirst(FB_SELECTORS.composerTextbox);
  if (!textbox) {
    const trigger = queryFirst(FB_SELECTORS.composerTrigger);
    if (trigger) {
      trigger.click();
      await sleep(1500);
      textbox = queryFirst(FB_SELECTORS.composerTextbox);
    }
  }

  if (!textbox) {
    return { ok: false, error: 'ไม่พบกล่องสร้างโพสต์ในกลุ่มนี้ (อาจยังไม่ได้เข้าร่วมกลุ่ม)' };
  }

  // 2. Insert rendered text into contenteditable composer
  textbox.focus();
  document.execCommand('insertText', false, renderedText);
  textbox.dispatchEvent(new Event('input', { bubbles: true }));
  await sleep(800);

  // 3. Attach media in exact order (if data URLs or blobs are provided)
  const sortedMedia = [...media].sort((a, b) => a.order - b.order);
  if (sortedMedia.length > 0) {
    const fileInput = queryFirst(FB_SELECTORS.fileInput);
    if (fileInput) {
      const dt = new DataTransfer();
      for (const item of sortedMedia) {
        try {
          const res = await fetch(item.url);
          const blob = await res.blob();
          const file = new File([blob], item.name || `media-${item.order}.jpg`, {
            type: blob.type || 'image/jpeg',
          });
          dt.items.add(file);
        } catch {
          // Skip remote URLs blocked by CORS
        }
      }
      if (dt.files.length > 0) {
        fileInput.files = dt.files;
        fileInput.dispatchEvent(new Event('change', { bubbles: true }));
        await sleep(1800);
      }
    }
  }

  if (detectSpamOrLogoutDialog()) {
    return { ok: false, spamDetected: true };
  }

  // 4. Submit post (skipped in DRY_RUN_MODE for safety)
  if (!DRY_RUN_MODE) {
    const submitBtn = queryFirst(FB_SELECTORS.submitButton);
    if (!submitBtn) {
      return { ok: false, error: 'ไม่พบปุ่มโพสต์ (Post button)' };
    }
    submitBtn.click();
    await sleep(2000);
  }

  return { ok: true, dryRun: DRY_RUN_MODE };
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'EXECUTE_GROUP_POST') {
    handleExecuteGroupPost(message.payload)
      .then((res) => sendResponse(res))
      .catch((err) => sendResponse({ ok: false, error: err.message }));
    return true; // keep message channel open for async response
  }
});
