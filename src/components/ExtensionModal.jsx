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
  Chrome,
  Download,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';

const EXTENSION_PATH = '"C:\\Users\\user\\Downloads\\extension';
const CHROME_EXTENSIONS_URL = 'chrome://extensions';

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
  const [isPolling, setIsPolling] = useState(false);
  const [pollSecondsLeft, setPollSecondsLeft] = useState(0);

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
        {/* Top Facebook Blue Header */}
        <div className="flex items-center justify-between bg-[#1877f2] px-6 py-5 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/15">
              <Puzzle className="h-6 w-6" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold">{t('extensionModal.title')}</h2>
                <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-semibold">
                  <Sparkles className="h-3 w-3" />
                  {t('extensionModal.oneTimeBadge')}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-white/85">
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
            className="rounded-full p-2 text-white/80 transition hover:bg-white/15 hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="space-y-5 overflow-y-auto p-4 sm:p-6">
          {/* Connection Status + Live Polling Indicator */}
          <div
            className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4 transition-colors ${connected
              ? 'border-[#31a24c]/30 bg-[#31a24c]/10'
              : isPolling
                ? 'border-[#1877f2]/40 bg-[#e7f3ff]/70'
                : 'border-[#dadde1] bg-[#f0f2f5]'
              }`}
          >
            <div className="flex items-center gap-3">
              {connected ? (
                <CheckCircle2 className="h-6 w-6 shrink-0 text-[#31a24c]" />
              ) : isPolling ? (
                <Loader2 className="h-6 w-6 shrink-0 animate-spin text-[#1877f2]" />
              ) : (
                <Chrome className="h-6 w-6 shrink-0 text-[#1877f2]" />
              )}
              <div>
                <p className="text-sm font-semibold text-[#050505]">
                  {connected
                    ? t('extensionModal.connectedTitle', { version: extensionVersion || '1.0.3' })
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
              className="inline-flex items-center gap-1.5 rounded-full border border-[#dadde1] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#050505] transition hover:bg-[#f0f2f5] disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isPolling ? 'animate-spin text-[#1877f2]' : ''}`} />
              {isPolling ? t('extensionModal.checkingBtn') : t('extensionModal.checkBtn')}
            </button>
          </div>

          {/* Step-by-step Unpacked Chrome Extension instructions */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-[#050505]">
                {t('extensionModal.stepsTitle')}
              </h3>
              <a
                href="/ap-fbd-extension.zip"
                download="ap-fbd-extension.zip"
                className="inline-flex items-center gap-1.5 rounded-full bg-[#e7f3ff] px-3.5 py-1.5 text-xs font-semibold text-[#1877f2] transition hover:bg-[#1877f2] hover:text-white"
              >
                <Download className="h-3.5 w-3.5" />
                {t('extensionModal.downloadZip')}
              </a>
            </div>

            <ol className="space-y-2.5 text-sm text-[#050505]">
              <li className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#dadde1] bg-[#f0f2f5]/60 p-3">
                <div className="flex items-start gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#1877f2] text-xs font-bold text-white">
                    1
                  </span>
                  <div className="text-xs leading-relaxed">
                    {t('extensionModal.step1')}{' '}
                    <code className="rounded bg-white px-1.5 py-0.5 font-mono font-semibold text-[#1877f2]">
                      {CHROME_EXTENSIONS_URL}
                    </code>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(CHROME_EXTENSIONS_URL, setCopiedChromeUrl)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white px-3 py-1 text-[11px] font-semibold text-[#1877f2] shadow-2xs ring-1 ring-[#dadde1] transition hover:bg-[#e7f3ff]"
                >
                  {copiedChromeUrl ? (
                    <Check className="h-3 w-3 text-[#31a24c]" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  {copiedChromeUrl ? t('extensionModal.copied') : t('extensionModal.copyUrl')}
                </button>
              </li>

              <li className="flex items-start gap-3 rounded-2xl border border-[#dadde1] bg-[#f0f2f5]/60 p-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#1877f2] text-xs font-bold text-white">
                  2
                </span>
                <div className="flex items-center gap-2 text-xs leading-relaxed">
                  <span>{t('extensionModal.step2')}</span>
                  <ToggleRight className="h-4 w-4 shrink-0 text-[#1877f2]" />
                </div>
              </li>

              <li className="flex items-start gap-3 rounded-2xl border border-[#dadde1] bg-[#f0f2f5]/60 p-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#1877f2] text-xs font-bold text-white">
                  3
                </span>
                <div className="w-full space-y-2 text-xs leading-relaxed">
                  <div className="flex items-center gap-1.5">
                    <FolderOpen className="h-4 w-4 text-[#1877f2]" />
                    <span>{t('extensionModal.step3')}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-[#dadde1] bg-white px-3 py-2">
                    <code className="truncate font-mono text-[11px] text-[#050505]">
                      {EXTENSION_PATH}
                    </code>
                    <button
                      type="button"
                      onClick={() => handleCopy(EXTENSION_PATH, setCopiedPath)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#e7f3ff] px-2.5 py-1 text-[11px] font-semibold text-[#1877f2] transition hover:bg-[#1877f2] hover:text-white"
                    >
                      {copiedPath ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      {copiedPath ? t('extensionModal.copied') : t('extensionModal.copyPath')}
                    </button>
                  </div>
                </div>
              </li>
            </ol>
          </div>

          {/* Optional Extension ID input (externally_connectable fallback) */}
          <div className="rounded-2xl border border-[#dadde1] bg-[#f0f2f5]/60 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-[#050505]">
                {t('extensionModal.customIdLabel')}
              </label>
              {detectedExtensionId && (
                <span className="font-mono text-[11px] text-[#31a24c]">
                  {t('extensionModal.detectedId', { id: detectedExtensionId })}
                </span>
              )}
            </div>
            <div className="mt-2 flex gap-2">
              <input
                type="text"
                value={customExtensionId || ''}
                onChange={(e) => onChangeCustomExtensionId?.(e.target.value)}
                placeholder={t('extensionModal.customIdPlaceholder')}
                className="flex-1 rounded-xl border border-[#dadde1] bg-white px-3 py-1.5 font-mono text-xs outline-none focus:border-[#1877f2]"
              />
              <button
                type="button"
                onClick={handleStartPolling}
                className="rounded-xl bg-[#1877f2] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#166fe5]"
              >
                {t('extensionModal.testBtn')}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between pt-1">
            <span className="text-[11px] text-[#65676b]">
              {locked ? t('campaigns.videoGuardLocked') : t('extensionModal.footerHint')}
            </span>
            <button
              type="button"
              disabled={locked}
              onClick={() => {
                if (!locked) onClose();
              }}
              className="rounded-full bg-[#1877f2] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#166fe5] disabled:cursor-not-allowed disabled:opacity-45"
            >
              {t('extensionModal.closeBtn')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
