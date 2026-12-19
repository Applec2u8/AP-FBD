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
  { label: '{group_name}', desc: 'ชื่อกลุ่ม' },
  { label: '{random:ปล่อยด่วน!|หลุดจอง!}', desc: 'สุ่มคำ' },
  { label: '{date}', desc: 'วันที่' },
  { label: '{time}', desc: 'เวลา' },
  { label: '{number}', desc: 'เลขสุ่ม' },
];

export default function TemplatesTab({
  templates,
  onSaveTemplate,
  onDeleteTemplate,
  onOpenPreview,
  onNotify,
}) {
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

  const categories = useMemo(() => {
    const set = new Set(['ทั้งหมด']);
    templates.forEach((t) => {
      if (t.category) set.add(t.category);
    });
    return Array.from(set);
  }, [templates]);

  const filteredTemplates = useMemo(() => {
    if (categoryFilter === 'ทั้งหมด') return templates;
    return templates.filter((t) => t.category === categoryFilter);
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
    try {
      const mediaList = Array.isArray(draft.media) ? [...draft.media] : [];
      for (let i = 0; i < mediaList.length; i++) {
        setSaveProgress(`กำลังอัปโหลดสื่อ (${i + 1}/${mediaList.length})...`);
        await new Promise((r) => setTimeout(r, 150));
        if (!mediaList[i]?.url) {
          throw new Error(`ไฟล์สื่อลำดับที่ ${i + 1} ไม่มี URL หรือข้อมูลไฟล์`);
        }
      }

      setSaveProgress('กำลังบันทึก DB...');
      const saved = await onSaveTemplate(draft);
      setSelectedId(saved.id);
      setDraft(saved);
      onNotify?.({
        type: 'success',
        title: 'บันทึกเทมเพลตสำเร็จ',
        message: `บันทึก "${saved.title}" ลงฐานข้อมูลเรียบร้อยแล้ว`,
      });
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

    files.forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        const isVideo = file.type.startsWith('video/');
        setDraft((prev) => {
          const nextOrder = prev.media.length;
          return {
            ...prev,
            media: [
              ...prev.media,
              {
                id: crypto.randomUUID(),
                name: file.name,
                type: isVideo ? 'video' : 'image',
                url: reader.result,
                order: nextOrder,
              },
            ],
          };
        });
      };
      reader.readAsDataURL(file);
    });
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
            <h2 className="text-lg font-bold text-[#050505]">คลังเทมเพลต (Templates)</h2>
            <p className="text-xs text-[#65676b]">สร้างและจัดหมวดหมู่โพสต์ใช้ซ้ำได้ไม่จำกัด</p>
          </div>
          <button
            type="button"
            onClick={handleNew}
            className="inline-flex items-center gap-1.5 rounded-full bg-[#1877f2] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#166fe5]"
          >
            <Plus className="h-4 w-4" />
            สร้างใหม่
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
              {cat}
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
                  <span>สื่อแนบ: {tpl.media?.length || 0} ไฟล์</span>
                  <span>แฮชแท็ก: {tpl.hashtags?.length || 0}</span>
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
              {selectedId ? 'แก้ไขเทมเพลต' : 'เทมเพลตใหม่'}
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
              ตัวอย่างโพสต์ (Mockup)
            </button>

            {selectedId && (
              <>
                <button
                  type="button"
                  onClick={handleDuplicate}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#dadde1] bg-white px-3.5 py-2 text-xs font-medium text-[#050505] hover:bg-[#f0f2f5]"
                >
                  <Copy className="h-3.5 w-3.5" />
                  คัดลอก
                </button>
                <ActionButton
                  type="button"
                  loading={deleting}
                  progressText="กำลังลบ..."
                  onClick={handleDelete}
                  className="rounded-full border border-[#e41e3f]/30 bg-white px-3.5 py-2 text-xs font-medium text-[#e41e3f] hover:bg-[#e41e3f]/10"
                >
                  <Trash2 className="mr-1 inline h-3.5 w-3.5" />
                  ลบ
                </ActionButton>
              </>
            )}

            <ActionButton
              type="submit"
              loading={saving}
              progressText={saveProgress || 'กำลังบันทึก DB...'}
              className="rounded-full bg-[#1877f2] px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#166fe5]"
            >
              <Save className="mr-1 inline h-4 w-4" />
              บันทึกเทมเพลต
            </ActionButton>
          </div>
        </div>

        {/* Title & Category */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="text-xs font-semibold text-[#050505]">ชื่อเทมเพลต</label>
            <input
              type="text"
              required
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              placeholder="เช่น iPhone 15 Pro Max มือสองสภาพนางฟ้า"
              className="mt-1.5 w-full rounded-xl border border-[#dadde1] bg-white px-3.5 py-2.5 text-sm text-[#050505] outline-none focus:border-[#1877f2]"
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-[#050505]">หมวดหมู่ / แท็ก</label>
            <input
              type="text"
              value={draft.category}
              onChange={(e) => setDraft({ ...draft, category: e.target.value })}
              placeholder="เช่น มือถือ, คอมมือสอง"
              className="mt-1.5 w-full rounded-xl border border-[#dadde1] bg-white px-3.5 py-2.5 text-sm text-[#050505] outline-none focus:border-[#1877f2]"
            />
          </div>
        </div>

        {/* Opening Text */}
        <div>
          <label className="flex items-center justify-between text-xs font-semibold text-[#050505]">
            <span>ประโยคเปิด (Opening Text — แสดงก่อนตัด "...ดูเพิ่มเติม")</span>
            <span className="text-[11px] font-normal text-[#65676b]">
              {draft.opening_text.length} ตัวอักษร
            </span>
          </label>
          <input
            type="text"
            value={draft.opening_text}
            onChange={(e) => setDraft({ ...draft, opening_text: e.target.value })}
            placeholder="🔥 {random:ปล่อยด่วน!|หลุดจอง!} พาดหัวดึงดูดสายตา..."
            className="mt-1.5 w-full rounded-xl border border-[#dadde1] bg-white px-3.5 py-2.5 text-sm text-[#050505] outline-none focus:border-[#1877f2]"
          />
        </div>

        {/* Description + Dynamic Variable Chips */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-semibold text-[#050505]">
              เนื้อหาหลัก (Description)
            </label>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1 text-[11px] text-[#65676b]">
                <Sparkles className="h-3 w-3 text-[#1877f2]" />
                แทรกตัวแปร:
              </span>
              {VARIABLE_CHIPS.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => insertVariable(chip.label)}
                  className="rounded-full border border-[#dadde1] bg-white px-2.5 py-0.5 text-[11px] font-medium text-[#1877f2] transition hover:bg-[#e7f3ff]"
                >
                  {chip.desc}
                </button>
              ))}
            </div>
          </div>
          <textarea
            rows={5}
            value={draft.description}
            onChange={(e) => setDraft({ ...draft, description: e.target.value })}
            placeholder="รายละเอียดสินค้า เงื่อนไขนัดรับ ช่องทางติดต่อ..."
            className="mt-1.5 w-full rounded-2xl border border-[#dadde1] bg-white p-3.5 text-sm leading-relaxed text-[#050505] outline-none focus:border-[#1877f2]"
          />
        </div>

        {/* Hashtags */}
        <div className="rounded-2xl border border-[#dadde1] bg-white p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-[#050505]">
              <Hash className="h-4 w-4 text-[#1877f2]" />
              แฮชแท็ก (ต่อท้ายโพสต์อัตโนมัติ)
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
              <span>สลับลำดับแฮชแท็กอัตโนมัติ</span>
            </label>
          </div>

          <div className="mt-2.5 flex gap-2">
            <input
              type="text"
              value={hashtagInput}
              onChange={(e) => setHashtagInput(e.target.value)}
              onKeyDown={handleAddHashtag}
              placeholder="พิมพ์แฮชแท็กแล้วกด Enter (เช่น #มือถือมือสอง)"
              className="flex-1 rounded-xl border border-[#dadde1] bg-[#f0f2f5]/60 px-3 py-2 text-xs text-[#050505] outline-none focus:border-[#1877f2] focus:bg-white"
            />
            <button
              type="button"
              onClick={handleAddHashtag}
              className="rounded-xl bg-[#e7f3ff] px-3.5 py-2 text-xs font-semibold text-[#1877f2] hover:bg-[#1877f2] hover:text-white"
            >
              เพิ่มแท็ก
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
                จัดการรูปภาพ &amp; วิดีโอ (ลากจัดเรียงลำดับ Cover และรูปถัดไป)
              </h3>
              <p className="text-[11px] text-[#65676b]">
                อัปโหลดได้หลายไฟล์ไม่จำกัด — รูปแรก (#1) จะเป็นภาพปก (Cover)
              </p>
            </div>

            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#1877f2] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-[#166fe5]">
              <Upload className="h-3.5 w-3.5" />
              <span>อัปโหลดรูป/วิดีโอ</span>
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
              placeholder="หรือวาง URL รูปภาพ/วิดีโอโดยตรง..."
              className="flex-1 rounded-xl border border-[#dadde1] bg-[#f0f2f5]/60 px-3 py-1.5 text-xs outline-none focus:border-[#1877f2] focus:bg-white"
            />
            <button
              type="button"
              onClick={handleAddMediaUrl}
              className="rounded-xl border border-[#dadde1] bg-white px-3 py-1.5 text-xs font-medium text-[#050505] hover:bg-[#f0f2f5]"
            >
              เพิ่มจาก URL
            </button>
          </div>

          {hasMixedMedia && (
            <div className="flex items-center gap-2 rounded-xl bg-[#f5b914]/15 px-3 py-2 text-xs text-[#7a5400]">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>
                ข้อสังเกต: โพสต์นี้มีทั้งรูปภาพและวิดีโอปนกัน บางกลุ่ม Facebook อาจจัดวางเลย์เอาต์วิดีโอแยกต่างหาก
              </span>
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
