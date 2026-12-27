import React from 'react';
import { ShieldAlert, ExternalLink, Play, Check } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';

/**
 * Persistent sticky alert banner shown when Facebook rate-limits or spam-blocks posting.
 * NEVER auto-dismisses — stays visible (even across reloads via localStorage) until the user
 * manually acknowledges/dismisses it or chooses to Resume.
 */
export default function PersistentBlockBanner({
  alert,
  onAcknowledge,
  onResume,
  onFocusTab,
}) {
  const { t } = useI18n();
  if (!alert) return null;

  const reasonLabels = {
    rate_limit: 'Rate Limit',
    spam_block: 'Spam / Block',
    dialog_error: 'Post Rejected',
  };
  const reasonBadge = reasonLabels[alert.reason] || alert.reason || 'Blocked';
  const timeText = alert.timestamp
    ? new Date(alert.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : '';

  return (
    <div
      role="alert"
      className="fixed inset-x-3 top-[68px] z-[90] mx-auto max-w-2xl overflow-hidden rounded-2xl border-2 border-[#e41e3f]/60 bg-[#fff5f5] shadow-[0_14px_40px_rgba(228,30,63,0.28)] sm:top-[78px]"
    >
      <div className="flex flex-col gap-3 p-3.5 sm:p-4">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#e41e3f] text-white shadow-xs">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="text-xs font-bold text-[#991b1b] sm:text-sm">
                {t('blockAlert.title')}
              </h3>
              <span className="rounded-full bg-[#e41e3f]/15 px-2 py-0.5 text-[10px] font-bold text-[#b91c1c]">
                {reasonBadge}
              </span>
              {timeText && (
                <span className="text-[10px] text-[#991b1b]/75">{timeText}</span>
              )}
            </div>
            {alert.group_label && (
              <p className="truncate text-[11px] font-semibold text-[#7f1d1d]">
                {t('blockAlert.groupLabel')}: {alert.group_label}
              </p>
            )}
            {alert.matched_text && (
              <p className="rounded-lg border border-[#e41e3f]/20 bg-white px-2.5 py-1.5 text-[11px] leading-relaxed text-[#450a0a]">
                “{alert.matched_text}”
              </p>
            )}
            <p className="text-[10.5px] text-[#991b1b]/85">
              {t('blockAlert.noAutoRetryHint')}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#e41e3f]/15 pt-2.5">
          {onFocusTab && (alert.tabId || alert.group_url) && (
            <button
              type="button"
              onClick={() =>
                onFocusTab({
                  runId: alert.runId || null,
                  tabId: alert.tabId || null,
                  itemId: alert.itemId || null,
                  groupUrl: alert.group_url || '',
                  allowReopen: false,
                })
              }
              className="inline-flex items-center gap-1 rounded-full border border-[#e41e3f]/40 bg-white px-3 py-1.5 text-[11px] font-semibold text-[#b91c1c] hover:bg-[#fee2e2]"
            >
              <ExternalLink className="h-3 w-3" />
              <span>{t('campaigns.goToTabBtn')}</span>
            </button>
          )}

          {onResume && alert.runId && (
            <button
              type="button"
              onClick={() => onResume(alert)}
              className="inline-flex items-center gap-1 rounded-full bg-[#31a24c] px-3.5 py-1.5 text-[11px] font-bold text-white shadow-xs hover:bg-[#2a8f42]"
            >
              <Play className="h-3 w-3 fill-current" />
              <span>{t('blockAlert.resumeBtn')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onAcknowledge}
            className="inline-flex items-center gap-1 rounded-full bg-[#e41e3f] px-3.5 py-1.5 text-[11px] font-bold text-white shadow-xs hover:bg-[#b91c1c]"
          >
            <Check className="h-3 w-3" />
            <span>{t('blockAlert.ackBtn')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
