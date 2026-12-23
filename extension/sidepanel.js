const DEFAULT_PROD_URL = 'https://ap-fbd.pages.dev';
const DEFAULT_DEV_URL = 'http://localhost:5173';
const STORAGE_KEY_ENV = 'ap_fbd_sidepanel_env';
const STORAGE_KEY_PROD_URL = 'ap_fbd_sidepanel_prod_url';

const btnProd = document.getElementById('btn-prod');
const btnDev = document.getElementById('btn-dev');
const btnConfig = document.getElementById('btn-config');
const btnReload = document.getElementById('btn-reload');
const btnSplit = document.getElementById('btn-split');
const configBar = document.getElementById('config-bar');
const prodUrlInput = document.getElementById('prod-url-input');
const btnSaveUrl = document.getElementById('btn-save-url');
const fallbackBanner = document.getElementById('fallback-banner');
const fallbackUrlEl = document.getElementById('fallback-url');
const btnFallbackSplit = document.getElementById('btn-fallback-split');
const btnFallbackTab = document.getElementById('btn-fallback-tab');
const btnFallbackRetry = document.getElementById('btn-fallback-retry');
const loadingBar = document.getElementById('loading-bar');
const loadingText = document.getElementById('loading-text');
const appFrame = document.getElementById('app-frame');

let currentEnv = 'prod';
let prodUrl = DEFAULT_PROD_URL;
let currentUrl = DEFAULT_PROD_URL;
let loadTimer = null;

function normalizeUrl(raw) {
  const s = String(raw || '').trim().replace(/\/+$/, '');
  if (!s) return DEFAULT_PROD_URL;
  if (/^https?:\/\//i.test(s)) return s;
  return `https://${s}`;
}

function getActiveUrl() {
  return currentEnv === 'dev' ? DEFAULT_DEV_URL : prodUrl;
}

function updateEnvButtons() {
  btnProd.classList.toggle('active', currentEnv === 'prod');
  btnDev.classList.toggle('active', currentEnv === 'dev');
}

function showFallback(url) {
  fallbackUrlEl.textContent = url;
  fallbackBanner.classList.remove('hidden');
  loadingBar.classList.add('hidden');
}

function hideFallback() {
  fallbackBanner.classList.add('hidden');
}

function loadFrame(url) {
  currentUrl = url;
  hideFallback();
  loadingBar.classList.remove('hidden');
  loadingText.textContent =
    currentEnv === 'dev'
      ? 'กำลังโหลด Dev (localhost:5173)...'
      : 'กำลังโหลด AP-FBD...';

  if (loadTimer) clearTimeout(loadTimer);
  // Fallback if iframe is blocked by CSP/X-Frame-Options or server is unreachable
  loadTimer = setTimeout(() => {
    showFallback(url);
  }, 8000);

  appFrame.src = url;
}

appFrame.addEventListener('load', () => {
  if (loadTimer) {
    clearTimeout(loadTimer);
    loadTimer = null;
  }
  loadingBar.classList.add('hidden');
});

appFrame.addEventListener('error', () => {
  if (loadTimer) {
    clearTimeout(loadTimer);
    loadTimer = null;
  }
  showFallback(currentUrl);
});

// Establish keepalive port so background.js cleans up orphaned guards if Side Panel closes/reloads
try {
  chrome.runtime.connect({ name: 'ap_fbd_sidepanel' });
} catch {
  // ignore
}

// Listen for messages from background.js so Side Panel iframe receives job/media/group updates
chrome.runtime.onMessage.addListener((message) => {
  if (!appFrame.contentWindow) return;
  if (message?.type === 'JOB_UPDATE') {
    appFrame.contentWindow.postMessage(
      {
        source: 'AP_FBO_EXTENSION',
        type: 'AP_FBO_JOB_UPDATE',
        payload: message.payload,
      },
      '*'
    );
  } else if (message?.type === 'REQUEST_LOCAL_MEDIA') {
    appFrame.contentWindow.postMessage(
      {
        source: 'AP_FBO_EXTENSION',
        type: 'AP_FBO_REQUEST_LOCAL_MEDIA',
        payload: message.payload,
      },
      '*'
    );
  } else if (message?.type === 'GROUP_NAME_UPDATE') {
    appFrame.contentWindow.postMessage(
      {
        source: 'AP_FBO_EXTENSION',
        type: 'AP_FBO_GROUP_NAME_UPDATE',
        payload: message.payload,
      },
      '*'
    );
  }
});

// Open current URL in a separate window positioned on the right half of the screen
async function openSplitWindow() {
  const url = getActiveUrl();
  try {
    const winWidth = Math.min(540, Math.round(screen.availWidth * 0.42));
    const winHeight = Math.round(screen.availHeight * 0.94);
    const left = Math.max(0, screen.availWidth - winWidth);
    await chrome.windows.create({
      url,
      type: 'popup',
      width: winWidth,
      height: winHeight,
      left,
      top: 0,
      focused: true,
    });
  } catch {
    await chrome.tabs.create({ url, active: true });
  }
}

btnProd.addEventListener('click', async () => {
  currentEnv = 'prod';
  updateEnvButtons();
  await chrome.storage.local.set({ [STORAGE_KEY_ENV]: 'prod' });
  loadFrame(getActiveUrl());
});

btnDev.addEventListener('click', async () => {
  currentEnv = 'dev';
  updateEnvButtons();
  await chrome.storage.local.set({ [STORAGE_KEY_ENV]: 'dev' });
  loadFrame(getActiveUrl());
});

btnConfig.addEventListener('click', () => {
  configBar.classList.toggle('hidden');
  prodUrlInput.value = prodUrl;
});

btnSaveUrl.addEventListener('click', async () => {
  prodUrl = normalizeUrl(prodUrlInput.value);
  prodUrlInput.value = prodUrl;
  await chrome.storage.local.set({ [STORAGE_KEY_PROD_URL]: prodUrl });
  configBar.classList.add('hidden');
  if (currentEnv === 'prod') {
    loadFrame(prodUrl);
  }
});

btnReload.addEventListener('click', () => {
  loadFrame(getActiveUrl());
});

btnSplit.addEventListener('click', openSplitWindow);
btnFallbackSplit.addEventListener('click', openSplitWindow);
btnFallbackTab.addEventListener('click', () => {
  chrome.tabs.create({ url: getActiveUrl(), active: true });
});
btnFallbackRetry.addEventListener('click', () => {
  loadFrame(getActiveUrl());
});

(async () => {
  try {
    const stored = await chrome.storage.local.get([STORAGE_KEY_ENV, STORAGE_KEY_PROD_URL]);
    if (stored[STORAGE_KEY_PROD_URL]) {
      prodUrl = normalizeUrl(stored[STORAGE_KEY_PROD_URL]);
    }
    if (stored[STORAGE_KEY_ENV] === 'dev' || stored[STORAGE_KEY_ENV] === 'prod') {
      currentEnv = stored[STORAGE_KEY_ENV];
    }
  } catch {
    // use defaults
  }
  prodUrlInput.value = prodUrl;
  updateEnvButtons();
  loadFrame(getActiveUrl());
})();
