import React, { useState, useEffect } from 'react';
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
  ChevronDown,
  ChevronUp,
  Clock,
} from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
  LATEST_EXTENSION_VERSION,
  DEFAULT_BROWSER_EXTENSIONS,
  normalizeBrowserExtensionRow,
  isStorePublished,
  compareVersions,
} from '../config/extension';

const EXTENSION_PATH = '"C:\\Users\\user\\Downloads\\extension';
const CHROME_EXTENSIONS_URL = 'chrome://extensions';
const EDGE_EXTENSIONS_URL = 'edge://extensions';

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
  const [copiedPath, setCopiedPath] = useState(false);
  const [copiedChromeUrl, setCopiedChromeUrl] = useState(false);
  const [copiedEdgeUrl, setCopiedEdgeUrl] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);
  const [isPolling, setIsPolling] = useState(false);
  const [pollSecondsLeft, setPollSecondsLeft] = useState(0);
  const [storeEntries, setStoreEntries] = useState(DEFAULT_BROWSER_EXTENSIONS);

  // Dynamically fetch browser extension store links from Supabase when modal opens.
  // Silently falls back to DEFAULT_BROWSER_EXTENSIONS on any error, empty result, or null URL.
  useEffect(() => {
    if (!isOpen || !isSupabaseConfigured || !supabase) return;
    let cancelled = false;

    (async () => {
      try {
        const { data, error } = await supabase
          .from('browser_extensions')
          .select('*')
          .order('sort_order', { ascending: true });

        if (cancelled || error || !Array.isArray(data) || data.length === 0) {
          return;
        }

        const visible = data
          .filter((row) => String(row?.status || '').toLowerCase() !== 'hidden')
          .map((row, idx) => normalizeBrowserExtensionRow(row, idx))
          .sort((a, b) => a.sort_order - b.sort_order);

        if (!cancelled && visible.length > 0) {
          setStoreEntries(visible);
        }
      } catch {
        // Silent fallback to DEFAULT_BROWSER_EXTENSIONS — never show an error banner to users
      }
    })();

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

  const recommendedEntry =
    storeEntries.find((e) => e.is_recommended) || storeEntries[0] || DEFAULT_BROWSER_EXTENSIONS[0];
  const dbLatestVersion = recommendedEntry?.latest_version || '';
  // Always use the HIGHER version between the web app bundle (`LATEST_EXTENSION_VERSION`)
  // and Supabase `browser_extensions.latest_version` so HeaderBar and Modal stay consistent.
  const latestVersion =
    dbLatestVersion && compareVersions(dbLatestVersion, LATEST_EXTENSION_VERSION) > 0
      ? dbLatestVersion
      : LATEST_EXTENSION_VERSION;
  const isOutdated = connected && compareVersions(extensionVersion, latestVersion) < 0;
  const isUpToDate = connected && compareVersions(extensionVersion, latestVersion) >= 0;

  // Render recommended entry first, followed by any additional store entries from Supabase
  const orderedEntries = [
    recommendedEntry,
    ...storeEntries.filter((e) => e.id !== recommendedEntry.id),
  ];

  const handleCopy = async (text, setter) => {
    try {
      await navigator.clipboard.writeText(text);
      setter(true);
      setTimeout(() => setter(false), 2000);
    } catch {
      // ignore clipboard errors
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
          {/* Connection Status + Live Polling + Version Check */}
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
                  href="/ap-fbd-extension.zip"
                  download={`ap-fbd-extension-v${latestVersion}.zip`}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#d97706] px-3.5 py-1.5 text-[11px] font-bold text-white transition hover:bg-[#b45309]"
                >
                  <Download className="h-3.5 w-3.5" />
                  {t('extensionModal.downloadZip')} (v{latestVersion})
                </a>
              </div>
            )}
          </div>

          {/* Option 1: Dynamic Browser Extension Store Cards (from Supabase public.browser_extensions) */}
          <div className="space-y-2.5">
            {orderedEntries.map((entry) => {
              const published = isStorePublished(entry);
              const isRec = entry.is_recommended;
              return (
                <div
                  key={entry.id}
                  className={`overflow-hidden rounded-2xl p-4 transition ${
                    isRec
                      ? 'border-2 border-[#0078d4]/40 bg-gradient-to-br from-[#f0f7ff] via-white to-[#ecfeff] shadow-xs'
                      : 'border border-[#dadde1] bg-[#f8fafc]'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-xs ${
                          isRec
                            ? 'bg-gradient-to-br from-[#0078d4] to-[#00b4d8]'
                            : 'bg-[#1877f2]'
                        }`}
                      >
                        {isRec ? (
                          <Sparkles className="h-4 w-4" />
                        ) : (
                          <Globe className="h-4 w-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-xs font-bold text-[#050505] sm:text-sm">
                          {isRec ? t('extensionModal.edgeCardTitle') : `${entry.display_name} Store`}
                        </h3>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                          {isRec && (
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
                          onClick={() => setManualOpen(true)}
                          className="inline-flex w-full items-center justify-center gap-1.5 rounded-full border border-[#0078d4]/40 bg-white px-4 py-2 text-xs font-semibold text-[#0078d4] transition hover:bg-[#e7f3ff] sm:w-auto"
                        >
                          <Download className="h-3.5 w-3.5 shrink-0" />
                          <span>{t('extensionModal.edgePendingBtn')}</span>
                        </button>
                        {isRec && (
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

          {/* Option 2 (Collapsible): Manual Install / Load Unpacked (ZIP) */}
          <div className="overflow-hidden rounded-2xl border border-[#dadde1] bg-[#f8fafc]">
            <button
              type="button"
              onClick={() => setManualOpen((v) => !v)}
              aria-expanded={manualOpen}
              className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition hover:bg-[#f0f2f5]"
            >
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#050505] sm:text-sm">
                  {t('extensionModal.manualToggleTitle')}
                </p>
                <p className="mt-0.5 text-[11px] text-[#65676b]">
                  {t('extensionModal.manualToggleSub')}
                </p>
              </div>
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white text-[#65676b] ring-1 ring-[#dadde1]">
                {manualOpen ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </span>
            </button>

            {manualOpen && (
              <div className="space-y-3 border-t border-[#dadde1] bg-white p-3.5 sm:p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold text-[#050505] sm:text-sm">
                    {t('extensionModal.stepsTitle')}
                  </h4>
                  <a
                    href="/ap-fbd-extension.zip"
                    download={`ap-fbd-extension-v${latestVersion}.zip`}
                    className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#e7f3ff] px-3.5 py-1.5 text-xs font-semibold text-[#1877f2] transition hover:bg-[#1877f2] hover:text-white"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {t('extensionModal.downloadZip')} (v{latestVersion})
                  </a>
                </div>

                <ol className="space-y-2.5 text-sm text-[#050505]">
                  <li className="space-y-2 rounded-2xl border border-[#dadde1] bg-[#f0f2f5]/60 p-3">
                    <div className="flex items-start gap-2.5 sm:gap-3">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#1877f2] text-xs font-bold text-white">
                        1
                      </span>
                      <div className="min-w-0 flex-1 text-xs leading-relaxed">
                        {t('extensionModal.step1')}{' '}
                        <code className="rounded bg-white px-1.5 py-0.5 font-mono font-semibold text-[#1877f2]">
                          {CHROME_EXTENSIONS_URL}
                        </code>{' '}
                        /{' '}
                        <code className="rounded bg-white px-1.5 py-0.5 font-mono font-semibold text-[#0078d4]">
                          {EDGE_EXTENSIONS_URL}
                        </code>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5 pl-8">
                      <button
                        type="button"
                        onClick={() => handleCopy(CHROME_EXTENSIONS_URL, setCopiedChromeUrl)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[10.5px] font-semibold text-[#1877f2] shadow-2xs ring-1 ring-[#dadde1] transition hover:bg-[#e7f3ff]"
                      >
                        {copiedChromeUrl ? (
                          <Check className="h-3 w-3 text-[#31a24c]" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        {copiedChromeUrl
                          ? t('extensionModal.copied')
                          : t('extensionModal.copyUrl')}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCopy(EDGE_EXTENSIONS_URL, setCopiedEdgeUrl)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[10.5px] font-semibold text-[#0078d4] shadow-2xs ring-1 ring-[#dadde1] transition hover:bg-[#e7f3ff]"
                      >
                        {copiedEdgeUrl ? (
                          <Check className="h-3 w-3 text-[#31a24c]" />
                        ) : (
                          <Copy className="h-3 w-3" />
                        )}
                        {copiedEdgeUrl
                          ? t('extensionModal.copied')
                          : t('extensionModal.copyEdgeUrl')}
                      </button>
                    </div>
                  </li>

                  <li className="flex items-start gap-2.5 rounded-2xl border border-[#dadde1] bg-[#f0f2f5]/60 p-3 sm:gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#1877f2] text-xs font-bold text-white">
                      2
                    </span>
                    <div className="flex items-center gap-2 text-xs leading-relaxed">
                      <span>{t('extensionModal.step2')}</span>
                      <ToggleRight className="h-4 w-4 shrink-0 text-[#1877f2]" />
                    </div>
                  </li>

                  <li className="flex items-start gap-2.5 rounded-2xl border border-[#dadde1] bg-[#f0f2f5]/60 p-3 sm:gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#1877f2] text-xs font-bold text-white">
                      3
                    </span>
                    <div className="min-w-0 flex-1 space-y-2 text-xs leading-relaxed">
                      <div className="flex items-start gap-1.5">
                        <FolderOpen className="mt-0.5 h-4 w-4 shrink-0 text-[#1877f2]" />
                        <span className="break-words">{t('extensionModal.step3')}</span>
                      </div>
                      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl border border-[#dadde1] bg-white px-2.5 py-2 sm:flex-nowrap sm:px-3">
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
          </div>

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
