import React, { useState, useEffect } from 'react';
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  rectSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  GripVertical,
  ArrowLeft,
  ArrowRight,
  Trash2,
  Film,
  Image as ImageIcon,
  Star,
  AlertTriangle,
  RotateCw,
  Loader2,
  FolderKey,
  Link2,
} from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { inferMediaSourceType, formatBytes } from '../utils/localMediaStore';
import { getBrowserBrandStyle } from '../utils/deviceIdentity';

function SortableMediaItem({
  item,
  index,
  total,
  onMove,
  onRemove,
  onRetryLocal,
  onRegrantPermission,
  onRelinkItem,
}) {
  const { t } = useI18n();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: item.id });
  const [loadError, setLoadError] = useState(false);
  const [retryTick, setRetryTick] = useState(0);

  // Reset loadError whenever a fresh resolved URL arrives (e.g. after 1-click folder regrant)
  useEffect(() => {
    if (item.url && !String(item.url).startsWith('local://')) {
      setLoadError(false);
    }
  }, [item.url]);

  const style = {
    transform: CSS.Translate.toString(transform),
    transition: isDragging ? 'none' : transition,
    zIndex: isDragging ? 40 : 1,
    willChange: isDragging ? 'transform' : 'auto',
  };

  const displayUrl = (() => {
    if (!item.url) return '';
    if (retryTick === 0 || item.url.startsWith('blob:') || item.url.startsWith('data:')) {
      return item.url;
    }
    const sep = item.url.includes('?') ? '&' : '?';
    return `${item.url}${sep}r=${retryTick}`;
  })();

  const sourceType = inferMediaSourceType(item);
  const isUnresolvedLocal =
    sourceType === 'local' && (!item.url || String(item.url).startsWith('local://'));
  const localStatus = item.local_status || null;
  const isOriginMismatch = isUnresolvedLocal && localStatus === 'missing_origin_mismatch';
  const isPermissionRequired = isUnresolvedLocal && localStatus === 'permission_required';

  const handleRetryLoad = (e) => {
    e.stopPropagation();
    setLoadError(false);
    setRetryTick((t) => t + 1);
    if (item.source === 'local' && onRetryLocal) {
      onRetryLocal(item);
    }
  };

  const handleRegrant = (e) => {
    e.stopPropagation();
    if (onRegrantPermission) {
      onRegrantPermission(item);
    }
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group relative overflow-hidden rounded-2xl border bg-white select-none ${
        isDragging
          ? 'border-[#1877f2] opacity-95 shadow-2xl ring-2 ring-[#1877f2]/50'
          : isPermissionRequired
            ? 'border-[#1877f2]/45'
            : isOriginMismatch
              ? 'border-[#d97706]/50'
              : loadError
                ? 'border-[#e41e3f]/40'
                : 'border-[#dadde1]'
      }`}
    >
      {/* Cover Badge for 1st item */}
      {index === 0 && (
        <div className="absolute top-2 left-2 z-10 inline-flex items-center gap-1 rounded-full bg-[#1877f2] px-2 py-0.5 text-[10px] font-bold text-white shadow-sm">
          <Star className="h-3 w-3 fill-current" />
          Cover (1)
        </div>
      )}
      {index > 0 && (
        <div className="absolute top-2 left-2 z-10 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-bold text-white">
          #{index + 1}
        </div>
      )}

      {/* Drag Handle (larger touch target + touch-none for smooth mobile dragging) */}
      <button
        type="button"
        {...attributes}
        {...listeners}
        title="กดค้างแล้วลากเพื่อจัดเรียง"
        className="absolute top-2 right-2 z-20 flex h-9 w-9 cursor-grab touch-none select-none items-center justify-center rounded-full bg-black/70 text-white shadow-md backdrop-blur-[2px] transition hover:bg-black/85 active:scale-95 active:cursor-grabbing sm:h-8 sm:w-8"
      >
        <GripVertical className="h-4 w-4" />
      </button>

      {/* Media Preview (also draggable anywhere on touch/mouse) */}
      <div
        {...(loadError || !displayUrl || isUnresolvedLocal ? {} : { ...attributes, ...listeners })}
        className={`relative flex aspect-square w-full select-none items-center justify-center bg-[#f0f2f5] ${
          loadError || !displayUrl || isUnresolvedLocal
            ? ''
            : 'cursor-grab touch-manipulation active:cursor-grabbing'
        }`}
      >
        {/* Uploading indicator badge (strictly inside preview frame, never overlaps filename) */}
        {item.uploading && (
          <div className="pointer-events-none absolute bottom-2 left-2 z-10 inline-flex items-center gap-1 rounded-full bg-[#1877f2]/90 px-2 py-0.5 text-[10px] font-semibold text-white shadow-xs">
            <Loader2 className="h-2.5 w-2.5 animate-spin" />
            {t('mediaSource.uploadingBadge')}
          </div>
        )}

        {/* True per-item source_type badge inside preview frame: Local (green) / URL (blue) / MEGA (purple) */}
        {!item.uploading && (
          <div
            title={
              sourceType === 'url'
                ? item.url || t('mediaSource.urlOriginLabel')
                : sourceType === 'mega'
                  ? 'Cloud (MEGA)'
                  : item.origin_label || t('mediaSource.localFileOrigin')
            }
            className={`pointer-events-none absolute bottom-2 left-2 z-10 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold text-white shadow-xs ${
              sourceType === 'url'
                ? 'bg-[#1877f2]/95'
                : sourceType === 'mega'
                  ? 'bg-[#7c3aed]/95'
                  : 'bg-[#1b6e2d]/90'
            }`}
          >
            {sourceType === 'url'
              ? t('mediaSource.badgeUrl')
              : sourceType === 'mega'
                ? t('mediaSource.badgeMega')
                : 'Local'}
          </div>
        )}
        {loadError || !displayUrl || isUnresolvedLocal ? (
          <div className="flex flex-col items-center justify-center gap-1.5 p-2.5 text-center">
            {isPermissionRequired ? (
              <>
                <FolderKey className="h-6 w-6 text-[#1877f2]" />
                <p className="text-[11px] font-semibold leading-tight text-[#050505]">
                  {t('mediaSource.permissionRequiredTitle')}
                </p>
                <p className="text-[10px] leading-snug text-[#65676b]">
                  {t('mediaSource.permissionRequiredShort')}
                </p>
                <button
                  type="button"
                  onClick={handleRegrant}
                  className="mt-1 inline-flex items-center gap-1 rounded-full bg-[#1877f2] px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-[#166fe5]"
                >
                  <FolderKey className="h-3 w-3" />
                  {t('mediaSource.retryBtn')}
                </button>
              </>
            ) : isOriginMismatch ? (
              <>
                <Link2 className="h-6 w-6 text-[#1877f2]" />
                <p className="text-[11px] font-semibold leading-tight text-[#050505]">
                  {t('mediaSource.needsRelinkTitle')}
                </p>
                <p className="text-[10px] leading-snug text-[#65676b]">
                  {item.file_size || item.size
                    ? formatBytes(item.file_size || item.size)
                    : t('mediaSource.needsRelinkDesc')}
                </p>
                <div className="mt-1 flex flex-wrap justify-center gap-1">
                  {onRelinkItem && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRelinkItem(item);
                      }}
                      className="inline-flex items-center gap-1 rounded-full bg-[#1877f2] px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-[#166fe5]"
                    >
                      <Link2 className="h-3 w-3" />
                      {t('mediaSource.relinkBtn')}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleRetryLoad}
                    className="inline-flex items-center gap-1 rounded-full border border-[#dadde1] bg-white px-2 py-1 text-[10px] font-semibold text-[#65676b] hover:bg-[#f0f2f5]"
                  >
                    <RotateCw className="h-3 w-3" />
                  </button>
                </div>
              </>
            ) : (
              <>
                <AlertTriangle className="h-6 w-6 text-[#e41e3f]" />
                <p className="text-[11px] font-semibold leading-tight text-[#050505]">
                  {sourceType === 'local'
                    ? t('mediaSource.fileDeletedTitle')
                    : item.type === 'video'
                      ? t('mediaSource.loadVideoFailed')
                      : t('mediaSource.loadImageFailed')}
                </p>
                <p className="text-[10px] leading-snug text-[#65676b]">
                  {sourceType === 'local'
                    ? t('mediaSource.fileDeletedShort')
                    : sourceType === 'url'
                      ? t('mediaSource.urlOriginLabel')
                      : t('mediaSource.cloudErrorShort')}
                </p>
                <button
                  type="button"
                  onClick={handleRetryLoad}
                  className="mt-1 inline-flex items-center gap-1 rounded-full border border-[#1877f2] bg-white px-2.5 py-1 text-[10px] font-semibold text-[#1877f2] hover:bg-[#e7f3ff]"
                >
                  <RotateCw className="h-3 w-3" />
                  {t('mediaSource.retryBtn')}
                </button>
              </>
            )}
          </div>
        ) : item.type === 'video' ? (
          <video
            key={`${item.id}-${retryTick}`}
            src={displayUrl}
            className="h-full w-full bg-[#1c1e21] object-cover"
            muted
            playsInline
            preload="metadata"
            onError={() => setLoadError(true)}
          />
        ) : (
          <img
            key={`${item.id}-${retryTick}`}
            src={displayUrl}
            alt={item.name}
            className="h-full w-full object-cover"
            onError={() => setLoadError(true)}
          />
        )}
      </div>

      {/* Footer Controls */}
      <div className="flex items-center justify-between gap-1 border-t border-[#dadde1] bg-[#f0f2f5]/70 px-2 py-1.5">
        <div className="flex min-w-0 items-center gap-1 text-[11px] text-[#65676b]">
          {item.type === 'video' ? (
            <Film className="h-3 w-3 shrink-0 text-[#1877f2]" />
          ) : (
            <ImageIcon className="h-3 w-3 shrink-0 text-[#31a24c]" />
          )}
          <span className="truncate">{item.name}</span>
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            disabled={index === 0}
            onClick={() => onMove(index, index - 1)}
            title="เลื่อนไปซ้าย/ขึ้น"
            className="rounded-lg p-1 text-[#65676b] hover:bg-white hover:text-[#050505] disabled:opacity-30"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            disabled={index === total - 1}
            onClick={() => onMove(index, index + 1)}
            title="เลื่อนไปขวา/ลง"
            className="rounded-lg p-1 text-[#65676b] hover:bg-white hover:text-[#050505] disabled:opacity-30"
          >
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onRemove(item.id)}
            title="ลบสื่อ"
            className="rounded-lg p-1 text-[#e41e3f] hover:bg-[#e41e3f]/10"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Local-only Origin Stamp (brand-colored browser + device alias + license tag) */}
      {sourceType === 'local' &&
        (item.origin_browser_short || item.origin_device_alias || item.origin_license) && (() => {
          const brand = getBrowserBrandStyle(
            item.origin_browser_key || item.origin_browser_short || item.origin_browser
          );
          const browserLabel = item.origin_browser_short || item.origin_browser || brand.label;
          return (
            <div
              title={`${item.origin_browser || browserLabel} • ${item.origin_device_alias || ''} • ${item.origin_license || ''}`}
              className="flex min-w-0 items-center gap-1 border-t border-[#e4e6eb] bg-[#f8fafc] px-2 py-1 text-[9.5px] leading-tight"
            >
              <span
                className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-bold leading-none ${brand.badgeClass}`}
              >
                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${brand.dotClass}`} />
                {browserLabel}
              </span>
              {item.origin_device_alias && (
                <span className="truncate font-semibold text-[#1f2937]">
                  {item.origin_device_alias}
                </span>
              )}
              {item.origin_license && (
                <span className="ml-auto shrink-0 font-mono text-[8.5px] font-normal text-[#65676b]">
                  {item.origin_license}
                </span>
              )}
            </div>
          );
        })()}
    </div>
  );
}

export default function MediaSortableGrid({
  media,
  onChange,
  onRetryLocal,
  onRegrantPermission,
  onRelinkItem,
  leadingSlot = null,
}) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 120, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const sorted = [...media].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const reindex = (arr) => arr.map((item, idx) => ({ ...item, order: idx }));

  const handleDragEnd = (event) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = sorted.findIndex((i) => i.id === active.id);
    const newIndex = sorted.findIndex((i) => i.id === over.id);
    onChange(reindex(arrayMove(sorted, oldIndex, newIndex)));
  };

  const handleMove = (from, to) => {
    if (to < 0 || to >= sorted.length) return;
    onChange(reindex(arrayMove(sorted, from, to)));
  };

  const handleRemove = (id) => {
    onChange(reindex(sorted.filter((i) => i.id !== id)));
  };

  if (sorted.length === 0 && !leadingSlot) {
    return (
      <div className="rounded-2xl border border-dashed border-[#dadde1] bg-[#f0f2f5]/50 py-8 text-center text-xs text-[#65676b]">
        ยังไม่มีรูปภาพหรือวิดีโอ — อัปโหลดได้ไม่จำกัดจำนวนไฟล์ แล้วลากจัดเรียงลำดับได้ทันที
      </div>
    );
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
    >
      <SortableContext items={sorted.map((i) => i.id)} strategy={rectSortingStrategy}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {leadingSlot}
          {sorted.map((item, idx) => (
            <SortableMediaItem
              key={item.id}
              item={item}
              index={idx}
              total={sorted.length}
              onMove={handleMove}
              onRemove={handleRemove}
              onRetryLocal={onRetryLocal}
              onRegrantPermission={onRegrantPermission}
              onRelinkItem={onRelinkItem}
            />
          ))}
        </div>
      </SortableContext>
    </DndContext>
  );
}
