import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Puzzle,
  Copy,
  Check,
  CheckCircle2,
  RefreshCw,
  FolderOpen,
  ToggleRight,
  Globe,
  Download,
  Loader2,
  Sparkles,
  AlertTriangle,
  ExternalLink,
  Clock,
} from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { compareVersions } from '../config/extension';
import {
  FALLBACK_BROWSER_EXTENSIONS,
  MANUAL_SUPPORTED_BROWSERS,
  detectCurrentBrowser,
  getExtensionsPageUrl,
  fetchBrowserExtensions,
  getVisibleStoreEntries,
  resolveEffectiveLatestVersion,
  getInstallTargetForBrowser,
  isStorePublished,
} from '../services/browserExtensions';

const EXTENSION_PATH = '"C:\\Users\\user\\Downloads\\extension';

export default function ExtensionModal({
  isOpen,
  onClose,
  connected,
  extensionVersion,
  detectedExtensionId,
  customExtensionId,
  onChangeCustomExtensionId,
  onPing,
  locked = false,
}) {
  const { t } = useI18n();
  const detectedBrowser = useMemo(() => detectCurrentBrowser(), []);
  const [activeTab, setActiveTab] = useState('recommended'); // 'recommended' | 'manual'
  const [manualBrowser, setManualBrowser] = useState(detectedBrowser);
  const [copiedPath, setCopiedPath] = useState(false);
  const [copiedBrowserUrl, setCopiedBrowserUrl] = useState(false);
  const [isPolling, setIsPolling] = useState(false);
  const [pollSecondsLeft, setPollSecondsLeft] = useState(0);
  const [storeEntries, setStoreEntries] = useState(FALLBACK_BROWSER_EXTENSIONS);

  // Always open on Tab 1 (Recommended / Store) when the modal opens.
  // Never force-redirect the user to Manual just because their current browser has no Store URL.
  useEffect(() => {
    if (isOpen) {
      setActiveTab('recommended');
      setCopiedBrowserUrl(false);
    }
  }, [isOpen]);

  // Silently fetch public.browser_extensions ordered by sort_order when modal opens.
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    fetchBrowserExtensions().then((rows) => {
      if (!cancelled && Array.isArray(rows) && rows.length > 0) {
        setStoreEntries(rows);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  // Stop polling automatically as soon as Extension responds with AP_FBO_PONG
  useEffect(() => {
    if (connected && isPolling) {
      setIsPolling(false);
      setPollSecondsLeft(0);
    }
  }, [connected, isPolling]);

  // Active polling loop when user clicks "ตรวจสอบการเชื่อมต่อ"
  useEffect(() => {
    if (!isOpen || !isPolling || connected) return;

    onPing();
    const timer = setInterval(() => {
      setPollSecondsLeft((prev) => {
        if (prev <= 1) {
          setIsPolling(false);
          return 0;
        }
        onPing();
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [isOpen, isPolling, connected, onPing]);

  if (!isOpen) return null;

  const { mainEntry, visible: visibleStoreEntries } = getVisibleStoreEntries(storeEntries);
  const latestVersion = resolveEffectiveLatestVersion(storeEntries);
  const isOutdated = connected && compareVersions(extensionVersion, latestVersion) < 0;
  const isUpToDate = connected && compareVersions(extensionVersion, latestVersion) >= 0;

  const currentBrowserMeta =
    MANUAL_SUPPORTED_BROWSERS.find((b) => b.key === detectedBrowser) ||
    MANUAL_SUPPORTED_BROWSERS[0];
  const currentBrowserInstallTarget = getInstallTargetForBrowser(storeEntries, detectedBrowser);
  const manualExtensionsUrl = getExtensionsPageUrl(manualBrowser);
  const manualRow = storeEntries.find((e) => e.browser_key === manualBrowser);
  const zipHref = manualRow?.zip_url || mainEntry?.zip_url || '/ap-fbd-extension.zip';

  const handleCopy = async (text, setter) => {
    try {
      await navigator.clipboard.writeText(text);
      setter(true);
      setTimeout(() => setter(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  // Copy extensions page URL and attempt to open it in a new tab (best-effort).
  // Chromium browsers may block chrome:// or edge:// from normal web pages, so keep a clear hint visible.
  const handleCopyAndOpenExtensions = async () => {
    try {
      await navigator.clipboard.writeText(manualExtensionsUrl);
    } catch {
      // ignore clipboard errors
    }
    setCopiedBrowserUrl(true);
    try {
      window.open(manualExtensionsUrl, '_blank', 'noopener,noreferrer');
    } catch {
      // Chromium may block internal browser schemes from web pages
    }
  };

  const handleStartPolling = () => {
    if (connected) {
      onPing();
      return;
    }
    setPollSecondsLeft(15);
    setIsPolling(true);
  };

  // Smart Install CTA: query live DB row for the user's current browser first.
  // If published + valid store_url -> open Store in new tab.
  // Otherwise -> switch directly to Tab 2 (Manual / ZIP) inside this SAME modal (no nested modal!).
  const handleSmartInstall = async () => {
    const freshRows = await fetchBrowserExtensions();
    setStoreEntries(freshRows);
    const target = getInstallTargetForBrowser(freshRows, detectedBrowser);
    if (target?.store_url) {
      window.open(target.store_url, '_blank', 'noopener,noreferrer');
      return;
    }
    setManualBrowser(detectedBrowser);
    setActiveTab('manual');
  };

  return (
    <div
      onClick={(e) => {
        if (!locked && e.target === e.currentTarget) onClose();
      }}
      className="animate-backdrop-fade fixed inset-0 z-[85] flex items-center justify-center bg-[#1c1e21]/60 p-3 backdrop-blur-xs sm:p-4"
    >
      <div className="relative flex max-h-[92vh] w-full max-w-xl flex-col overflow-hidden rounded-[22px] border border-[#dadde1] bg-white shadow-2xl sm:rounded-[28px]">
        {/* Top Blue Header */}
        <div className="flex shrink-0 items-start justify-between gap-2 bg-[#1877f2] px-4 py-3.5 text-white sm:items-center sm:px-6 sm:py-5">
          <div className="flex min-w-0 flex-1 items-start gap-2.5 sm:items-center sm:gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 sm:h-11 sm:w-11 sm:rounded-2xl">
              <Puzzle className="h-5 w-5 sm:h-6 sm:w-6" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <h2 className="text-sm font-bold leading-snug sm:text-lg">
                  {t('extensionModal.title')}
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-semibold sm:px-2.5 sm:text-[11px]">
                  <Sparkles className="h-2.5 w-2.5 shrink-0 sm:h-3 sm:w-3" />
                  <span className="truncate">{t('extensionModal.oneTimeBadge')}</span>
                </span>
              </div>
              <p className="mt-0.5 text-[11px] leading-snug text-white/85 sm:text-xs">
                {t('extensionModal.subtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={locked}
            onClick={() => {
              if (!locked) onClose();
            }}
            className="shrink-0 rounded-full p-1.5 text-white/80 transition hover:bg-white/15 hover:text-white disabled:cursor-not-allowed disabled:opacity-35 sm:p-2"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3.5 sm:space-y-4 sm:p-6">
          {/* Connection Status Card with Smart Install / Check CTA */}
          <div
            className={`space-y-3 rounded-2xl border p-3.5 transition-colors sm:p-4 ${connected
              ? isOutdated
                ? 'border-[#f59e0b]/50 bg-[#fffbeb]'
                : 'border-[#31a24c]/30 bg-[#31a24c]/10'
              : isPolling
                ? 'border-[#1877f2]/40 bg-[#e7f3ff]/70'
                : 'border-[#dadde1] bg-[#f0f2f5]'
              }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
                {connected ? (
                  isOutdated ? (
                    <AlertTriangle className="h-6 w-6 shrink-0 text-[#d97706]" />
                  ) : (
                    <CheckCircle2 className="h-6 w-6 shrink-0 text-[#31a24c]" />
                  )
                ) : isPolling ? (
                  <Loader2 className="h-6 w-6 shrink-0 animate-spin text-[#1877f2]" />
                ) : (
                  <Globe className="h-6 w-6 shrink-0 text-[#1877f2]" />
                )}
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#050505]">
                    {connected
                      ? t('extensionModal.connectedTitle', {
                          version: extensionVersion || latestVersion,
                        })
                      : isPolling
                        ? t('extensionModal.pollingTitle', { sec: pollSecondsLeft })
                        : t('extensionModal.disconnectedTitle')}
                  </p>
                  <p className="text-xs text-[#65676b]">
                    {connected
                      ? t('extensionModal.connectedDesc')
                      : isPolling
                        ? t('extensionModal.pollingDesc')
                        : t('extensionModal.disconnectedDesc')}
                  </p>
                </div>
              </div>

              {/* Smart CTA: Install when disconnected, Check Connection when connected */}
              {connected ? (
                <button
                  type="button"
                  onClick={handleStartPolling}
                  disabled={isPolling}
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#dadde1] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#050505] transition hover:bg-[#f0f2f5] disabled:opacity-60"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${isPolling ? 'animate-spin text-[#1877f2]' : ''}`}
                  />
                  {isPolling ? t('extensionModal.checkingBtn') : t('extensionModal.checkBtn')}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSmartInstall}
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#1877f2] px-4 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-[#166fe5]"
                >
                  {currentBrowserInstallTarget ? (
                    <ExternalLink className="h-3.5 w-3.5" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {t('extensionModal.installCta', { browser: currentBrowserMeta.name })}
                  </span>
                </button>
              )}
            </div>

            {/* Version Comparison Strip */}
            <div className="flex flex-wrap items-center gap-1.5 border-t border-black/5 pt-2.5 text-[11px] font-semibold">
              <span className="rounded-full bg-white/90 px-2.5 py-0.5 text-[#050505] ring-1 ring-[#dadde1]">
                {t('extensionModal.latestVersionLabel', { version: latestVersion })}
              </span>
              {connected && (
                <span
                  className={`rounded-full px-2.5 py-0.5 ${
                    isOutdated
                      ? 'bg-[#f59e0b]/20 text-[#92400e]'
                      : 'bg-[#31a24c]/20 text-[#1b6e2d]'
                  }`}
                >
                  {t('extensionModal.installedVersionLabel', { version: extensionVersion || '?' })}
                </span>
              )}
              {isUpToDate && (
                <span className="inline-flex items-center gap-1 rounded-full bg-[#31a24c] px-2.5 py-0.5 text-white">
                  <Check className="h-3 w-3" />
                  {t('extensionModal.versionUpToDate')}
                </span>
              )}
              {!connected && (
                <button
                  type="button"
                  onClick={handleStartPolling}
                  disabled={isPolling}
                  className="ml-auto inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[10.5px] font-semibold text-[#1877f2] ring-1 ring-[#dadde1] transition hover:bg-[#e7f3ff] disabled:opacity-50"
                >
                  <RefreshCw className={`h-3 w-3 ${isPolling ? 'animate-spin' : ''}`} />
                  {isPolling ? t('extensionModal.checkingBtn') : t('extensionModal.checkBtn')}
                </button>
              )}
            </div>

            {isOutdated && (
              <div className="space-y-2 rounded-xl border border-[#f59e0b]/45 bg-white p-3 text-xs text-[#92400e]">
                <p className="font-bold">
                  {t('extensionModal.versionOutdatedTitle', {
                    current: extensionVersion || '?',
                    latest: latestVersion,
                  })}
                </p>
                <p className="text-[11px] leading-relaxed text-[#78350f]">
                  {t('extensionModal.versionOutdatedDesc', {
                    latest: latestVersion,
                  })}
                </p>
                <a
                  href={zipHref}
                  download={`ap-fbd-extension-v${latestVersion}.zip`}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#d97706] px-3.5 py-1.5 text-[11px] font-bold text-white transition hover:bg-[#b45309]"
                >
                  <Download className="h-3.5 w-3.5" />
                  {t('extensionModal.downloadZip')} (v{latestVersion})
                </a>
              </div>
            )}
          </div>

          {/* 2-Tab Navigation inside Single Modal */}
          <div className="grid grid-cols-2 gap-1 rounded-2xl border border-[#dadde1] bg-[#f0f2f5] p-1">
            <button
              type="button"
              onClick={() => setActiveTab('recommended')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
                activeTab === 'recommended'
                  ? 'bg-white text-[#1877f2] shadow-xs'
                  : 'text-[#65676b] hover:text-[#050505]'
              }`}
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{t('extensionModal.tabRecommended')}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('manual')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
                activeTab === 'manual'
                  ? 'bg-white text-[#1877f2] shadow-xs'
                  : 'text-[#65676b] hover:text-[#050505]'
              }`}
            >
              <Download className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{t('extensionModal.tabManual')}</span>
            </button>
          </div>

          {/* Tab 1: Recommended Browser & Published Store Links */}
          {activeTab === 'recommended' && (
            <div className="space-y-2.5">
              {visibleStoreEntries.map((entry) => {
                const published = isStorePublished(entry);
                const isMain = entry.browser_key === mainEntry.browser_key;
                return (
                  <div
                    key={entry.browser_key}
                    className={`overflow-hidden rounded-2xl p-4 transition ${
                      isMain
                        ? 'border-2 border-[#0078d4]/40 bg-gradient-to-br from-[#f0f7ff] via-white to-[#ecfeff] shadow-xs'
                        : 'border border-[#dadde1] bg-[#f8fafc]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-xs ${
                            isMain
                              ? 'bg-gradient-to-br from-[#0078d4] to-[#00b4d8]'
                              : 'bg-[#1877f2]'
                          }`}
                        >
                          {isMain ? (
                            <Sparkles className="h-4 w-4" />
                          ) : (
                            <Globe className="h-4 w-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-xs font-bold text-[#050505] sm:text-sm">
                            {isMain
                              ? t('extensionModal.edgeCardTitle').replace(
                                  'Microsoft Edge Add-ons',
                                  `${entry.display_name} Store`
                                )
                              : `${entry.display_name} Store`}
                          </h3>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            {isMain && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-[#0078d4] px-2 py-0.5 text-[10px] font-bold text-white">
                                {t('extensionModal.edgeBadgeRecommended')}
                              </span>
                            )}
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                published
                                  ? 'bg-[#31a24c]/15 text-[#1b6e2d]'
                                  : 'bg-[#f59e0b]/20 text-[#92400e]'
                              }`}
                            >
                              {published ? (
                                <CheckCircle2 className="h-2.5 w-2.5" />
                              ) : (
                                <Clock className="h-2.5 w-2.5" />
                              )}
                              {published
                                ? t('extensionModal.edgeBadgePublished')
                                : t('extensionModal.edgeBadgePending')}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <p className="mt-2.5 text-[11.5px] leading-relaxed text-[#4b5563] sm:text-xs">
                      {published
                        ? t('extensionModal.edgeDescPublished', { name: entry.display_name })
                        : t('extensionModal.edgeDescPending', { name: entry.display_name })}
                    </p>

                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      {published ? (
                        <a
                          href={entry.store_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#0078d4] px-5 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-[#006cbe] sm:w-auto sm:text-sm"
                        >
                          <ExternalLink className="h-4 w-4 shrink-0" />
                          <span>
                            {t('extensionModal.edgeInstallBtn', { name: entry.display_name })}
                          </span>
                        </a>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setManualBrowser(entry.browser_key);
                              setActiveTab('manual');
                            }}
                            className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-[#0078d4]/40 bg-white px-4 py-2 text-xs font-semibold text-[#0078d4] transition hover:bg-[#e7f3ff] sm:w-auto"
                          >
                            <Download className="h-3.5 w-3.5 shrink-0" />
                            <span>{t('extensionModal.edgePendingBtn')}</span>
                          </button>
                          {isMain && (
                            <span className="text-[10.5px] text-[#65676b]">
                              {t('extensionModal.edgePendingHint')}
                            </span>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Tab 2: Manual / Load Unpacked (ZIP) */}
          {activeTab === 'manual' && (
            <div className="space-y-3 rounded-2xl border border-[#dadde1] bg-[#f8fafc] p-3.5 sm:p-4">
              {/* Browser Picker */}
              <div className="space-y-1.5">
                <p className="text-[11px] font-bold text-[#050505]">
                  {t('extensionModal.manualBrowserLabel')}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {MANUAL_SUPPORTED_BROWSERS.map((b) => {
                    const selected = manualBrowser === b.key;
                    const isDetected = detectedBrowser === b.key;
                    return (
                      <button
                        key={b.key}
                        type="button"
                        onClick={() => setManualBrowser(b.key)}
                        className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                          selected
                            ? 'border-[#1877f2] bg-[#1877f2] text-white'
                            : 'border-[#dadde1] bg-white text-[#050505] hover:border-[#1877f2]/50'
                        }`}
                      >
                        <span>{b.name}</span>
                        {isDetected && (
                          <span
                            className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${
                              selected
                                ? 'bg-white/25 text-white'
                                : 'bg-[#e7f3ff] text-[#1877f2]'
                            }`}
                          >
                            {t('extensionModal.currentBrowserBadge')}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#dadde1] pt-3">
                <h4 className="text-xs font-semibold text-[#050505] sm:text-sm">
                  {t('extensionModal.stepsTitle')}
                </h4>
                <a
                  href={zipHref}
                  download={`ap-fbd-extension-v${latestVersion}.zip`}
                  className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#e7f3ff] px-3.5 py-1.5 text-xs font-semibold text-[#1877f2] transition hover:bg-[#1877f2] hover:text-white"
                >
                  <Download className="h-3.5 w-3.5" />
                  {t('extensionModal.downloadZip')} (v{latestVersion})
                </a>
              </div>

              <ol className="space-y-2.5 text-sm text-[#050505]">
                <li className="space-y-2 rounded-2xl border border-[#dadde1] bg-white p-3">
                  <div className="flex items-start gap-2.5 sm:gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#1877f2] text-xs font-bold text-white">
                      1
                    </span>
                    <div className="min-w-0 flex-1 text-xs leading-relaxed">
                      {t('extensionModal.step1')}{' '}
                      <code className="rounded bg-[#f0f2f5] px-1.5 py-0.5 font-mono font-semibold text-[#1877f2]">
                        {manualExtensionsUrl}
                      </code>
                    </div>
                  </div>
                  <div className="space-y-1.5 pl-8">
                    <button
                      type="button"
                      onClick={handleCopyAndOpenExtensions}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#e7f3ff] px-3 py-1.5 text-[10.5px] font-semibold text-[#1877f2] transition hover:bg-[#1877f2] hover:text-white"
                    >
                      {copiedBrowserUrl ? (
                        <Check className="h-3.5 w-3.5 text-[#31a24c]" />
                      ) : (
                        <ExternalLink className="h-3.5 w-3.5" />
                      )}
                      <span>
                        {copiedBrowserUrl
                          ? t('extensionModal.copiedAndOpenDone')
                          : t('extensionModal.copyAndOpenBtn', { url: manualExtensionsUrl })}
                      </span>
                    </button>
                    {copiedBrowserUrl && (
                      <p className="text-[10.5px] leading-snug text-[#1b6e2d]">
                        {t('extensionModal.copyAndOpenHint')}
                      </p>
                    )}
                  </div>
                </li>

                <li className="flex items-start gap-2.5 rounded-2xl border border-[#dadde1] bg-white p-3 sm:gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#1877f2] text-xs font-bold text-white">
                    2
                  </span>
                  <div className="flex items-center gap-2 text-xs leading-relaxed">
                    <span>{t('extensionModal.step2')}</span>
                    <ToggleRight className="h-4 w-4 shrink-0 text-[#1877f2]" />
                  </div>
                </li>

                <li className="flex items-start gap-2.5 rounded-2xl border border-[#dadde1] bg-white p-3 sm:gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#1877f2] text-xs font-bold text-white">
                    3
                  </span>
                  <div className="min-w-0 flex-1 space-y-2 text-xs leading-relaxed">
                    <div className="flex items-start gap-1.5">
                      <FolderOpen className="mt-0.5 h-4 w-4 shrink-0 text-[#1877f2]" />
                      <span className="break-words">{t('extensionModal.step3')}</span>
                    </div>
                    <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-[#dadde1] bg-[#f8fafc] px-2.5 py-2 sm:flex-nowrap sm:px-3">
                      <code className="min-w-0 flex-1 truncate font-mono text-[10.5px] text-[#050505] sm:text-[11px]">
                        {EXTENSION_PATH}
                      </code>
                      <button
                        type="button"
                        onClick={() => handleCopy(EXTENSION_PATH, setCopiedPath)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#e7f3ff] px-2.5 py-1 text-[10.5px] font-semibold text-[#1877f2] transition hover:bg-[#1877f2] hover:text-white sm:text-[11px]"
                      >
                        {copiedPath ? (
                          <Check className="h-3 w-3" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        {copiedPath ? t('extensionModal.copied') : t('extensionModal.copyPath')}
                      </button>
                    </div>
                  </div>
                </li>
              </ol>
            </div>
          )}

          {/* Optional Extension ID input (externally_connectable fallback) */}
          <div className="rounded-2xl border border-[#dadde1] bg-[#f0f2f5]/60 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-[#050505]">
                {t('extensionModal.customIdLabel')}
              </label>
              {detectedExtensionId && (
                <span className="break-all font-mono text-[10.5px] text-[#31a24c] sm:text-[11px]">
                  {t('extensionModal.detectedId', { id: detectedExtensionId })}
                </span>
              )}
            </div>
            <div className="mt-2 flex min-w-0 gap-2">
              <input
                type="text"
                value={customExtensionId || ''}
                onChange={(e) => onChangeCustomExtensionId?.(e.target.value)}
                placeholder={t('extensionModal.customIdPlaceholder')}
                className="min-w-0 flex-1 rounded-xl border border-[#dadde1] bg-white px-3 py-1.5 font-mono text-xs outline-none focus:border-[#1877f2]"
              />
              <button
                type="button"
                onClick={handleStartPolling}
                className="shrink-0 whitespace-nowrap rounded-xl bg-[#1877f2] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#166fe5] sm:px-3.5"
              >
                {t('extensionModal.testBtn')}
              </button>
            </div>
          </div>

          <div className="flex flex-col-reverse gap-2.5 border-t border-[#dadde1]/70 pt-3 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-center text-[11px] leading-snug text-[#65676b] sm:text-left">
              {locked ? t('campaigns.videoGuardLocked') : t('extensionModal.footerHint')}
            </span>
            <button
              type="button"
              disabled={locked}
              onClick={() => {
                if (!locked) onClose();
              }}
              className="w-full shrink-0 whitespace-nowrap rounded-full bg-[#1877f2] px-5 py-2 text-xs font-semibold text-white transition hover:bg-[#166fe5] disabled:cursor-not-allowed disabled:opacity-45 sm:w-auto sm:text-sm"
            >
              {t('extensionModal.closeBtn')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
