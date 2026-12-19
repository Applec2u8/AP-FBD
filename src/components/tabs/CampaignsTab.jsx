import React, { useMemo, useState } from 'react';
import {
  Rocket,
  Eye,
  Play,
  Pause,
  OctagonX,
  CheckCircle2,
  XCircle,
  Clock,
  SkipForward,
  Loader2,
  AlertTriangle,
  RotateCcw,
  History,
} from 'lucide-react';
import AntiSpamGuard from '../AntiSpamGuard';
import ActionButton from '../ActionButton';
import { DEFAULT_ANTI_SPAM } from '../../data/mockData';
import { evaluateAntiSpamRisk, resolveTemplateText } from '../../utils/templateEngine';
import { useLocalDraft } from '../../hooks/useLocalDraft';

const STATUS_BADGE = {
  pending: { label: 'รอคิว', cls: 'bg-[#f0f2f5] text-[#65676b]', icon: Clock },
  running: { label: 'กำลังโพสต์', cls: 'bg-[#e7f3ff] text-[#1877f2]', icon: Loader2 },
  paused: { label: 'พักชั่วคราว', cls: 'bg-[#f5b914]/15 text-[#9a6b00]', icon: Pause },
  success: { label: 'สำเร็จ', cls: 'bg-[#31a24c]/15 text-[#31a24c]', icon: CheckCircle2 },
  completed: { label: 'เสร็จสิ้น', cls: 'bg-[#31a24c]/15 text-[#31a24c]', icon: CheckCircle2 },
  failed: { label: 'ล้มเหลว', cls: 'bg-[#e41e3f]/10 text-[#e41e3f]', icon: XCircle },
  stopped: { label: 'หยุดฉุกเฉิน', cls: 'bg-[#e41e3f]/10 text-[#e41e3f]', icon: OctagonX },
  skipped: { label: 'ข้าม', cls: 'bg-[#f0f2f5] text-[#65676b]', icon: SkipForward },
};

