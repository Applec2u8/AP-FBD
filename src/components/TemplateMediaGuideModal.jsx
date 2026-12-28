import React from 'react';
import {
  X,
  HardDrive,
  Globe,
  Cloud,
  ShieldAlert,
  SkipForward,
  CheckCircle2,
  BookOpen,
  Monitor,
  AlertTriangle,
} from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';

const COPY = {
  th: {
    badge: 'คำแนะนำสำคัญก่อนอัปโหลดสื่อ',
    title: 'คู่มือการเลือกแหล่งสื่อ (Local / URL / Cloud) และปุ่มจัดการไฟล์หาย',
    subtitle: 'อ่านสักครู่เพื่อป้องกันปัญหาไฟล์หาไม่เจอหรือโพสต์ค้างเมื่อสลับเครื่อง/เบราว์เซอร์',
    close: 'เข้าใจแล้ว ปิดหน้าต่าง',
    localAlertTitle: 'ข้อควรจำสำคัญสำหรับไฟล์แบบ Local (จากเครื่อง)',
    localAlertBody:
      'ไฟล์ Local ถูกเก็บไว้ในเบราว์เซอร์และเครื่องที่คุณใช้อัปโหลดเท่านั้น — ให้สังเกตและจดจำป้าย [เบราว์เซอร์] • ชื่อเครื่อง ด้านบนซ้าย (เช่น [Edge] • NT-APPLE หรือ [Chrome] • pc-xxxx) และต้องเปิดเบราว์เซอร์/เครื่องนั้นเพื่อยิงโพสต์เสมอ (คลิกที่ชื่อเครื่องเพื่อตั้งชื่อจำง่ายได้)',
    sourcesTitle: 'เปรียบเทียบแหล่งที่มาของสื่อทั้ง 3 แบบ',
    sources: [
      {
        key: 'local',
        tag: 'แนะนำ • เร็วที่สุด',
        title: 'Local (จากเครื่องนี้)',
        badgeClass: 'bg-[#31a24c]/15 text-[#1b7a34]',
        borderClass: 'border-[#31a24c]/40 bg-[#f0fdf4]/70',
        iconColor: 'text-[#1b7a34]',
        points: [
          'เร็วและเสถียรที่สุด เหมาะกับทั้งรูปภาพและวิดีโอขนาดใหญ่',
          'ผูกกับเบราว์เซอร์/เครื่องที่อัปโหลด (แสดงป้ายสีตามเบราว์เซอร์บนการ์ด)',
          'หากต้องการยิงโพสต์ ต้องเปิดยิงจากเครื่องและเบราว์เซอร์เดิมเท่านั้น',
        ],
      },
      {
        key: 'url',
        tag: 'ดีสุดสำหรับข้ามเครื่อง',
        title: 'URL (ลิงก์รูป/วิดีโอโดยตรง)',
        badgeClass: 'bg-[#1877f2]/15 text-[#0b4ea2]',
        borderClass: 'border-[#1877f2]/40 bg-[#eff6ff]/70',
        iconColor: 'text-[#1877f2]',
        points: [
          'คลิกขวาที่รูป → "Copy image address" แล้วกด Ctrl+V / Cmd+V วางในกรอบสื่อได้เลย',
          'เปิดดูและใช้งานข้ามเบราว์เซอร์ / ข้ามเครื่องได้ทันทีโดยไม่ต้องอัปโหลดซ้ำ',
          'ข้อควรระวัง: บางเว็บไซต์บล็อกการดึงข้ามโดเมน (CORS) หากขึ้น media_load_error ให้เปลี่ยนมาอัปโหลดเป็น Local แทน',
        ],
      },
      {
        key: 'mega',
        tag: 'ไม่แนะนำสำหรับไฟล์ใหญ่',
        title: 'Cloud (MEGA)',
        badgeClass: 'bg-[#7c3aed]/15 text-[#5b21b6]',
        borderClass: 'border-[#7c3aed]/35 bg-[#f5f3ff]/70',
        iconColor: 'text-[#7c3aed]',
        points: [
          'ใช้ข้ามเครื่องได้โดยไม่ผูกกับเบราว์เซอร์เดียว',
          'ดึงไฟล์ช้ากว่า Local และอาจติดข้อจำกัด RAM/ขนาดสำหรับวิดีโอใหญ่',
          'เหมาะใช้สำรองรูปภาพที่ต้องการเปิดหลายเครื่อง',
        ],
      },
    ],
    policyTitle: 'ความแตกต่างของปุ่มจัดการเมื่อไฟล์บางส่วนหาย / โหลดไม่ติด',
    pauseTitle: 'หยุดดำเนินการ และแจ้งเตือน (แนะนำเป็นค่าเริ่มต้น)',
    pauseDesc:
      'ปลอดภัยที่สุด: หากพบไฟล์ใดไฟล์หนึ่งใน Template หายหรือไม่พร้อมใช้งานบนเครื่องนี้ ระบบจะหยุดก่อนโพสต์และแจ้งเตือนทันที เพื่อให้คุณผูกไฟล์ใหม่หรือแก้ไขก่อนยิงจริง (ป้องกันโพสต์ออกไม่ครบ)',
    skipTitle: 'ข้ามไฟล์ที่หาย และโพสต์ส่วนที่เหลือ',
    skipDesc:
      'เน้นความต่อเนื่อง: ระบบจะข้ามเฉพาะไฟล์ที่เสียหรือหาไม่เจอในเครื่องนี้ แล้วโพสต์ไฟล์อื่นที่พร้อมใช้งานต่อไปทันที (เหมาะเมื่อยอมให้โพสต์ขาดบางไฟล์ได้เพื่อไม่ให้คิวหยุด)',
    stepsTitle: 'ขั้นตอนแนะนำเวลาสร้าง Template ใหม่',
    steps: [
      'ตรวจดูป้าย [เบราว์เซอร์] • ชื่อเครื่อง บน Header Bar (คลิกแก้ชื่อได้)',
      'เลือกแหล่งสื่อที่เหมาะ: ใช้ URL ถ้าสลับหลายเครื่อง, ใช้ Local ถ้ายิงจากเครื่องเดียว/ไฟล์วิดีโอใหญ่',
      'เลือกนโยบายเมื่อไฟล์หาย (แนะนำ "หยุดและแจ้งเตือน") แล้วทดสอบด้วยโหมด Dry-Run ก่อนโพสต์จริง',
    ],
  },
  lo: {
    badge: 'ຄຳແນະນຳສຳຄັນກ່ອນອັບໂຫຼດສື່',
    title: 'ຄູ່ມືການເລືອກແຫຼ່ງສື່ (Local / URL / Cloud) ແລະ ປຸ່ມຈັດການໄຟລ໌ຫາຍ',
    subtitle: 'ອ່ານກ່ອນໃຊ້ງານເພື່ອປ້ອງກັນບັນຫາໄຟລ໌ຫາບໍ່ພົບ ຫຼື ໂພສຄ້າງເມື່ອສະຫຼັບເຄື່ອງ/ບຣາວເຊີ',
    close: 'ເຂົ້າໃຈແລ້ວ ປິດໜ້າຕ່າງ',
    localAlertTitle: 'ຂໍ້ຄວນຈຳສຳຄັນສຳລັບໄຟລ໌ແບບ Local (ຈາກເຄື່ອງ)',
    localAlertBody:
      'ໄຟລ໌ Local ຖືກເກັບໄວ້ໃນບຣາວເຊີ ແລະ ເຄື່ອງທີ່ທ່ານໃຊ້ອັບໂຫຼດເທົ່ານັ້ນ — ໃຫ້ສັງເກດ ແລະ ຈື່ປ້າຍ [ບຣາວເຊີ] • ຊື່ເຄື່ອງ ດ້ານເທິງຊ້າຍ (ເຊັ່ນ [Edge] • NT-APPLE ຫຼື [Chrome] • pc-xxxx) ແລະ ຕ້ອງເປີດບຣາວເຊີ/ເຄື່ອງນັ້ນເພື່ອຍິງໂພສສະເໝີ (ກົດປ່ຽນຊື່ໃຫ້ຈື່ງ່າຍໄດ້)',
    sourcesTitle: 'ປຽບທຽບແຫຼ່ງທີ່ມາຂອງສື່ທັງ 3 ແບບ',
    sources: [
      {
        key: 'local',
        tag: 'ແນະນຳ • ໄວທີ່ສຸດ',
        title: 'Local (ຈາກເຄື່ອງນີ້)',
        badgeClass: 'bg-[#31a24c]/15 text-[#1b7a34]',
        borderClass: 'border-[#31a24c]/40 bg-[#f0fdf4]/70',
        iconColor: 'text-[#1b7a34]',
        points: [
          'ໄວ ແລະ ສະຖຽນທີ່ສຸດ ເໝາະກັບທັງຮູບພາບ ແລະ ວິດີໂອຂະໜາດໃຫຍ່',
          'ຜູກກັບບຣາວເຊີ/ເຄື່ອງທີ່ອັບໂຫຼດ (ສະແດງປ້າຍສີຕາມບຣາວເຊີເທິງກາດ)',
          'ເວລາຍິງໂພສ ຕ້ອງເປີດຍິງຈາກເຄື່ອງ ແລະ ບຣາວເຊີເດີມເທົ່ານັ້ນ',
        ],
      },
      {
        key: 'url',
        tag: 'ດີສຸດສຳລັບຂ້າມເຄື່ອງ',
        title: 'URL (ລິ້ງຮູບ/ວິດີໂອໂດຍກົງ)',
        badgeClass: 'bg-[#1877f2]/15 text-[#0b4ea2]',
        borderClass: 'border-[#1877f2]/40 bg-[#eff6ff]/70',
        iconColor: 'text-[#1877f2]',
        points: [
          'ຄລິກຂວາທີ່ຮູບ → "Copy image address" ແລ້ວກົດ Ctrl+V / Cmd+V ວາງໃສ່ກອບສື່ໄດ້ເລີຍ',
          'ເປີດເບິ່ງ ແລະ ໃຊ້ງານຂ້າມບຣາວເຊີ / ຂ້າມເຄື່ອງໄດ້ທັນທີ',
          'ຂໍ້ຄວນລະວັງ: ບາງເວັບໄຊບລັອກ CORS ຖ້າຂຶ້ນ media_load_error ໃຫ້ປ່ຽນມາອັບໂຫຼດເປັນ Local ແທນ',
        ],
      },
      {
        key: 'mega',
        tag: 'ບໍ່ແນະນຳສຳລັບໄຟລ໌ໃຫຍ່',
        title: 'Cloud (MEGA)',
        badgeClass: 'bg-[#7c3aed]/15 text-[#5b21b6]',
        borderClass: 'border-[#7c3aed]/35 bg-[#f5f3ff]/70',
        iconColor: 'text-[#7c3aed]',
        points: [
          'ໃຊ້ຂ້າມເຄື່ອງໄດ້ໂດຍບໍ່ຜູກກັບບຣາວເຊີດຽວ',
          'ດຶງໄຟລ໌ຊ້າກວ່າ Local ແລະ ອາດຕິດຂໍ້ຈຳກັດ RAM/ຂະໜາດສຳລັບວິດີໂອໃຫຍ່',
          'ເໝາະໃຊ້ສຳຮອງຮູບພາບທີ່ຕ້ອງການເປີດຫຼາຍເຄື່ອງ',
        ],
      },
    ],
    policyTitle: 'ຄວາມແຕກຕ່າງຂອງປຸ່ມຈັດການເມື່ອໄຟລ໌ບາງສ່ວນຫາຍ / ໂຫຼດບໍ່ຕິດ',
    pauseTitle: 'ຢຸດດຳເນີນການ ແລະ ແຈ້ງເຕືອນ (ແນະນຳເປັນຄ່າເລີ່ມຕົ້ນ)',
    pauseDesc:
      'ປອດໄພທີ່ສຸດ: ຫາກພົບໄຟລ໌ໃດໜຶ່ງໃນ Template ຫາຍ ຫຼື ບໍ່ພ້ອມໃຊ້ງານເທິງເຄື່ອງນີ້ ລະບົບຈະຢຸດກ່ອນໂພສ ແລະ ແຈ້ງເຕືອນທັນທີ ເພື່ອໃຫ້ທ່ານຜູກໄຟລ໌ໃໝ່ ຫຼື ແກ້ໄຂກ່ອນຍິງຈິງ',
    skipTitle: 'ຂ້າມໄຟລ໌ທີ່ຫາຍ ແລະ ໂພສສ່ວນທີ່ເຫຼືອ',
    skipDesc:
      'ເນັ້ນຄວາມຕໍ່ເນື່ອງ: ລະບົບຈະຂ້າມສະເພາະໄຟລ໌ທີ່ເສຍ ຫຼື ຫາບໍ່ພົບໃນເຄື່ອງນີ້ ແລ້ວໂພສໄຟລ໌ອື່ນທີ່ພ້ອມໃຊ້ງານຕໍ່ໄປທັນທີ',
    stepsTitle: 'ຂັ້ນຕອນແນະນຳເວລາສ້າງ Template ໃໝ່',
    steps: [
      'ກວດເບິ່ງປ້າຍ [ບຣາວເຊີ] • ຊື່ເຄື່ອງ ເທິງ Header Bar (ກົດແກ້ຊື່ໄດ້)',
      'ເລືອກແຫຼ່ງສື່ທີ່ເໝາະ: ໃຊ້ URL ຖ້າສະຫຼັບຫຼາຍເຄື່ອງ, ໃຊ້ Local ຖ້າຍິງຈາກເຄື່ອງດຽວ/ໄຟລ໌ວິດີໂອໃຫຍ່',
      'ເລືອກນະໂຍບາຍເມື່ອໄຟລ໌ຫາຍ (ແນະນຳ "ຢຸດ ແລະ ແຈ້ງເຕືອນ") ແລ້ວທົດສອບໃນ Dry-Run ກ່ອນໂພສຈິງ',
    ],
  },
  en: {
    badge: 'Important Guide Before Uploading Media',
    title: 'Media Sources Guide (Local / URL / Cloud) & Missing-File Policy',
    subtitle: 'Read quickly to prevent missing-file errors or stuck queues when switching devices/browsers',
    close: 'Got it, close guide',
    localAlertTitle: 'Critical Reminder for Local Files',
    localAlertBody:
      'Local files are stored strictly inside the browser and device where you uploaded them. Remember the [Browser] • Device badge in the top-left Header Bar (e.g., [Edge] • NT-APPLE or [Chrome] • pc-xxxx) and always post/run from that exact same browser and device. Click the badge to rename it anytime.',
    sourcesTitle: 'Compare the 3 Media Sources',
    sources: [
      {
        key: 'local',
        tag: 'Recommended • Fastest',
        title: 'Local (This Device)',
        badgeClass: 'bg-[#31a24c]/15 text-[#1b7a34]',
        borderClass: 'border-[#31a24c]/40 bg-[#f0fdf4]/70',
        iconColor: 'text-[#1b7a34]',
        points: [
          'Fastest and most reliable for images and large videos.',
          'Tied to the exact browser/device that uploaded it (brand-colored badge on card).',
          'Must be posted/run from that same browser and device.',
        ],
      },
      {
        key: 'url',
        tag: 'Best for Cross-Device',
        title: 'URL (Direct Media Link)',
        badgeClass: 'bg-[#1877f2]/15 text-[#0b4ea2]',
        borderClass: 'border-[#1877f2]/40 bg-[#eff6ff]/70',
        iconColor: 'text-[#1877f2]',
        points: [
          'Right-click any image → "Copy image address" and press Ctrl+V / Cmd+V right in the Template editor.',
          'Opens and works across all browsers and devices immediately.',
          'Note: some websites block cross-origin (CORS) fetches. If you see media_load_error, upload as Local instead.',
        ],
      },
      {
        key: 'mega',
        tag: 'Not recommended for large files',
        title: 'Cloud (MEGA)',
        badgeClass: 'bg-[#7c3aed]/15 text-[#5b21b6]',
        borderClass: 'border-[#7c3aed]/35 bg-[#f5f3ff]/70',
        iconColor: 'text-[#7c3aed]',
        points: [
          'Accessible across devices without tying to a single browser.',
          'Slower than Local and may hit RAM/size limits on large videos.',
          'Best as a backup for images shared across multiple devices.',
        ],
      },
    ],
    policyTitle: 'Difference Between the 2 Missing-File Policy Buttons',
    pauseTitle: 'Pause & Notify (Recommended Default)',
    pauseDesc:
      'Safest option: if any file in the template is missing or unavailable on this device, the system pauses before posting and alerts you so you can relink or fix it first.',
    skipTitle: 'Skip Missing & Post Ready',
    skipDesc:
      'Keeps automation moving: skips only missing or broken files and immediately posts the remaining ready files in the template.',
    stepsTitle: 'Recommended Workflow for New Templates',
    steps: [
      'Check your [Browser] • Device badge in the Header Bar (click to rename).',
      'Pick the right source: URL for cross-device, Local for same-device / large videos.',
      'Choose your missing-file policy ("Pause & Notify" recommended) and test in Dry-Run first.',
    ],
  },
};

