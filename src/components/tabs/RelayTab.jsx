import React, { useState } from 'react';
import {
  Repeat,
  CalendarClock,
  Save,
  Trash2,
  Play,
  AlertCircle,
  Power,
} from 'lucide-react';
import AntiSpamGuard from '../AntiSpamGuard';
import ActionButton from '../ActionButton';
import { DEFAULT_ANTI_SPAM } from '../../data/mockData';
import { evaluateAntiSpamRisk } from '../../utils/templateEngine';
import { useLocalDraft } from '../../hooks/useLocalDraft';

export default function RelayTab({
  templates,
  categories,
  relayRules,
  onSaveRelayRule,
  onDeleteRelayRule,
  onRunRuleNow,
  onNotify,
}) {
  const [savingRule, setSavingRule] = useState(false);
  const [busyRuleId, setBusyRuleId] = useState(null);
  const [draft, setDraft] = useLocalDraft('ap_fbo_relay_draft', {
    name: 'Relay Rule ใหม่',
    templateId: templates[0]?.id || '',
    categoryId: categories[0]?.id || '',
    scheduleType: 'daily',
    runAt: '09:30',
    repeatCount: 1,
    antiSpam: { ...DEFAULT_ANTI_SPAM },
  });

  const { name, templateId, categoryId, scheduleType, runAt, repeatCount, antiSpam } = draft;
  const setField = (key, val) => setDraft((prev) => ({ ...prev, [key]: val }));

  const effectiveTemplateId = templateId || templates[0]?.id || '';
  const effectiveCategoryId = categoryId || categories[0]?.id || '';
  const selectedTemplate =
    templates.find((t) => t.id === effectiveTemplateId) || templates[0];
  const { level } = evaluateAntiSpamRisk(antiSpam, selectedTemplate || {});
  const isBlockedByRed = level === 'red' && !antiSpam.acknowledgeHighRisk;

  const handleSaveRule = async (e) => {
    e.preventDefault();
    if (isBlockedByRed || savingRule) return;
    setSavingRule(true);
    try {
      await onSaveRelayRule({
        name: name.trim() || 'Relay Rule',
        template_id: effectiveTemplateId || null,
        group_category_id: effectiveCategoryId || null,
        schedule_type: scheduleType,
        run_at: runAt,
        repeat_count: Number(repeatCount),
        anti_spam: { ...antiSpam, repeatPerDay: Number(repeatCount) },
        enabled: true,
      });
      onNotify?.({
        type: 'success',
        title: 'บันทึก Relay Rule สำเร็จ',
        message: name.trim() || 'Relay Rule',
      });
    } catch (err) {
      onNotify?.({
        type: 'error',
        title: 'บันทึก Relay Rule ล้มเหลว',
        rawError: err?.message || JSON.stringify(err),
      });
    } finally {
      setSavingRule(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Reminder Banner */}
      <div className="flex items-start gap-3 rounded-2xl border border-[#1877f2]/30 bg-[#e7f3ff] p-4 text-xs text-[#050505]">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#1877f2]" />
        <div className="space-y-1">
          <p className="font-semibold text-[#1877f2]">
            ข้อควรทราบสำหรับการตั้งเวลาอัตโนมัติ (Scheduled &amp; Recurring Jobs)
          </p>
          <p className="text-[#050505]/80">
            Scheduled and recurring jobs require the computer and Chrome browser to remain open and
            logged into Facebook. (งานตั้งเวลาและงานวนซ้ำรายวันจำเป็นต้องเปิดคอมพิวเตอร์และเบราว์เซอร์ Chrome
            ที่ล็อกอิน Facebook ค้างไว้)
          </p>
        </div>
      </div>

      {/* Create Relay Rule Form */}
      <form onSubmit={handleSaveRule} className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="space-y-4 rounded-[24px] border border-[#dadde1] bg-[#f0f2f5]/45 p-5 lg:col-span-6">
          <div>
            <h2 className="text-lg font-bold text-[#050505]">
              ผูกเงื่อนไข &amp; ตารางเวลา (Relay Rules)
            </h2>
            <p className="text-xs text-[#65676b]">
              จับคู่ Template ↔ หมวดหมู่กลุ่ม และกำหนดตารางการปล่อยโพสต์
            </p>
          </div>

          <div>
            <label className="text-xs font-semibold text-[#050505]">ชื่อกฎ (Rule Name)</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setField('name', e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-[#dadde1] bg-white px-3.5 py-2 text-sm outline-none focus:border-[#1877f2]"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="text-xs font-semibold text-[#050505]">เทมเพลต (Template)</label>
              <select
                value={effectiveTemplateId}
                onChange={(e) => setField('templateId', e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#dadde1] bg-white px-3 py-2 text-sm outline-none focus:border-[#1877f2]"
              >
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold text-[#050505]">
                หมวดหมู่กลุ่ม (Group Category)
              </label>
              <select
                value={effectiveCategoryId}
                onChange={(e) => setField('categoryId', e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#dadde1] bg-white px-3 py-2 text-sm outline-none focus:border-[#1877f2]"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Schedule Options */}
          <div className="space-y-3 rounded-2xl border border-[#dadde1] bg-white p-4">
            <label className="flex items-center gap-1.5 text-xs font-semibold text-[#050505]">
              <CalendarClock className="h-4 w-4 text-[#1877f2]" />
              รูปแบบตารางเวลา (Schedule Type)
            </label>

            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'now', label: 'ทำทันที (Now)' },
                { id: 'once', label: 'ครั้งเดียว (Once)' },
                { id: 'daily', label: 'ทุกวัน (Daily)' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setField('scheduleType', opt.id)}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    scheduleType === opt.id
                      ? 'border-[#1877f2] bg-[#e7f3ff] text-[#1877f2]'
                      : 'border-[#dadde1] bg-white text-[#65676b]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {scheduleType !== 'now' && (
              <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                <div>
                  <label className="text-[11px] text-[#65676b]">
                    {scheduleType === 'once' ? 'วันและเวลาที่เริ่ม' : 'เวลาประจำวัน'}
                  </label>
                  <input
                    type={scheduleType === 'once' ? 'datetime-local' : 'time'}
                    value={runAt}
                    onChange={(e) => setField('runAt', e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#dadde1] bg-[#f0f2f5]/50 px-3 py-2 text-xs outline-none focus:border-[#1877f2] focus:bg-white"
                  />
                </div>

                {scheduleType === 'daily' && (
                  <div>
                    <label className="text-[11px] text-[#65676b]">
                      จำนวนรอบต่อวัน (Repeat Count)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={5}
                      value={repeatCount}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setDraft((prev) => ({
                          ...prev,
                          repeatCount: val,
                          antiSpam: { ...prev.antiSpam, repeatPerDay: val },
                        }));
                      }}
                      className="mt-1 w-full rounded-xl border border-[#dadde1] bg-[#f0f2f5]/50 px-3 py-2 text-xs outline-none focus:border-[#1877f2] focus:bg-white"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex justify-end">
            <ActionButton
              type="submit"
              loading={savingRule}
              progressText="กำลังบันทึก DB..."
              disabled={isBlockedByRed}
              className="rounded-full bg-[#1877f2] px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#166fe5]"
            >
              <Save className="mr-1 inline h-4 w-4" />
              บันทึก Relay Rule
            </ActionButton>
          </div>
        </div>

        <div className="lg:col-span-6">
          <AntiSpamGuard
            config={{ ...antiSpam, repeatPerDay: scheduleType === 'daily' ? repeatCount : 1 }}
            onChange={(nextAntiSpam) => setField('antiSpam', nextAntiSpam)}
            contentForCheck={selectedTemplate || {}}
          />
        </div>
      </form>

      {/* Saved Relay Rules */}
      <div className="space-y-3 rounded-[24px] border border-[#dadde1] bg-white p-5">
        <h3 className="text-base font-bold text-[#050505]">
          รายการ Relay Rules ที่บันทึกไว้ ({relayRules.length})
        </h3>

        <div className="space-y-2.5">
          {relayRules.map((rule) => {
            const tpl = templates.find((t) => t.id === rule.template_id);
            const cat = categories.find((c) => c.id === rule.group_category_id);

            return (
              <div
                key={rule.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#dadde1] bg-[#f0f2f5]/40 p-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Repeat className="h-4 w-4 text-[#1877f2]" />
                    <span className="text-sm font-semibold text-[#050505]">{rule.name}</span>
                    <span className="rounded-full bg-[#e7f3ff] px-2.5 py-0.5 text-[11px] font-semibold text-[#1877f2]">
                      {rule.schedule_type === 'daily'
                        ? `ทุกวัน ${rule.run_at} (${rule.repeat_count} รอบ)`
                        : rule.schedule_type === 'once'
                          ? `ครั้งเดียว ${rule.run_at}`
                          : 'ทำทันที'}
                    </span>
                  </div>
                  <p className="text-xs text-[#65676b]">
                    เทมเพลต: <strong>{tpl?.title || 'ไม่พบเทมเพลต'}</strong> ↔ กลุ่ม:{' '}
                    <strong>{cat?.name || 'ไม่พบหมวดหมู่'}</strong>
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <ActionButton
                    type="button"
                    loading={busyRuleId === `run-${rule.id}`}
                    progressText="กำลังส่งคิว..."
                    onClick={async () => {
                      setBusyRuleId(`run-${rule.id}`);
                      try {
                        await onRunRuleNow(rule);
                      } finally {
                        setBusyRuleId(null);
                      }
                    }}
                    className="rounded-full bg-[#1877f2] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#166fe5]"
                  >
                    <Play className="mr-1 inline h-3.5 w-3.5" />
                    รันตอนนี้
                  </ActionButton>
                  <ActionButton
                    type="button"
                    loading={busyRuleId === `toggle-${rule.id}`}
                    progressText="..."
                    onClick={async () => {
                      setBusyRuleId(`toggle-${rule.id}`);
                      try {
                        await onSaveRelayRule({ ...rule, enabled: !rule.enabled });
                      } catch (err) {
                        onNotify?.({
                          type: 'error',
                          title: 'อัปเดตสถานะล้มเหลว',
                          rawError: err?.message,
                        });
                      } finally {
                        setBusyRuleId(null);
                      }
                    }}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                      rule.enabled
                        ? 'bg-[#31a24c]/15 text-[#31a24c]'
                        : 'bg-[#f0f2f5] text-[#65676b]'
                    }`}
                  >
                    <Power className="mr-1 inline h-3.5 w-3.5" />
                    {rule.enabled ? 'เปิดใช้' : 'ปิด'}
                  </ActionButton>
                  <ActionButton
                    type="button"
                    loading={busyRuleId === `del-${rule.id}`}
                    onClick={async () => {
                      setBusyRuleId(`del-${rule.id}`);
                      try {
                        await onDeleteRelayRule(rule.id);
                      } catch (err) {
                        onNotify?.({
                          type: 'error',
                          title: 'ลบ Relay Rule ล้มเหลว',
                          rawError: err?.message,
                        });
                      } finally {
                        setBusyRuleId(null);
                      }
                    }}
                    className="rounded-full p-1.5 text-[#65676b] hover:bg-[#e41e3f]/10 hover:text-[#e41e3f]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </ActionButton>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
