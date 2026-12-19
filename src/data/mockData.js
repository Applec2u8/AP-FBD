export const DEFAULT_ANTI_SPAM = {
  enabled: true,
  minDelaySec: 95,
  maxDelaySec: 210,
  batchSize: 4,
  cooldownMin: 15,
  accountTier: 'warm', // 'new' | 'warm' | 'established'
  dailyCap: 15,
  repeatPerDay: 1,
  killSwitchMaxFailures: 3,
  autoPauseOnSpamDialog: true,
  acknowledgeHighRisk: false,
};

export const INITIAL_TEMPLATES = [
  {
    id: 'tpl-1',
    title: 'iPhone 15 Pro Max มือสองสภาพนางฟ้า',
    category: 'มือถือ',
    opening_text: '🔥 {random:ปล่อยด่วน!|หลุดจอง!} iPhone 15 Pro Max 256GB ศูนย์ไทย สุขภาพแบต 98%',
    description:
      'สวัสดีครับสมาชิกกลุ่ม {group_name}\n\n{random:ขออนุญาตแอดมินลงขายครับ|ฝากเครื่องสวยๆ ไว้พิจารณาครับ} เครื่องใช้งานเอง ไม่เคยแกะซ่อม จอใสไร้รอย ประกันเหลือยาวๆ\n\n✅ อุปกรณ์ครบกล่องแท้\n✅ นัดรับตรวจเช็คเครื่องได้ หรือส่งแมสกทม. ภายใน 1 ชม.\n📅 อัปเดตสต็อก: {date} เวลา {time}\n🔢 รหัสสินค้า: #{number}',
    hashtags: ['#iPhone15ProMax', '#มือถือมือสอง', '#ไอโฟนราคาถูก', '#นัดรับกทม'],
    shuffle_hashtags: true,
    media: [
      {
        id: 'm-1',
        name: 'iphone-front.jpg',
        type: 'image',
        url: 'https://images.unsplash.com/photo-1695048133142-1a20484d2569?auto=format&fit=crop&w=900&q=80',
        order: 0,
      },
      {
        id: 'm-2',
        name: 'iphone-camera.jpg',
        type: 'image',
        url: 'https://images.unsplash.com/photo-1696446701796-da61225697cc?auto=format&fit=crop&w=900&q=80',
        order: 1,
      },
      {
        id: 'm-3',
        name: 'iphone-box.jpg',
        type: 'image',
        url: 'https://images.unsplash.com/photo-1592750475338-74b7b21085ab?auto=format&fit=crop&w=900&q=80',
        order: 2,
      },
    ],
    updated_at: new Date().toISOString(),
  },
  {
    id: 'tpl-2',
    title: 'MacBook Air M3 ประกันศูนย์ ครบกล่อง',
    category: 'คอมมือสอง',
    opening_text: '💻 {random:ลดราคาพิเศษ|สภาพเหมือนใหม่} MacBook Air M3 13" RAM 16GB / SSD 512GB',
    description:
      'ส่งต่อชาว {group_name} ครับ\n\nรอบชาร์จเพียง 14 รอบ คีย์บอร์ดไทย-อังกฤษ ติดฟิล์มกันรอยรอบตัวตั้งแต่วันแรก\n📌 เหมาะกับสายทำงาน ตัดต่อ หรือเรียนออนไลน์\nอัปเดตเมื่อ {date} ({time})',
    hashtags: ['#MacBookAirM3', '#คอมมือสอง', '#โน้ตบุ๊คมือสอง'],
    shuffle_hashtags: false,
    media: [
      {
        id: 'm-4',
        name: 'macbook-desk.jpg',
        type: 'image',
        url: 'https://images.unsplash.com/photo-1517336714731-489689fd1ca8?auto=format&fit=crop&w=900&q=80',
        order: 0,
      },
    ],
    updated_at: new Date().toISOString(),
  },
  {
    id: 'tpl-3',
    title: 'โปรโมชั่น Flash Sale อุปกรณ์เสริมแท้',
    category: 'โปรโมชั่น',
    opening_text: '⚡ {random:โปรไฟลุกวันนี้วันเดียว|ลดแรงเกินต้าน} หัวชาร์จ GaN 65W + สายถักแท้',
    description:
      'พิเศษเฉพาะสมาชิก {group_name}\n\nชุดชาร์จเร็วรับประกันเปลี่ยนตัวใหม่ 1 ปีเต็ม\nล็อตประจำวันที่ {date} รหัสโปร #{number}',
    hashtags: ['#โปรโมชั่น', '#อุปกรณ์เสริมมือถือ', '#สายชาร์จแท้'],
    shuffle_hashtags: true,
    media: [],
    updated_at: new Date().toISOString(),
  },
];

