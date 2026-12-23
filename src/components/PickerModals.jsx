import React, { useState, useMemo } from 'react';
import {
  X,
  Check,
  Search,
  FileText,
  Users,
  Tag,
  ShieldAlert,
  Image as ImageIcon,
  Hash,
  Eye,
} from 'lucide-react';
import MediaSourceBadge from './MediaSourceBadge';
import MediaKindBadge from './MediaKindBadge';
import { detectMediaKind } from '../utils/mediaKind';
import { useI18n } from '../contexts/I18nContext';

export function TemplatePickerModal({
  isOpen,
  onClose,
  templates = [],
  selectedIds = [],
  onConfirm,
  onOpenPreview,
}) {
  const { t } = useI18n();
  const [query, setQuery] = useState('');
  const [draftIds, setDraftIds] = useState(selectedIds);

  React.useEffect(() => {
    if (isOpen) {
      setDraftIds(Array.isArray(selectedIds) ? selectedIds : []);
      setQuery('');
    }
  }, [isOpen, selectedIds]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return templates;
    return templates.filter(
      (tpl) =>
        (tpl.title || '').toLowerCase().includes(q) ||
        (tpl.category || '').toLowerCase().includes(q) ||
        (tpl.opening_text || '').toLowerCase().includes(q)
    );
  }, [templates, query]);

  if (!isOpen) return null;

  const toggleId = (id) => {
    setDraftIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="animate-backdrop-fade fixed inset-0 z-[90] flex items-end justify-center bg-[#1c1e21]/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="animate-sheet-up flex max-h-[88dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-[28px] border border-[#dadde1] bg-white shadow-2xl sm:rounded-[28px]">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#dadde1] px-4 py-3.5 sm:px-5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#e7f3ff] text-[#1877f2]">
              <FileText className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <h3 className="truncate text-sm font-bold text-[#050505] sm:text-base">
                {t('relay.templateLabel')}
              </h3>
              <p className="truncate text-[11px] text-[#65676b]">
                {t('templates.subtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-full bg-[#f0f2f5] p-1.5 text-[#65676b] hover:bg-[#e4e6eb] hover:text-[#050505]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Search */}
        <div className="shrink-0 border-b border-[#f0f2f5] bg-[#f8f9fb] px-4 py-2.5 sm:px-5">
          <div className="relative">
            <Search className="absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#65676b]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search template..."
              className="w-full rounded-full border border-[#dadde1] bg-white py-2 pr-3 pl-9 text-xs outline-none focus:border-[#1877f2]"
            />
          </div>
        </div>

        {/* Template List */}
        <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5 sm:p-5">
          {filtered.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#dadde1] py-10 text-center text-xs text-[#65676b]">
              {t('campaigns.noTemplates')}
            </div>
          ) : (
            filtered.map((tpl) => {
              const orderIdx = draftIds.indexOf(tpl.id);
              const isSelected = orderIdx !== -1;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => toggleId(tpl.id)}
                  className={`flex w-full items-start gap-3 rounded-2xl border p-3.5 text-left transition ${
                    isSelected
                      ? 'border-[#1877f2] bg-[#e7f3ff]/60 ring-1 ring-[#1877f2]/25'
                      : 'border-[#dadde1] bg-white hover:border-[#1877f2]/45 hover:bg-[#f8f9fb]'
                  }`}
                >
                  {/* Selection indicator with queue order */}
                  <div
                    className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold transition ${
                      isSelected
                        ? 'bg-[#1877f2] text-white shadow-xs'
                        : 'border border-[#ccd0d5] bg-white text-transparent'
                    }`}
                  >
                    {isSelected ? orderIdx + 1 : <Check className="h-3.5 w-3.5" />}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#050505] sm:text-sm">
                        {tpl.title}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {tpl.category && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#f0f2f5] px-2 py-0.5 text-[10px] font-medium text-[#65676b]">
                            <Tag className="h-2.5 w-2.5" />
                            {tpl.category}
                          </span>
                        )}
                        <MediaSourceBadge source={tpl} compact />
                        <MediaKindBadge kind={detectMediaKind(tpl.media || []).media_kind} compact />
                      </div>
                    </div>

                    <p className="line-clamp-2 text-[11px] leading-relaxed text-[#65676b]">
                      {tpl.opening_text || tpl.description || '(No description)'}
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-medium text-[#65676b] sm:text-[11px]">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="inline-flex items-center gap-1">
                          <ImageIcon className="h-3 w-3 text-[#1877f2]" />
                          {t('templates.mediaCount', { count: tpl.media?.length || 0 })}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Hash className="h-3 w-3 text-[#1877f2]" />
                          {t('templates.tagCount', { count: tpl.hashtags?.length || 0 })}
                        </span>
                      </div>
                      {onOpenPreview && (
                        <span
                          role="button"
                          tabIndex={0}
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenPreview(tpl);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              e.stopPropagation();
                              onOpenPreview(tpl);
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded-full border border-[#1877f2]/40 bg-white px-2.5 py-0.5 text-[10px] font-semibold text-[#1877f2] transition hover:bg-[#e7f3ff]"
                        >
                          <Eye className="h-3 w-3" />
                          {t('previewModal.title').split('(')[0].trim()}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-[#dadde1] bg-white px-4 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:px-5 sm:pb-3.5">
          <span className="text-xs font-medium text-[#65676b]">
            Selected: <strong className="text-[#1877f2]">{draftIds.length}</strong>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-[#dadde1] px-4 py-1.5 text-xs font-semibold text-[#65676b] hover:bg-[#f0f2f5]"
            >
              {t('groups.cancel')}
            </button>
            <button
              type="button"
              disabled={draftIds.length === 0}
              onClick={() => {
                onConfirm(draftIds);
                onClose();
              }}
              className="rounded-full bg-[#1877f2] px-5 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#166fe5] disabled:opacity-50"
            >
              OK ({draftIds.length})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function CategoryPickerModal({
  isOpen,
  onClose,
  categories = [],
  groups = [],
  selectedIds = [],
  onConfirm,
}) {
  const { t } = useI18n();
  const [draftIds, setDraftIds] = useState(selectedIds);

  React.useEffect(() => {
    if (isOpen) {
      setDraftIds(Array.isArray(selectedIds) ? selectedIds : []);
    }
  }, [isOpen, selectedIds]);

  if (!isOpen) return null;

  const toggleId = (id) => {
    setDraftIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="animate-backdrop-fade fixed inset-0 z-[90] flex items-end justify-center bg-[#1c1e21]/60 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="animate-sheet-up flex max-h-[85dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-[28px] border border-[#dadde1] bg-white shadow-2xl sm:rounded-[28px]">
        {/* Header */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#dadde1] px-4 py-3.5 sm:px-5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#e7f3ff] text-[#1877f2]">
              <Users className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <h3 className="truncate text-sm font-bold text-[#050505] sm:text-base">
                {t('relay.categoryLabel')}
              </h3>
              <p className="truncate text-[11px] text-[#65676b]">
                {t('groups.subtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-full bg-[#f0f2f5] p-1.5 text-[#65676b] hover:bg-[#e4e6eb] hover:text-[#050505]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Category List */}
        <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5 sm:p-5">
          {categories.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#dadde1] py-10 text-center text-xs text-[#65676b]">
              {t('campaigns.noCategories')}
            </div>
          ) : (
            categories.map((cat) => {
              const catGroups = groups.filter((g) => g.category_id === cat.id);
              const enabledCount = catGroups.filter((g) => g.enabled).length;
              const approvalCount = catGroups.filter(
                (g) => g.enabled && g.requires_approval
              ).length;
              const orderIdx = draftIds.indexOf(cat.id);
              const isSelected = orderIdx !== -1;

              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => toggleId(cat.id)}
                  className={`flex w-full items-center gap-3 rounded-2xl border p-3.5 text-left transition ${
                    isSelected
                      ? 'border-[#1877f2] bg-[#e7f3ff]/60 ring-1 ring-[#1877f2]/25'
                      : 'border-[#dadde1] bg-white hover:border-[#1877f2]/45 hover:bg-[#f8f9fb]'
                  }`}
                >
                  <div
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold transition ${
                      isSelected
                        ? 'bg-[#1877f2] text-white shadow-xs'
                        : 'border border-[#ccd0d5] bg-white text-transparent'
                    }`}
                  >
                    {isSelected ? orderIdx + 1 : <Check className="h-3.5 w-3.5" />}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <span className="block truncate text-xs font-bold text-[#050505] sm:text-sm">
                      {cat.name}
                    </span>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#65676b]">
                      <span>
                        {t('groups.groupCount', {
                          enabled: enabledCount,
                          total: catGroups.length,
                        })}
                      </span>
                      {approvalCount > 0 && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#f5b914]/15 px-2 py-0.5 text-[10px] font-medium text-[#9a6b00]">
                          <ShieldAlert className="h-2.5 w-2.5" />
                          {t('campaigns.approvalNotice', { count: approvalCount })}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-[#dadde1] bg-white px-4 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] sm:px-5 sm:pb-3.5">
          <span className="text-xs font-medium text-[#65676b]">
            Selected: <strong className="text-[#1877f2]">{draftIds.length}</strong>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full border border-[#dadde1] px-4 py-1.5 text-xs font-semibold text-[#65676b] hover:bg-[#f0f2f5]"
            >
              {t('groups.cancel')}
            </button>
            <button
              type="button"
              disabled={draftIds.length === 0}
              onClick={() => {
                onConfirm(draftIds);
                onClose();
              }}
              className="rounded-full bg-[#1877f2] px-5 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#166fe5] disabled:opacity-50"
            >
              OK ({draftIds.length})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
