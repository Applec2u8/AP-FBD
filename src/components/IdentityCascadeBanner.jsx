import React, { useEffect, useState } from 'react';
import {
  Loader2,
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
  RotateCcw,
  Play,
  X,
} from 'lucide-react';
import {
  subscribeCascadeJobs,
  resumeCascadeJob,
  rollbackCascadeJob,
  dismissCascadeJob,
} from '../utils/identityCascadeQueue';
import { useI18n } from '../contexts/I18nContext';

/**
 * Side-docked Progress List Panel showing live DB cascade status, per-template progress,
 * Edge Function vs Fallback badge, guardrails, and Resume / Rollback controls.
 */
export default function IdentityCascadeBanner() {
  const { language } = useI18n();
  const [jobs, setJobs] = useState([]);

  useEffect(() => {
    return subscribeCascadeJobs(setJobs);
  }, []);

  if (jobs.length === 0) return null;

  const hasActive = jobs.some((j) => j.status === 'queued' || j.status === 'running');
  const hasProblem = jobs.some((j) => j.status === 'error' || j.status === 'partial');
  const hasFallback = jobs.some((j) => j.executionMode === 'fallback');

  const copy =
    language === 'th'
      ? {
          title: 'คิวซิงก์ชื่อเครื่อง / License',
          warning:
            'ย้ายหน้า/สลับแท็บในเว็บได้ แต่ห้ามรีเฟรช (F5) และห้ามบันทึกซ้ำรายการที่กำลังรัน',
          done: 'บันทึกใน DB แล้ว',
          rolledBack: 'ย้อนกลับค่าเดิมแล้ว',
          partial: 'สำเร็จบางส่วน',
          error: 'ไม่สำเร็จ',
          queued: 'รอคิว',
          items: 'รายการ',
          updated: 'อัปเดต',
          resume: 'ทำต่อส่วนที่ค้าง',
          rollback: 'ย้อนกลับค่าเดิม',
        }
      : language === 'lo'
        ? {
            title: 'ຄິວຊິງຄ໌ຊື່ເຄື່ອງ / License',
            warning:
              'ຍ້າຍໜ້າ/ສະຫຼັບແທັບໄດ້ ແຕ່ຫ້າມຣີເຟຣຊ (F5) ແລະ ຫ້າມບັນທຶກຊ້ຳລາຍການທີ່ກຳລັງເຮັດວຽກ',
            done: 'ບັນທຶກໃນ DB ແລ້ວ',
            rolledBack: 'ຍ້ອນກັບຄ່າເດີມແລ້ວ',
            partial: 'ສຳເລັດບາງສ່ວນ',
            error: 'ບໍ່ສຳເລັດ',
            queued: 'ລໍຄິວ',
            items: 'ລາຍການ',
            updated: 'ອັບເດດ',
            resume: 'ເຮັດຕໍ່ສ່ວນທີ່ຄ້າງ',
            rollback: 'ຍ້ອນກັບຄ່າເດີມ',
          }
        : {
            title: 'Device / License Sync Queue',
            warning:
              'You can switch pages inside the app, but do not refresh (F5) or re-save running items.',
            done: 'Saved in DB',
            rolledBack: 'Rolled back',
            partial: 'Partial sync',
            error: 'Failed',
            queued: 'Queued',
            items: 'items',
            updated: 'updated',
            resume: 'Resume remaining',
            rollback: 'Rollback',
          };

  return (
    <aside
      aria-label={copy.title}
      className="fixed inset-x-2 bottom-20 z-[72] flex max-h-[55vh] flex-col overflow-hidden rounded-2xl border border-[#1877f2]/35 bg-white/95 shadow-2xl backdrop-blur-md lg:inset-x-auto lg:right-4 lg:bottom-4 lg:w-[340px]"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[#dadde1] bg-[#f8fafc] px-3 py-2">
        <div className="flex min-w-0 items-center gap-1.5 text-xs font-bold text-[#050505]">
          {hasActive ? (
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[#1877f2]" />
          ) : hasProblem ? (
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#d97706]" />
          ) : (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#31a24c]" />
          )}
          <span className="truncate">{copy.title}</span>
          <span className="rounded-full bg-[#e4e6eb] px-1.5 py-0.5 text-[9.5px] font-semibold text-[#4b5563]">
            {jobs.length}
          </span>
        </div>
      </div>

      {(hasActive || hasFallback) && (
        <div className="flex items-start gap-1.5 border-b border-[#f59e0b]/30 bg-[#fffbeb] px-3 py-1.5 text-[10px] font-semibold leading-snug text-[#b45309]">
          <ShieldAlert className="mt-0.5 h-3 w-3 shrink-0" />
          <span>{copy.warning}</span>
        </div>
      )}

      <div className="flex-1 space-y-2 overflow-y-auto p-2.5">
        {jobs.map((job) => {
          const pct =
            job.total > 0 ? Math.min(100, Math.round((job.completed / job.total) * 100)) : 10;
          const isFailedOrPartial = job.status === 'error' || job.status === 'partial';
          return (
            <div
              key={job.id}
              className="rounded-xl border border-[#e4e6eb] bg-[#f8fafc] p-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1 text-[11px] font-semibold text-[#050505]">
                    <span className="truncate">
                      [{job.scope}] {job.label}
                    </span>
                    <span className="rounded bg-[#e4e6eb] px-1 py-0.5 font-mono text-[8.5px] font-normal text-[#4b5563]">
                      {job.id.slice(-8)}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1">
                    {job.executionMode === 'fallback' && (
                      <span
                        title={job.fallbackReason || 'Edge Function not deployed'}
                        className="rounded-full bg-[#fffbeb] px-1.5 py-0.5 text-[8.5px] font-bold text-[#b45309] ring-1 ring-[#f59e0b]/40"
                      >
                        Fallback
                      </span>
                    )}
                    {job.executionMode === 'edge_function' && (
                      <span className="rounded-full bg-[#31a24c]/15 px-1.5 py-0.5 text-[8.5px] font-bold text-[#1b7a34]">
                        Edge Fn
                      </span>
                    )}
                    <span
                      className={`font-mono text-[9.5px] font-semibold ${
                        job.status === 'error'
                          ? 'text-[#e41e3f]'
                          : job.status === 'partial'
                            ? 'text-[#b45309]'
                            : job.status === 'done' || job.status === 'rolled_back'
                              ? 'text-[#1b7a34]'
                              : 'text-[#1877f2]'
                      }`}
                    >
                      {job.status === 'queued'
                        ? copy.queued
                        : job.status === 'done'
                          ? `${copy.done} (${copy.updated} ${job.updatedMediaItems})`
                          : job.status === 'rolled_back'
                            ? copy.rolledBack
                            : job.status === 'partial'
                              ? `${copy.partial} (${job.affectedIds?.length || 0}/${job.total})`
                              : job.status === 'error'
                                ? `${copy.error}: ${job.error}`
                                : `${job.completed}/${job.total} ${copy.items} (${pct}%)`}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => dismissCascadeJob(job.id)}
                  className="shrink-0 rounded-full p-0.5 text-[#65676b] hover:bg-[#e4e6eb] hover:text-[#050505]"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>

              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#e4e6eb]">
                <div
                  className={`h-full rounded-full transition-[width] duration-300 ${
                    job.status === 'error'
                      ? 'bg-[#e41e3f]'
                      : job.status === 'partial'
                        ? 'bg-[#d97706]'
                        : job.status === 'done' || job.status === 'rolled_back'
                          ? 'bg-[#31a24c]'
                          : 'bg-[#1877f2]'
                  }`}
                  style={{
                    width: `${job.status === 'done' || job.status === 'rolled_back' ? 100 : pct}%`,
                  }}
                />
              </div>

              {job.skippedReasons && (
                <div className="mt-1.5 flex flex-wrap gap-1 font-mono text-[8.5px] text-[#65676b]">
                  {job.matchedMediaCount !== null && (
                    <span className="rounded bg-white px-1 py-0.5 ring-1 ring-[#e4e6eb]">
                      match:{job.matchedMediaCount}
                    </span>
                  )}
                  {job.skippedReasons.other_browser > 0 && (
                    <span className="rounded bg-white px-1 py-0.5 ring-1 ring-[#e4e6eb]">
                      other_browser:{job.skippedReasons.other_browser}
                    </span>
                  )}
                  {job.skippedReasons.other_device > 0 && (
                    <span className="rounded bg-white px-1 py-0.5 ring-1 ring-[#e4e6eb]">
                      other_device:{job.skippedReasons.other_device}
                    </span>
                  )}
                  {job.skippedReasons.missing_key > 0 && (
                    <span className="rounded bg-white px-1 py-0.5 ring-1 ring-[#e4e6eb]">
                      missing_key:{job.skippedReasons.missing_key}
                    </span>
                  )}
                </div>
              )}

              {isFailedOrPartial && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => resumeCascadeJob(job.id)}
                    className="inline-flex items-center gap-1 rounded-full bg-[#1877f2] px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-[#166fe5]"
                  >
                    <Play className="h-2.5 w-2.5" />
                    {copy.resume}
                    {job.failedIds?.length > 0 ? ` (${job.failedIds.length})` : ''}
                  </button>
                  {job.snapshots?.length > 0 && (
                    <button
                      type="button"
                      onClick={() => rollbackCascadeJob(job.id)}
                      className="inline-flex items-center gap-1 rounded-full border border-[#e41e3f]/40 bg-white px-2.5 py-1 text-[10px] font-semibold text-[#e41e3f] hover:bg-[#e41e3f]/10"
                    >
                      <RotateCcw className="h-2.5 w-2.5" />
                      {copy.rollback} ({job.snapshots.length})
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </aside>
  );
}