export const INITIAL_CATEGORIES = [
  { id: 'cat-1', name: 'หมวดหมู่มือถือ', created_at: new Date().toISOString() },
  { id: 'cat-2', name: 'ซื้อขายโน้ตบุ๊ค & ไอที', created_at: new Date().toISOString() },
];

export const INITIAL_GROUPS = [
  {
    id: 'grp-1',
    category_id: 'cat-1',
    url: 'https://www.facebook.com/groups/iphone.market.thailand',
    label: 'ตลาดไอโฟนมือสอง ประเทศไทย',
    notes: 'โพสต์ได้วันละ 1 ครั้ง',
    requires_approval: false,
    enabled: true,
  },
  {
    id: 'grp-2',
    category_id: 'cat-1',
    url: 'https://www.facebook.com/groups/mobile.bkk.2hand',
    label: 'ซื้อขายมือถือมือสอง กทม. นัดรับ',
    notes: 'ต้องใส่ราคาชัดเจน',
    requires_approval: true,
    enabled: true,
  },
  {
    id: 'grp-3',
    category_id: 'cat-1',
    url: 'https://www.facebook.com/groups/smartphone.deal.th',
    label: 'กลุ่มคนรักสมาร์ทโฟน & แกดเจ็ต',
    notes: '',
    requires_approval: false,
    enabled: true,
  },
  {
    id: 'grp-4',
    category_id: 'cat-2',
    url: 'https://www.facebook.com/groups/macbook.th.market',
    label: 'MacBook & iPad Market Thailand',
    notes: 'แอดมินตรวจเข้ม ห้ามลงลิงก์นอก',
    requires_approval: true,
    enabled: true,
  },
  {
    id: 'grp-5',
    category_id: 'cat-2',
    url: 'https://www.facebook.com/groups/it.notebook.secondhand',
    label: 'ตลาดคอมมือสองและอุปกรณ์ไอที',
    notes: '',
    requires_approval: false,
    enabled: false,
  },
];

export const INITIAL_RELAY_RULES = [
  {
    id: 'rule-1',
    name: 'Morning iPhone Group Relay',
    template_id: 'tpl-1',
    group_category_id: 'cat-1',
    schedule_type: 'daily',
    run_at: '09:30',
    repeat_count: 1,
    anti_spam: { ...DEFAULT_ANTI_SPAM },
    enabled: true,
    created_at: new Date().toISOString(),
  },
];

export const INITIAL_JOB_RUNS = [
  {
    id: 'run-1',
    relay_rule_id: 'rule-1',
    campaign_title: 'iPhone 15 Pro Max → หมวดหมู่มือถือ',
    status: 'completed',
    created_at: new Date(Date.now() - 1000 * 60 * 48).toISOString(),
    items: [
      {
        id: 'item-1',
        job_run_id: 'run-1',
        group_url: 'https://www.facebook.com/groups/iphone.market.thailand',
        group_label: 'ตลาดไอโฟนมือสอง ประเทศไทย',
        rendered_text: '🔥 ปล่อยด่วน! iPhone 15 Pro Max 256GB ศูนย์ไทย สุขภาพแบต 98%...',
        status: 'success',
        error_note: '',
        updated_at: new Date(Date.now() - 1000 * 60 * 46).toISOString(),
      },
      {
        id: 'item-2',
        job_run_id: 'run-1',
        group_url: 'https://www.facebook.com/groups/mobile.bkk.2hand',
        group_label: 'ซื้อขายมือถือมือสอง กทม. นัดรับ',
        rendered_text: '🔥 หลุดจอง! iPhone 15 Pro Max 256GB ศูนย์ไทย สุขภาพแบต 98%...',
        status: 'success',
        error_note: 'รอแอดมินอนุมัติโพสต์',
        updated_at: new Date(Date.now() - 1000 * 60 * 43).toISOString(),
      },
      {
        id: 'item-3',
        job_run_id: 'run-1',
        group_url: 'https://www.facebook.com/groups/smartphone.deal.th',
        group_label: 'กลุ่มคนรักสมาร์ทโฟน & แกดเจ็ต',
        rendered_text: '🔥 ปล่อยด่วน! iPhone 15 Pro Max 256GB ศูนย์ไทย สุขภาพแบต 98%...',
        status: 'success',
        error_note: '',
        updated_at: new Date(Date.now() - 1000 * 60 * 40).toISOString(),
      },
    ],
  },
];