export default function CampaignsTab({
  templates,
  categories,
  groups,
  jobRuns,
  retryLogs = [],
  extensionConnected,
  onOpenPreview,
  onStartCampaign,
  onRetryItem,
  onPauseRun,
  onResumeRun,
  onStopRun,
}) {
  const [dispatching, setDispatching] = useState(false);
  const [retryingItemId, setRetryingItemId] = useState(null);
  const [controlBusyId, setControlBusyId] = useState(null);

  const [draft, setDraft] = useLocalDraft('ap_fbo_campaign_draft', {
    mode: 'template',
    selectedTemplateId: templates[0]?.id || '',
    oneOff: {
      title: 'โพสต์ด่วนเฉพาะกิจ',
      opening_text: '🔥 {random:โปรพิเศษวันนี้|หลุดจองราคาดี}',
      description: 'สวัสดีสมาชิก {group_name}\n\nสนใจทักแชทสอบถามได้เลยครับ อัปเดต {date}',
      hashtags: ['#สินค้าดีบอกต่อ'],
      media: [],
    },
    selectedCategoryId: categories[0]?.id || '',
    antiSpam: { ...DEFAULT_ANTI_SPAM },
  });

  const { mode, selectedTemplateId, oneOff, selectedCategoryId, antiSpam } = draft;
  const setField = (key, val) => setDraft((prev) => ({ ...prev, [key]: val }));

  const effectiveTemplateId = selectedTemplateId || templates[0]?.id || '';
  const effectiveCategoryId = selectedCategoryId || categories[0]?.id || '';

  const activeTemplate =
    mode === 'template'
      ? templates.find((t) => t.id === effectiveTemplateId) || templates[0]
      : oneOff;

  const targetGroups = useMemo(
    () => groups.filter((g) => g.category_id === effectiveCategoryId && g.enabled),
    [groups, effectiveCategoryId]
  );

  const approvalCount = targetGroups.filter((g) => g.requires_approval).length;

  const { level } = evaluateAntiSpamRisk(antiSpam, activeTemplate || {});
  const isBlockedByRed = level === 'red' && !antiSpam.acknowledgeHighRisk;

  const handleDispatch = async () => {
    if (!activeTemplate || targetGroups.length === 0 || isBlockedByRed || dispatching) return;
    setDispatching(true);
    try {
      const categoryName =
        categories.find((c) => c.id === effectiveCategoryId)?.name || 'หมวดหมู่';

      const items = targetGroups.map((grp) => ({
        group_url: grp.url,
        group_label: grp.label || grp.url,
        rendered_text: resolveTemplateText(activeTemplate, grp.label || 'กลุ่มเป้าหมาย'),
        media: activeTemplate.media || [],
      }));

      await onStartCampaign({
        campaignTitle: `${activeTemplate.title || 'One-Off Post'} → ${categoryName}`,
        items,
        antiSpam,
      });
    } finally {
      setDispatching(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Composer + Anti-Spam Gate */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Post & Target Selection */}
        <div className="space-y-4 rounded-[24px] border border-[#dadde1] bg-[#f0f2f5]/45 p-5 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-[#050505]">
                สร้างโพสต์ &amp; เริ่มงาน (Campaign Runner)
              </h2>
              <p className="text-xs text-[#65676b]">
                เลือกเทมเพลตหรือพิมพ์โพสต์ด่วน ผูกกับหมวดหมู่กลุ่ม แล้วส่งคิวเข้า Extension
              </p>
            </div>
            <div className="flex rounded-full border border-[#dadde1] bg-white p-0.5">
              <button
                type="button"
                onClick={() => setField('mode', 'template')}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  mode === 'template' ? 'bg-[#1877f2] text-white' : 'text-[#65676b]'
                }`}
              >
                ใช้เทมเพลต
              </button>
              <button
                type="button"
                onClick={() => setField('mode', 'oneoff')}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  mode === 'oneoff' ? 'bg-[#1877f2] text-white' : 'text-[#65676b]'
                }`}
              >
                โพสต์ด่วน (One-off)
              </button>
            </div>
          </div>

          {mode === 'template' ? (
            <div>
              <label className="text-xs font-semibold text-[#050505]">เลือกเทมเพลต</label>
              <select
                value={effectiveTemplateId}
                onChange={(e) => setField('selectedTemplateId', e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#dadde1] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#1877f2]"
              >
                {templates.length === 0 && <option value="">-- ยังไม่มีเทมเพลต --</option>}
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    [{t.category}] {t.title} (สื่อ {t.media?.length || 0} ไฟล์)
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="space-y-2.5">
              <input
                type="text"
                value={oneOff.opening_text}
                onChange={(e) =>
                  setField('oneOff', { ...oneOff, opening_text: e.target.value })
                }
                placeholder="ประโยคเปิด (รองรับ {random:a|b})"
                className="w-full rounded-xl border border-[#dadde1] bg-white px-3.5 py-2 text-sm outline-none focus:border-[#1877f2]"
              />
              <textarea
                rows={4}
                value={oneOff.description}
                onChange={(e) =>
                  setField('oneOff', { ...oneOff, description: e.target.value })
                }
                placeholder="เนื้อหาโพสต์..."
                className="w-full rounded-xl border border-[#dadde1] bg-white p-3 text-sm outline-none focus:border-[#1877f2]"
              />
            </div>
          )}

          {/* Target Group Category */}
          <div>
            <label className="text-xs font-semibold text-[#050505]">
              หมวดหมู่กลุ่มเป้าหมาย
            </label>
            <select
              value={effectiveCategoryId}
              onChange={(e) => setField('selectedCategoryId', e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[#dadde1] bg-white px-3.5 py-2.5 text-sm outline-none focus:border-[#1877f2]"
            >
              {categories.length === 0 && <option value="">-- ยังไม่มีหมวดหมู่กลุ่ม --</option>}
              {categories.map((c) => {
                const cnt = groups.filter((g) => g.category_id === c.id && g.enabled).length;
                return (
                  <option key={c.id} value={c.id}>
                    {c.name} ({cnt} กลุ่มที่เปิดใช้)
                  </option>
                );
              })}
            </select>
            <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-[#65676b]">
              <span>
                เป้าหมาย: <strong className="text-[#050505]">{targetGroups.length}</strong> กลุ่ม
              </span>
              {approvalCount > 0 && (
                <span className="inline-flex items-center gap-1 text-[#9a6b00]">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  มี {approvalCount} กลุ่มที่แอดมินต้องอนุมัติ
                </span>
              )}
              {!extensionConnected && (
                <span className="inline-flex items-center gap-1 font-medium text-[#e41e3f]">
                  <XCircle className="h-3.5 w-3.5" />
                  ไม่พบ Extension — หากกดส่งจะบันทึกสถานะ failed (extension_not_connected)
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={() =>
                activeTemplate &&
                onOpenPreview(activeTemplate, targetGroups[0]?.label || 'กลุ่มตัวอย่าง')
              }
              className="inline-flex items-center gap-1.5 rounded-full border border-[#1877f2] bg-white px-4 py-2 text-xs font-semibold text-[#1877f2] hover:bg-[#e7f3ff]"
            >
              <Eye className="h-4 w-4" />
              ดูตัวอย่างผลลัพธ์
            </button>

            <ActionButton
              type="button"
              loading={dispatching}
              progressText="กำลังส่งคิว..."
              disabled={targetGroups.length === 0 || isBlockedByRed}
              onClick={handleDispatch}
              className="rounded-full bg-[#1877f2] px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#166fe5]"
            >
              <Rocket className="mr-1 inline h-4 w-4" />
              Post Now
            </ActionButton>
          </div>
        </div>

        {/* Right: Anti-Spam Guard */}
        <div className="lg:col-span-6">
          <AntiSpamGuard
            config={antiSpam}
            onChange={(next) => setField('antiSpam', next)}
            contentForCheck={activeTemplate || {}}
          />
        </div>
      </div>

      {/* Live Queue Monitor */}
      <div className="space-y-4 rounded-[24px] border border-[#dadde1] bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[#050505]">
              Live Queue Monitor (สถานะคิวและผลลัพธ์รายกลุ่ม)
            </h3>
            <p className="text-xs text-[#65676b]">
              ดึงข้อมูลจริงจาก Supabase (job_runs &amp; job_items) พร้อมปุ่ม Retry รายกลุ่ม
            </p>
          </div>
        </div>

        {jobRuns.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#dadde1] py-10 text-center text-xs text-[#65676b]">
            ยังไม่มีประวัติการรันคิวในฐานข้อมูล
          </div>
        ) : (
          <div className="space-y-4">
            {jobRuns.map((run) => {
              const badge = STATUS_BADGE[run.status] || STATUS_BADGE.pending;
              const BadgeIcon = badge.icon;
              const successCount = run.items.filter((i) => i.status === 'success').length;

              return (
                <div
                  key={run.id}
                  className="overflow-hidden rounded-2xl border border-[#dadde1] bg-[#f0f2f5]/40"
                >
                  {/* Run Header */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#dadde1] bg-white px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${badge.cls}`}
                      >
                        <BadgeIcon
                          className={`h-3.5 w-3.5 ${
                            run.status === 'running' ? 'animate-spin' : ''
                          }`}
                        />
                        {badge.label}
                      </span>
                      <span className="text-sm font-semibold text-[#050505]">
                        {run.campaign_title}
                      </span>
                      <span className="text-xs text-[#65676b]">
                        ({successCount}/{run.items.length} สำเร็จ)
                      </span>
                    </div>

                    {/* Manual Controls */}
                    <div className="flex items-center gap-2">
                      {run.status === 'running' && (
                        <ActionButton
                          type="button"
                          loading={controlBusyId === `pause-${run.id}`}
                          onClick={async () => {
                            setControlBusyId(`pause-${run.id}`);
                            try {
                              await onPauseRun(run.id);
                            } finally {
                              setControlBusyId(null);
                            }
                          }}
                          className="rounded-full border border-[#f5b914] bg-[#f5b914]/15 px-3 py-1 text-xs font-semibold text-[#9a6b00] hover:bg-[#f5b914]/25"
                        >
                          <Pause className="mr-1 inline h-3.5 w-3.5" />
                          Pause
                        </ActionButton>
                      )}
                      {run.status === 'paused' && (
                        <ActionButton
                          type="button"
                          loading={controlBusyId === `resume-${run.id}`}
                          onClick={async () => {
                            setControlBusyId(`resume-${run.id}`);
                            try {
                              await onResumeRun(run.id);
                            } finally {
                              setControlBusyId(null);
                            }
                          }}
                          className="rounded-full border border-[#31a24c] bg-[#31a24c]/15 px-3 py-1 text-xs font-semibold text-[#31a24c] hover:bg-[#31a24c]/25"
                        >
                          <Play className="mr-1 inline h-3.5 w-3.5" />
                          Resume
                        </ActionButton>
                      )}
                      {(run.status === 'running' || run.status === 'paused') && (
                        <ActionButton
                          type="button"
                          loading={controlBusyId === `stop-${run.id}`}
                          onClick={async () => {
                            setControlBusyId(`stop-${run.id}`);
                            try {
                              await onStopRun(run.id);
                            } finally {
                              setControlBusyId(null);
                            }
                          }}
                          className="rounded-full bg-[#e41e3f] px-3 py-1 text-xs font-semibold text-white hover:bg-[#c81835]"
                        >
                          <OctagonX className="mr-1 inline h-3.5 w-3.5" />
                          Kill-Switch หยุดทันที
                        </ActionButton>
                      )}
                    </div>
                  </div>

                  {/* Per-group job_items */}
                  <div className="divide-y divide-[#dadde1]">
                    {run.items.map((item) => {
                      const itemBadge = STATUS_BADGE[item.status] || STATUS_BADGE.pending;
                      const ItemIcon = itemBadge.icon;
                      return (
                        <div
                          key={item.id}
                          className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold text-[#050505] truncate">
                              {item.group_label || item.group_url}
                            </p>
                            <p className="truncate text-[11px] text-[#65676b]">
                              {item.rendered_text}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            {item.error_note && (
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[11px] ${
                                  item.status === 'failed'
                                    ? 'bg-[#e41e3f]/10 font-mono text-[#e41e3f]'
                                    : 'bg-[#f5b914]/15 text-[#9a6b00]'
                                }`}
                              >
                                {item.error_note}
                              </span>
                            )}
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold ${itemBadge.cls}`}
                            >
                              <ItemIcon
                                className={`h-3 w-3 ${
                                  item.status === 'running' ? 'animate-spin' : ''
                                }`}
                              />
                              {itemBadge.label}
                            </span>

                            {(item.status === 'failed' || item.status === 'skipped') && (
                              <ActionButton
                                type="button"
                                loading={retryingItemId === item.id}
                                progressText="กำลัง Retry..."
                                onClick={async () => {
                                  setRetryingItemId(item.id);
                                  try {
                                    await onRetryItem(run, item, antiSpam);
                                  } finally {
                                    setRetryingItemId(null);
                                  }
                                }}
                                className="rounded-full border border-[#1877f2] bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#1877f2] hover:bg-[#e7f3ff]"
                              >
                                <RotateCcw className="mr-1 inline h-3 w-3" />
                                Retry
                              </ActionButton>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Request / Retry Log (job_item_retries) */}
      <div className="space-y-3 rounded-[24px] border border-[#dadde1] bg-white p-5">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-[#1877f2]" />
          <h3 className="text-base font-bold text-[#050505]">
            Request / Retry Log (job_item_retries)
          </h3>
          <span className="rounded-full bg-[#f0f2f5] px-2.5 py-0.5 text-xs font-medium text-[#65676b]">
            {retryLogs.length} รายการ
          </span>
        </div>

        {retryLogs.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#dadde1] py-8 text-center text-xs text-[#65676b]">
            ยังไม่มีประวัติการส่ง Request / Retry
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-[#dadde1]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#f0f2f5] text-[#65676b]">
                <tr>
                  <th className="px-3.5 py-2.5 font-semibold">Request ID</th>
                  <th className="px-3.5 py-2.5 font-semibold">เวลา</th>
                  <th className="px-3.5 py-2.5 font-semibold">รอบที่</th>
                  <th className="px-3.5 py-2.5 font-semibold">กลุ่มเป้าหมาย</th>
                  <th className="px-3.5 py-2.5 font-semibold">สถานะ Bridge</th>
                  <th className="px-3.5 py-2.5 font-semibold">ผลตอบกลับ (Response Note)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#dadde1]">
                {retryLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-[#f0f2f5]/40">
                    <td className="px-3.5 py-2.5 font-mono text-[11px] text-[#050505]">
                      {log.request_id}
                    </td>
                    <td className="whitespace-nowrap px-3.5 py-2.5 text-[#65676b]">
                      {new Date(log.created_at).toLocaleString('th-TH')}
                    </td>
                    <td className="px-3.5 py-2.5 font-semibold text-[#050505]">
                      #{log.attempt_no}
                    </td>
                    <td className="max-w-[200px] truncate px-3.5 py-2.5 text-[#050505]">
                      {log.payload?.group_label || log.payload?.group_url || log.job_item_id}
                    </td>
                    <td className="px-3.5 py-2.5">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          log.status === 'success'
                            ? 'bg-[#31a24c]/15 text-[#31a24c]'
                            : log.status === 'failed'
                              ? 'bg-[#e41e3f]/10 text-[#e41e3f]'
                              : 'bg-[#e7f3ff] text-[#1877f2]'
                        }`}
                      >
                        {log.status}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-[11px] text-[#65676b]">
                      {log.response_note || '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
