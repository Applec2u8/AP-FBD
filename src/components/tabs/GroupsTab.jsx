import React, { useState, useMemo } from 'react';
import {
  FolderPlus,
  Plus,
  Trash2,
  ExternalLink,
  ShieldAlert,
  CheckCircle2,
  UploadCloud,
  Copy,
  Shuffle,
  Power,
  RefreshCw,
  Pencil,
  Check,
  Clock,
} from 'lucide-react';
import ActionButton from '../ActionButton';
import MobileBottomSheet from '../MobileBottomSheet';
import { useI18n } from '../../contexts/I18nContext';
import { useAuth } from '../../contexts/AuthContext';
import {
  getCategoryPref,
  saveCategoryPref,
  loadAllCategoryPrefs,
} from '../../utils/categoryPrefs';
import {
  extractTempGroupLabel,
  getCachedGroupName,
  saveCachedGroupName,
  isPendingNameSync,
} from '../../utils/groupNameCache';

const PERCENT_PRESETS = [20, 30, 50, 70, 100];

export default function GroupsTab({
  categories,
  groups,
  extensionConnected = false,
  groupSyncState = { running: false, done: 0, total: 0 },
  onSyncGroupNames,
  onAddCategory,
  onDeleteCategory,
  onAddGroupsBulk,
  onUpdateGroup,
  onDeleteGroup,
  onNotify,
}) {
  const { t } = useI18n();
  const { user } = useAuth();
  const userId = user?.id || null;
  const [selectedCatId, setSelectedCatId] = useState(categories[0]?.id || null);
  const [newCatName, setNewCatName] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [singleUrl, setSingleUrl] = useState('');
  const [singleLabel, setSingleLabel] = useState('');
  const [singleApproval, setSingleApproval] = useState(false);
  const [filterApprovalOnly, setFilterApprovalOnly] = useState(false);
  const [busyKey, setBusyKey] = useState(null);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [selectedGroupIds, setSelectedGroupIds] = useState([]);
  const [prefsMap, setPrefsMap] = useState(() => loadAllCategoryPrefs(userId));
  const [editingGroupId, setEditingGroupId] = useState(null);
  const [editingLabel, setEditingLabel] = useState('');

  const handleSaveManualName = async (grp) => {
    const clean = editingLabel.trim();
    if (!clean) {
      setEditingGroupId(null);
      return;
    }
    setBusyKey(`rename-${grp.id}`);
    try {
      await onUpdateGroup({ ...grp, label: clean });
      saveCachedGroupName(userId, grp.url, clean);
      setEditingGroupId(null);
      onNotify?.({ type: 'success', title: clean });
    } catch (err) {
      onNotify?.({ type: 'error', title: 'Update failed', rawError: err?.message });
    } finally {
      setBusyKey(null);
    }
  };

  const handleTriggerSyncNames = () => {
    if (groupSyncState?.running) return;
    if (!extensionConnected) {
      onNotify?.({
        type: 'warning',
        title: t('groups.syncExtRequired'),
      });
      return;
    }
    const baseList =
      selectedGroupIds.length > 0
        ? categoryGroups.filter((g) => selectedGroupIds.includes(g.id))
        : categoryGroups.filter((g) => isPendingNameSync(g));
    const targetList = baseList.length > 0 ? baseList : categoryGroups;
    if (targetList.length === 0) return;
    onSyncGroupNames?.(targetList);
  };

  const activeCategory = categories.find((c) => c.id === selectedCatId) || categories[0];
  const activePref = activeCategory
    ? prefsMap[activeCategory.id] || getCategoryPref(userId, activeCategory.id)
    : { mode: 'all', percent: 100 };

  const activeEnabledCount = useMemo(
    () =>
      activeCategory
        ? groups.filter((g) => g.category_id === activeCategory.id && g.enabled).length
        : 0,
    [groups, activeCategory]
  );

  const updateActivePref = (patch) => {
    if (!activeCategory) return;
    const nextMode = patch.mode ?? activePref.mode ?? 'all';
    const rawPct = patch.percent ?? activePref.percent ?? 100;
    const nextPct =
      nextMode === 'all'
        ? 100
        : Math.max(1, Math.min(100, Math.round(Number(rawPct)) || 50));
    const nextPref = { mode: nextMode, percent: nextPct };
    saveCategoryPref(userId, activeCategory.id, nextPref);
    setPrefsMap((prev) => ({ ...prev, [activeCategory.id]: nextPref }));
  };

  const toggleGroupSelection = (id) => {
    setSelectedGroupIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleCopyUrls = async (onlySelected = false) => {
    const sourceList = onlySelected
      ? categoryGroups.filter((g) => selectedGroupIds.includes(g.id))
      : categoryGroups;
    if (sourceList.length === 0) return;
    const text = sourceList
      .map((g) => (g.label ? `${g.url} | ${g.label}` : g.url))
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      onNotify?.({
        type: 'success',
        title: t('groups.copiedUrlsToast', { count: sourceList.length }),
      });
    } catch {
      onNotify?.({
        type: 'error',
        title: 'Copy failed',
      });
    }
  };

  const handleBulkToggleEnabled = async (nextEnabled) => {
    if (categoryGroups.length === 0 || busyKey) return;
    const targetList =
      selectedGroupIds.length > 0
        ? categoryGroups.filter((g) => selectedGroupIds.includes(g.id))
        : categoryGroups;
    setBusyKey(nextEnabled ? 'enable-all' : 'disable-all');
    try {
      for (const grp of targetList) {
        if (grp.enabled !== nextEnabled) {
          await onUpdateGroup({ ...grp, enabled: nextEnabled });
        }
      }
      onNotify?.({
        type: 'success',
        title: `${nextEnabled ? t('groups.enabled') : t('groups.disabled')} (${targetList.length})`,
      });
    } catch (err) {
      onNotify?.({ type: 'error', title: 'Update failed', rawError: err?.message });
    } finally {
      setBusyKey(null);
    }
  };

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
      const cleanUrl = singleUrl.trim();
      const manualLabel = singleLabel.trim();
      const cachedName = !manualLabel ? getCachedGroupName(userId, cleanUrl) : '';
      const resolvedLabel = manualLabel || cachedName || extractTempGroupLabel(cleanUrl);
      if (manualLabel) {
        saveCachedGroupName(userId, cleanUrl, manualLabel);
      }

      await onAddGroupsBulk(activeCategory.id, [
        {
          url: cleanUrl,
          label: resolvedLabel,
          requires_approval: singleApproval,
          enabled: true,
        },
      ]);
      setSingleUrl('');
      setSingleLabel('');
      setSingleApproval(false);
      onNotify?.({
        type: 'success',
        title: cachedName ? t('groups.nameFromCache') : 'เพิ่มกลุ่มสำเร็จ',
        message: resolvedLabel,
      });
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
      const [rawUrl, rawLabel] = line.split('|').map((s) => s.trim());
      const cachedName = !rawLabel ? getCachedGroupName(userId, rawUrl) : '';
      const resolvedLabel = rawLabel || cachedName || extractTempGroupLabel(rawUrl);
      if (rawLabel) {
        saveCachedGroupName(userId, rawUrl, rawLabel);
      }
      return {
        url: rawUrl,
        label: resolvedLabel,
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
    <div className="grid grid-cols-1 gap-5 lg:h-[calc(100vh-116px)] lg:min-h-[480px] lg:grid-cols-12 lg:overflow-hidden">
      {/* Left: Group Categories */}
      <aside className="flex flex-col space-y-4 lg:col-span-4 lg:min-h-0 lg:overflow-hidden">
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

        <div className="space-y-2 overflow-y-auto pr-1 lg:min-h-0 lg:flex-1">
          {categories.map((cat) => {
            const count = groups.filter((g) => g.category_id === cat.id).length;
            const enabledCount = groups.filter(
              (g) => g.category_id === cat.id && g.enabled
            ).length;
            const isActive = activeCategory?.id === cat.id;

            const catPref = prefsMap[cat.id] || getCategoryPref(userId, cat.id);
            return (
              <div
                key={cat.id}
                onClick={() => {
                  setSelectedCatId(cat.id);
                  setSelectedGroupIds([]);
                  if (window.innerWidth < 1024) setMobileSheetOpen(true);
                }}
                className={`flex cursor-pointer items-center justify-between rounded-2xl border p-3 transition sm:p-3.5 ${
                  isActive
                    ? 'border-[#1877f2] bg-[#e7f3ff]/60'
                    : 'border-[#dadde1] bg-white hover:border-[#1877f2]/40'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h3 className="truncate text-sm font-semibold text-[#050505]">{cat.name}</h3>
                    {catPref.mode === 'random' && catPref.percent < 100 && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#1877f2]/12 px-2 py-0.5 text-[10px] font-semibold text-[#1877f2]">
                        <Shuffle className="h-2.5 w-2.5" />
                        {t('groups.randomBadge', { pct: catPref.percent })}
                      </span>
                    )}
                  </div>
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

      {/* Right: Groups inside Category (Desktop inline scroll-view, Mobile slides up in Bottom Sheet) */}
      <div className="hidden flex-col space-y-4 rounded-[24px] border border-[#dadde1] bg-[#f0f2f5]/45 p-4 sm:p-6 lg:col-span-8 lg:flex lg:h-full lg:min-h-0 lg:overflow-hidden">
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
            <button
              type="button"
              disabled={categoryGroups.length === 0}
              onClick={() => handleCopyUrls(selectedGroupIds.length > 0)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#dadde1] bg-white px-3 py-1.5 text-xs font-semibold text-[#050505] hover:bg-[#f0f2f5] disabled:opacity-40"
            >
              <Copy className="h-3.5 w-3.5 text-[#1877f2]" />
              {selectedGroupIds.length > 0
                ? t('groups.copySelectedUrls', { count: selectedGroupIds.length })
                : t('groups.copyAllUrls')}
            </button>

            <button
              type="button"
              disabled={categoryGroups.length === 0 || Boolean(busyKey)}
              onClick={() => handleBulkToggleEnabled(true)}
              className="inline-flex items-center gap-1 rounded-full border border-[#31a24c]/40 bg-[#31a24c]/10 px-2.5 py-1.5 text-[11px] font-semibold text-[#1b6e2d] hover:bg-[#31a24c]/20 disabled:opacity-40"
            >
              <Power className="h-3 w-3" />
              {t('groups.enableAllBtn')}
            </button>

            <button
              type="button"
              disabled={categoryGroups.length === 0 || Boolean(busyKey)}
              onClick={() => handleBulkToggleEnabled(false)}
              className="inline-flex items-center gap-1 rounded-full border border-[#dadde1] bg-[#f0f2f5] px-2.5 py-1.5 text-[11px] font-semibold text-[#65676b] hover:bg-[#e4e6eb] disabled:opacity-40"
            >
              <Power className="h-3 w-3" />
              {t('groups.disableAllBtn')}
            </button>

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

            <ActionButton
              type="button"
              disabled={categoryGroups.length === 0}
              loading={Boolean(groupSyncState?.running)}
              progressText={t('groups.syncingNames', {
                done: groupSyncState?.done || 0,
                total: groupSyncState?.total || 0,
              })}
              onClick={handleTriggerSyncNames}
              className="rounded-full bg-[#1877f2] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#166fe5]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              {t('groups.syncNamesBtn')}
            </ActionButton>
          </div>
        </div>

        {/* Random Posting % Bar (Desktop) */}
        {activeCategory && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#dadde1] bg-white px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 font-semibold text-[#050505]">
                <Shuffle className="h-3.5 w-3.5 text-[#1877f2]" />
                {t('groups.postingModeLabel')}
              </span>
              <div className="flex rounded-full border border-[#dadde1] bg-[#f0f2f5] p-0.5">
                <button
                  type="button"
                  onClick={() => updateActivePref({ mode: 'all', percent: 100 })}
                  className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                    activePref.mode === 'all'
                      ? 'bg-[#1877f2] text-white'
                      : 'text-[#65676b] hover:text-[#050505]'
                  }`}
                >
                  {t('groups.modeAll')}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateActivePref({
                      mode: 'random',
                      percent: activePref.percent < 100 ? activePref.percent : 50,
                    })
                  }
                  className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                    activePref.mode === 'random'
                      ? 'bg-[#1877f2] text-white'
                      : 'text-[#65676b] hover:text-[#050505]'
                  }`}
                >
                  {t('groups.modeRandom')}
                </button>
              </div>

              {activePref.mode === 'random' && (
                <div className="flex flex-wrap items-center gap-1">
                  {PERCENT_PRESETS.map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() =>
                        updateActivePref({
                          mode: pct === 100 ? 'all' : 'random',
                          percent: pct,
                        })
                      }
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold transition ${
                        activePref.percent === pct
                          ? 'bg-[#1877f2] text-white'
                          : 'border border-[#dadde1] bg-white text-[#65676b] hover:border-[#1877f2]/50'
                      }`}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center gap-3 text-[11px] text-[#65676b]">
              <span>
                {activePref.mode === 'random' && activePref.percent < 100
                  ? t('groups.randomHint', {
                      target: Math.max(
                        1,
                        Math.round((activeEnabledCount * activePref.percent) / 100)
                      ),
                      total: activeEnabledCount,
                    })
                  : t('groups.allHint', { total: activeEnabledCount })}
              </span>
              {categoryGroups.length > 0 && (
                <label className="flex cursor-pointer items-center gap-1 font-medium text-[#050505]">
                  <input
                    type="checkbox"
                    checked={
                      categoryGroups.length > 0 &&
                      categoryGroups.every((g) => selectedGroupIds.includes(g.id))
                    }
                    onChange={(e) =>
                      setSelectedGroupIds(
                        e.target.checked ? categoryGroups.map((g) => g.id) : []
                      )
                    }
                    className="h-3.5 w-3.5 accent-[#1877f2]"
                  />
                  <span>{t('groups.selectAllUrls')}</span>
                </label>
              )}
            </div>
          </div>
        )}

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
        <div className="space-y-2.5 overflow-y-auto pr-1 lg:min-h-0 lg:flex-1">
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
                <input
                  type="checkbox"
                  checked={selectedGroupIds.includes(grp.id)}
                  onChange={() => toggleGroupSelection(grp.id)}
                  className="h-4 w-4 shrink-0 accent-[#1877f2]"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {editingGroupId === grp.id ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          autoFocus
                          value={editingLabel}
                          onChange={(e) => setEditingLabel(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleSaveManualName(grp);
                            } else if (e.key === 'Escape') {
                              setEditingGroupId(null);
                            }
                          }}
                          className="w-48 rounded-lg border border-[#1877f2] bg-white px-2.5 py-1 text-xs font-semibold outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveManualName(grp)}
                          className="inline-flex items-center gap-1 rounded-full bg-[#1877f2] px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-[#166fe5]"
                        >
                          <Check className="h-3 w-3" />
                          {t('groups.saveNameBtn')}
                        </button>
                      </div>
                    ) : (
                      <>
                        <span className="text-sm font-semibold text-[#050505]">
                          {grp.label || extractTempGroupLabel(grp.url)}
                        </span>
                        <button
                          type="button"
                          title={t('groups.editNameBtn')}
                          onClick={() => {
                            setEditingGroupId(grp.id);
                            setEditingLabel(grp.label || '');
                          }}
                          className="rounded-full p-1 text-[#65676b] hover:bg-[#f0f2f5] hover:text-[#1877f2]"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                      </>
                    )}
                    {isPendingNameSync(grp) && (
                      <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-[#1877f2]/10 px-2 py-0.5 text-[10px] font-semibold text-[#1877f2]">
                        <Clock className="h-3 w-3 shrink-0" />
                        {t('groups.pendingNameBadge')}
                      </span>
                    )}
                    {grp.requires_approval ? (
                      <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-[#f5b914]/15 px-2 py-0.5 text-[10px] font-medium text-[#9a6b00] sm:px-2.5 sm:text-[11px]">
                        <ShieldAlert className="h-3 w-3 shrink-0" />
                        {t('groups.approvalBadge')}
                      </span>
                    ) : (
                      <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-[#31a24c]/10 px-2 py-0.5 text-[10px] font-medium text-[#31a24c] sm:px-2.5 sm:text-[11px]">
                        <CheckCircle2 className="h-3 w-3 shrink-0" />
                        {t('groups.instantBadge')}
                      </span>
                    )}
                  </div>
                  <a
                    href={grp.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex max-w-full items-center gap-1 text-[11px] text-[#1877f2] hover:underline sm:text-xs"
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

      {/* Mobile Bottom Sheet for Group Management */}
      <MobileBottomSheet
        isOpen={mobileSheetOpen && Boolean(activeCategory)}
        onClose={() => setMobileSheetOpen(false)}
        title={activeCategory?.name || t('groups.selectCat')}
        subtitle={t('groups.categoryDesc')}
      >
        <div className="space-y-3">
          {/* Mobile Copy & Bulk Active Row */}
          <div className="flex flex-wrap items-center gap-1.5">
            <ActionButton
              type="button"
              disabled={categoryGroups.length === 0}
              loading={Boolean(groupSyncState?.running)}
              progressText={t('groups.syncingNames', {
                done: groupSyncState?.done || 0,
                total: groupSyncState?.total || 0,
              })}
              onClick={handleTriggerSyncNames}
              className="rounded-full bg-[#1877f2] px-2.5 py-1 text-[11px] font-semibold text-white"
            >
              <RefreshCw className="h-3 w-3" />
              {t('groups.syncNamesBtn')}
            </ActionButton>
            <button
              type="button"
              disabled={categoryGroups.length === 0}
              onClick={() => handleCopyUrls(selectedGroupIds.length > 0)}
              className="inline-flex items-center gap-1 rounded-full border border-[#dadde1] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#050505] disabled:opacity-40"
            >
              <Copy className="h-3 w-3 text-[#1877f2]" />
              {selectedGroupIds.length > 0
                ? t('groups.copySelectedUrls', { count: selectedGroupIds.length })
                : t('groups.copyAllUrls')}
            </button>
            <button
              type="button"
              disabled={categoryGroups.length === 0 || Boolean(busyKey)}
              onClick={() => handleBulkToggleEnabled(true)}
              className="inline-flex items-center gap-1 rounded-full border border-[#31a24c]/40 bg-[#31a24c]/10 px-2.5 py-1 text-[11px] font-semibold text-[#1b6e2d] disabled:opacity-40"
            >
              <Power className="h-3 w-3" />
              {t('groups.enableAllBtn')}
            </button>
            <button
              type="button"
              disabled={categoryGroups.length === 0 || Boolean(busyKey)}
              onClick={() => handleBulkToggleEnabled(false)}
              className="inline-flex items-center gap-1 rounded-full border border-[#dadde1] bg-[#f0f2f5] px-2.5 py-1 text-[11px] font-semibold text-[#65676b] disabled:opacity-40"
            >
              <Power className="h-3 w-3" />
              {t('groups.disableAllBtn')}
            </button>
          </div>

          {/* Mobile Random Posting % Control */}
          <div className="space-y-2 rounded-2xl border border-[#dadde1] bg-[#f8f9fb] p-2.5 text-[11px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 font-semibold text-[#050505]">
                <Shuffle className="h-3 w-3 text-[#1877f2]" />
                {t('groups.postingModeLabel')}
              </span>
              <div className="flex rounded-full border border-[#dadde1] bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => updateActivePref({ mode: 'all', percent: 100 })}
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                    activePref.mode === 'all' ? 'bg-[#1877f2] text-white' : 'text-[#65676b]'
                  }`}
                >
                  {t('groups.modeAll')}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateActivePref({
                      mode: 'random',
                      percent: activePref.percent < 100 ? activePref.percent : 50,
                    })
                  }
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                    activePref.mode === 'random' ? 'bg-[#1877f2] text-white' : 'text-[#65676b]'
                  }`}
                >
                  {t('groups.modeRandom')}
                </button>
              </div>
            </div>
            {activePref.mode === 'random' && (
              <div className="flex flex-wrap gap-1">
                {PERCENT_PRESETS.map((pct) => (
                  <button
                    key={`m-pct-${pct}`}
                    type="button"
                    onClick={() =>
                      updateActivePref({
                        mode: pct === 100 ? 'all' : 'random',
                        percent: pct,
                      })
                    }
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                      activePref.percent === pct
                        ? 'bg-[#1877f2] text-white'
                        : 'border border-[#dadde1] bg-white text-[#65676b]'
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="flex cursor-pointer items-center gap-1.5 rounded-full border border-[#dadde1] bg-white px-2.5 py-1 text-[11px] font-medium text-[#050505]">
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
              className="inline-flex items-center gap-1 rounded-full border border-[#1877f2] bg-white px-3 py-1 text-[11px] font-semibold text-[#1877f2]"
            >
              <UploadCloud className="h-3.5 w-3.5" />
              {t('groups.bulkBtn')}
            </button>
          </div>

          {showBulkModal && (
            <div className="space-y-2 rounded-2xl border border-[#1877f2]/40 bg-[#f0f2f5]/60 p-3">
              <p className="text-[11px] font-semibold text-[#050505]">{t('groups.bulkPrompt')}</p>
              <textarea
                rows={3}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder={`https://www.facebook.com/groups/example1 | Group Name`}
                className="w-full rounded-xl border border-[#dadde1] bg-white p-2.5 font-mono text-[11px] outline-none focus:border-[#1877f2]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowBulkModal(false)}
                  className="rounded-full px-3 py-1 text-[11px] text-[#65676b]"
                >
                  {t('groups.cancel')}
                </button>
                <ActionButton
                  type="button"
                  loading={busyKey === 'add-bulk'}
                  progressText="..."
                  onClick={handleBulkImport}
                  className="rounded-full bg-[#1877f2] px-3.5 py-1 text-[11px] font-semibold text-white"
                >
                  {t('groups.importAll')}
                </ActionButton>
              </div>
            </div>
          )}

          <form
            onSubmit={handleAddSingle}
            className="space-y-2 rounded-2xl border border-[#dadde1] bg-[#f0f2f5]/50 p-3"
          >
            <input
              type="url"
              required
              value={singleUrl}
              onChange={(e) => setSingleUrl(e.target.value)}
              placeholder={t('groups.urlPlaceholder')}
              className="w-full rounded-xl border border-[#dadde1] bg-white px-3 py-2 text-xs outline-none focus:border-[#1877f2]"
            />
            <input
              type="text"
              value={singleLabel}
              onChange={(e) => setSingleLabel(e.target.value)}
              placeholder={t('groups.labelPlaceholder')}
              className="w-full rounded-xl border border-[#dadde1] bg-white px-3 py-2 text-xs outline-none focus:border-[#1877f2]"
            />
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-[11px] text-[#65676b]">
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
                className="rounded-full bg-[#1877f2] px-4 py-1.5 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{t('groups.addCatBtn')}</span>
              </ActionButton>
            </div>
          </form>

          <div className="space-y-2 overflow-y-auto pr-1 lg:min-h-0 lg:flex-1">
            {categoryGroups.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#dadde1] bg-white py-8 text-center text-xs text-[#65676b]">
                {t('groups.empty')}
              </div>
            ) : (
              categoryGroups.map((grp) => (
                <div
                  key={`m-${grp.id}`}
                  className={`space-y-2 rounded-2xl border bg-white p-3 ${
                    grp.enabled ? 'border-[#dadde1]' : 'border-[#dadde1] opacity-60'
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      {editingGroupId === grp.id ? (
                        <div className="flex w-full items-center gap-1.5">
                          <input
                            type="text"
                            autoFocus
                            value={editingLabel}
                            onChange={(e) => setEditingLabel(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleSaveManualName(grp);
                              } else if (e.key === 'Escape') {
                                setEditingGroupId(null);
                              }
                            }}
                            className="flex-1 rounded-lg border border-[#1877f2] bg-white px-2.5 py-1 text-xs font-semibold outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveManualName(grp)}
                            className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#1877f2] px-2.5 py-1 text-[10px] font-semibold text-white"
                          >
                            <Check className="h-3 w-3" />
                            {t('groups.saveNameBtn')}
                          </button>
                        </div>
                      ) : (
                        <div className="flex min-w-0 flex-1 items-center gap-1">
                          <span className="truncate text-xs font-semibold text-[#050505]">
                            {grp.label || extractTempGroupLabel(grp.url)}
                          </span>
                          <button
                            type="button"
                            title={t('groups.editNameBtn')}
                            onClick={() => {
                              setEditingGroupId(grp.id);
                              setEditingLabel(grp.label || '');
                            }}
                            className="shrink-0 rounded-full p-0.5 text-[#65676b]"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                        </div>
                      )}
                      {isPendingNameSync(grp) && (
                        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-[#1877f2]/10 px-2 py-0.5 text-[10px] font-semibold text-[#1877f2]">
                          <Clock className="h-2.5 w-2.5 shrink-0" />
                          {t('groups.pendingNameBadge')}
                        </span>
                      )}
                      {grp.requires_approval ? (
                        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-[#f5b914]/15 px-2 py-0.5 text-[10px] font-medium text-[#9a6b00]">
                          <ShieldAlert className="h-2.5 w-2.5" />
                          {t('groups.approvalBadge')}
                        </span>
                      ) : (
                        <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-[#31a24c]/10 px-2 py-0.5 text-[10px] font-medium text-[#31a24c]">
                          <CheckCircle2 className="h-2.5 w-2.5" />
                          {t('groups.instantBadge')}
                        </span>
                      )}
                    </div>
                    <a
                      href={grp.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex max-w-full items-center gap-1 text-[11px] text-[#1877f2] hover:underline"
                    >
                      <span className="truncate">{grp.url}</span>
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-[#f0f2f5] pt-2">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateGroup({ ...grp, requires_approval: !grp.requires_approval })
                      }
                      className="rounded-full border border-[#dadde1] px-2.5 py-0.5 text-[10px] font-medium text-[#65676b]"
                    >
                      {grp.requires_approval ? t('groups.unflagApproval') : t('groups.flagApproval')}
                    </button>
                    <button
                      type="button"
                      onClick={() => onUpdateGroup({ ...grp, enabled: !grp.enabled })}
                      className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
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
                      className="rounded-full p-1 text-[#65676b] hover:bg-[#e41e3f]/10 hover:text-[#e41e3f]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </MobileBottomSheet>
    </div>
  );
}