export default function TemplateMediaGuideModal({ isOpen, onClose }) {
  const { language } = useI18n();
  if (!isOpen) return null;

  const c = COPY[language] || COPY.th;

  const renderIcon = (key, cls) => {
    if (key === 'local') return <HardDrive className={`h-4 w-4 shrink-0 ${cls}`} />;
    if (key === 'url') return <Globe className={`h-4 w-4 shrink-0 ${cls}`} />;
    return <Cloud className={`h-4 w-4 shrink-0 ${cls}`} />;
  };

  return (
    <div
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="animate-backdrop-fade fixed inset-0 z-[85] flex items-center justify-center bg-[#1c1e21]/60 p-3 backdrop-blur-xs sm:p-4"
    >
      <div className="relative flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-[24px] border border-[#dadde1] bg-white shadow-2xl">
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-2 bg-[#1877f2] px-4 py-3.5 text-white sm:px-6 sm:py-4">
          <div className="flex min-w-0 items-start gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15">
              <BookOpen className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <span className="inline-flex items-center rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-semibold">
                {c.badge}
              </span>
              <h2 className="mt-1 text-sm font-bold leading-snug sm:text-base">{c.title}</h2>
              <p className="mt-0.5 text-[11px] text-white/85">{c.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-full p-1.5 text-white/80 hover:bg-white/15 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
          {/* Highlight Alert: Local file tied to Device/Browser */}
          <div className="rounded-2xl border-2 border-[#f59e0b]/50 bg-[#fffbeb] p-3.5 shadow-xs">
            <div className="flex items-start gap-2.5">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#f59e0b]/20 text-[#b45309]">
                <Monitor className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-xs font-bold text-[#92400e] sm:text-[13px]">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                  {c.localAlertTitle}
                </p>
                <p className="mt-1 text-[11.5px] leading-relaxed text-[#78350f]">
                  {c.localAlertBody}
                </p>
              </div>
            </div>
          </div>

          {/* 3 Media Sources Comparison */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold text-[#050505] sm:text-sm">{c.sourcesTitle}</h3>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              {c.sources.map((src) => (
                <div
                  key={src.key}
                  className={`rounded-2xl border p-3 ${src.borderClass}`}
                >
                  <div className="flex items-center gap-1.5">
                    {renderIcon(src.key, src.iconColor)}
                    <span className="text-xs font-bold text-[#050505]">{src.title}</span>
                  </div>
                  <span
                    className={`mt-1.5 inline-block rounded-full px-2 py-0.5 text-[9.5px] font-bold ${src.badgeClass}`}
                  >
                    {src.tag}
                  </span>
                  <ul className="mt-2 space-y-1.5 text-[11px] leading-snug text-[#374151]">
                    {src.points.map((pt, i) => (
                      <li key={i} className="flex items-start gap-1.5">
                        <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-current opacity-50" />
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>

          {/* Missing-File Policy Highlight */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold text-[#050505] sm:text-sm">{c.policyTitle}</h3>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="rounded-2xl border border-[#1877f2]/40 bg-[#e7f3ff]/60 p-3">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#0b4ea2]">
                  <ShieldAlert className="h-4 w-4 shrink-0" />
                  <span>{c.pauseTitle}</span>
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-[#1e3a5f]">
                  {c.pauseDesc}
                </p>
              </div>
              <div className="rounded-2xl border border-[#dadde1] bg-[#f8fafc] p-3">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#050505]">
                  <SkipForward className="h-4 w-4 shrink-0 text-[#4b5563]" />
                  <span>{c.skipTitle}</span>
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-[#4b5563]">
                  {c.skipDesc}
                </p>
              </div>
            </div>
          </div>

          {/* Quick Recommended Checklist */}
          <div className="rounded-2xl border border-[#dadde1] bg-[#f8fafc] p-3.5">
            <h3 className="text-xs font-bold text-[#050505]">{c.stepsTitle}</h3>
            <ol className="mt-2 space-y-1.5 text-[11.5px] text-[#374151]">
              {c.steps.map((st, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#31a24c]" />
                  <span>{st}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>

        {/* Footer */}
        <div className="flex shrink-0 justify-end border-t border-[#dadde1] bg-[#f8fafc] px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full bg-[#1877f2] px-5 py-2 text-xs font-bold text-white shadow-xs transition hover:bg-[#166fe5]"
          >
            {c.close}
          </button>
        </div>
      </div>
    </div>
  );
}
