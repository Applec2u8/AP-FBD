import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  Database,
  HardDrive,
  Lock,
  Mail,
  ArrowLeft,
  CheckCircle2,
  Calendar,
  Globe,
} from 'lucide-react';

const PRIVACY_CONTENT = {
  en: {
    backBtn: 'Back to AP-FBD Dashboard',
    badge: 'Public Privacy Policy · Microsoft Edge Add-ons & Chromium',
    title: 'Privacy Policy — AP-FBD Facebook Group Relay Bridge',
    updatedLabel: 'Effective & Last Updated:',
    updatedDate: 'December 2026',
    intro:
      'AP-FBD ("we", "our", "the Extension") is committed to protecting your privacy. This Privacy Policy explains what information the AP-FBD Facebook Group Relay Bridge browser extension and companion Web Dashboard (https://ap-fbd.pages.dev) access, how it is used, where it is stored, and how it is protected.',
    sections: [
      {
        id: 'access',
        icon: Database,
        title: '1. What Data We Access',
        body: 'The AP-FBD Extension only accesses data that you explicitly select or configure during active queue operations:',
        bullets: [
          'Post content (text, hashtags, and dynamic template variables) created by you in the AP-FBD Dashboard.',
          'Photos and videos you explicitly attach to a Template (from your local device or your own linked cloud folder).',
          'Facebook Group URLs and group titles that you import and manage inside your logged-in browser session.',
          'Basic account authentication and queue status records (job_runs / job_items) synced strictly per user_id with the AP-FBD Dashboard via Supabase.',
        ],
      },
      {
        id: 'use',
        icon: CheckCircle2,
        title: '2. How We Use Data (Single Purpose)',
        body: 'The Extension operates strictly for a single purpose: helping you organize posting queues, verify media readiness before posting inside Facebook Groups using your own logged-in browser session, and sync real-time queue status back to your AP-FBD Dashboard.',
        bullets: [
          'We do not collect your Facebook password or hijack browser cookies.',
          'We do not scrape unrelated personal profiles, private messages, friend lists, or browsing history.',
          'All posting actions occur visibly inside your own browser window and require your explicit initiation.',
        ],
      },
      {
        id: 'storage',
        icon: HardDrive,
        title: '3. Local Storage & Data Isolation',
        body: 'Your Local Media files (images and videos), file handle permissions, and draft preferences are stored locally inside your browser using IndexedDB and localStorage.',
        bullets: [
          'Local media files are never uploaded to third-party ad networks or shared across different user accounts.',
          'Each authenticated user account is strictly isolated by user_id in Supabase with Row Level Security (RLS) enabled.',
          'You may clear your local storage, remove templates, or uninstall the Extension at any time.',
        ],
      },
      {
        id: 'sharing',
        icon: Lock,
        title: '4. Data Sharing & Limited Use Certification',
        body: 'We take strict responsibility for safeguarding user data:',
        bullets: [
          'We do not sell, rent, or trade user data to third parties.',
          'We do not transfer user data to third parties except as strictly necessary to operate the core AP-FBD service you chose to connect (e.g., your own Supabase project backend).',
          'We do not use or transfer user data to determine creditworthiness, lending eligibility, targeted advertising, or any purpose unrelated to the Extension’s single purpose.',
        ],
      },
      {
        id: 'contact',
        icon: Mail,
        title: '5. Contact & Changes to This Policy',
        body: 'If you have any questions about this Privacy Policy, data deletion requests, or the AP-FBD Browser Extension Bridge, please contact the developer at:',
        bullets: [
          'Product: AP-FBD — Facebook Group Relay & Automation',
          'Website: https://ap-fbd.pages.dev',
          'Support Email: peun955@gmail.com',
        ],
      },
    ],
    footer: '© 2026 AP-FBD. All rights reserved.',
  },
  th: {
    backBtn: 'กลับไปหน้าแดชบอร์ด AP-FBD',
    badge: 'นโยบายความเป็นส่วนตัวสาธารณะ · Microsoft Edge Add-ons & Chromium',
    title: 'นโยบายความเป็นส่วนตัว — AP-FBD Facebook Group Relay Bridge',
    updatedLabel: 'มีผลบังคับใช้และอัปเดตล่าสุด:',
    updatedDate: 'ธันวาคม 2026',
    intro:
      'AP-FBD ให้ความสำคัญกับความเป็นส่วนตัวของผู้ใช้งาน เอกสารนี้อธิบายว่าส่วนขยาย AP-FBD Facebook Group Relay Bridge และหน้าเว็บแดชบอร์ด (https://ap-fbd.pages.dev) เข้าถึงข้อมูลใดบ้าง นำไปใช้อย่างไร และจัดเก็บไว้ที่ใด',
    sections: [
      {
        id: 'access',
        icon: Database,
        title: '1. ข้อมูลที่ส่วนขยายเข้าถึง',
        body: 'ส่วนขยายจะเข้าถึงเฉพาะข้อมูลที่คุณเป็นผู้เลือกหรือกำหนดเองระหว่างใช้งานคิวเท่านั้น:',
        bullets: [
          'ข้อความโพสต์ แฮชแท็ก และตัวแปรเทมเพลตที่คุณสร้างในแดชบอร์ด AP-FBD',
          'รูปภาพและวิดีโอที่คุณเลือกแนบในเทมเพลต (จากเครื่องของคุณหรือพื้นที่คลาวด์ของคุณเอง)',
          'URL และชื่อกลุ่ม Facebook ที่คุณนำเข้าและจัดการผ่านเบราว์เซอร์ที่ล็อกอินอยู่',
          'ข้อมูลบัญชีผู้ใช้และสถานะคิว (job_runs / job_items) ที่ซิงก์แยกตาม user_id กับแดชบอร์ด AP-FBD',
        ],
      },
      {
        id: 'use',
        icon: CheckCircle2,
        title: '2. วัตถุประสงค์การใช้ข้อมูล (Single Purpose)',
        body: 'ส่วนขยายทำงานเพื่อวัตถุประสงค์หลักเพียงอย่างเดียว คือการช่วยจัดคิวโพสต์ ตรวจสอบความพร้อมของสื่อก่อนโพสต์ในกลุ่ม Facebook และซิงก์สถานะระหว่างแดชบอร์ดกับเบราว์เซอร์ของคุณ',
        bullets: [
          'ไม่เก็บหรือดึงรหัสผ่าน Facebook ของผู้ใช้',
          'ไม่ดึงข้อมูลส่วนตัวที่ไม่เกี่ยวข้อง ข้อความแชท รายชื่อเพื่อน หรือประวัติการท่องเว็บ',
          'ทุกการโพสต์เกิดขึ้นในหน้าต่างเบราว์เซอร์ของคุณและต้องเริ่มคำสั่งโดยผู้ใช้เอง',
        ],
      },
      {
        id: 'storage',
        icon: HardDrive,
        title: '3. การจัดเก็บข้อมูลในเครื่อง (Local Storage)',
        body: 'ไฟล์ Local Media (รูปภาพ/วิดีโอ), สิทธิ์การเข้าถึงไฟล์ และค่าตั้งค่าดราฟต์ถูกจัดเก็บไว้ในเบราว์เซอร์ของคุณผ่าน IndexedDB และ localStorage',
        bullets: [
          'ไฟล์สื่อในเครื่องจะไม่ถูกส่งต่อให้เครือข่ายโฆษณาหรือแชร์ข้ามบัญชีผู้ใช้',
          'ข้อมูลใน Supabase แยกสิทธิ์เข้มงวดตาม user_id ด้วย Row Level Security (RLS)',
          'คุณสามารถลบข้อมูลในเครื่อง ลบเทมเพลต หรือถอนการติดตั้งส่วนขยายได้ทุกเมื่อ',
        ],
      },
      {
        id: 'sharing',
        icon: Lock,
        title: '4. การเปิดเผยข้อมูลและการรับรอง Limited Use',
        body: 'AP-FBD ขอยืนยันการคุ้มครองข้อมูลผู้ใช้อย่างชัดเจน:',
        bullets: [
          'ไม่ขาย (do not sell) ให้เช่า หรือแลกเปลี่ยนข้อมูลผู้ใช้กับบุคคลที่สาม',
          'ไม่โอนข้อมูลผู้ใช้ให้บุคคลที่สาม ยกเว้นส่วนที่จำเป็นต่อการทำงานหลักของระบบที่คุณเชื่อมต่อเอง',
          'ไม่ใช้ข้อมูลเพื่อการประเมินสินเชื่อ การโฆษณาแบบเจาะจง หรือวัตถุประสงค์อื่นที่ไม่เกี่ยวข้องกับการทำงานหลัก',
        ],
      },
      {
        id: 'contact',
        icon: Mail,
        title: '5. ช่องทางติดต่อผู้พัฒนา',
        body: 'หากมีคำถามเกี่ยวกับนโยบายความเป็นส่วนตัวหรือต้องการขอลบข้อมูล กรุณาติดต่อ:',
        bullets: [
          'ผลิตภัณฑ์: AP-FBD — Facebook Group Relay & Automation',
          'เว็บไซต์: https://ap-fbd.pages.dev',
          'อีเมลติดต่อ: peun955@gmail.com',
        ],
      },
    ],
    footer: '© 2026 AP-FBD. สงวนลิขสิทธิ์',
  },
  lo: {
    backBtn: 'ກັບໄປໜ້າແດຊບອດ AP-FBD',
    badge: 'ນະໂຍບາຍຄວາມເປັນສ່ວນຕົວສາທາລະນະ · Microsoft Edge Add-ons & Chromium',
    title: 'ນະໂຍບາຍຄວາມເປັນສ່ວນຕົວ — AP-FBD Facebook Group Relay Bridge',
    updatedLabel: 'ມີຜົນບັງຄັບໃຊ້ ແລະ ອັບເດດຫຼ້າສຸດ:',
    updatedDate: 'ທັນວາ 2026',
    intro:
      'AP-FBD ໃຫ້ຄວາມສຳຄັນກັບຄວາມເປັນສ່ວນຕົວຂອງຜູ້ໃຊ້ງານ ເອກະສານນີ້ອະທິບາຍວ່າສ່ວນຂະຫຍາຍ AP-FBD Facebook Group Relay Bridge ແລະ ໜ້າເວັບ (https://ap-fbd.pages.dev) ເຂົ້າເຖິງຂໍ້ມູນໃດແດ່ ແລະ ນຳໄປໃຊ້ຢ່າງໃດ.',
    sections: [
      {
        id: 'access',
        icon: Database,
        title: '1. ຂໍ້ມູນທີ່ສ່ວນຂະຫຍາຍເຂົ້າເຖິງ',
        body: 'ສ່ວນຂະຫຍາຍເຂົ້າເຖິງສະເພາະຂໍ້ມູນທີ່ທ່ານເລືອກ ຫຼື ກຳນົດເອງລະຫວ່າງໃຊ້ງານຄິວ:',
        bullets: [
          'ຂໍ້ຄວາມໂພສ, ແຮຊແທັກ ແລະ ຕົວແປເທມເພລດທີ່ທ່ານສ້າງໃນແດຊບອດ AP-FBD',
          'ຮູບພາບ ແລະ ວິດີໂອທີ່ທ່ານແນບໃນເທມເພລດ',
          'URL ແລະ ຊື່ກຸ່ມ Facebook ທີ່ທ່ານນຳເຂົ້າໃນບຣາວເຊີທີ່ລັອກອິນຢູ່',
          'ຂໍ້ມູນບັນຊີ ແລະ ສະຖານະຄິວທີ່ຊິ້ງແຍກຕາມ user_id ກັບແດຊບອດ AP-FBD',
        ],
      },
      {
        id: 'use',
        icon: CheckCircle2,
        title: '2. ວັດຖຸປະສົງການໃຊ້ຂໍ້ມູນ (Single Purpose)',
        body: 'ໃຊ້ເພື່ອການເຮັດວຽກຫຼັກພຽງຢ່າງດຽວ ຄືການຊ່ວຍຈັດຄິວໂພສ, ກວດສອບຄວາມພ້ອມຂອງສື່ກ່ອນໂພສ ແລະ ຊິ້ງສະຖານະລະຫວ່າງແດຊບອດກັບບຣາວເຊີຂອງທ່ານ.',
        bullets: [
          'ບໍ່ເກັບລະຫັດຜ່ານ Facebook ຂອງຜູ້ໃຊ້',
          'ບໍ່ດຶງຂໍ້ມູນສ່ວນຕົວທີ່ບໍ່ກ່ຽວຂ້ອງ ຫຼື ປະຫວັດການທ່ອງເວັບ',
        ],
      },
      {
        id: 'storage',
        icon: HardDrive,
        title: '3. ການຈັດເກັບຂໍ້ມູນໃນເຄື່ອງ (Local Storage)',
        body: 'ໄຟລ໌ Local Media ແລະ ສະຖານະຄິວຖືກຈັດເກັບໄວ້ໃນບຣາວເຊີຂອງທ່ານ (IndexedDB / localStorage) ແລະ ແຍກຂໍ້ມູນຕາມ user_id ໃນ Supabase.',
        bullets: [
          'ທ່ານສາມາດລຶບຂໍ້ມູນໃນເຄື່ອງ ຫຼື ຖອນການຕິດຕັ້ງສ່ວນຂະຫຍາຍໄດ້ທຸກເມື່ອ',
        ],
      },
      {
        id: 'sharing',
        icon: Lock,
        title: '4. ການແບ່ງປັນຂໍ້ມູນ ແລະ ການຢັ້ງຢືນ Limited Use',
        body: 'AP-FBD ຂໍຢືນຢັນວ່າ:',
        bullets: [
          'ບໍ່ຂາຍ (do not sell) ແລະ ບໍ່ໂອນຂໍ້ມູນຜູ້ໃຊ້ໃຫ້ບຸກຄົນທີສາມ',
          'ບໍ່ໃຊ້ຂໍ້ມູນເພື່ອການປະເມີນສິນເຊື່ອ ຫຼື ວັດຖຸປະສົງອື່ນທີ່ບໍ່ກ່ຽວຂ້ອງ',
        ],
      },
      {
        id: 'contact',
        icon: Mail,
        title: '5. ຊ່ອງທາງຕິດຕໍ່ຜູ້ພັດທະນາ',
        body: 'ຫາກມີຄຳຖາມກ່ຽວກັບນະໂຍບາຍຄວາມເປັນສ່ວນຕົວ ກະລຸນາຕິດຕໍ່:',
        bullets: [
          'ເວັບໄຊ: https://ap-fbd.pages.dev',
          'ອີເມວຕິດຕໍ່: peun955@gmail.com',
        ],
      },
    ],
    footer: '© 2026 AP-FBD. ສະຫງວນລິຂະສິດ',
  },
};

