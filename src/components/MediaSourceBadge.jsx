import React from 'react';
import { HardDrive, Cloud } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { normalizeMediaSource } from '../utils/localMediaStore';

export default function MediaSourceBadge({ source, compact = false, className = '' }) {
  const { t } = useI18n();
  const normalized = normalizeMediaSource(source);
  const isLocal = normalized === 'local';

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 rounded-full font-semibold ring-1 ring-inset ${
        compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-0.5 text-[11px]'
      } ${
        isLocal
          ? 'bg-[#31a24c]/12 text-[#1b6e2d] ring-[#31a24c]/30'
          : 'bg-[#f5b914]/18 text-[#7a5400] ring-[#f5b914]/45'
      } ${className}`}
    >
      {isLocal ? (
        <HardDrive className={compact ? 'h-2.5 w-2.5' : 'h-3 w-3'} />
      ) : (
        <Cloud className={compact ? 'h-2.5 w-2.5' : 'h-3 w-3'} />
      )}
      <span>{isLocal ? t('mediaSource.badgeLocal') : t('mediaSource.badgeCloud')}</span>
    </span>
  );
}
