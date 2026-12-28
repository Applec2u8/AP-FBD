import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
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
import MediaSourceBadge from '../MediaSourceBadge';
import MediaKindBadge from '../MediaKindBadge';
import { detectMediaKind } from '../../utils/mediaKind';
import ActionButton from '../ActionButton';
import SaveStatusBanner from '../SaveStatusBanner';
import MobileBottomSheet from '../MobileBottomSheet';
import TemplateMediaGuideModal from '../TemplateMediaGuideModal';
import { useLocalDraft } from '../../hooks/useLocalDraft';
import { useUploadManager } from '../../contexts/UploadManagerContext';
import { useI18n } from '../../contexts/I18nContext';
import { useAuth } from '../../contexts/AuthContext';
import {
  buildLocalOriginStamp,
  getBrowserBrandStyle,
  summarizeLocalMediaOrigins,
  isMobileOrTabletDevice,
  detectDeviceType,
} from '../../utils/deviceIdentity';
import {
  FALLBACK_BROWSER_EXTENSIONS,
  fetchBrowserExtensions,
  getVisibleStoreEntries,
} from '../../services/browserExtensions';
import {
  saveLocalMediaBlob,
  resolveLocalMediaItem,
  normalizeMediaSource,
  inferMediaSourceType,
  buildLocalFileMetadata,
  matchMediaItemFingerprint,
  getMissingMediaPolicy,
  setMissingMediaPolicy,
  requestPersistentStorage,
  getStorageEstimate,
  formatBytes,
  isFileSystemAccessSupported,
  pickLocalMediaWithFileSystem,
  pickLocalDirectory,
  saveDirectoryHandle,
  getTemplateFolderStatus,
  verifyHandlePermission,
  matchFilesInDirectory,
} from '../../utils/localMediaStore';
import { HardDrive, Cloud, FolderOpen, FolderKey, ShieldCheck, Globe, BookOpen, AlertTriangle, Lock, ClipboardPaste } from 'lucide-react';