export default function PrivacyPolicyPage() {
  // Default to English for Microsoft Edge Add-ons Store review compatibility
  const [lang, setLang] = useState('en');
  const content = PRIVACY_CONTENT[lang] || PRIVACY_CONTENT.en;

  useEffect(() => {
    document.title = 'Privacy Policy — AP-FBD Facebook Group Relay Bridge';
  }, []);

  return (
    <div className="min-h-screen bg-[#f0f2f5] text-[#050505]">
      {/* Simple Public Top Bar */}
      <header className="sticky top-0 z-20 border-b border-[#dadde1] bg-white/95 px-4 py-3 backdrop-blur-md">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3">
          <a
            href="/"
            className="inline-flex items-center gap-2 rounded-full border border-[#dadde1] bg-[#f0f2f5] px-3 py-1.5 text-xs font-semibold text-[#050505] transition hover:bg-[#e4e6eb]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{content.backBtn}</span>
          </a>

          <div className="flex items-center gap-1 rounded-full border border-[#dadde1] bg-[#f0f2f5] p-0.5">
            <Globe className="ml-2 mr-0.5 h-3.5 w-3.5 text-[#65676b]" />
            {[
              { id: 'en', label: 'EN' },
              { id: 'th', label: 'TH' },
              { id: 'lo', label: 'LO' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setLang(opt.id)}
                className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                  lang === opt.id
                    ? 'bg-[#1877f2] text-white shadow-xs'
                    : 'text-[#65676b] hover:text-[#050505]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </header>

      {/* Main Privacy Policy Document */}
      <main className="mx-auto max-w-3xl px-4 py-8 sm:py-10">
        <article className="overflow-hidden rounded-[24px] border border-[#dadde1] bg-white shadow-sm">
          {/* Header Banner */}
          <div className="bg-gradient-to-br from-[#0b1d3a] via-[#13428c] to-[#1877f2] px-6 py-8 text-white sm:px-8">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>{content.badge}</span>
            </div>
            <h1 className="mt-3 text-xl font-bold leading-snug tracking-tight sm:text-2xl">
              {content.title}
            </h1>
            <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-white/85">
              <Calendar className="h-3.5 w-3.5" />
              <span>
                {content.updatedLabel} <strong>{content.updatedDate}</strong>
              </span>
            </p>
          </div>

          {/* Body Content */}
          <div className="space-y-6 p-6 sm:p-8">
            <p className="text-sm leading-relaxed text-[#374151]">{content.intro}</p>

            <div className="space-y-4">
              {content.sections.map((section) => {
                const Icon = section.icon;
                return (
                  <section
                    key={section.id}
                    className="rounded-2xl border border-[#dadde1] bg-[#f8fafc] p-4 sm:p-5"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#e7f3ff] text-[#1877f2]">
                        <Icon className="h-4 w-4" />
                      </span>
                      <h2 className="text-sm font-bold text-[#050505] sm:text-base">
                        {section.title}
                      </h2>
                    </div>
                    <p className="mt-2.5 text-xs leading-relaxed text-[#4b5563] sm:text-sm">
                      {section.body}
                    </p>
                    {Array.isArray(section.bullets) && section.bullets.length > 0 && (
                      <ul className="mt-2.5 space-y-1.5 pl-5 text-xs leading-relaxed text-[#374151] sm:text-sm">
                        {section.bullets.map((line, i) => (
                          <li key={i} className="list-disc">
                            {line}
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                );
              })}
            </div>

            <footer className="border-t border-[#dadde1] pt-4 text-center text-xs text-[#65676b]">
              {content.footer}
            </footer>
          </div>
        </article>
      </main>
    </div>
  );
}
