import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  Monitor,
  Smartphone,
  Tablet,
  Copy,
  Check,
  Pencil,
  Loader2,
  AlertCircle,
  X,
} from 'lucide-react';
import {
  getCurrentDeviceIdentity,
  syncDeviceIdentityFromDb,
  saveDeviceAliasDbFirst,
  formatDeviceBadgeLabel,
  getBrowserBrandStyle,
  detectDeviceType,
} from '../utils/deviceIdentity';
import { enqueueIdentityCascadeJob } from '../utils/identityCascadeQueue';
import { useAuth } from '../contexts/AuthContext';
import { useI18n } from '../contexts/I18nContext';

function DeviceTypeIcon({ deviceType, className = 'h-3 w-3 shrink-0' }) {
  if (deviceType === 'iPhone' || deviceType === 'Android') {
    return <Smartphone className={className} />;
  }
  if (deviceType === 'iPad' || deviceType === 'Tablet') {
    return <Tablet className={className} />;
  }
  return <Monitor className={className} />;
}

/**
 * Header Bar identity widget:
 * - Shows distinct device type icon (Desktop / Tablet / Mobile) at the front
 * - Desktop: inline click-to-edit input right inside the pill (Enter/Blur saves, Esc cancels)
 * - Mobile / Tablet: opens a full-screen Portal modal so keyboard & narrow header never clip it
 */
