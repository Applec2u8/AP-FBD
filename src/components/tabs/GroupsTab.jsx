import React, { useState, useMemo } from 'react';
import {
  FolderPlus,
  Plus,
  Trash2,
  ExternalLink,
  ShieldAlert,
  CheckCircle2,
  UploadCloud,
} from 'lucide-react';
import ActionButton from '../ActionButton';
import { useI18n } from '../../contexts/I18nContext';

export default function GroupsTab({
  categories,
  groups,
  onAddCategory,
  onDeleteCategory,
  onAddGroupsBulk,
  onUpdateGroup,
  onDeleteGroup,
  onNotify,
}) {
  const { t } = useI18n();
  const [selectedCatId, setSelectedCatId] = useState(categories[0]?.id || null);
  const [newCatName, setNewCatName] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [singleUrl, setSingleUrl] = useState('');
  const [singleLabel, setSingleLabel] = useState('');
  const [singleApproval, setSingleApproval] = useState(false);
  const [filterApprovalOnly, setFilterApprovalOnly] = useState(false);
  const [busyKey, setBusyKey] = useState(null);

  const activeCategory = categories.find((c) => c.id === selectedCatId) || categories[0];

  const categoryGroups = useMemo(() => {
    if (!activeCategory) return [];
    return groups.filter((g) => {
      if (g.category_id !== activeCategory.id) return false;
      if (filterApprovalOnly && !g.requires_approval) return false;
      return true;
    });
  }, [groups, activeCategory, filterApprovalOnly]);

  const handleCreateCategory = async (e) => {
    e.preventDefault();
    if (!newCatName.trim() || busyKey) return;
    setBusyKey('add-cat');
    try {
      const created = await onAddCategory(newCatName);
      setSelectedCatId(created.id);
      setNewCatName('');
      onNotify?.({ type: 'success', title: 'เพิ่มหมวดหมู่สำเร็จ', message: created.name });
    } catch (err) {
      onNotify?.({ type: 'error', title: 'เพิ่มหมวดหมู่ล้มเหลว', rawError: err?.message });
    } finally {
      setBusyKey(null);
    }
  };

  const handleAddSingle = async (e) => {
    e.preventDefault();
    if (!activeCategory || !singleUrl.trim() || busyKey) return;
    setBusyKey('add-single');
    try {
      await onAddGroupsBulk(activeCategory.id, [
        {
          url: singleUrl,
          label: singleLabel,
          requires_approval: singleApproval,
          enabled: true,
        },
      ]);
      setSingleUrl('');
      setSingleLabel('');
      setSingleApproval(false);
      onNotify?.({ type: 'success', title: 'เพิ่มกลุ่มสำเร็จ' });
    } catch (err) {
      onNotify?.({ type: 'error', title: 'เพิ่มกลุ่มล้มเหลว', rawError: err?.message });
    } finally {
      setBusyKey(null);
    }
  };

  const handleBulkImport = async () => {
    if (!activeCategory || !bulkText.trim() || busyKey) return;
    const lines = bulkText
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.startsWith('http'));

    const parsed = lines.map((line) => {
      const [url, label] = line.split('|').map((s) => s.trim());
      return {
        url,
        label: label || '',
        requires_approval: false,
        enabled: true,
      };
    });

    if (parsed.length > 0) {
      setBusyKey('add-bulk');
      try {
        await onAddGroupsBulk(activeCategory.id, parsed);
        setBulkText('');
        setShowBulkModal(false);
        onNotify?.({
          type: 'success',
          title: `นำเข้า ${parsed.length} กลุ่มสำเร็จ`,
        });
      } catch (err) {
        onNotify?.({ type: 'error', title: 'นำเข้ากลุ่มล้มเหลว', rawError: err?.message });
      } finally {
        setBusyKey(null);
      }
    }
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
      {/* Left: Group Categories */}
      <aside className="space-y-4 lg:col-span-4">
        <div>
          <h2 className="text-lg font-bold text-[#050505]">{t('groups.title')}</h2>
          <p className="text-xs text-[#65676b]">{t('groups.subtitle')}</p>
        </div>

        <form onSubmit={handleCreateCategory} className="flex gap-2">
          <input
            type="text"
            value={newCatName}
            onChange={(e) => setNewCatName(e.target.value)}
            placeholder={t('groups.newCatPlaceholder')}
            className="flex-1 rounded-full border border-[#dadde1] bg-white px-4 py-2 text-xs outline-none focus:border-[#1877f2]"
          />
          <ActionButton
            type="submit"
            loading={busyKey === 'add-cat'}
            progressText="..."
            className="rounded-full bg-[#1877f2] px-4 py-2 text-xs font-semibold text-white hover:bg-[#166fe5]"
          >
            <FolderPlus className="mr-1 inline h-3.5 w-3.5" />
            {t('groups.addCatBtn')}
          </ActionButton>
        </form>

        <div className="space-y-2">
          {categories.map((cat) => {
            const count = groups.filter((g) => g.category_id === cat.id).length;
            const enabledCount = groups.filter(
              (g) => g.category_id === cat.id && g.enabled
            ).length;
            const isActive = activeCategory?.id === cat.id;

            return (
              <div
                key={cat.id}
                onClick={() => setSelectedCatId(cat.id)}
                className={`flex cursor-pointer items-center justify-between rounded-2xl border p-3.5 transition ${
                  isActive
                    ? 'border-[#1877f2] bg-[#e7f3ff]/60'
                    : 'border-[#dadde1] bg-white hover:border-[#1877f2]/40'
                }`}
              >
                <div>
                  <h3 className="text-sm font-semibold text-[#050505]">{cat.name}</h3>
                  <p className="text-[11px] text-[#65676b]">
                    {t('groups.groupCount', { enabled: enabledCount, total: count })}
                  </p>
                </div>
                {categories.length > 1 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteCategory(cat.id);
                    }}
                    className="rounded-full p-1.5 text-[#65676b] hover:bg-[#e41e3f]/10 hover:text-[#e41e3f]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </aside>

      {/* Right: Groups inside Category */}
      <div className="space-y-4 rounded-[24px] border border-[#dadde1] bg-[#f0f2f5]/45 p-4 sm:p-6 lg:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#dadde1] pb-4">
          <div>
            <h3 className="text-base font-bold text-[#050505]">
              {activeCategory ? activeCategory.name : t('groups.selectCat')}
            </h3>
            <p className="text-xs text-[#65676b]">
              {t('groups.categoryDesc')}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex cursor-pointer items-center gap-1.5 rounded-full border border-[#dadde1] bg-white px-3 py-1.5 text-xs font-medium text-[#050505]">
              <input
                type="checkbox"
                checked={filterApprovalOnly}
                onChange={(e) => setFilterApprovalOnly(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#1877f2]"
              />
              <span>{t('groups.approvalOnly')}</span>
            </label>

            <button
              type="button"
              onClick={() => setShowBulkModal((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#1877f2] bg-white px-3.5 py-1.5 text-xs font-semibold text-[#1877f2] hover:bg-[#e7f3ff]"
            >
              <UploadCloud className="h-3.5 w-3.5" />
              {t('groups.bulkBtn')}
            </button>
          </div>
        </div>

        {/* Bulk Paste Box */}
        {showBulkModal && (
          <div className="space-y-2.5 rounded-2xl border border-[#1877f2]/40 bg-white p-4">
            <p className="text-xs font-semibold text-[#050505]">
              {t('groups.bulkPrompt')}
            </p>
            <textarea
              rows={4}
              value={bulkText}
              onChange={(e) => setBulkText(e.target.value)}
              placeholder={`https://www.facebook.com/groups/example1 | Group Name\nhttps://www.facebook.com/groups/example2`}
              className="w-full rounded-xl border border-[#dadde1] p-3 font-mono text-xs outline-none focus:border-[#1877f2]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowBulkModal(false)}
                className="rounded-full px-3.5 py-1.5 text-xs text-[#65676b] hover:bg-[#f0f2f5]"
              >
                {t('groups.cancel')}
              </button>
              <ActionButton
                type="button"
                loading={busyKey === 'add-bulk'}
                progressText="..."
                onClick={handleBulkImport}
                className="rounded-full bg-[#1877f2] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#166fe5]"
              >
                {t('groups.importAll')}
              </ActionButton>
            </div>
          </div>
        )}

        {/* Quick Add Single Group */}
        <form
          onSubmit={handleAddSingle}
          className="grid grid-cols-1 gap-2.5 rounded-2xl border border-[#dadde1] bg-white p-3.5 sm:grid-cols-12"
        >
          <input
            type="url"
            required
            value={singleUrl}
            onChange={(e) => setSingleUrl(e.target.value)}
            placeholder={t('groups.urlPlaceholder')}
            className="rounded-xl border border-[#dadde1] bg-[#f0f2f5]/60 px-3 py-2 text-xs outline-none focus:border-[#1877f2] focus:bg-white sm:col-span-5"
          />
          <input
            type="text"
            value={singleLabel}
            onChange={(e) => setSingleLabel(e.target.value)}
            placeholder={t('groups.labelPlaceholder')}
            className="rounded-xl border border-[#dadde1] bg-[#f0f2f5]/60 px-3 py-2 text-xs outline-none focus:border-[#1877f2] focus:bg-white sm:col-span-4"
          />
          <label className="flex items-center gap-1.5 text-xs text-[#65676b] sm:col-span-2">
            <input
              type="checkbox"
              checked={singleApproval}
              onChange={(e) => setSingleApproval(e.target.checked)}
              className="h-3.5 w-3.5 accent-[#1877f2]"
            />
            <span>{t('groups.approvalLabel')}</span>
          </label>
          <ActionButton
            type="submit"
            loading={busyKey === 'add-single'}
            className="rounded-xl bg-[#1877f2] px-3 py-2 text-xs font-semibold text-white hover:bg-[#166fe5] sm:col-span-1"
          >
            <Plus className="h-4 w-4" />
          </ActionButton>
        </form>

        {/* Group List */}
        <div className="space-y-2.5">
          {categoryGroups.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#dadde1] bg-white py-10 text-center text-xs text-[#65676b]">
              {t('groups.empty')}
            </div>
          ) : (
            categoryGroups.map((grp) => (
              <div
                key={grp.id}
                className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-white p-3.5 transition ${
                  grp.enabled ? 'border-[#dadde1]' : 'border-[#dadde1] opacity-60'
                }`}
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-[#050505]">
                      {grp.label || 'Facebook Group'}
                    </span>
                    {grp.requires_approval ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#f5b914]/15 px-2.5 py-0.5 text-[11px] font-medium text-[#9a6b00]">
                        <ShieldAlert className="h-3 w-3" />
                        {t('groups.approvalBadge')}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#31a24c]/10 px-2.5 py-0.5 text-[11px] font-medium text-[#31a24c]">
                        <CheckCircle2 className="h-3 w-3" />
                        {t('groups.instantBadge')}
                      </span>
                    )}
                  </div>
                  <a
                    href={grp.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 truncate text-xs text-[#1877f2] hover:underline"
                  >
                    <span className="truncate">{grp.url}</span>
                    <ExternalLink className="h-3 w-3 shrink-0" />
                  </a>
                  {grp.notes && (
                    <p className="text-[11px] text-[#65676b]">
                      {t('groups.notesPrefix')} {grp.notes}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateGroup({ ...grp, requires_approval: !grp.requires_approval })
                    }
                    className="rounded-full border border-[#dadde1] px-2.5 py-1 text-[11px] font-medium text-[#65676b] hover:bg-[#f0f2f5]"
                  >
                    {grp.requires_approval ? t('groups.unflagApproval') : t('groups.flagApproval')}
                  </button>

                  <button
                    type="button"
                    onClick={() => onUpdateGroup({ ...grp, enabled: !grp.enabled })}
                    className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                      grp.enabled
                        ? 'bg-[#31a24c]/15 text-[#31a24c]'
                        : 'bg-[#f0f2f5] text-[#65676b]'
                    }`}
                  >
                    {grp.enabled ? t('groups.enabled') : t('groups.disabled')}
                  </button>

                  <button
                    type="button"
                    onClick={() => onDeleteGroup(grp.id)}
                    className="rounded-full p-1.5 text-[#65676b] hover:bg-[#e41e3f]/10 hover:text-[#e41e3f]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
