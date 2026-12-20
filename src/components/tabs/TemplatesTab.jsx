import React, { useState, useMemo } from 'react';
import {
  Plus,
  Save,
  Trash2,
  Eye,
  Upload,
  Hash,
  Sparkles,
  Shuffle,
  AlertCircle,
  Copy,
  Tag,
} from 'lucide-react';
import MediaSortableGrid from '../MediaSortableGrid';
import ActionButton from '../ActionButton';
import { useLocalDraft } from '../../hooks/useLocalDraft';
import { useUploadManager } from '../../contexts/UploadManagerContext';
import { useI18n } from '../../contexts/I18nContext';

const EMPTY_TEMPLATE = {
  id: null,
  title: '',
  category: 'มือถือ',
  opening_text: '',
  description: '',
  hashtags: [],
  shuffle_hashtags: false,
  media: [],
};

const VARIABLE_CHIPS = [
  { label: '{group_name}', key: 'templates.vars.groupName' },
  { label: '{random:ปล่อยด่วน!|หลุดจอง!}', key: 'templates.vars.random' },
  { label: '{date}', key: 'templates.vars.date' },
  { label: '{time}', key: 'templates.vars.time' },
  { label: '{number}', key: 'templates.vars.number' },
];

export default function TemplatesTab({
  templates,
  onSaveTemplate,
  onDeleteTemplate,
  onOpenPreview,
  onNotify,
}) {
  const { t } = useI18n();
  const [selectedId, setSelectedId] = useLocalDraft(
    'ap_fbo_template_selected_id',
    templates[0]?.id || null
  );
  const [draft, setDraft] = useLocalDraft(
    'ap_fbo_template_draft',
    () => templates[0] || { ...EMPTY_TEMPLATE }
  );
  const [categoryFilter, setCategoryFilter] = useState('ทั้งหมด');
  const [hashtagInput, setHashtagInput] = useState('');
  const [mediaUrlInput, setMediaUrlInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [saveProgress, setSaveProgress] = useState('');
  const [saveError, setSaveError] = useState('');
  const { registerFile, enqueueTemplateSaveWithUploads } = useUploadManager();

  const categories = useMemo(() => {
    const set = new Set(['__ALL__']);
    templates.forEach((tpl) => {
      if (tpl.category) set.add(tpl.category);
    });
    return Array.from(set);
  }, [templates]);

  const filteredTemplates = useMemo(() => {
    if (categoryFilter === '__ALL__' || categoryFilter === 'ทั้งหมด') return templates;
    return templates.filter((tpl) => tpl.category === categoryFilter);
  }, [templates, categoryFilter]);

  const selectTemplate = (tpl) => {
    setSelectedId(tpl.id);
    setDraft({ ...tpl });
  };

  const handleNew = () => {
    setSelectedId(null);
    setDraft({ ...EMPTY_TEMPLATE, title: 'เทมเพลตใหม่' });
  };

  const handleDuplicate = () => {
    setSelectedId(null);
    setDraft({
      ...draft,
      id: null,
      title: `${draft.title || 'เทมเพลต'} (สำเนา)`,
    });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!draft.title.trim() || saving) return;
    setSaving(true);
    setSaveError('');
    setSaveProgress('กำลังส่งเข้าคิวอัปโหลดเบื้องหลัง...');
    try {
      const saved = await enqueueTemplateSaveWithUploads({
        template: draft,
        onTemplateSynced: (updatedTpl) => {
          setSelectedId(updatedTpl.id);
          setDraft(updatedTpl);
        },
      });
      if (saved) {
        setSelectedId(saved.id);
        setDraft(saved);
      }
    } catch (err) {
      const raw = err?.message || JSON.stringify(err);
      setSaveError(raw);
      onNotify?.({
        type: 'error',
        title: 'บันทึกเทมเพลตล้มเหลว',
        rawError: raw,
      });
    } finally {
      setSaving(false);
      setSaveProgress('');
    }
  };

  const handleDelete = async () => {
    if (!selectedId || deleting) return;
    setDeleting(true);
    setSaveError('');
    try {
      await onDeleteTemplate(selectedId);
      handleNew();
      onNotify?.({
        type: 'success',
        title: 'ลบเทมเพลตแล้ว',
      });
    } catch (err) {
      const raw = err?.message || JSON.stringify(err);
      setSaveError(raw);
      onNotify?.({
        type: 'error',
        title: 'ลบเทมเพลตล้มเหลว',
        rawError: raw,
      });
    } finally {
      setDeleting(false);
    }
  };

  const insertVariable = (token) => {
    setDraft((prev) => ({
      ...prev,
      description: prev.description ? `${prev.description} ${token}` : token,
    }));
  };

  const handleAddHashtag = (e) => {
    if (e.key !== 'Enter' && e.type !== 'click') return;
    e.preventDefault();
    const raw = hashtagInput.trim();
    if (!raw) return;
    const normalized = raw.startsWith('#') ? raw : `#${raw}`;
    if (!draft.hashtags.includes(normalized)) {
      setDraft((prev) => ({ ...prev, hashtags: [...prev.hashtags, normalized] }));
    }
    setHashtagInput('');
  };

  const removeHashtag = (tag) => {
    setDraft((prev) => ({
      ...prev,
      hashtags: prev.hashtags.filter((t) => t !== tag),
    }));
  };

  const handleFileUpload = (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const newItems = files.map((file, idx) => {
      const id = crypto.randomUUID();
      const isVideo = file.type.startsWith('video/');
      registerFile(id, file);
      return {
        id,
        name: file.name,
        type: isVideo ? 'video' : 'image',
        url: URL.createObjectURL(file),
        order: (draft.media?.length || 0) + idx,
      };
    });

    setDraft((prev) => ({
      ...prev,
      media: [...(prev.media || []), ...newItems],
    }));
    e.target.value = '';
  };

  const handleAddMediaUrl = () => {
    const url = mediaUrlInput.trim();
    if (!url) return;
    const isVideo = /\.(mp4|mov|webm)(\?|$)/i.test(url);
    setDraft((prev) => ({
      ...prev,
      media: [
        ...prev.media,
        {
          id: crypto.randomUUID(),
          name: url.split('/').pop()?.slice(0, 24) || 'media-link',
          type: isVideo ? 'video' : 'image',
          url,
          order: prev.media.length,
        },
      ],
    }));
    setMediaUrlInput('');
  };

  const hasMixedMedia = useMemo(() => {
    const types = new Set(draft.media.map((m) => m.type));
    return types.has('image') && types.has('video');
  }, [draft.media]);

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Left: Template List */}
      <aside className="space-y-4 lg:col-span-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-[#050505]">{t('templates.title')}</h2>
            <p className="text-xs text-[#65676b]">{t('templates.subtitle')}</p>
          </div>
          <button
            type="button"
            onClick={handleNew}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#1877f2] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#166fe5]"
          >
            <Plus className="h-4 w-4" />
            {t('templates.newBtn')}
          </button>
        </div>

        {/* Category Filter Pills */}
        <div className="flex flex-wrap gap-1.5">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                categoryFilter === cat
                  ? 'bg-[#1877f2] text-white'
                  : 'border border-[#dadde1] bg-[#f0f2f5] text-[#65676b] hover:text-[#050505]'
              }`}
            >
              {cat === '__ALL__' ? t('templates.filterAll') : cat}
            </button>
          ))}
        </div>

        {/* Template Cards */}
        <div className="space-y-2.5 max-h-[620px] overflow-y-auto pr-1">
          {filteredTemplates.map((tpl) => {
            const active = tpl.id === selectedId;
            return (
              <div
                key={tpl.id}
                onClick={() => selectTemplate(tpl)}
                className={`cursor-pointer rounded-2xl border p-3.5 transition ${
                  active
                    ? 'border-[#1877f2] bg-[#e7f3ff]/60 shadow-xs'
                    : 'border-[#dadde1] bg-white hover:border-[#1877f2]/40'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[#050505] line-clamp-1">
                    {tpl.title}
                  </h3>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#f0f2f5] px-2 py-0.5 text-[11px] font-medium text-[#65676b]">
                    <Tag className="h-3 w-3" />
                    {tpl.category}
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-[#65676b] line-clamp-2">
                  {tpl.opening_text || tpl.description}
                </p>
                <div className="mt-2.5 flex items-center justify-between text-[11px] text-[#65676b]">
                  <span>{t('templates.mediaCount', { count: tpl.media?.length || 0 })}</span>
                  <span>{t('templates.tagCount', { count: tpl.hashtags?.length || 0 })}</span>
                </div>
              </div>
            );
          })}
        </div>
      </aside>

      {/* Right: Template Editor */}
      <form
        onSubmit={handleSave}
        className="space-y-5 rounded-[24px] border border-[#dadde1] bg-[#f0f2f5]/45 p-4 sm:p-6 lg:col-span-8"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#dadde1] pb-4">
          <div className="flex items-center gap-2">
            <span className="rounded-full bg-[#e7f3ff] px-3 py-1 text-xs font-semibold text-[#1877f2]">
              {selectedId ? t('templates.editBadge') : t('templates.newBadge')}
            </span>
            {saving && saveProgress && (
              <span className="rounded-full bg-[#e7f3ff] px-3 py-1 text-xs font-semibold text-[#1877f2]">
                {saveProgress}
              </span>
            )}
            {saveError && (
              <span className="rounded-full bg-[#e41e3f]/10 px-3 py-1 font-mono text-xs font-semibold text-[#e41e3f]">
                {saveError}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenPreview(draft)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#1877f2] bg-white px-4 py-2 text-xs font-semibold text-[#1877f2] transition hover:bg-[#e7f3ff]"
            >
              <Eye className="h-4 w-4" />
              {t('templates.previewBtn')}
            </button>

            {selectedId && (
              <>
                <button
                  type="button"
                  onClick={handleDuplicate}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#dadde1] bg-white px-3.5 py-2 text-xs font-medium text-[#050505] hover:bg-[#f0f2f5]"
                >
                  <Copy className="h-3.5 w-3.5" />
                  {t('templates.copyBtn')}
                </button>
                <ActionButton
                  type="button"
                  loading={deleting}
                  progressText={t('templates.deletingBtn')}
                  onClick={handleDelete}
                  className="rounded-full border border-[#e41e3f]/30 bg-white px-3.5 py-2 text-xs font-medium text-[#e41e3f] hover:bg-[#e41e3f]/10"
                >
                  <Trash2 className="mr-1 inline h-3.5 w-3.5" />
                  {t('templates.deleteBtn')}
                </ActionButton>
              </>
            )}

            <ActionButton
              type="submit"
              loading={saving}
              progressText={saveProgress || t('templates.savingBtn')}
              className="rounded-full bg-[#1877f2] px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#166fe5]"
            >
              <Save className="mr-1 inline h-4 w-4" />
              {t('templates.saveBtn')}
            </ActionButton>
          </div>
        </div>

        {/* Title & Category */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="text-xs font-semibold text-[#050505]">{t('templates.titleLabel')}</label>
            <input
              type="text"
              required
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              placeholder={t('templates.titlePlaceholder')}
              className="mt-1.5 w-full rounded-xl border border-[#dadde1] bg-white px-3.5 py-2.5 text-sm text-[#050505] outline-none focus:border-[#1877f2]"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-[#050505]">{t('templates.categoryLabel')}</label>
            <input
              type="text"
              value={draft.category}
              onChange={(e) => setDraft({ ...draft, category: e.target.value })}
              placeholder={t('templates.categoryPlaceholder')}
              className="mt-1.5 w-full rounded-xl border border-[#dadde1] bg-white px-3.5 py-2.5 text-sm text-[#050505] outline-none focus:border-[#1877f2]"
            />
          </div>
        </div>

        {/* Opening Text */}
        <div>
          <label className="flex items-center justify-between text-xs font-semibold text-[#050505]">
            <span>{t('templates.openingLabel')}</span>
            <span className="text-[11px] font-normal text-[#65676b]">
              {t('templates.charsCount', { count: draft.opening_text.length })}
            </span>
          </label>
          <input
            type="text"
            value={draft.opening_text}
            onChange={(e) => setDraft({ ...draft, opening_text: e.target.value })}
            placeholder={t('templates.openingPlaceholder')}
            className="mt-1.5 w-full rounded-xl border border-[#dadde1] bg-white px-3.5 py-2.5 text-sm text-[#050505] outline-none focus:border-[#1877f2]"
          />
        </div>

        {/* Description + Dynamic Variable Chips */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-semibold text-[#050505]">
              {t('templates.descLabel')}
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] text-[#65676b]">
                <Sparkles className="h-3 w-3 text-[#1877f2]" />
                {t('templates.insertVar')}
              </span>
              {VARIABLE_CHIPS.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => insertVariable(chip.label)}
                  className="rounded-full border border-[#dadde1] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#1877f2] transition hover:bg-[#e7f3ff]"
                >
                  {t(chip.key)}
                </button>
              ))}
            </div>
          </div>
          <textarea
            rows={5}
            value={draft.description}
            onChange={(e) => setDraft({ ...draft, description: e.target.value })}
            placeholder={t('templates.descPlaceholder')}
            className="mt-1.5 w-full rounded-2xl border border-[#dadde1] bg-white p-3.5 text-sm leading-relaxed text-[#050505] outline-none focus:border-[#1877f2]"
          />
        </div>

        {/* Hashtags */}
        <div className="rounded-2xl border border-[#dadde1] bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-[#050505]">
              <Hash className="h-4 w-4 text-[#1877f2]" />
              {t('templates.hashtagsLabel')}
            </label>
            <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[#65676b]">
              <input
                type="checkbox"
                checked={Boolean(draft.shuffle_hashtags)}
                onChange={(e) =>
                  setDraft({ ...draft, shuffle_hashtags: e.target.checked })
                }
                className="h-3.5 w-3.5 accent-[#1877f2]"
              />
              <Shuffle className="h-3.5 w-3.5 text-[#1877f2]" />
              <span>{t('templates.shuffleTags')}</span>
            </label>
          </div>

          <div className="mt-2.5 flex gap-2">
            <input
              type="text"
              value={hashtagInput}
              onChange={(e) => setHashtagInput(e.target.value)}
              onKeyDown={handleAddHashtag}
              placeholder={t('templates.hashtagPlaceholder')}
              className="flex-1 rounded-xl border border-[#dadde1] bg-[#f0f2f5]/60 px-3 py-2 text-xs text-[#050505] outline-none focus:border-[#1877f2] focus:bg-white"
            />
            <button
              type="button"
              onClick={handleAddHashtag}
              className="rounded-xl bg-[#e7f3ff] px-3.5 py-2 text-xs font-semibold text-[#1877f2] hover:bg-[#1877f2] hover:text-white"
            >
              {t('templates.addTagBtn')}
            </button>
          </div>

          {draft.hashtags.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {draft.hashtags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1 rounded-full bg-[#e7f3ff] px-3 py-1 text-xs font-medium text-[#1877f2]"
                >
                  {tag}
                  <button
                    type="button"
                    onClick={() => removeHashtag(tag)}
                    className="ml-0.5 text-[#1877f2]/70 hover:text-[#e41e3f]"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Multi-Media Manager (Drag & Drop) */}
        <div className="space-y-3 rounded-2xl border border-[#dadde1] bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-[#050505]">
                {t('templates.mediaTitle')}
              </h3>
              <p className="text-[11px] text-[#65676b]">
                {t('templates.mediaSub')}
              </p>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#1877f2] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#166fe5]">
              <Upload className="h-3.5 w-3.5" />
              <span>{t('templates.uploadBtn')}</span>
              <input
                type="file"
                multiple
                accept="image/*,video/*"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
          </div>

          {/* Optional URL input */}
          <div className="flex gap-2">
            <input
              type="url"
              value={mediaUrlInput}
              onChange={(e) => setMediaUrlInput(e.target.value)}
              placeholder={t('templates.mediaUrlPlaceholder')}
              className="flex-1 rounded-xl border border-[#dadde1] bg-[#f0f2f5]/60 px-3 py-1.5 text-xs outline-none focus:border-[#1877f2] focus:bg-white"
            />
            <button
              type="button"
              onClick={handleAddMediaUrl}
              className="rounded-xl border border-[#dadde1] bg-white px-3 py-1.5 text-xs font-medium text-[#050505] hover:bg-[#f0f2f5]"
            >
              {t('templates.addUrlBtn')}
            </button>
          </div>

          {hasMixedMedia && (
            <div className="flex items-center gap-2 rounded-xl bg-[#f5b914]/15 px-3 py-2 text-xs text-[#7a5400]">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{t('templates.mixedWarning')}</span>
            </div>
          )}

          <MediaSortableGrid
            media={draft.media}
            onChange={(nextMedia) => setDraft({ ...draft, media: nextMedia })}
          />
        </div>
      </form>
    </div>
  );
}
