import React, { useState } from 'react';
import {
  X,
  Monitor,
  Smartphone,
  ThumbsUp,
  MessageCircle,
  Share2,
  Globe,
  MoreHorizontal,
  Play,
  RefreshCw,
} from 'lucide-react';
import { resolveTemplateText } from '../utils/templateEngine';
import { useI18n } from '../contexts/I18nContext';

function MediaTile({ item, overlayCount }) {
  const isVideo = item.type === 'video';
  return (
    <div className="relative h-full w-full overflow-hidden bg-[#1c1e21]">
      {isVideo ? (
        <div className="relative flex h-full w-full items-center justify-center bg-[#1c1e21]">
          <video src={item.url} className="h-full w-full object-cover opacity-85" muted />
          <div className="absolute flex h-12 w-12 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur-xs">
            <Play className="h-5 w-5 fill-current" />
          </div>
        </div>
      ) : (
        <img
          src={item.url}
          alt={item.name || 'media'}
          className="h-full w-full object-cover"
        />
      )}

      {overlayCount > 0 && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/55 text-2xl font-bold text-white">
          +{overlayCount}
        </div>
      )}
    </div>
  );
}

function FacebookMediaGrid({ media }) {
  if (!media || media.length === 0) return null;
  const count = media.length;

  if (count === 1) {
    return (
      <div className="h-80 w-full overflow-hidden border-y border-[#dadde1]">
        <MediaTile item={media[0]} />
      </div>
    );
  }

  if (count === 2) {
    return (
      <div className="grid h-72 grid-cols-2 gap-0.5 overflow-hidden border-y border-[#dadde1]">
        <MediaTile item={media[0]} />
        <MediaTile item={media[1]} />
      </div>
    );
  }

  if (count === 3) {
    return (
      <div className="grid h-80 grid-cols-2 grid-rows-2 gap-0.5 overflow-hidden border-y border-[#dadde1]">
        <div className="row-span-2">
          <MediaTile item={media[0]} />
        </div>
        <MediaTile item={media[1]} />
        <MediaTile item={media[2]} />
      </div>
    );
  }

  // 4 or 5+ items -> 2x2 grid with +N overlay on 4th tile
  const extra = count > 4 ? count - 4 : 0;
  return (
    <div className="grid h-80 grid-cols-2 grid-rows-2 gap-0.5 overflow-hidden border-y border-[#dadde1]">
      <MediaTile item={media[0]} />
      <MediaTile item={media[1]} />
      <MediaTile item={media[2]} />
      <MediaTile item={media[3]} overlayCount={extra} />
    </div>
  );
}

