import React, { useState } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  ShieldX,
  ChevronDown,
  ChevronUp,
  Info,
  AlertTriangle,
} from 'lucide-react';
import { ACCOUNT_TIER_LIMITS, evaluateAntiSpamRisk } from '../utils/templateEngine';

export default function AntiSpamGuard({
  config,
  onChange,
  contentForCheck,
}) {
  const [expanded, setExpanded] = useState(false);
  const { level, warnings } = evaluateAntiSpamRisk(config, contentForCheck);

  const badgeConfig = {
    green: {
      label: 'ปลอดภัย (Green)',
      bg: 'bg-[#31a24c]/10 border-[#31a24c]/30 text-[#31a24c]',
      dot: 'bg-[#31a24c]',
      icon: ShieldCheck,
    },
    yellow: {
      label: 'เฝ้าระวัง (Yellow)',
      bg: 'bg-[#f5b914]/15 border-[#f5b914]/40 text-[#9a6b00]',
      dot: 'bg-[#f5b914]',
      icon: ShieldAlert,
    },
    red: {
      label: 'เสี่ยงสูง (Red)',
      bg: 'bg-[#e41e3f]/10 border-[#e41e3f]/30 text-[#e41e3f]',
      dot: 'bg-[#e41e3f]',
      icon: ShieldX,
    },
  }[level];

  const BadgeIcon = badgeConfig.icon;

  const updateField = (field, value) => {
    onChange({
      ...config,
      [field]: value,
      ...(field !== 'acknowledgeHighRisk' ? { acknowledgeHighRisk: false } : {}),
    });
  };

  return (
    <div
      className={`rounded-[22px] border p-4 sm:p-5 transition-colors ${
        level === 'red'
          ? 'border-[#e41e3f]/40 bg-[#e41e3f]/[0.03]'
          : level === 'yellow'
            ? 'border-[#f5b914]/40 bg-[#f5b914]/[0.03]'
            : 'border-[#dadde1] bg-white'
      }`}
    >
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex cursor-pointer items-center gap-3">
          <input
            type="checkbox"
            checked={Boolean(config.enabled)}
            onChange={(e) => updateField('enabled', e.target.checked)}
            className="h-5 w-5 rounded border-[#dadde1] text-[#1877f2] accent-[#1877f2]"
          />
          <div>
            <span className="text-sm font-semibold text-[#050505]">
              เปิดใช้งานระบบป้องกันสแปม (Anti-Spam Guard)
            </span>
            <p className="text-xs text-[#65676b]">
              ประเมินความเสี่ยงอัตโนมัติก่อนปล่อยคิวโพสต์เข้าสู่กลุ่ม Facebook
            </p>
          </div>
        </label>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${badgeConfig.bg}`}
          >
            <span className={`h-2 w-2 rounded-full ${badgeConfig.dot}`} />
            <BadgeIcon className="h-3.5 w-3.5" />
            <span>{badgeConfig.label}</span>
          </span>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 rounded-full border border-[#dadde1] bg-[#f0f2f5] px-3 py-1 text-xs font-medium text-[#050505] transition hover:bg-[#e4e6eb]"
          >
            <span>{expanded ? 'ซ่อนตั้งค่า' : 'ปรับแต่ง Guardrails'}</span>
            {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Warnings List */}
      {warnings.length > 0 && (
        <div className="mt-3 space-y-1.5">
          {warnings.map((w, idx) => (
            <div
              key={idx}
              className={`flex items-start gap-2 rounded-xl px-3 py-2 text-xs ${
                w.severity === 'red'
                  ? 'bg-[#e41e3f]/10 font-medium text-[#e41e3f]'
                  : 'bg-[#f5b914]/15 text-[#7a5400]'
              }`}
            >
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{w.text}</span>
            </div>
          ))}
        </div>
      )}

      {/* High Risk Explicit Confirmation */}
      {level === 'red' && (
        <label className="mt-3 flex cursor-pointer items-center gap-2.5 rounded-xl border border-[#e41e3f]/40 bg-white px-3.5 py-2.5 text-xs font-semibold text-[#e41e3f]">
          <input
            type="checkbox"
            checked={Boolean(config.acknowledgeHighRisk)}
            onChange={(e) => updateField('acknowledgeHighRisk', e.target.checked)}
            className="h-4 w-4 accent-[#e41e3f]"
          />
          <span>ยืนยันยอมรับความเสี่ยง (ต้องติ๊กช่องนี้ก่อนจึงจะกดส่งคิวระดับ Red ได้)</span>
        </label>
      )}

      {/* Expandable Guardrails */}
      {expanded && (
        <div className="mt-4 grid grid-cols-1 gap-4 border-t border-[#dadde1] pt-4 md:grid-cols-2">
          {/* 1. Randomized Delay + Jitter */}
          <div className="rounded-2xl border border-[#dadde1] bg-[#f0f2f5]/50 p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#050505]">
                1. Randomized Delay + Jitter (วินาที)
              </span>
              <span className="text-[11px] text-[#31a24c]">แนะนำ 90–240 วิ</span>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] text-[#65676b]">ขั้นต่ำ (Min s)</label>
                <input
                  type="number"
                  min={5}
                  max={600}
                  value={config.minDelaySec}
                  onChange={(e) => updateField('minDelaySec', Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-[#dadde1] bg-white px-3 py-1.5 text-sm text-[#050505] outline-none focus:border-[#1877f2]"
                />
              </div>
              <div>
                <label className="text-[11px] text-[#65676b]">สูงสุด (Max s)</label>
                <input
                  type="number"
                  min={10}
                  max={900}
                  value={config.maxDelaySec}
                  onChange={(e) => updateField('maxDelaySec', Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-[#dadde1] bg-white px-3 py-1.5 text-sm text-[#050505] outline-none focus:border-[#1877f2]"
                />
              </div>
            </div>
          </div>

          {/* 2. Batch & Cooldown */}
          <div className="rounded-2xl border border-[#dadde1] bg-[#f0f2f5]/50 p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#050505]">
                2. Batch &amp; Cooldown (พักเบรกยาว)
              </span>
              <span className="text-[11px] text-[#31a24c]">แนะนำ 3–5 กลุ่ม / พัก 10–20 น.</span>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] text-[#65676b]">กลุ่มต่อรอบ (Batch)</label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={config.batchSize}
                  onChange={(e) => updateField('batchSize', Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-[#dadde1] bg-white px-3 py-1.5 text-sm text-[#050505] outline-none focus:border-[#1877f2]"
                />
              </div>
              <div>
                <label className="text-[11px] text-[#65676b]">พักยาว (นาที)</label>
                <input
                  type="number"
                  min={1}
                  max={120}
                  value={config.cooldownMin}
                  onChange={(e) => updateField('cooldownMin', Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-[#dadde1] bg-white px-3 py-1.5 text-sm text-[#050505] outline-none focus:border-[#1877f2]"
                />
              </div>
            </div>
          </div>

          {/* 3. Account Tier & Daily Cap */}
          <div className="rounded-2xl border border-[#dadde1] bg-[#f0f2f5]/50 p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#050505]">
                3. Account Tier &amp; Daily Cap
              </span>
              <span className="text-[11px] text-[#65676b]">คุมโควต้าต่อวัน</span>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] text-[#65676b]">ระดับบัญชี</label>
                <select
                  value={config.accountTier}
                  onChange={(e) => updateField('accountTier', e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#dadde1] bg-white px-2.5 py-1.5 text-sm text-[#050505] outline-none focus:border-[#1877f2]"
                >
                  {Object.entries(ACCOUNT_TIER_LIMITS).map(([key, info]) => (
                    <option key={key} value={key}>
                      {info.label} (≤{info.recommendedMax})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-[11px] text-[#65676b]">ลิมิตต่อวัน (โพสต์)</label>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={config.dailyCap}
                  onChange={(e) => updateField('dailyCap', Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-[#dadde1] bg-white px-3 py-1.5 text-sm text-[#050505] outline-none focus:border-[#1877f2]"
                />
              </div>
            </div>
          </div>

          {/* 4 & 5 & 6. Repeat Loop & Kill-Switch */}
          <div className="rounded-2xl border border-[#dadde1] bg-[#f0f2f5]/50 p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#050505]">
                4. Repeat Limit &amp; Kill-Switch
              </span>
              <span className="text-[11px] text-[#65676b]">หยุดอัตโนมัติเมื่อผิดพลาด</span>
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <div>
                <label className="text-[11px] text-[#65676b]">ซ้ำในกลุ่มเดิม/วัน</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={config.repeatPerDay}
                  onChange={(e) => updateField('repeatPerDay', Number(e.target.value))}
                  className="mt-1 w-full rounded-xl border border-[#dadde1] bg-white px-3 py-1.5 text-sm text-[#050505] outline-none focus:border-[#1877f2]"
                />
              </div>
              <div>
                <label className="text-[11px] text-[#65676b]">หยุดเมื่อพังติดกัน (ครั้ง)</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={config.killSwitchMaxFailures}
                  onChange={(e) =>
                    updateField('killSwitchMaxFailures', Number(e.target.value))
                  }
                  className="mt-1 w-full rounded-xl border border-[#dadde1] bg-white px-3 py-1.5 text-sm text-[#050505] outline-none focus:border-[#1877f2]"
                />
              </div>
            </div>
            <label className="mt-2.5 flex cursor-pointer items-center gap-2 text-[11px] text-[#65676b]">
              <input
                type="checkbox"
                checked={Boolean(config.autoPauseOnSpamDialog)}
                onChange={(e) => updateField('autoPauseOnSpamDialog', e.target.checked)}
                className="h-3.5 w-3.5 accent-[#1877f2]"
              />
              <span>หยุดคิวทันทีหาก Extension ตรวจพบหน้าต่างเตือนสแปม/หลุดล็อกอิน</span>
            </label>
          </div>

          <div className="flex items-center gap-2 rounded-2xl bg-[#e7f3ff] px-3.5 py-2.5 text-xs text-[#1877f2] md:col-span-2">
            <Info className="h-4 w-4 shrink-0" />
            <span>
              คำแนะนำ: ใส่ตัวแปร <code className="font-mono font-semibold">{'{random:คำ1|คำ2}'}</code>{' '}
              และ <code className="font-mono font-semibold">{'{group_name}'}</code>{' '}
              ในเทมเพลตเสมอ เพื่อให้ระบบสุ่มข้อความแตกต่างกันในแต่ละกลุ่ม
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
