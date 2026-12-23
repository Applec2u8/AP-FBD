import React, { useEffect, useState } from 'react';
import {
  UploadCloud,
  X,
  Minimize2,
  Maximize2,
  CheckCircle2,
  XCircle,
  Loader2,
  Clock,
  Ban,
  RotateCcw,
  Trash2,
  FileWarning,
  Sparkles,
} from 'lucide-react';
import { useUploadManager } from '../contexts/UploadManagerContext';
import { useI18n } from '../contexts/I18nContext';

export default function UploadDrawer() {
  const { t } = useI18n();
  const {
    jobs,
    drawerOpen,
    setDrawerOpen,
    drawerMinimized,
    setDrawerMinimized,
    hasActiveUploads,
    cancelItemUpload,
    cancelJob,
    retryItemUpload,
    clearCompletedJobs,
  } = useUploadManager();

  const [autoCloseSec, setAutoCloseSec] = useState(null);

  const hasPendingOrFailed = jobs.some((j) =>
    j.items.some(
      (i) =>
        i.status === 'uploading' ||
        i.status === 'queued' ||
        i.status === 'failed' ||
        i.status === 'interrupted'
    )
  );
  const allCompleted = jobs.length > 0 && !hasActiveUploads && !hasPendingOrFailed;

  // Start 30-second auto-dismiss countdown when all upload jobs are finished
  useEffect(() => {
    if (!allCompleted || !drawerOpen) {
      setAutoCloseSec(null);
      return;
    }

    setAutoCloseSec(30);
    const interval = setInterval(() => {
      setAutoCloseSec((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          clearInterval(interval);
          clearCompletedJobs();
          setDrawerOpen(false);
          return null;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [allCompleted, drawerOpen, clearCompletedJobs, setDrawerOpen]);

  if (jobs.length === 0) return null;

  const handleCloseClick = () => {
    if (allCompleted) {
      clearCompletedJobs();
    }
    setDrawerOpen(false);
  };

  const totalUploading = jobs.reduce(
    (sum, j) =>
      sum + j.items.filter((i) => i.status === 'uploading' || i.status === 'queued').length,
    0
  );

  // Floating pill trigger when drawer is closed
  if (!drawerOpen) {
    return (
      <button
        type="button"
        onClick={() => setDrawerOpen(true)}
        className="fixed right-3 bottom-20 z-40 inline-flex items-center gap-2 rounded-full border border-[#1877f2]/30 bg-white px-4 py-2.5 text-xs font-semibold text-[#1877f2] shadow-lg transition hover:bg-[#e7f3ff] lg:right-6 lg:bottom-20"
      >
        {hasActiveUploads ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <UploadCloud className="h-4 w-4" />
        )}
        <span>
          {t('upload.pillLabel', {
            status:
              totalUploading > 0
                ? t('upload.pillUploading', { count: totalUploading })
                : t('upload.pillJobs', { count: jobs.length }),
          })}
        </span>
      </button>
    );
  }

  return (
    <aside
      aria-label="Upload Manager Drawer"
      className={`fixed right-3 bottom-20 z-40 flex w-[calc(100vw-1.5rem)] max-w-md flex-col overflow-hidden rounded-[24px] border border-[#dadde1] bg-white shadow-2xl transition-all sm:right-6 lg:bottom-4 ${
        drawerMinimized ? 'h-14' : 'max-h-[70vh] lg:max-h-[78vh]'
      }`}
    >
      {/* Drawer Header */}
      <div className="flex items-center justify-between bg-[#1877f2] px-4 py-3 text-white">
        <div className="flex items-center gap-2">
          {hasActiveUploads ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <UploadCloud className="h-4 w-4" />
          )}
          <div>
            <p className="text-xs font-bold">
              {t('upload.headerTitle')}{' '}
              {totalUploading > 0 ? t('upload.headerUploading', { count: totalUploading }) : ''}
            </p>
            <p className="text-[10px] text-white/80">
              {allCompleted && autoCloseSec !== null
                ? t('upload.autoCloseText', { sec: autoCloseSec })
                : t('upload.bgText')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1">
          {!drawerMinimized && !hasActiveUploads && (
            <button
              type="button"
              onClick={clearCompletedJobs}
              title="ล้างประวัติที่เสร็จแล้ว"
              className="rounded-full p-1.5 text-white/80 hover:bg-white/15 hover:text-white"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setDrawerMinimized((v) => !v)}
            title={drawerMinimized ? 'ขยาย' : 'ย่อ'}
            className="rounded-full p-1.5 text-white/80 hover:bg-white/15 hover:text-white"
          >
            {drawerMinimized ? (
              <Maximize2 className="h-3.5 w-3.5" />
            ) : (
              <Minimize2 className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={handleCloseClick}
            title={allCompleted ? 'ปิดและล้างรายการที่เสร็จแล้ว' : 'ซ่อนหน้าต่าง'}
            className="rounded-full p-1.5 text-white/80 hover:bg-white/15 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Drawer Body */}
      {!drawerMinimized && (
        <div className="flex-1 space-y-3 overflow-y-auto bg-[#f0f2f5]/60 p-3.5">
          {jobs.map((job) => {
            const jobActive = job.items.some(
              (i) => i.status === 'uploading' || i.status === 'queued'
            );
            const newCount = job.items.filter((i) => i.status === 'success').length;
            const dedupCount = job.items.filter((i) => i.status === 'deduped').length;
            const replacedCount = job.items.filter((i) => i.status === 'replaced').length;
            const doneCount = newCount + dedupCount + replacedCount;

            return (
              <div
                key={job.id}
                className="overflow-hidden rounded-2xl border border-[#dadde1] bg-white"
              >
                <div className="flex items-center justify-between gap-2 border-b border-[#dadde1] px-3.5 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-bold text-[#050505]">
                      {job.templateTitle || 'เทมเพลต'}
                    </p>
                    <p className="text-[11px] text-[#65676b]">
                      {t('upload.readyCount', { done: doneCount, total: job.items.length })}
                      {' · '}ใหม่ {newCount} / ซ้ำ {dedupCount} / ทับ {replacedCount}
                    </p>
                  </div>

                  {jobActive && (
                    <button
                      type="button"
                      onClick={() => cancelJob(job.id)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#e41e3f]/10 px-2.5 py-1 text-[11px] font-semibold text-[#e41e3f] hover:bg-[#e41e3f]/20"
                    >
                      <Ban className="h-3 w-3" />
                      {t('upload.stopAll')}
                    </button>
                  )}
                </div>

                <div className="divide-y divide-[#dadde1]">
                  {job.items.map((item) => {
                    const isUploading = item.status === 'uploading';
                    const isQueued = item.status === 'queued';
                    const isSuccess = item.status === 'success';
                    const isDeduped = item.status === 'deduped';
                    const isReplaced = item.status === 'replaced';
                    const isInterrupted = item.status === 'interrupted';
                    const isFailed = item.status === 'failed' || item.status === 'cancelled';

                    return (
                      <div key={item.id} className="space-y-1.5 px-3.5 py-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            {isUploading && (
                              <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#1877f2]" />
                            )}
                            {isQueued && (
                              <Clock className="h-3.5 w-3.5 shrink-0 text-[#65676b]" />
                            )}
                            {(isSuccess || isReplaced) && (
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#31a24c]" />
                            )}
                            {isDeduped && (
                              <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#1877f2]" />
                            )}
                            {isInterrupted && (
                              <FileWarning className="h-3.5 w-3.5 shrink-0 text-[#f5b914]" />
                            )}
                            {isFailed && (
                              <XCircle className="h-3.5 w-3.5 shrink-0 text-[#e41e3f]" />
                            )}
                            <span className="truncate font-medium text-[#050505]">
                              {item.fileName}
                            </span>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            {isDeduped ? (
                              <span className="rounded-full bg-[#e7f3ff] px-2 py-0.5 text-[10px] font-semibold text-[#1877f2]">
                                {t('upload.dedupBadge')}
                              </span>
                            ) : isReplaced ? (
                              <span className="rounded-full bg-[#31a24c]/15 px-2 py-0.5 text-[10px] font-semibold text-[#1b6e2d]">
                                อัปเดตทับ (hash เปลี่ยน)
                              </span>
                            ) : (
                              <span className="text-[11px] font-semibold text-[#65676b]">
                                {isUploading
                                  ? `${item.progress || 0}%`
                                  : isQueued
                                    ? t('upload.queued')
                                    : isSuccess
                                      ? t('upload.success')
                                      : isInterrupted
                                        ? t('upload.interrupted')
                                        : item.status === 'cancelled'
                                          ? t('upload.cancelled')
                                          : t('upload.failed')}
                              </span>
                            )}

                            {(isUploading || isQueued) && (
                              <button
                                type="button"
                                onClick={() => cancelItemUpload(job.id, item.id)}
                                className="rounded-full bg-[#e41e3f]/10 px-2 py-0.5 text-[10px] font-semibold text-[#e41e3f] hover:bg-[#e41e3f]/20"
                              >
                                {t('upload.cancel')}
                              </button>
                            )}

                            {(isInterrupted || (isFailed && (item.error || '').includes('ไม่พบไฟล์ต้นฉบับ'))) && (
                              <label className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#1877f2] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#1877f2] hover:bg-[#e7f3ff]">
                                <RotateCcw className="h-2.5 w-2.5" />
                                <span>{t('upload.reselectFile')}</span>
                                <input
                                  type="file"
                                  accept="image/*,video/*"
                                  className="hidden"
                                  onChange={(e) => {
                                    const f = e.target.files?.[0];
                                    if (f) retryItemUpload(job.id, item.id, f);
                                    e.target.value = '';
                                  }}
                                />
                              </label>
                            )}

                            {isFailed && !(item.error || '').includes('ไม่พบไฟล์ต้นฉบับ') && (
                              <button
                                type="button"
                                onClick={() => retryItemUpload(job.id, item.id)}
                                className="inline-flex items-center gap-1 rounded-full border border-[#1877f2] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#1877f2] hover:bg-[#e7f3ff]"
                              >
                                <RotateCcw className="h-2.5 w-2.5" />
                                {t('upload.retry')}
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Progress bar */}
                        {isUploading && (
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#f0f2f5]">
                            <div
                              className="h-full rounded-full bg-[#1877f2] transition-all"
                              style={{ width: `${item.progress || 5}%` }}
                            />
                          </div>
                        )}

                        {item.error && (
                          <p className="text-[11px] text-[#e41e3f] break-words">
                            {item.error}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </aside>
  );
}