export default function PostPreviewModal({
  isOpen,
  onClose,
  template,
  sampleGroupName = 'ตลาดไอโฟนมือสอง ประเทศไทย',
}) {
  const { t } = useI18n();
  const [viewport, setViewport] = useState('desktop'); // 'desktop' | 'mobile'
  const [expandedText, setExpandedText] = useState(false);
  const [seed, setSeed] = useState(0);

  if (!isOpen || !template) return null;

  // Re-render sample variables when seed changes
  void seed;
  const rendered = resolveTemplateText(template, sampleGroupName);
  const shouldTruncate = rendered.length > 220 && !expandedText;
  const displayText = shouldTruncate ? rendered.slice(0, 220).trimEnd() + '...' : rendered;
  const sortedMedia = [...(template.media || [])].sort((a, b) => a.order - b.order);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1c1e21]/65 p-4 backdrop-blur-xs">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-[28px] border border-[#dadde1] bg-[#f0f2f5] shadow-2xl">
        {/* Top Control Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#dadde1] bg-white px-5 py-3.5">
          <div>
            <h2 className="text-base font-bold text-[#050505]">
              {t('previewModal.title')}
            </h2>
            <p className="text-xs text-[#65676b]">
              {t('previewModal.simulating')}{' '}
              <span className="font-medium text-[#1877f2]">{sampleGroupName}</span>
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSeed((s) => s + 1)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#dadde1] bg-[#f0f2f5] px-3 py-1.5 text-xs font-medium text-[#050505] hover:bg-[#e4e6eb]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {t('previewModal.rerollBtn')}
            </button>

            <div className="flex rounded-full border border-[#dadde1] bg-[#f0f2f5] p-0.5">
              <button
                type="button"
                onClick={() => setViewport('desktop')}
                className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition ${
                  viewport === 'desktop'
                    ? 'bg-[#1877f2] text-white'
                    : 'text-[#65676b] hover:text-[#050505]'
                }`}
              >
                <Monitor className="h-3.5 w-3.5" />
                {t('previewModal.desktop')}
              </button>
              <button
                type="button"
                onClick={() => setViewport('mobile')}
                className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition ${
                  viewport === 'mobile'
                    ? 'bg-[#1877f2] text-white'
                    : 'text-[#65676b] hover:text-[#050505]'
                }`}
              >
                <Smartphone className="h-3.5 w-3.5" />
                {t('previewModal.mobile')}
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="rounded-full p-1.5 text-[#65676b] hover:bg-[#f0f2f5] hover:text-[#050505]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Feed Mockup Container */}
        <div className="flex-1 overflow-y-auto p-5">
          <div
            className={`mx-auto rounded-2xl border border-[#dadde1] bg-white shadow-sm transition-all ${
              viewport === 'mobile' ? 'max-w-[375px]' : 'max-w-[560px]'
            }`}
          >
            {/* Post Header */}
            <div className="flex items-center justify-between px-4 pt-3.5 pb-2.5">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#1877f2] text-sm font-bold text-white">
                  AP
                </div>
                <div>
                  <div className="flex items-center gap-1.5 text-sm font-semibold text-[#050505]">
                    <span>{t('previewModal.posterName')}</span>
                    <span className="text-xs font-normal text-[#65676b]">▶ {sampleGroupName}</span>
                  </div>
                  <div className="flex items-center gap-1 text-xs text-[#65676b]">
                    <span>{t('previewModal.justNow')}</span>
                    <span>·</span>
                    <Globe className="h-3 w-3" />
                  </div>
                </div>
              </div>
              <MoreHorizontal className="h-5 w-5 text-[#65676b]" />
            </div>

            {/* Post Body */}
            <div className="px-4 pb-3 text-[15px] leading-relaxed whitespace-pre-wrap text-[#050505]">
              {displayText || <span className="text-[#65676b]">{t('previewModal.emptyText')}</span>}
              {shouldTruncate && (
                <button
                  type="button"
                  onClick={() => setExpandedText(true)}
                  className="ml-1 font-semibold text-[#65676b] hover:underline"
                >
                  {t('previewModal.seeMore')}
                </button>
              )}
              {expandedText && rendered.length > 220 && (
                <button
                  type="button"
                  onClick={() => setExpandedText(false)}
                  className="ml-2 text-xs font-semibold text-[#1877f2] hover:underline"
                >
                  {t('previewModal.seeLess')}
                </button>
              )}
            </div>

            {/* Dynamic Facebook Media Grid */}
            <FacebookMediaGrid media={sortedMedia} />

            {/* Post Footer Actions */}
            <div className="px-4 py-2">
              <div className="flex items-center justify-between border-b border-[#dadde1] pb-2 text-xs text-[#65676b]">
                <span>👍 ❤️ 0</span>
                <span>{t('previewModal.comments')}</span>
              </div>
              <div className="mt-1 grid grid-cols-3 gap-1 pt-1 text-xs font-semibold text-[#65676b]">
                <div className="flex items-center justify-center gap-1.5 rounded-lg py-2 hover:bg-[#f0f2f5]">
                  <ThumbsUp className="h-4 w-4" />
                  {t('previewModal.like')}
                </div>
                <div className="flex items-center justify-center gap-1.5 rounded-lg py-2 hover:bg-[#f0f2f5]">
                  <MessageCircle className="h-4 w-4" />
                  {t('previewModal.comment')}
                </div>
                <div className="flex items-center justify-center gap-1.5 rounded-lg py-2 hover:bg-[#f0f2f5]">
                  <Share2 className="h-4 w-4" />
                  {t('previewModal.share')}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
