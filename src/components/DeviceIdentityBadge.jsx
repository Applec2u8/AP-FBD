import React, { useState, useEffect, useRef } from 'react';
import { Monitor, Copy, Check, Pencil, Loader2, AlertCircle } from 'lucide-react';
import {
  getCurrentDeviceIdentity,
  syncDeviceIdentityFromDb,
  saveDeviceAliasDbFirst,
  formatDeviceBadgeLabel,
  getBrowserBrandStyle,
} from '../utils/deviceIdentity';
import { enqueueIdentityCascadeJob } from '../utils/identityCascadeQueue';
import { useAuth } from '../contexts/AuthContext';

/**
 * Compact Header Bar widget displaying the locked browser prefix + editable random alias.
 * Example: [Edge] • pc-9x2k
 */
export default function DeviceIdentityBadge() {
  const { user } = useAuth();
  const userId = user?.id || null;
  const [identity, setIdentity] = useState(() => getCurrentDeviceIdentity(userId));
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [draftAlias, setDraftAlias] = useState(identity.device_alias);
  const [copied, setCopied] = useState(false);
  const inputRef = useRef(null);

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
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [editing]);

  const handleCommit = async () => {
    if (saving) return;
    setEditing(false);
    setSaveError('');
    const previousIdentity = identity;
    setSaving(true);
    const res = await saveDeviceAliasDbFirst(userId, draftAlias, previousIdentity);
    setSaving(false);

    if (!res.ok) {
      // Rollback immediately to previous persisted value
      setIdentity(previousIdentity);
      setDraftAlias(previousIdentity.device_alias);
      setSaveError(res.error || 'Rollback');
      setTimeout(() => setSaveError(''), 4000);
      return;
    }

    setIdentity(res.identity);
    setDraftAlias(res.identity.device_alias);

    // Immediately reflect the confirmed DB alias on matching local media cards (no refresh needed)
    if (res.changed && typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('ap-fbd:identity-alias-updated', {
          detail: { userId, identity: res.identity, previousAlias: res.previousAlias },
        })
      );
    }

    // Trigger scoped background Edge Function cascade (updates local media stamps in DB)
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

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleCommit();
    } else if (e.key === 'Escape') {
      setDraftAlias(identity.device_alias);
      setEditing(false);
    }
  };

  const handleCopy = async (e) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(formatDeviceBadgeLabel(identity));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const brand = getBrowserBrandStyle(identity.browser_key || identity.browser_short_name);

  return (
    <div
      title={`${identity.browser_display_name} • ${identity.device_alias} • ${identity.origin_license}`}
      className="inline-flex min-w-0 max-w-full items-center gap-1 rounded-full border border-[#dadde1] bg-[#f8fafc] px-1.5 py-0 text-[9.5px] leading-4 text-[#050505] sm:px-2 sm:py-0.5 sm:text-[10px]"
    >
      <Monitor className={`hidden h-2.5 w-2.5 shrink-0 sm:inline sm:h-3 sm:w-3 ${brand.textClass}`} />
      {/* Locked browser prefix (non-editable, brand-colored) */}
      <span className={`inline-flex shrink-0 items-center gap-1 font-bold ${brand.textClass}`}>
        <span className={`h-1.5 w-1.5 shrink-0 rounded-full sm:hidden ${brand.dotClass}`} />
        [{identity.browser_short_name}]
      </span>
      <span className="shrink-0 text-[#9ca3af]">•</span>

      {/* Editable random device alias */}
      {editing ? (
        <input
          ref={inputRef}
          type="text"
          maxLength={24}
          value={draftAlias}
          onChange={(e) => setDraftAlias(e.target.value)}
          onBlur={handleCommit}
          onKeyDown={handleKeyDown}
          className="w-16 rounded bg-white px-1 py-0 text-[9.5px] font-semibold text-[#050505] ring-1 ring-[#1877f2] outline-none sm:w-20 sm:text-[10px]"
        />
      ) : (
        <button
          type="button"
          onClick={() => {
            setDraftAlias(identity.device_alias);
            setEditing(true);
          }}
          className="inline-flex min-w-0 max-w-[74px] items-center gap-0.5 truncate font-semibold text-[#1f2937] hover:text-[#1877f2] sm:max-w-[92px]"
        >
          <span className="truncate">{identity.device_alias}</span>
          <Pencil className="h-2 w-2 shrink-0 opacity-50 sm:h-2.5 sm:w-2.5" />
        </button>
      )}

      <button
        type="button"
        onClick={handleCopy}
        aria-label="Copy device identity"
        className="ml-0.5 shrink-0 rounded-full p-0.5 text-[#65676b] hover:bg-[#e4e6eb] hover:text-[#050505]"
      >
        {saving ? (
          <Loader2 className="h-2.5 w-2.5 animate-spin text-[#1877f2]" />
        ) : saveError ? (
          <AlertCircle className="h-2.5 w-2.5 text-[#e41e3f]" title={saveError} />
        ) : copied ? (
          <Check className="h-2.5 w-2.5 text-[#31a24c]" />
        ) : (
          <Copy className="h-2.5 w-2.5" />
        )}
      </button>
    </div>
  );
}