const EMPTY_TEMPLATE = {
  id: null,
  title: '',
  category: 'มือถือ',
  opening_text: '',
  description: '',
  hashtags: [],
  shuffle_hashtags: false,
  media_source: 'local',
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
  const { t, language } = useI18n();
  const { user } = useAuth();
  const userId = user?.id || null;
  const [selectedId, setSelectedId] = useLocalDraft(
    'ap_fbo_template_selected_id',
    templates[0]?.id || null
  );
  const [draft, setDraft] = useLocalDraft(
    'ap_fbo_template_draft',
    () =>
      templates[0]
        ? { ...templates[0], media_source: normalizeMediaSource(templates[0]) }
        : { ...EMPTY_TEMPLATE }
  );
  const [localFileMap, setLocalFileMap] = useState({}); // mediaId -> File
  const [localPreviewUrls, setLocalPreviewUrls] = useState({}); // mediaId -> objectUrl
  const [localStatusMap, setLocalStatusMap] = useState({}); // mediaId -> 'ok' | 'permission_required' | 'missing_origin_mismatch' | 'file_deleted_from_disk'
  const [storageInfo, setStorageInfo] = useState(null);
  const [folderStatus, setFolderStatus] = useState({ hasFolder: false, permission: 'none', name: null });
  const [missingPolicy, setMissingPolicyState] = useState(() =>
    getMissingMediaPolicy(userId, draft.id)
  );
  const [categoryFilter, setCategoryFilter] = useState('ทั้งหมด');
  const [hashtagInput, setHashtagInput] = useState('');
  const [mediaUrlInput, setMediaUrlInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [saveProgress, setSaveProgress] = useState('');
  const [saveStatus, setSaveStatus] = useState('idle'); // 'idle' | 'saving' | 'success' | 'error'
  const [saveError, setSaveError] = useState('');
  const [sheetClosing, setSheetClosing] = useState(false);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const dragDepthRef = useRef(0);
  const [failedMediaReport, setFailedMediaReport] = useState([]);
  const [mobileEditorOpen, setMobileEditorOpen] = useState(false);
  const [confirmDuplicateOpen, setConfirmDuplicateOpen] = useState(false);
  const [mediaGuideOpen, setMediaGuideOpen] = useState(false);
  const isMobileOrTablet = useMemo(() => isMobileOrTabletDevice(), []);
  const currentDeviceType = useMemo(() => detectDeviceType(), []);
  const [mainBrowserEntry, setMainBrowserEntry] = useState(
    () => getVisibleStoreEntries(FALLBACK_BROWSER_EXTENSIONS).mainEntry
  );

  // Pull the live `is_main = true` recommended browser from Supabase (same source as ExtensionModal)
  useEffect(() => {
    if (!isMobileOrTablet) return;
    let cancelled = false;
    fetchBrowserExtensions().then((rows) => {
      if (!cancelled && Array.isArray(rows) && rows.length > 0) {
        const { mainEntry } = getVisibleStoreEntries(rows);
        if (mainEntry) setMainBrowserEntry(mainEntry);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isMobileOrTablet]);

  const notifyMobileLocalBlocked = useCallback(() => {
    const mainName = mainBrowserEntry?.display_name || 'Microsoft Edge';
    onNotify?.({
      type: 'warning',
      title:
        language === 'th'
          ? 'บนมือถือ/แท็บเล็ตไม่อนุญาตให้อัปโหลดไฟล์ Local'
          : language === 'lo'
            ? 'ເທິງມືຖື/ແທັບເລັດບໍ່ອະນຸຍາດໃຫ້ອັບໂຫຼດໄຟລ໌ Local'
            : 'Local upload disabled on mobile/tablet',
      message:
        language === 'th'
          ? `กรุณาใช้ลิงก์ URL (Image Address) หรือ Cloud (MEGA) แทน — หรือเปิดบนคอมพิวเตอร์ผ่าน ${mainName}`
          : language === 'lo'
            ? `ກະລຸນາໃຊ້ລິ້ງ URL (Image Address) ຫຼື Cloud (MEGA) ແທນ — ຫຼື ເປີດເທິງຄອມພິວເຕີຜ່ານ ${mainName}`
            : `Use URL (Image Address) or Cloud (MEGA) instead — or open on desktop with ${mainName}.`,
    });
  }, [language, mainBrowserEntry, onNotify]);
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

  const mediaSource = normalizeMediaSource(draft);
  const fsSupported = isFileSystemAccessSupported();

  const refreshStorageEstimate = useCallback(async () => {
    const info = await getStorageEstimate();
    setStorageInfo(info);
  }, []);

  useEffect(() => {
    refreshStorageEstimate();
  }, [refreshStorageEstimate]);

  const handleRequestPersist = async () => {
    await requestPersistentStorage();
    await refreshStorageEstimate();
  };

  const refreshFolderStatus = useCallback(
    async (templateId) => {
      if (!fsSupported) return;
      const status = await getTemplateFolderStatus(userId, templateId || 'global');
      setFolderStatus(status);
    },
    [fsSupported, userId]
  );

  useEffect(() => {
    setMissingPolicyState(getMissingMediaPolicy(userId, draft.id));
  }, [userId, draft.id]);

  // Keep open draft.media live-synced when HeaderBar renames this browser's alias
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onAliasUpdated = (ev) => {
      const id = ev?.detail?.identity;
      if (!id?.browser_key || !id?.device_alias) return;
      setDraft((prev) => {
        const media = Array.isArray(prev.media) ? prev.media : [];
        let changed = false;
        const nextMedia = media.map((m) => {
          if (!m || inferMediaSourceType(m) !== 'local') return m;
          const mBrowser = String(m.origin_browser_key || m.origin_browser_short || '').toLowerCase();
          if (!mBrowser || !mBrowser.includes(id.browser_key)) return m;
          if (m.origin_device_id && id.device_id && m.origin_device_id !== id.device_id) return m;
          changed = true;
          return {
            ...m,
            origin_device_id: m.origin_device_id || id.device_id,
            origin_device_alias: id.device_alias,
            origin_license: id.origin_license || m.origin_license,
          };
        });
        return changed ? { ...prev, media: nextMedia } : prev;
      });
    };
    window.addEventListener('ap-fbd:identity-alias-updated', onAliasUpdated);
    return () => window.removeEventListener('ap-fbd:identity-alias-updated', onAliasUpdated);
  }, [setDraft]);

  const handleMissingPolicyChange = (nextPolicy) => {
    const normalized = nextPolicy === 'skip' ? 'skip' : 'pause';
    setMissingPolicyState(normalized);
    if (draft.id) {
      setMissingMediaPolicy(userId, draft.id, normalized);
    }
  };

  const hydrateLocalPreviews = useCallback(
    async (tpl, force = false, requestPermission = false) => {
      const items = tpl?.media || [];
      if (items.length === 0) return;
      const nextPreviews = {};
      const nextStatuses = {};
      let restoredCount = 0;

      for (const item of items) {
        // Strictly check per-item source_type — NEVER try to load Web URLs or MEGA files from IndexedDB!
        const srcType = inferMediaSourceType(item);
        if (srcType !== 'local') continue;
        if (!force && localPreviewUrls[item.id] && localStatusMap[item.id] === 'ok') continue;

        const res = await resolveLocalMediaItem(userId, item, {
          templateId: tpl.id || 'global',
          requestPermission,
        });
        nextStatuses[item.id] = res.status;
        if (res.status === 'ok' && res.blob) {
          nextPreviews[item.id] = URL.createObjectURL(res.blob);
          restoredCount += 1;
        }
      }

      if (Object.keys(nextPreviews).length > 0) {
        setLocalPreviewUrls((prev) => ({ ...prev, ...nextPreviews }));
      }
      if (Object.keys(nextStatuses).length > 0) {
        setLocalStatusMap((prev) => ({ ...prev, ...nextStatuses }));
      }
      refreshFolderStatus(tpl.id);
      refreshStorageEstimate();
      return restoredCount;
    },
    [userId, localPreviewUrls, localStatusMap, refreshFolderStatus, refreshStorageEstimate]
  );

  const handleLinkFolder = async () => {
    if (!fsSupported) return;
    try {
      const dirHandle = await pickLocalDirectory();
      if (!dirHandle) return;
      const tplKey = draft.id || 'global';
      const dirHandleKey = await saveDirectoryHandle(userId, tplKey, dirHandle);
      await refreshFolderStatus(tplKey);

      const rawMedia = draft.media || [];
      const targetNames = rawMedia.map((m) => m.name).filter(Boolean);
      const matched = await matchFilesInDirectory(dirHandle, targetNames);
      const nextFileMap = {};
      const nextPreviews = {};
      const nextStatuses = {};
      let restored = 0;

      for (const item of rawMedia) {
        const fh = matched.get(String(item.name || '').toLowerCase());
        if (!fh) continue;
        const file = await fh.getFile();
        await saveLocalMediaBlob(userId, item.id, file, {
          templateId: draft.id || 'global',
          name: item.name || file.name,
          type: item.type || (file.type?.startsWith('video/') ? 'video' : 'image'),
          fileHandle: fh,
          dirHandleKey,
        });
        nextFileMap[item.id] = file;
        nextPreviews[item.id] = URL.createObjectURL(file);
        nextStatuses[item.id] = 'ok';
        restored += 1;
      }

      if (restored > 0) {
        setLocalFileMap((prev) => ({ ...prev, ...nextFileMap }));
        setLocalPreviewUrls((prev) => ({ ...prev, ...nextPreviews }));
        setLocalStatusMap((prev) => ({ ...prev, ...nextStatuses }));
        await refreshStorageEstimate();
        onNotify?.({
          type: 'success',
          title: t('mediaSource.regrantSuccess', { count: restored }),
        });
      } else {
        onNotify?.({
          type: 'warning',
          title: t('mediaSource.regrantNoneMatched'),
        });
      }
    } catch (err) {
      if (err?.name !== 'AbortError') {
        onNotify?.({
          type: 'error',
          title: t('mediaSource.permissionRequiredTitle'),
          rawError: err?.message || String(err),
        });
      }
    }
  };

  const handleRegrantFolderPermission = async (targetItem = null) => {
    try {
      const tplKey = draft.id || 'global';
      if (targetItem && !folderStatus.hasFolder) {
        const res = await resolveLocalMediaItem(userId, targetItem, {
          templateId: tplKey,
          requestPermission: true,
        });
        if (res.status === 'ok' && res.blob) {
          setLocalPreviewUrls((prev) => ({
            ...prev,
            [targetItem.id]: URL.createObjectURL(res.blob),
          }));
          setLocalStatusMap((prev) => ({ ...prev, [targetItem.id]: 'ok' }));
          await refreshStorageEstimate();
          onNotify?.({
            type: 'success',
            title: t('mediaSource.regrantSuccess', { count: 1 }),
          });
          return;
        }
      }
      if (folderStatus.handle) {
        await verifyHandlePermission(folderStatus.handle, true);
      }
      const restored = await hydrateLocalPreviews(draft, true, true);
      await refreshFolderStatus(tplKey);
      if (restored > 0) {
        onNotify?.({
          type: 'success',
          title: t('mediaSource.regrantSuccess', { count: restored }),
        });
      } else {
        onNotify?.({
          type: 'warning',
          title: t('mediaSource.regrantNoneMatched'),
        });
      }
    } catch (err) {
      onNotify?.({
        type: 'error',
        title: t('mediaSource.permissionRequiredTitle'),
        rawError: err?.message || String(err),
      });
    }
  };

  // Automatically hydrate Local IndexedDB previews & folder status on mount / template switch
  useEffect(() => {
    if (normalizeMediaSource(draft) !== 'local') return;
    refreshFolderStatus(draft.id);
    const hasUncheckedLocal = (draft.media || []).some(
      (m) =>
        (!m.url || m.url.startsWith('local:') || m.url.startsWith('blob:')) &&
        !localStatusMap[m.id]
    );
    if (hasUncheckedLocal) {
      hydrateLocalPreviews(draft);
    }
  }, [userId, draft.id, draft.media, draft.media_source, localStatusMap, hydrateLocalPreviews, refreshFolderStatus]);

  const selectTemplate = (tpl) => {
    setSelectedId(tpl.id);
    const normalized = { ...tpl, media_source: normalizeMediaSource(tpl) };
    setDraft(normalized);
    hydrateLocalPreviews(normalized);
    if (window.innerWidth < 1024) setMobileEditorOpen(true);
  };

  const handleNew = () => {
    setSelectedId(null);
    setDraft({ ...EMPTY_TEMPLATE, media_source: 'local', title: 'เทมเพลตใหม่' });
    if (window.innerWidth < 1024) setMobileEditorOpen(true);
  };

  const handleDuplicate = () => {
    setConfirmDuplicateOpen(true);
  };

  const confirmDuplicate = () => {
    setSelectedId(null);
    setDraft({
      ...draft,
      id: null,
      media_source: normalizeMediaSource(draft),
      title: `${draft.title || 'เทมเพลต'} (สำเนา)`,
    });
    setConfirmDuplicateOpen(false);
  };

  // Always sync draft media metadata from Supabase DB when templates hydrate (so cross-origin changes stay fresh)
  useEffect(() => {
    if (!selectedId || saving) return;
    const fromDb = templates.find((tpl) => tpl.id === selectedId);
    if (!fromDb) return;
    if (draft.id !== fromDb.id) {
      setDraft({ ...fromDb, media_source: normalizeMediaSource(fromDb) });
    }
  }, [selectedId, templates, saving, draft.id, setDraft]);

  const handleRelinkLocalFiles = async (targetItem = null) => {
    const pickViaPicker = async () => {
      if (typeof window !== 'undefined' && typeof window.showOpenFilePicker === 'function') {
        try {
          const picked = await pickLocalMediaWithFileSystem();
          if (picked && picked.length > 0) return picked;
        } catch (err) {
          if (err?.name === 'AbortError') return null;
        }
      }
      return await new Promise((resolve) => {
        const input = document.createElement('input');
        input.type = 'file';
        input.multiple = !targetItem;
        input.accept = 'image/*,video/*';
        input.onchange = () => {
          const list = Array.from(input.files || []);
          resolve(list.map((file) => ({ file, handle: null })));
        };
        input.click();
      });
    };

    const picked = await pickViaPicker();
    if (!picked || picked.length === 0) return;

    const candidates = targetItem
      ? [targetItem]
      : (draft.media || []).filter((m) => inferMediaSourceType(m) === 'local');

    const usedMediaIds = new Set();
    const nextFileMap = {};
    const nextPreviews = {};
    const nextStatuses = {};
    const updatedMetaById = {};
    let matchedCount = 0;

    for (const { file, handle } of picked) {
      let bestItem = null;
      let bestScore = 0;
      for (const item of candidates) {
        if (usedMediaIds.has(item.id)) continue;
        const score = targetItem ? 100 : matchMediaItemFingerprint(file, item);
        if (score > bestScore) {
          bestScore = score;
          bestItem = item;
        }
      }
      if (!bestItem) continue;

      usedMediaIds.add(bestItem.id);
      const fp = buildLocalFileMetadata(file, bestItem);
      await saveLocalMediaBlob(userId, bestItem.id, file, {
        templateId: draft.id || 'global',
        name: bestItem.name || file.name,
        type: bestItem.type || (file.type?.startsWith('video/') ? 'video' : 'image'),
        fileHandle: handle || null,
      });

      nextFileMap[bestItem.id] = file;
      nextPreviews[bestItem.id] = URL.createObjectURL(file);
      nextStatuses[bestItem.id] = 'ok';
      const relinkStamp = buildLocalOriginStamp(userId);
      updatedMetaById[bestItem.id] = {
        ...fp,
        ...relinkStamp,
        size: file.size || bestItem.size || 0,
        saved_origin: typeof window !== 'undefined' ? window.location.origin : '',
      };
      matchedCount += 1;
    }

    if (matchedCount > 0) {
      setLocalFileMap((prev) => ({ ...prev, ...nextFileMap }));
      setLocalPreviewUrls((prev) => ({ ...prev, ...nextPreviews }));
      setLocalStatusMap((prev) => ({ ...prev, ...nextStatuses }));
      setDraft((prev) => ({
        ...prev,
        media: (prev.media || []).map((m) =>
          updatedMetaById[m.id] ? { ...m, ...updatedMetaById[m.id] } : m
        ),
      }));
      await refreshStorageEstimate();
      onNotify?.({
        type: 'success',
        title: t('mediaSource.relinkSuccess', { count: matchedCount }),
      });
    } else {
      onNotify?.({
        type: 'warning',
        title: t('mediaSource.relinkNoneMatched'),
      });
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!draft.title.trim() || saving) return;
    setSaving(true);
    setSaveStatus('saving');
    setSaveError('');
    setFailedMediaReport([]);
    const currentSource = normalizeMediaSource(draft.media_source);

    try {
      if (currentSource === 'local') {
        setSaveProgress(t('common.saving'));
        const mediaToSave = [];
        const rawMedia = draft.media || [];
        for (let i = 0; i < rawMedia.length; i++) {
          const item = rawMedia[i];
          const srcType = inferMediaSourceType(item);
          const pendingFile = localFileMap[item.id];

          if (srcType === 'url') {
            // Preserve external Web URL / Google Drive items — NEVER overwrite as local!
            mediaToSave.push({
              ...item,
              id: item.id,
              name: item.name || 'media-link',
              type: item.type || 'image',
              order: i,
              source: 'url',
              source_type: 'url',
              storage_provider: 'url',
              origin_label: item.origin_label || t('mediaSource.urlOriginLabel'),
              url: item.url,
            });
            continue;
          }

          if (srcType === 'mega') {
            // Preserve Cloud MEGA items — NEVER overwrite as local!
            mediaToSave.push({
              ...item,
              order: i,
              source: 'cloud',
              source_type: 'mega',
              storage_provider: 'mega',
            });
            continue;
          }

          if (pendingFile) {
            await saveLocalMediaBlob(userId, item.id, pendingFile, {
              templateId: draft.id || 'global',
              name: item.name || pendingFile.name,
              type: item.type,
            });
          }
          const fp = buildLocalFileMetadata(pendingFile, item);
          const curOrigin = typeof window !== 'undefined' ? window.location.origin : '';
          const fallbackStamp = buildLocalOriginStamp(userId);
          mediaToSave.push({
            id: item.id,
            name: item.name || fp.file_name || 'local-media',
            type: item.type || 'image',
            order: i,
            source: 'local',
            source_type: 'local',
            storage_provider: 'local',
            storage_url: item.storage_url || null,
            saved_origin: item.saved_origin || curOrigin,
            origin_hint: item.origin_hint || item.saved_origin || curOrigin,
            origin_device_id: item.origin_device_id || fallbackStamp.origin_device_id,
            origin_browser: item.origin_browser || fallbackStamp.origin_browser,
            origin_browser_key: item.origin_browser_key || fallbackStamp.origin_browser_key,
            origin_browser_short: item.origin_browser_short || fallbackStamp.origin_browser_short,
            origin_device_alias: item.origin_device_alias || fallbackStamp.origin_device_alias,
            origin_license: item.origin_license || fallbackStamp.origin_license,
            origin_label: t('mediaSource.localFileOrigin'),
            size: pendingFile?.size || item.size || fp.file_size || 0,
            file_name: fp.file_name,
            file_size: fp.file_size,
            last_modified: fp.last_modified,
            relative_path: fp.relative_path,
            mimeType: fp.mimeType,
            url: `local://${item.id}`,
          });
        }

        const saved = await onSaveTemplate({
          ...draft,
          media_source: 'local',
          media: mediaToSave,
        });
        if (saved) {
          setMissingMediaPolicy(userId, saved.id, missingPolicy);
          const normalized = { ...saved, media_source: 'local' };
          setSelectedId(normalized.id);
          setDraft(normalized);
          hydrateLocalPreviews(normalized);
        }
        setSaveStatus('success');
        setSaveProgress(t('common.savedSuccess'));
        onNotify?.({
          type: 'success',
          title: t('mediaSource.localSaveSuccess'),
          message: draft.title.trim(),
        });
        if (mobileEditorOpen) {
          setTimeout(() => {
            setSheetClosing(true);
            setTimeout(() => {
              setMobileEditorOpen(false);
              setSheetClosing(false);
              setSaveStatus('idle');
            }, 260);
          }, 420);
        } else {
          setTimeout(() => setSaveStatus((prev) => (prev === 'success' ? 'idle' : prev)), 2500);
        }
      } else {
        setSaveProgress(t('common.saving'));
        const saved = await enqueueTemplateSaveWithUploads({
          template: { ...draft, media_source: 'cloud' },
          onTemplateSynced: (updatedTpl) => {
            setSelectedId(updatedTpl.id);
            setDraft({ ...updatedTpl, media_source: 'cloud' });
          },
        });
        if (saved) {
          const { failedMediaItems, ...cleanTpl } = saved;
          setSelectedId(cleanTpl.id);
          setDraft({ ...cleanTpl, media_source: 'cloud' });
          if (Array.isArray(failedMediaItems) && failedMediaItems.length > 0) {
            setFailedMediaReport(failedMediaItems);
          }
        }
        setSaveStatus('success');
        setSaveProgress(t('common.savedSuccess'));
        if (mobileEditorOpen) {
          setTimeout(() => {
            setSheetClosing(true);
            setTimeout(() => {
              setMobileEditorOpen(false);
              setSheetClosing(false);
              setSaveStatus('idle');
            }, 260);
          }, 420);
        } else {
          setTimeout(() => setSaveStatus((prev) => (prev === 'success' ? 'idle' : prev)), 2500);
        }
      }
    } catch (err) {
      const raw = err?.message || JSON.stringify(err);
      setSaveStatus('error');
      setSaveError(raw);
      onNotify?.({
        type: 'error',
        title: t('common.saveFailed'),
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

  const addPickedFiles = useCallback(
    (entries) => {
      if (!entries || entries.length === 0) return;
      const currentSource = normalizeMediaSource(draft.media_source);
      const nextFileMap = {};
      const nextPreviews = {};
      const nextStatuses = {};

      const newItems = entries.map(({ file, handle }, idx) => {
        const id = crypto.randomUUID();
        const isVideo = file.type.startsWith('video/');
        const previewUrl = URL.createObjectURL(file);
        registerFile(id, file);
        nextFileMap[id] = file;
        nextPreviews[id] = previewUrl;
        nextStatuses[id] = 'ok';
        if (currentSource === 'local') {
          saveLocalMediaBlob(userId, id, file, {
            templateId: draft.id || 'global',
            name: file.name,
            type: isVideo ? 'video' : 'image',
            fileHandle: handle || null,
          })
            .then(() => refreshStorageEstimate())
            .catch(() => {});
        }
        const fp = buildLocalFileMetadata(file);
        const localOriginStamp =
          currentSource === 'local' ? buildLocalOriginStamp(userId) : {};
        return {
          id,
          name: file.name,
          type: isVideo ? 'video' : 'image',
          url: previewUrl,
          size: file.size,
          file_name: fp.file_name,
          file_size: fp.file_size,
          last_modified: fp.last_modified,
          relative_path: fp.relative_path,
          mimeType: fp.mimeType,
          source: currentSource,
          source_type: currentSource === 'local' ? 'local' : 'mega',
          storage_provider: currentSource === 'local' ? 'local' : 'mega',
          ...localOriginStamp,
          saved_origin:
            currentSource === 'local' && typeof window !== 'undefined'
              ? window.location.origin
              : undefined,
          origin_label:
            currentSource === 'local'
              ? t('mediaSource.localFileOrigin')
              : 'Cloud (MEGA)',
          order: (draft.media?.length || 0) + idx,
        };
      });

      setLocalFileMap((prev) => ({ ...prev, ...nextFileMap }));
      setLocalPreviewUrls((prev) => ({ ...prev, ...nextPreviews }));
      setLocalStatusMap((prev) => ({ ...prev, ...nextStatuses }));
      setDraft((prev) => ({
        ...prev,
        media: [...(prev.media || []), ...newItems],
      }));
    },
    [draft.id, draft.media, draft.media_source, userId, registerFile, refreshStorageEstimate, t, setDraft]
  );

  const handleFileUpload = (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    const currentSource = normalizeMediaSource(draft.media_source);
    if (isMobileOrTablet && currentSource === 'local') {
      notifyMobileLocalBlocked();
      e.target.value = '';
      return;
    }
    addPickedFiles(files.map((file) => ({ file, handle: null })));
    e.target.value = '';
  };

  const handleSmartUploadClick = async () => {
    const currentSource = normalizeMediaSource(draft.media_source);
    if (isMobileOrTablet && currentSource === 'local') {
      notifyMobileLocalBlocked();
      return;
    }
    if (currentSource === 'local' && typeof window !== 'undefined' && typeof window.showOpenFilePicker === 'function') {
      try {
        const picked = await pickLocalMediaWithFileSystem();
        if (picked && picked.length > 0) {
          addPickedFiles(picked);
        }
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return;
        // Fall through to standard file input on unexpected API error
      }
    }
    const input = document.getElementById('ap-fbd-media-file-input');
    input?.click();
  };

  const handleMobilePasteUrlClick = async () => {
    const extractFirstHttpUrl = (raw) => {
      const s = String(raw || '').trim();
      if (!s) return '';
      // Match first http(s) URL even if surrounded by whitespace, quotes, or extra text
      const m = s.match(/https?:\/\/[^\s"'<>]+/i);
      return m ? m[0].replace(/[),.;]+$/, '') : '';
    };

    const extractHtmlMediaUrl = (html) => {
      const s = String(html || '');
      const m = s.match(/<(?:img|video|source)[^>]+src=["']([^"']+)["']/i);
      if (m && /^https?:\/\//i.test(m[1])) return m[1].trim();
      return '';
    };

    let foundUrl = '';

    // 1. Try readText() first (works best on Chrome Android / Desktop / iOS with paste prompt)
    try {
      const clipText = await navigator.clipboard?.readText?.();
      foundUrl = extractFirstHttpUrl(clipText);
    } catch {
      // fall through to read()
    }

    // 2. Fallback: read() for text/uri-list, text/html (<img src="...">), or text/plain (iOS Safari)
    if (!foundUrl && typeof navigator.clipboard?.read === 'function') {
      try {
        const items = await navigator.clipboard.read();
        for (const item of items) {
          if (item.types.includes('text/uri-list')) {
            const blob = await item.getType('text/uri-list');
            foundUrl = extractFirstHttpUrl(await blob.text());
            if (foundUrl) break;
          }
          if (item.types.includes('text/html')) {
            const blob = await item.getType('text/html');
            foundUrl = extractHtmlMediaUrl(await blob.text());
            if (foundUrl) break;
          }
          if (item.types.includes('text/plain')) {
            const blob = await item.getType('text/plain');
            foundUrl = extractFirstHttpUrl(await blob.text());
            if (foundUrl) break;
          }
        }
      } catch {
        // clipboard permission denied -> fall back to focusing input below
      }
    }

    if (foundUrl) {
      const exists = (draft.media || []).some(
        (m) => inferMediaSourceType(m) === 'url' && String(m.url || '').trim() === foundUrl
      );
      if (exists) {
        onNotify?.({
          type: 'info',
          title:
            language === 'th'
              ? 'ลิงก์ URL นี้อยู่ในรายการสื่อแล้ว'
              : language === 'lo'
                ? 'ລິ້ງ URL ນີ້ຢູ່ໃນລາຍການສື່ແລ້ວ'
                : 'This media URL is already in the list',
        });
        return;
      }

      const isVideo = /\.(mp4|mov|webm)(\?|$)/i.test(foundUrl);
      let name = 'media-link';
      try {
        const last = new URL(foundUrl).pathname.split('/').filter(Boolean).pop();
        if (last) name = decodeURIComponent(last).slice(0, 60);
      } catch {
        // ignore
      }
      setDraft((prev) => ({
        ...prev,
        media: [
          ...(prev.media || []),
          {
            id: crypto.randomUUID(),
            name,
            type: isVideo ? 'video' : 'image',
            url: foundUrl,
            source: 'url',
            source_type: 'url',
            storage_provider: 'url',
            origin_label: t('mediaSource.urlOriginLabel'),
            order: prev.media?.length || 0,
          },
        ],
      }));
      onNotify?.({
        type: 'success',
        title:
          language === 'th'
            ? 'วางลิงก์ URL รูป/วิดีโอเรียบร้อยแล้ว'
            : language === 'lo'
              ? 'ວາງລິ້ງ URL ຮູບ/ວິດີໂອສຳເລັດແລ້ວ'
              : 'Media URL pasted and added',
      });
      return;
    }

    // Only jump to the URL input when no URL is present in clipboard or access was blocked
    const urlInput = document.getElementById('ap-fbd-media-url-input');
    if (urlInput) {
      urlInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
      urlInput.focus();
    }
    onNotify?.({
      type: 'info',
      title:
        language === 'th'
          ? 'ไม่พบ URL ในคลิปบอร์ด — กรุณาวางลิงก์ในช่องด้านบน'
          : language === 'lo'
            ? 'ບໍ່ພົບ URL ໃນຄລິບບອດ — ກະລຸນາວາງລິ້ງໃນຊ່ອງດ້ານເທິງ'
            : 'No URL found in clipboard — paste your link above',
    });
  };

  const handleAddMediaUrl = () => {
    const url = mediaUrlInput.trim();
    if (!url) return;
    const isDataUrl = /^data:(image|video)\//i.test(url);
    const isVideo = isDataUrl
      ? /^data:video\//i.test(url)
      : /\.(mp4|mov|webm|m4v)(\?|#|$)/i.test(url);
    let name = isVideo ? 'video-link' : 'image-link';
    if (isDataUrl) {
      const extMatch = url.match(/^data:(?:image|video)\/([a-z0-9+]+)/i);
      const ext = extMatch ? extMatch[1].replace('jpeg', 'jpg') : isVideo ? 'mp4' : 'png';
      name = `pasted-${isVideo ? 'video' : 'image'}.${ext}`;
    } else {
      try {
        const last = new URL(url).pathname.split('/').filter(Boolean).pop();
        if (last) name = decodeURIComponent(last).slice(0, 32);
      } catch {
        name = url.split('/').pop()?.split('?')[0]?.slice(0, 32) || name;
      }
    }
    setDraft((prev) => ({
      ...prev,
      media: [
        ...prev.media,
        {
          id: crypto.randomUUID(),
          name,
          type: isVideo ? 'video' : 'image',
          url,
          source: 'url',
          source_type: 'url',
          storage_provider: 'url',
          origin_label: t('mediaSource.urlOriginLabel'),
          order: prev.media.length,
        },
      ],
    }));
    setMediaUrlInput('');
  };

  // Global Clipboard Paste (Ctrl+V / Cmd+V)
  // 1) Reads text/uri-list, text/html (<img/video src>), or text/plain (Copy image address) -> adds directly as source_type: 'url'
  // 2) Respects normal text inputs/textareas so typing/pasting captions works normally
  // 3) Fallback to binary File/Blob -> adds as source_type: 'local' with full fingerprint in DB
  useEffect(() => {
    const isTextEditableTarget = (el) => {
      if (!el || el.nodeType !== 1) return false;
      const tag = el.tagName?.toLowerCase();
      if (tag === 'textarea') return true;
      if (tag === 'input') {
        const type = (el.getAttribute('type') || 'text').toLowerCase();
        return ['text', 'url', 'search', 'email', 'password', 'number', 'tel'].includes(type);
      }
      return Boolean(el.isContentEditable);
    };

    const looksLikeMediaUrl = (raw) => {
      const url = String(raw || '').trim();
      if (/^data:(image|video)\//i.test(url)) return true;
      if (!/^https?:\/\/\S+$/i.test(url)) return false;
      // Known image/video extensions (with optional query string)
      if (/\.(jpe?g|png|webp|gif|bmp|avif|svg|mp4|mov|webm|m4v)(\?|#|$)/i.test(url)) {
        return true;
      }
      // Common image/video CDNs & Google/Facebook/Cloud hosts
      if (
        /(googleusercontent\.com|gstatic\.com|fbcdn\.net|fbsbx\.com|twimg\.com|imgur\.com|cloudinary\.com|unsplash\.com|pexels\.com|drive\.google\.com|cdn\.|images\.|media\.|video\.|encrypted-tbn)/i.test(
          url
        )
      ) {
        return true;
      }
      return false;
    };

    const extractRemoteMediaUrls = (clipboard, allowPlainTextUrl) => {
      const urls = [];
      const seen = new Set();
      const pushIfValid = (raw, requireMediaHint = false) => {
        const cleaned = String(raw || '').trim();
        if (!cleaned || cleaned.startsWith('#')) return;
        const isDataMedia = /^data:(image|video)\//i.test(cleaned);
        const isHttp = /^https?:\/\/\S+$/i.test(cleaned);
        if (!isDataMedia && !isHttp) return;
        if (requireMediaHint && !isDataMedia && !looksLikeMediaUrl(cleaned)) return;
        if (seen.has(cleaned)) return;
        seen.add(cleaned);
        urls.push(cleaned);
      };

      try {
        const uriList = clipboard.getData('text/uri-list');
        if (uriList) {
          uriList.split(/\r?\n/).forEach((line) => pushIfValid(line, false));
        }
      } catch {
        // ignore
      }

      if (urls.length === 0) {
        try {
          const html = clipboard.getData('text/html');
          if (html) {
            const matches = html.matchAll(
              /<(?:img|video|source)[^>]+src=["'](https?:\/\/[^"']+)["']/gi
            );
            for (const m of matches) {
              pushIfValid(m[1], false);
            }
          }
        } catch {
          // ignore
        }
      }

      if (urls.length === 0 && allowPlainTextUrl) {
        try {
          const plain = clipboard.getData('text/plain');
          if (plain) {
            plain.split(/\r?\n/).forEach((line) => pushIfValid(line, true));
          }
        } catch {
          // ignore
        }
      }

      return urls;
    };

    const onPaste = (e) => {
      const clipboard = e.clipboardData;
      if (!clipboard) return;
      const inEditable = isTextEditableTarget(e.target);

      const remoteUrls = extractRemoteMediaUrls(clipboard, !inEditable);
      if (remoteUrls.length > 0 && !inEditable) {
        const existingUrls = new Set(
          (draft.media || []).map((m) => String(m.url || '').trim())
        );
        const freshUrls = remoteUrls.filter((u) => !existingUrls.has(u));
        if (freshUrls.length === 0) {
          return;
        }
        e.preventDefault();
        const curOrigin = typeof window !== 'undefined' ? window.location.origin : '';
        const urlItems = freshUrls.map((url, idx) => {
          const isDataUrl = /^data:(image|video)\//i.test(url);
          const isVideo = isDataUrl
            ? /^data:video\//i.test(url)
            : /\.(mp4|mov|webm|m4v)(\?|#|$)/i.test(url);
          let name = isVideo ? 'pasted-video' : 'pasted-image';
          if (isDataUrl) {
            const extMatch = url.match(/^data:(?:image|video)\/([a-z0-9+]+)/i);
            const ext = extMatch ? extMatch[1].replace('jpeg', 'jpg') : isVideo ? 'mp4' : 'png';
            name = `${name}.${ext}`;
          } else {
            name = url.split('/').pop()?.split('?')[0]?.slice(0, 32) || name;
          }
          return {
            id: crypto.randomUUID(),
            name,
            type: isVideo ? 'video' : 'image',
            url,
            storage_url: url,
            source: 'url',
            source_type: 'url',
            storage_provider: 'url',
            origin_hint: curOrigin,
            origin_label: t('mediaSource.urlOriginLabel'),
            order: (draft.media?.length || 0) + idx,
          };
        });
        setDraft((prev) => ({
          ...prev,
          media: [...(prev.media || []), ...urlItems],
        }));
        onNotify?.({
          type: 'success',
          title: t('templates.pastedUrlSuccess', { count: urlItems.length }),
        });
        return;
      }

      const files = [];
      if (clipboard.items) {
        for (const item of Array.from(clipboard.items)) {
          if (item.kind === 'file') {
            const f = item.getAsFile();
            if (f && (f.type.startsWith('image/') || f.type.startsWith('video/'))) {
              files.push(f);
            }
          }
        }
      }
      if (files.length === 0 && clipboard.files?.length > 0) {
        for (const f of Array.from(clipboard.files)) {
          if (f.type.startsWith('image/') || f.type.startsWith('video/')) {
            files.push(f);
          }
        }
      }
      if (files.length > 0) {
        e.preventDefault();
        const currentSource = normalizeMediaSource(draft.media_source);
        if (isMobileOrTablet && currentSource === 'local') {
          notifyMobileLocalBlocked();
          return;
        }
        addPickedFiles(files.map((file) => ({ file, handle: null })));
        onNotify?.({
          type: 'success',
          title: t('templates.pastedLocalSuccess', { count: files.length }),
        });
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [addPickedFiles, draft.media, draft.media_source, isMobileOrTablet, notifyMobileLocalBlocked, onNotify, setDraft, t]);

  const handleMediaDragEnter = (e) => {
    if (!Array.from(e.dataTransfer?.types || []).includes('Files')) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current += 1;
    setIsDraggingFiles(true);
  };

  const handleMediaDragOver = (e) => {
    if (!Array.from(e.dataTransfer?.types || []).includes('Files')) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleMediaDragLeave = (e) => {
    if (!Array.from(e.dataTransfer?.types || []).includes('Files')) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDraggingFiles(false);
    }
  };

  const handleMediaDrop = (e) => {
    if (!Array.from(e.dataTransfer?.types || []).includes('Files')) return;
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDraggingFiles(false);
    const files = Array.from(e.dataTransfer?.files || []).filter(
      (f) => f.type.startsWith('image/') || f.type.startsWith('video/')
    );
    if (files.length > 0) {
      const currentSource = normalizeMediaSource(draft.media_source);
      if (isMobileOrTablet && currentSource === 'local') {
        notifyMobileLocalBlocked();
        return;
      }
      addPickedFiles(files.map((file) => ({ file, handle: null })));
      onNotify?.({
        type: 'success',
        title: t('templates.pastedSuccess', { count: files.length }),
      });
    }
  };

  const hasMixedMedia = useMemo(() => {
    const types = new Set(draft.media.map((m) => m.type));
    return types.has('image') && types.has('video');
  }, [draft.media]);

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start lg:overflow-x-clip">
      {/* Left: Template List Sidebar (sticky under fixed HeaderBar on desktop) */}
      <aside className="flex flex-col space-y-4 lg:sticky lg:top-[calc(var(--site-header-height,84px)+12px)] lg:col-span-4 lg:max-h-[calc(100vh-var(--site-header-height,84px)-28px)] lg:overflow-hidden">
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
        <div className="space-y-2.5 overflow-y-auto pr-1 lg:min-h-0 lg:flex-1">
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
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-[#65676b]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span>{t('templates.mediaCount', { count: tpl.media?.length || 0 })}</span>
                    <MediaSourceBadge source={tpl} compact />
                    <MediaKindBadge kind={detectMediaKind(tpl.media || []).media_kind} compact />
                  </div>
                  <span>{t('templates.tagCount', { count: tpl.hashtags?.length || 0 })}</span>
                </div>
                {(() => {
                  const summary = summarizeLocalMediaOrigins(tpl.media || []);
                  if (!summary.hasLocal || !summary.hasStamp) return null;
                  const combos = summary.uniqueCombos || [];
                  const tip = combos
                    .map((c) => `${c.license || '-'} • ${c.browserShort} • ${c.deviceAlias || '-'}`)
                    .join('\n');
                  return (
                    <div
                      title={tip}
                      className="mt-2 flex min-w-0 flex-wrap items-center gap-1 text-[10px]"
                    >
                      {summary.isMixed && (
                        <span className="shrink-0 rounded-full border border-[#d97706]/35 bg-[#fffbeb] px-1.5 py-0.5 text-[9.5px] font-bold text-[#b45309]">
                          {combos.length} License
                        </span>
                      )}
                      {combos.map((c, idx) => {
                        const brand = getBrowserBrandStyle(c.browserKey || c.browserShort);
                        return (
                          <span
                            key={`${c.browserKey}-${c.deviceAlias}-${c.license}-${idx}`}
                            className={`inline-flex max-w-full items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9.5px] leading-none ${brand.badgeClass}`}
                          >
                            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${brand.dotClass}`} />
                            <span className="font-bold">{c.browserShort}</span>
                            {c.deviceAlias && (
                              <span className="truncate font-semibold text-[#1f2937]">
                                • {c.deviceAlias}
                              </span>
                            )}
                            {c.license && (
                              <span className="font-mono text-[8.5px] font-normal text-[#4b5563]">
                                • {c.license}
                              </span>
                            )}
                          </span>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
            );
          })}
        </div>
      </aside>

      {/* Right: Template Editor (Desktop inline, Mobile slides up/down in Bottom Sheet) */}
      <form
        onSubmit={handleSave}
        className={
          mobileEditorOpen
            ? `fixed inset-x-0 bottom-0 z-[65] flex h-[92dvh] max-h-[92dvh] flex-col overflow-hidden rounded-t-[28px] border-t border-[#dadde1] bg-white shadow-[0_-12px_40px_rgba(0,0,0,0.25)] ${
                sheetClosing ? 'animate-sheet-down' : 'animate-sheet-up'
              } lg:static lg:z-auto lg:col-span-8 lg:flex lg:h-auto lg:max-h-none lg:min-h-0 lg:overflow-visible lg:rounded-[24px] lg:border lg:bg-[#f0f2f5]/45 lg:shadow-none lg:animate-none`
            : 'hidden flex-col rounded-[24px] border border-[#dadde1] bg-[#f0f2f5]/45 lg:col-span-8 lg:flex lg:min-h-0 lg:overflow-visible'
        }
      >
        {mobileEditorOpen && (
          <div className="shrink-0 border-b border-[#dadde1] bg-white px-4 pt-2.5 pb-2.5 lg:hidden">
            <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-[#dadde1]" />
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-sm font-bold text-[#050505]">
                {selectedId ? t('templates.editBadge') : t('templates.newBadge')}
              </span>
              <button
                type="button"
                onClick={() => setMobileEditorOpen(false)}
                className="shrink-0 rounded-full bg-[#f0f2f5] px-3 py-1 text-[11px] font-semibold text-[#050505]"
              >
                ปิด
              </button>
            </div>
          </div>
        )}
        <div
          className={
            mobileEditorOpen
              ? 'flex-1 space-y-4 overflow-y-auto overflow-x-clip px-4 pt-0 pb-[max(1.25rem,env(safe-area-inset-bottom))] lg:space-y-5 lg:overflow-visible lg:px-6 lg:pb-6'
              : 'flex-1 space-y-5 overflow-x-clip px-4 pt-0 pb-4 sm:px-6 sm:pb-6'
          }
        >
        <div
          className={`sticky z-20 -mx-4 flex items-center justify-between gap-1.5 border-b border-[#dadde1] bg-white/95 px-3 py-2 shadow-xs backdrop-blur-md sm:-mx-6 sm:flex-wrap sm:gap-2.5 sm:px-6 sm:py-3 lg:rounded-t-[24px] lg:bg-[#f0f2f5]/95 ${
            mobileEditorOpen
              ? 'top-0 lg:top-[calc(var(--site-header-height,84px)+4px)]'
              : 'top-[calc(var(--site-header-height,84px)+4px)]'
          }`}
        >
          <div className="hidden items-center gap-2 sm:flex">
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

          <div className="flex w-full flex-nowrap items-center justify-end gap-1.5 overflow-x-auto sm:w-auto sm:flex-wrap sm:gap-2">
            <button
              type="button"
              onClick={() => onOpenPreview(draft)}
              className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-[#1877f2] bg-white px-2.5 py-1.5 text-[10.5px] font-semibold text-[#1877f2] transition hover:bg-[#e7f3ff] sm:gap-1.5 sm:px-4 sm:py-2 sm:text-xs"
            >
              <Eye className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
              <span className="sm:hidden">Preview</span>
              <span className="hidden sm:inline">{t('templates.previewBtn')}</span>
            </button>

            {selectedId && (
              <>
                <button
                  type="button"
                  onClick={handleDuplicate}
                  title={t('templates.copyBtn')}
                  className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-[#dadde1] bg-white px-2.5 py-1.5 text-[10.5px] font-medium text-[#050505] hover:bg-[#f0f2f5] sm:gap-1.5 sm:px-3.5 sm:py-2 sm:text-xs"
                >
                  <Copy className="h-3.5 w-3.5 shrink-0" />
                  <span className="hidden xs:inline sm:inline">{t('templates.copyBtn')}</span>
                </button>
                <ActionButton
                  type="button"
                  loading={deleting}
                  progressText={t('templates.deletingBtn')}
                  onClick={handleDelete}
                  title={t('templates.deleteBtn')}
                  className="shrink-0 whitespace-nowrap rounded-full border border-[#e41e3f]/30 bg-white px-2.5 py-1.5 text-[10.5px] font-medium text-[#e41e3f] hover:bg-[#e41e3f]/10 sm:px-3.5 sm:py-2 sm:text-xs"
                >
                  <Trash2 className="inline h-3.5 w-3.5 sm:mr-1" />
                  <span className="hidden sm:inline">{t('templates.deleteBtn')}</span>
                </ActionButton>
              </>
            )}

            <ActionButton
              type="submit"
              loading={saving}
              disabled={saving}
              progressText={saveProgress || t('common.saving')}
              className="ml-auto shrink-0 whitespace-nowrap rounded-full bg-[#1877f2] px-3.5 py-1.5 text-[10.5px] font-semibold text-white shadow-sm hover:bg-[#166fe5] disabled:opacity-70 sm:ml-0 sm:px-5 sm:py-2 sm:text-xs"
            >
              <Save className="mr-1 inline h-3.5 w-3.5 sm:h-4 sm:w-4" />
              {t('templates.saveBtn')}
            </ActionButton>
          </div>
        </div>

        <SaveStatusBanner
          status={saveStatus}
          message={saveStatus === 'error' ? saveError : saveProgress}
        />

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

        {/* Multi-Media Manager (Grid Actions + Drag & Drop Overlay + Clipboard Paste) */}
        <div className="space-y-3 rounded-2xl border border-[#dadde1] bg-white p-4">

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-[#050505]">
                {t('templates.mediaTitle')}
              </h3>
              <p className="text-[11px] text-[#65676b]">
                {t('templates.mediaSub')} · {t('templates.pasteHint')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setMediaGuideOpen(true)}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#f59e0b]/60 bg-[#fffbeb] px-3 py-1.5 text-[11px] font-bold text-[#92400e] shadow-xs transition hover:bg-[#fef3c7]"
            >
              <BookOpen className="h-3.5 w-3.5 text-[#d97706]" />
              <span>
                {language === 'th'
                  ? 'คู่มือแนะนำสื่อ & ไฟล์หาย'
                  : language === 'lo'
                    ? 'ຄູ່ມືແນະນຳສື່ & ໄຟລ໌ຫາຍ'
                    : 'Media & Policy Guide'}
              </span>
            </button>
            <input
              id="ap-fbd-media-file-input"
              type="file"
              multiple
              accept="image/*,video/*"
              onChange={handleFileUpload}
              className="hidden"
            />
          </div>

          {/* Cross-Device URL Recommendation Callout */}
          <div className="flex items-start gap-2.5 rounded-2xl border border-[#1877f2]/30 bg-[#e7f3ff]/65 px-3.5 py-2.5 text-[11px] text-[#0b4ea2]">
            <Globe className="mt-0.5 h-4 w-4 shrink-0 text-[#1877f2]" />
            <div className="min-w-0 space-y-0.5">
              <p className="font-bold text-[#0b4ea2]">
                {t('templates.urlRecommendTitle')}
              </p>
              <p className="leading-relaxed text-[#1e3a8a]">
                {t('templates.urlRecommendDesc')}
              </p>
              <p className="text-[10px] font-medium text-[#1877f2]">
                {t('templates.urlVsLocalDiff')}
              </p>
            </div>
          </div>

          {/* Mobile / Tablet Local Upload Restriction Banner + Dynamic Main Browser Recommendation */}
          {isMobileOrTablet && (
            <div className="space-y-2.5 rounded-2xl border-2 border-[#f59e0b]/50 bg-[#fffbeb] p-3.5 text-[11.5px] shadow-xs">
              <div className="flex items-start gap-2.5">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#f59e0b]/20 text-[#b45309]">
                  <Lock className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-xs font-bold text-[#92400e]">
                    {language === 'th'
                      ? `ตรวจพบอุปกรณ์มือถือ/แท็บเล็ต (${currentDeviceType}) — ปิดการอัปโหลดไฟล์ Local`
                      : language === 'lo'
                        ? `ກວດພົບອຸປະກອນມືຖື/ແທັບເລັດ (${currentDeviceType}) — ປິດການອັບໂຫຼດໄຟລ໌ Local`
                        : `Mobile/Tablet detected (${currentDeviceType}) — Local upload is disabled`}
                  </p>
                  <p className="leading-relaxed text-[#78350f]">
                    {language === 'th'
                      ? 'บนมือถือไม่สามารถอัปโหลดไฟล์ Local ได้ เนื่องจากเบราว์เซอร์มือถือไม่รองรับ Extension และไฟล์ Local เปิดข้ามเครื่องไม่ได้ กรุณาใช้ลิงก์ URL (Image Address) หรือ Cloud (MEGA) แทน เพื่อให้ซิงก์ไปโพสต์บนคอมพิวเตอร์ได้ทันที'
                      : language === 'lo'
                        ? 'ເທິງມືຖືບໍ່ສາມາດອັບໂຫຼດໄຟລ໌ Local ໄດ້ ເນື່ອງຈາກບຣາວເຊີມືຖືບໍ່ຮອງຮັບ Extension ແລະ ໄຟລ໌ Local ເປີດຂ້າມເຄື່ອງບໍ່ໄດ້ ກະລຸນາໃຊ້ລິ້ງ URL (Image Address) ຫຼື Cloud (MEGA) ແທນ ເພື່ອໃຫ້ຊິງຄ໌ໄປໂພສເທິງຄອມພິວເຕີໄດ້'
                        : 'Local uploads are disabled on mobile/tablet because mobile browsers do not support extensions and Local files cannot sync across devices. Please use URL (Image Address) or Cloud (MEGA) instead.'}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-[#dadde1] bg-white/90 px-3 py-2 text-[11px] leading-snug text-[#374151]">
                <span className="font-bold text-[#050505]">
                  {language === 'th'
                    ? 'ข้อจำกัด & สิ่งที่ยังทำได้บนมือถือ: '
                    : language === 'lo'
                      ? 'ຂໍ້ຈຳກັດ & ສິ່ງທີ່ຍັງເຮັດໄດ້ເທິງມືຖື: '
                      : 'What is limited vs available here: '}
                </span>
                {language === 'th'
                  ? 'แก้ไขข้อความ, หมวดหมู่, กลุ่ม, ตั้งเวลา, จัดการคิว, สั่ง Pause/Stop/ข้าม, ดูการ์ด Local เดิม (ไม่ถูกลบ), และเพิ่มสื่อผ่าน URL / MEGA ได้ครบตามปกติ (จำกัดเฉพาะการอัปโหลด/วางไฟล์ Local ใหม่ และการยิงโพสต์อัตโนมัติผ่าน Extension)'
                  : language === 'lo'
                    ? 'ແກ້ໄຂຂໍ້ຄວາມ, ໝວດໝູ່, ກຸ່ມ, ຕັ້ງເວລາ, ຈັດການຄິວ, ສັ່ງ Pause/Stop/ຂ້າມ, ເບິ່ງກາດ Local ເດີມ (ບໍ່ຖືກລຶບ), ແລະ ເພີ່ມສື່ຜ່ານ URL / MEGA ໄດ້ຄົບຕາມປົກກະຕິ (ຈຳກັດສະເພາະການອັບໂຫຼດໄຟລ໌ Local ໃໝ່ ແລະ ການຍິງໂພສອັດຕະໂນມັດຜ່ານ Extension)'
                    : 'You can still edit text, categories, groups, schedules, queues, pause/stop/skip, view existing Local cards (never auto-deleted), and add URL / MEGA media. Only new Local file uploads and Extension auto-posting require desktop.'}
              </div>

              {/* Dynamic Main Recommended Browser Card (from public.browser_extensions is_main = true) */}
              {mainBrowserEntry && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#0078d4]/35 bg-gradient-to-r from-[#f0f7ff] via-white to-[#ecfeff] px-3 py-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#0078d4] to-[#00b4d8] text-white">
                      <Sparkles className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-bold text-[#050505]">
                          {language === 'th'
                            ? `แนะนำเปิดบนคอมพิวเตอร์ด้วย ${mainBrowserEntry.display_name}`
                            : language === 'lo'
                              ? `ແນະນຳເປີດເທິງຄອມພິວເຕີດ້ວຍ ${mainBrowserEntry.display_name}`
                              : `Recommended on desktop: ${mainBrowserEntry.display_name}`}
                        </span>
                        <span className="rounded-full bg-[#0078d4] px-1.5 py-0.5 text-[9px] font-bold text-white">
                          {t('extensionModal.edgeBadgeRecommended')}
                        </span>
                      </div>
                      <p className="text-[10px] text-[#4b5563]">
                        {language === 'th'
                          ? 'เบราว์เซอร์หลักที่ตั้งค่าไว้ในระบบ รองรับไฟล์ Local + Auto-Post เต็มรูปแบบ'
                          : language === 'lo'
                            ? 'ບຣາວເຊີຫຼັກທີ່ຕັ້ງຄ່າໄວ້ໃນລະບົບ ຮອງຮັບໄຟລ໌ Local + Auto-Post ເຕັມຮູບແບບ'
                            : 'Primary browser configured in the system with full Local media & Auto-Post support.'}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Media Source Switcher: Local (Recommended Default) vs Cloud (MEGA) */}
          <div className="space-y-2 rounded-2xl border border-[#dadde1] bg-[#f0f2f5]/60 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#050505]">
                {t('mediaSource.sectionTitle')}
              </span>
              <MediaSourceBadge source={mediaSource} compact />
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                disabled={isMobileOrTablet}
                onClick={() => {
                  if (isMobileOrTablet) {
                    notifyMobileLocalBlocked();
                    return;
                  }
                  setDraft((prev) => ({ ...prev, media_source: 'local' }));
                }}
                className={`flex items-start gap-2.5 rounded-xl border p-2.5 text-left transition ${
                  isMobileOrTablet
                    ? 'cursor-not-allowed border-[#dadde1] bg-[#f0f2f5]/80 opacity-65'
                    : mediaSource === 'local'
                      ? 'border-[#31a24c] bg-[#31a24c]/10 ring-1 ring-[#31a24c]/30'
                      : 'border-[#dadde1] bg-white hover:border-[#31a24c]/50'
                }`}
              >
                <div
                  className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                    isMobileOrTablet
                      ? 'bg-[#e4e6eb] text-[#65676b]'
                      : mediaSource === 'local'
                        ? 'bg-[#31a24c] text-white'
                        : 'bg-[#f0f2f5] text-[#65676b]'
                  }`}
                >
                  {isMobileOrTablet ? <Lock className="h-4 w-4" /> : <HardDrive className="h-4 w-4" />}
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-bold text-[#050505]">
                      {t('mediaSource.localTitle')}
                    </span>
                    <span className="rounded-full bg-[#31a24c]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#1b6e2d]">
                      {t('mediaSource.localBadge')}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-[#65676b]">
                    {t('mediaSource.localShortDesc')}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setDraft((prev) => ({ ...prev, media_source: 'cloud' }))}
                className={`flex items-start gap-2.5 rounded-xl border p-2.5 text-left transition ${
                  mediaSource === 'cloud'
                    ? 'border-[#f5b914] bg-[#f5b914]/15 ring-1 ring-[#f5b914]/40'
                    : 'border-[#dadde1] bg-white hover:border-[#f5b914]/60'
                }`}
              >
                <div
                  className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                    mediaSource === 'cloud'
                      ? 'bg-[#d99b00] text-white'
                      : 'bg-[#f0f2f5] text-[#65676b]'
                  }`}
                >
                  <Cloud className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-bold text-[#050505]">
                      {t('mediaSource.cloudTitle')}
                    </span>
                    <span className="rounded-full bg-[#f5b914]/25 px-1.5 py-0.5 text-[10px] font-semibold text-[#7a5400]">
                      {t('mediaSource.cloudBadge')}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] leading-snug text-[#65676b]">
                    {t('mediaSource.cloudShortDesc')}
                  </p>
                </div>
              </button>
            </div>

            <div
              className={`rounded-xl px-3 py-2 text-[11px] leading-relaxed ${
                mediaSource === 'local'
                  ? 'bg-[#31a24c]/10 text-[#1b6e2d]'
                  : 'bg-[#f5b914]/20 text-[#7a5400]'
              }`}
            >
              {mediaSource === 'local'
                ? t('mediaSource.adviceLocal')
                : t('mediaSource.adviceCloud')}
            </div>

            {/* Persistent Storage Quota & Linked Folder Status (Local mode only) */}
            {mediaSource === 'local' && storageInfo?.supported && (
              <div className="space-y-1.5 rounded-xl border border-[#dadde1] bg-white px-3 py-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span
                    className={`inline-flex items-center gap-1.5 font-semibold ${
                      storageInfo.persisted ? 'text-[#1b6e2d]' : 'text-[#b45309]'
                    }`}
                  >
                    <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                    {storageInfo.persisted
                      ? t('mediaSource.persistentActive')
                      : t('mediaSource.persistentRequest')}
                  </span>
                  {!storageInfo.persisted && (
                    <button
                      type="button"
                      onClick={handleRequestPersist}
                      className="rounded-full bg-[#1877f2]/10 px-2.5 py-0.5 text-[10px] font-semibold text-[#1877f2] hover:bg-[#1877f2]/20"
                    >
                      {t('mediaSource.persistentBtn')}
                    </button>
                  )}
                </div>
                <div className="text-[10px] text-[#65676b]">
                  {t('mediaSource.quotaLabel', {
                    used: formatBytes(storageInfo.usageBytes),
                    quota: formatBytes(storageInfo.quotaBytes),
                    remaining: formatBytes(storageInfo.remainingBytes),
                  })}
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#e4e6eb]">
                  <div
                    className="h-full rounded-full bg-[#31a24c] transition-all"
                    style={{ width: `${Math.max(2, Math.min(100, storageInfo.usedPercent || 0))}%` }}
                  />
                </div>
                {folderStatus.hasFolder && folderStatus.permission === 'granted' && (
                  <div className="flex items-center gap-1.5 pt-0.5 text-[10px] font-medium text-[#1b6e2d]">
                    <FolderOpen className="h-3 w-3 shrink-0" />
                    <span className="truncate">
                      {t('mediaSource.folderLinkedBanner', { name: folderStatus.name })}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* 1-Click Folder Permission Restore Banner */}
            {mediaSource === 'local' &&
              ((folderStatus.hasFolder && folderStatus.permission !== 'granted') ||
                (draft.media || []).some((m) => localStatusMap[m.id] === 'permission_required')) && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#1877f2]/40 bg-[#e7f3ff] px-3 py-2.5 text-[11px] text-[#0b4ea2]">
                  <div className="flex min-w-0 items-start gap-2">
                    <FolderKey className="mt-0.5 h-4 w-4 shrink-0 text-[#1877f2]" />
                    <span>
                      {t('mediaSource.folderPermissionNeeded', {
                        name: folderStatus.name || 'Local Folder',
                      })}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={handleRegrantFolderPermission}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#1877f2] px-3 py-1.5 text-[11px] font-semibold text-white shadow-xs hover:bg-[#166fe5]"
                  >
                    <FolderKey className="h-3.5 w-3.5" />
                    {t('mediaSource.regrantFolderBtn')}
                  </button>
                </div>
              )}

            {/* Cross-Origin Non-Blocking Sync Banner + Auto-Relink CTA */}
            {mediaSource === 'local' &&
              (() => {
                const mismatched = (draft.media || []).find(
                  (m) =>
                    inferMediaSourceType(m) === 'local' &&
                    localStatusMap[m.id] === 'missing_origin_mismatch'
                );
                if (!mismatched) return null;
                return (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#1877f2]/35 bg-[#e7f3ff] px-3 py-2.5 text-[11px] leading-relaxed text-[#0b4ea2]">
                    <div className="flex min-w-0 flex-1 items-start gap-2">
                      <Globe className="mt-0.5 h-4 w-4 shrink-0 text-[#1877f2]" />
                      <span>
                        {t('mediaSource.originMismatchBanner', {
                          savedOrigin: mismatched.saved_origin || 'other origin',
                          currentOrigin:
                            typeof window !== 'undefined' ? window.location.origin : '',
                        })}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRelinkLocalFiles(null)}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#1877f2] px-3 py-1.5 text-[11px] font-semibold text-white shadow-xs hover:bg-[#166fe5]"
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      {t('mediaSource.relinkAllBtn')}
                    </button>
                  </div>
                );
              })()}
          </div>

          {/* Optional URL input (Enter adds URL to grid instead of submitting the entire Template form) */}
          <div className="flex gap-2">
            <input
              id="ap-fbd-media-url-input"
              type="text"
              inputMode="url"
              value={mediaUrlInput}
              onChange={(e) => setMediaUrlInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.stopPropagation();
                  handleAddMediaUrl();
                }
              }}
              placeholder={t('templates.mediaUrlPlaceholder')}
              className="flex-1 rounded-xl border border-[#dadde1] bg-[#f0f2f5]/60 px-3 py-1.5 text-xs outline-none focus:border-[#1877f2] focus:bg-white"
            />
            <button
              type="button"
              onClick={handleAddMediaUrl}
              className="shrink-0 whitespace-nowrap rounded-xl border border-[#dadde1] bg-white px-3 py-1.5 text-xs font-medium text-[#050505] hover:bg-[#f0f2f5]"
            >
              {t('templates.addUrlBtn')}
            </button>
          </div>

          {/* Missing-File Policy Toggle */}
          <div className="space-y-1.5 rounded-xl border border-[#dadde1] bg-[#f8fafc] p-2.5">
            <p className="text-[11px] font-bold text-[#050505]">
              {t('mediaSource.missingPolicyTitle')}
            </p>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => handleMissingPolicyChange('pause')}
                className={`rounded-xl border px-2.5 py-2 text-left transition ${
                  missingPolicy !== 'skip'
                    ? 'border-[#1877f2] bg-[#e7f3ff] ring-1 ring-[#1877f2]/30'
                    : 'border-[#dadde1] bg-white hover:border-[#1877f2]/40'
                }`}
              >
                <p className="text-[11px] font-bold text-[#050505]">
                  {t('mediaSource.missingPolicyPause')}
                </p>
                <p className="mt-0.5 text-[10px] leading-snug text-[#65676b]">
                  {t('mediaSource.missingPolicyPauseDesc')}
                </p>
              </button>
              <button
                type="button"
                onClick={() => handleMissingPolicyChange('skip')}
                className={`rounded-xl border px-2.5 py-2 text-left transition ${
                  missingPolicy === 'skip'
                    ? 'border-[#31a24c] bg-[#31a24c]/12 ring-1 ring-[#31a24c]/30'
                    : 'border-[#dadde1] bg-white hover:border-[#31a24c]/40'
                }`}
              >
                <p className="text-[11px] font-bold text-[#050505]">
                  {t('mediaSource.missingPolicySkip')}
                </p>
                <p className="mt-0.5 text-[10px] leading-snug text-[#65676b]">
                  {t('mediaSource.missingPolicySkipDesc')}
                </p>
              </button>
            </div>
          </div>

          {hasMixedMedia && (
            <div className="flex items-center gap-2 rounded-xl bg-[#f5b914]/15 px-3 py-2 text-xs text-[#7a5400]">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{t('templates.mixedWarning')}</span>
            </div>
          )}

          {failedMediaReport.length > 0 && (
            <div className="space-y-1.5 rounded-xl border border-[#e41e3f]/30 bg-[#e41e3f]/5 p-3 text-xs text-[#e41e3f]">
              <div className="flex items-center justify-between">
                <span className="font-bold">
                  มี {failedMediaReport.length} ไฟล์ที่อัปโหลดไม่สำเร็จ (ถูกแยกออกจากรายการหลัก):
                </span>
                <button
                  type="button"
                  onClick={() => setFailedMediaReport([])}
                  className="text-[11px] underline hover:opacity-80"
                >
                  ปิดแจ้งเตือน
                </button>
              </div>
              <ul className="space-y-1 pl-4 text-[11px]">
                {failedMediaReport.map((fm) => (
                  <li key={fm.id} className="list-disc">
                    <strong>{fm.name}</strong> ({fm.type}) — <span className="font-mono">{fm.error}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Highlighted inline tip for Local browser/device binding & Missing-File Policy */}
          <div className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-[#f59e0b]/45 bg-[#fffbeb] px-3 py-2 text-[11px] text-[#78350f]">
            <div className="flex min-w-0 flex-1 items-start gap-2">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#d97706]" />
              <div className="leading-snug">
                <span className="font-bold text-[#92400e]">
                  {language === 'th'
                    ? 'สำคัญสำหรับ Local: '
                    : language === 'lo'
                      ? 'ສຳຄັນສຳລັບ Local: '
                      : 'Local File Reminder: '}
                </span>
                {language === 'th'
                  ? 'อัปโหลดบนเบราว์เซอร์/เครื่องไหน ต้องจดจำป้ายด้านบนและยิงโพสต์จากเบราว์เซอร์/เครื่องนั้นเท่านั้น (ใช้ URL หากต้องการเปิดข้ามเครื่อง) — และเลือกปุ่ม "หยุดและแจ้งเตือน" หากไม่อยากให้โพสต์ออกไม่ครบ'
                  : language === 'lo'
                    ? 'ອັບໂຫຼດເທິງບຣາວເຊີ/ເຄື່ອງໃດ ຕ້ອງຈື່ປ້າຍດ້ານເທິງ ແລະ ຍິງໂພສຈາກບຣາວເຊີ/ເຄື່ອງນັ້ນເທົ່ານັ້ນ (ໃຊ້ URL ຖ້າຕ້ອງການເປີດຂ້າມເຄື່ອງ) — ແລະ ເລືອກປຸ່ມ "ຢຸດ ແລະ ແຈ້ງເຕືອນ" ຫາກບໍ່ຢາກໃຫ້ໂພສອອກບໍ່ຄົບ'
                    : 'Files uploaded as Local stay tied to this exact browser/device badge — post from the same browser/device (or use URL for cross-device). Pick "Pause & Notify" to avoid incomplete posts.'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMediaGuideOpen(true)}
              className="shrink-0 whitespace-nowrap rounded-full bg-white px-2.5 py-1 text-[10px] font-bold text-[#b45309] ring-1 ring-[#f59e0b]/45 hover:bg-[#fef3c7]"
            >
              {language === 'th'
                ? 'ดูรายละเอียด'
                : language === 'lo'
                  ? 'ເບິ່ງລາຍລະອຽດ'
                  : 'View Guide'}
            </button>
          </div>

          {/* Scoped Drag-and-Drop Media Grid Area */}
          <div
            onDragEnter={handleMediaDragEnter}
            onDragOver={handleMediaDragOver}
            onDragLeave={handleMediaDragLeave}
            onDrop={handleMediaDrop}
            className={`relative rounded-2xl transition ${
              isDraggingFiles
                ? 'p-2 ring-2 ring-dashed ring-[#1877f2] bg-[#e7f3ff]/45'
                : ''
            }`}
          >
            {isDraggingFiles && (
              <div className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#1877f2] bg-[#e7f3ff]/90 p-3 text-center backdrop-blur-[2px]">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1877f2] text-white shadow-sm">
                  <Upload className="h-5 w-5 animate-bounce" />
                </div>
                <p className="mt-2 text-xs font-bold text-[#0b4ea2]">
                  {t('templates.dropOverlayTitle')}
                </p>
                <p className="mt-0.5 text-[11px] text-[#1877f2]">
                  {t('templates.dropOverlaySub')}
                </p>
              </div>
            )}

            <MediaSortableGrid
              leadingSlot={
                isMobileOrTablet ? (
                  <button
                    type="button"
                    onClick={handleMobilePasteUrlClick}
                    className="group flex aspect-square cursor-pointer touch-manipulation flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-[#1877f2]/60 bg-[#e7f3ff]/60 p-2.5 text-center transition hover:border-[#1877f2] hover:bg-[#e7f3ff] active:scale-[0.98]"
                  >
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1877f2] text-white shadow-xs transition group-hover:scale-105">
                      <ClipboardPaste className="h-5 w-5" />
                    </span>
                    <span className="text-[11px] font-bold leading-snug text-[#0b4ea2]">
                      {language === 'th'
                        ? 'วางลิงก์ URL'
                        : language === 'lo'
                          ? 'ວາງລິ້ງ URL'
                          : 'Paste URL'}
                    </span>
                    <span className="text-[9.5px] leading-tight text-[#1877f2]">
                      {language === 'th'
                        ? 'แตะเพื่อวางจากคลิปบอร์ด'
                        : language === 'lo'
                          ? 'ແຕະເພື່ອວາງຈາກຄລິບບອດ'
                          : 'Tap to paste link'}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleSmartUploadClick}
                    className="group flex aspect-square cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-[#1877f2]/50 bg-[#e7f3ff]/45 p-3 text-center transition hover:border-[#1877f2] hover:bg-[#e7f3ff] active:scale-[0.98]"
                  >
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1877f2] text-white shadow-xs transition group-hover:scale-105">
                      <Upload className="h-5 w-5" />
                    </span>
                    <span className="text-[11px] font-bold leading-snug text-[#0b4ea2]">
                      {t('templates.uploadBtn')}
                    </span>
                  </button>
                )
              }
              media={(draft.media || []).map((m) => {
                const srcType = inferMediaSourceType(m);
                return {
                  ...m,
                  url: srcType === 'local' ? localPreviewUrls[m.id] || m.url : m.url,
                  source_type: srcType,
                  source: srcType === 'mega' ? 'cloud' : srcType,
                  local_status: srcType === 'local' ? localStatusMap[m.id] || null : null,
                };
              })}
              onChange={(nextMedia) => setDraft({ ...draft, media: nextMedia })}
              onRetryLocal={() => hydrateLocalPreviews(draft, true)}
              onRegrantPermission={(item) => handleRegrantFolderPermission(item)}
              onRelinkItem={(item) => handleRelinkLocalFiles(item)}
            />
          </div>
        </div>
        </div>
      </form>

      {mobileEditorOpen && (
        <div
          onClick={() => setMobileEditorOpen(false)}
          className="animate-backdrop-fade fixed inset-0 z-[60] bg-black/45 backdrop-blur-[2px] lg:hidden"
        />
      )}

      <TemplateMediaGuideModal
        isOpen={mediaGuideOpen}
        onClose={() => setMediaGuideOpen(false)}
      />

      {/* Duplicate Confirmation Modal (Desktop & Mobile) */}
      {confirmDuplicateOpen && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setConfirmDuplicateOpen(false);
          }}
          className="animate-backdrop-fade fixed inset-0 z-[95] flex items-center justify-center bg-[#1c1e21]/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm space-y-4 rounded-[24px] border border-[#dadde1] bg-white p-5 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#e7f3ff] text-[#1877f2]">
                <Copy className="h-5 w-5" />
              </div>
              <div className="min-w-0 space-y-1">
                <h3 className="text-sm font-bold text-[#050505]">
                  {t('templates.confirmDupTitle')}
                </h3>
                <p className="text-xs leading-relaxed text-[#65676b]">
                  {t('templates.confirmDupDesc', { name: draft.title || 'Template' })}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmDuplicateOpen(false)}
                className="rounded-full border border-[#dadde1] px-4 py-2 text-xs font-semibold text-[#65676b] hover:bg-[#f0f2f5]"
              >
                {t('templates.confirmDupCancel')}
              </button>
              <button
                type="button"
                onClick={confirmDuplicate}
                className="rounded-full bg-[#1877f2] px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#166fe5]"
              >
                {t('templates.confirmDupOk')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
