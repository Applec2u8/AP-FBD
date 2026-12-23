import React from 'react';
import { Film, Image as ImageIcon, Layers } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';

export default function MediaKindBadge({ kind, compact = false, pulse = false, className = '' }) {
  const { t } = useI18n();
  if (!kind || kind === 'none') return null;

  const isVideo = kind === 'video';
  const isMixed = kind === 'mixed';

  const Icon = isMixed ? Layers : isVideo ? Film : ImageIcon;
  const label = isMixed
    ? t('campaigns.mediaKind.mixed')
    : isVideo
      ? t('campaigns.mediaKind.video')
      : t('campaigns.mediaKind.image');

  const styles = isVideo
    ? 'bg-[#7c3aed]/12 text-[#5b21b6] ring-[#7c3aed]/30'
    : isMixed
      ? 'bg-[#e41e3f]/10 text-[#b91c34] ring-[#e41e3f]/30'
      : 'bg-[#1877f2]/10 text-[#1877f2] ring-[#1877f2]/25';

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full font-semibold ring-1 ring-inset ${
        compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-0.5 text-[11px]'
      } ${styles} ${pulse ? 'animate-pulse' : ''} ${className}`}
    >
      <Icon className={compact ? 'h-2.5 w-2.5 shrink-0' : 'h-3 w-3 shrink-0'} />
      <span>{label}</span>
    </span>
  );
}