export default function DeviceIdentityBadge() {
  const { user } = useAuth();
  const { language } = useI18n();
  const userId = user?.id || null;
  const [identity, setIdentity] = useState(() => getCurrentDeviceIdentity(userId));
  const [inlineEditing, setInlineEditing] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [draftAlias, setDraftAlias] = useState(identity.device_alias);
  const [copied, setCopied] = useState(false);
  const inputRef = useRef(null);
  const modalInputRef = useRef(null);

  const deviceType = identity.device_type || detectDeviceType();
  const isMobileOrTablet = deviceType !== 'Desktop';

  useEffect(() => {
    let cancelled = false;
    syncDeviceIdentityFromDb(userId).then((synced) => {
      if (!cancelled && synced) {
        setIdentity(synced);
        setDraftAlias(synced.device_alias);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  useEffect(() => {
    if (inlineEditing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [inlineEditing]);

  useEffect(() => {
    if (modalOpen) {
      setTimeout(() => {
        modalInputRef.current?.focus();
        modalInputRef.current?.select();
      }, 60);
    }
  }, [modalOpen]);

  const commitSave = async () => {
    if (saving) return;
    setInlineEditing(false);
    setSaveError('');
    const previousIdentity = identity;
    setSaving(true);
    const res = await saveDeviceAliasDbFirst(userId, draftAlias, previousIdentity);
    setSaving(false);

    if (!res.ok) {
      setIdentity(previousIdentity);
      setDraftAlias(previousIdentity.device_alias);
      setSaveError(res.error || 'Save failed — rolled back');
      if (!modalOpen) {
        setTimeout(() => setSaveError(''), 4000);
      }
      return;
    }

    setIdentity(res.identity);
    setDraftAlias(res.identity.device_alias);
    setModalOpen(false);

    if (res.changed && typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('ap-fbd:identity-alias-updated', {
          detail: { userId, identity: res.identity, previousAlias: res.previousAlias },
        })
      );
    }

    if (userId && res.changed && !res.skippedDb) {
      enqueueIdentityCascadeJob({
        userId,
        scope: 'templates',
        identity: res.identity,
        previousAlias: res.previousAlias,
        previousLicense: previousIdentity.origin_license || '',
      });
    }
  };

  const handleInlineKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitSave();
    } else if (e.key === 'Escape') {
      setDraftAlias(identity.device_alias);
      setInlineEditing(false);
    }
  };

  const handleCopy = async (e) => {
    e?.stopPropagation?.();
    try {
      await navigator.clipboard.writeText(formatDeviceBadgeLabel(identity));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleStartEdit = (e) => {
    e.stopPropagation();
    setDraftAlias(identity.device_alias);
    setSaveError('');
    if (isMobileOrTablet) {
      setModalOpen(true);
    } else {
      setInlineEditing(true);
    }
  };

  const brand = getBrowserBrandStyle(identity.browser_key || identity.browser_short_name);
  const browserOnlyLabel = String(identity.browser_short_name || identity.browser_display_name || 'Browser')
    .split('•')[0]
    .trim();

  const copy =
    language === 'th'
      ? {
          title: 'ตั้งชื่ออุปกรณ์ / เบราว์เซอร์นี้',
          lockedLabel: 'เบราว์เซอร์ & อุปกรณ์ (ล็อกอัตโนมัติ)',
          aliasLabel: 'ชื่อเรียกอุปกรณ์ (แก้ไขได้)',
          save: 'บันทึกชื่อ',
          cancel: 'ยกเลิก',
          copyBtn: 'คัดลอก',
          copied: 'คัดลอกแล้ว',
        }
      : language === 'lo'
        ? {
            title: 'ຕັ້ງຊື່ອຸປະກອນ / ບຣາວເຊີນີ້',
            lockedLabel: 'ບຣາວເຊີ & ອຸປະກອນ (ລັອກອັດຕະໂນມັດ)',
            aliasLabel: 'ຊື່ເອີ້ນອຸປະກອນ (ແກ້ໄຂໄດ້)',
            save: 'ບັນທຶກຊື່',
            cancel: 'ຍົກເລີກ',
            copyBtn: 'ສຳເນົາ',
            copied: 'ສຳເນົາແລ້ວ',
          }
        : {
            title: 'Rename Device / Browser',
            lockedLabel: 'Browser & Device (Locked)',
            aliasLabel: 'Device Alias (Editable)',
            save: 'Save',
            cancel: 'Cancel',
            copyBtn: 'Copy',
            copied: 'Copied',
          };

  const modalNode =
    modalOpen && typeof document !== 'undefined'
      ? createPortal(
          <div
            onClick={(e) => {
              if (e.target === e.currentTarget && !saving) setModalOpen(false);
            }}
            className="animate-backdrop-fade fixed inset-0 z-[120] flex items-center justify-center bg-[#1c1e21]/55 p-4 backdrop-blur-xs"
          >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                commitSave();
              }}
              className="w-full max-w-sm space-y-3 rounded-2xl border border-[#dadde1] bg-white p-4 shadow-2xl"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${brand.badgeClass}`}
                  >
                    <DeviceTypeIcon deviceType={deviceType} className="h-4 w-4" />
                  </span>
                  <h3 className="text-sm font-bold text-[#050505]">{copy.title}</h3>
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setModalOpen(false)}
                  className="rounded-full p-1.5 text-[#65676b] hover:bg-[#f0f2f5]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="rounded-xl border border-[#dadde1] bg-[#f8fafc] px-3 py-2">
                <p className="text-[10px] font-medium text-[#65676b]">{copy.lockedLabel}</p>
                <div className="mt-1 flex items-center justify-between gap-2">
                  <span className={`inline-flex items-center gap-1.5 text-xs font-bold ${brand.textClass}`}>
                    <DeviceTypeIcon deviceType={deviceType} className="h-3.5 w-3.5" />
                    <span>{identity.browser_display_name}</span>
                  </span>
                  <span className="font-mono text-[10px] text-[#65676b]">
                    {identity.origin_license}
                  </span>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#050505]">
                  {copy.aliasLabel}
                </label>
                <input
                  ref={modalInputRef}
                  type="text"
                  maxLength={24}
                  value={draftAlias}
                  onChange={(e) => setDraftAlias(e.target.value)}
                  className="w-full rounded-xl border border-[#dadde1] bg-white px-3 py-2 text-sm font-semibold text-[#050505] outline-none focus:border-[#1877f2] focus:ring-2 focus:ring-[#1877f2]/20"
                />
              </div>

              {saveError && (
                <p className="rounded-lg bg-[#e41e3f]/10 px-2.5 py-1.5 text-[11px] font-medium text-[#e41e3f]">
                  {saveError}
                </p>
              )}

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1 rounded-full border border-[#dadde1] bg-[#f8fafc] px-3 py-1.5 text-xs font-semibold text-[#050505] hover:bg-[#e4e6eb]"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-[#31a24c]" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? copy.copied : copy.copyBtn}
                </button>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setModalOpen(false)}
                    className="rounded-full border border-[#dadde1] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#65676b] hover:bg-[#f0f2f5]"
                  >
                    {copy.cancel}
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-1 rounded-full bg-[#1877f2] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#166fe5] disabled:opacity-60"
                  >
                    {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    {copy.save}
                  </button>
                </div>
              </div>
            </form>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      <div
        title={`${identity.browser_display_name} • ${identity.device_alias} • ${identity.origin_license}`}
        className="relative z-20 inline-flex min-w-0 max-w-full touch-manipulation items-center gap-1 rounded-full border border-[#dadde1] bg-[#f8fafc] px-2 py-0.5 text-[10px] leading-4 text-[#050505]"
      >
        <DeviceTypeIcon
          deviceType={deviceType}
          className={`h-3 w-3 shrink-0 ${brand.textClass}`}
        />
        <span className={`shrink-0 font-bold ${brand.textClass}`}>
          [{isMobileOrTablet ? browserOnlyLabel : identity.browser_short_name}]
        </span>
        <span className="shrink-0 text-[#9ca3af]">•</span>

        {!isMobileOrTablet && inlineEditing ? (
          <input
            ref={inputRef}
            type="text"
            maxLength={24}
            value={draftAlias}
            onChange={(e) => setDraftAlias(e.target.value)}
            onBlur={commitSave}
            onKeyDown={handleInlineKeyDown}
            onClick={(e) => e.stopPropagation()}
            className="w-24 rounded bg-white px-1.5 py-0 text-[10px] font-semibold text-[#050505] ring-1 ring-[#1877f2] outline-none"
          />
        ) : (
          <button
            type="button"
            onClick={handleStartEdit}
            className="inline-flex min-w-0 max-w-[96px] touch-manipulation items-center gap-1 truncate rounded-full px-1 py-0.5 font-semibold text-[#1f2937] hover:text-[#1877f2] active:bg-[#e7f3ff]"
          >
            <span className="truncate">{identity.device_alias}</span>
            <Pencil className="h-2.5 w-2.5 shrink-0 opacity-55" />
          </button>
        )}

        <button
          type="button"
          onClick={handleCopy}
          aria-label="Copy device identity"
          className="shrink-0 touch-manipulation rounded-full p-1 text-[#65676b] hover:bg-[#e4e6eb] hover:text-[#050505] active:bg-[#dadde1]"
        >
          {saving ? (
            <Loader2 className="h-3 w-3 animate-spin text-[#1877f2]" />
          ) : saveError ? (
            <AlertCircle className="h-3 w-3 text-[#e41e3f]" title={saveError} />
          ) : copied ? (
            <Check className="h-3 w-3 text-[#31a24c]" />
          ) : (
            <Copy className="h-3 w-3" />
          )}
        </button>
      </div>
      {modalNode}
    </>
  );
}
