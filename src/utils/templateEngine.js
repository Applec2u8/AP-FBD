/**
 * Resolves dynamic template variables:
 * - {group_name}
 * - {random:opt1|opt2|...}
 * - {date}
 * - {time}
 * - {number}
 */
export function resolveTemplateText(template, groupName = 'ชื่อกลุ่มเป้าหมาย') {
  if (!template) return '';

  const now = new Date();
  const dateStr = now.toLocaleDateString('th-TH', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const timeStr = now.toLocaleTimeString('th-TH', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const randomNum = String(Math.floor(1000 + Math.random() * 9000));

  const replaceVars = (str = '') =>
    str
      .replace(/\{group_name\}/gi, groupName)
      .replace(/\{date\}/gi, dateStr)
      .replace(/\{time\}/gi, timeStr)
      .replace(/\{number\}/gi, randomNum)
      .replace(/\{random:([^}]+)\}/gi, (_, options) => {
        const parts = options.split('|').map((s) => s.trim()).filter(Boolean);
        if (parts.length === 0) return '';
        return parts[Math.floor(Math.random() * parts.length)];
      });

  const opening = replaceVars(template.opening_text || '');
  const body = replaceVars(template.description || '');

  let tags = Array.isArray(template.hashtags) ? [...template.hashtags] : [];
  if (template.shuffle_hashtags && tags.length > 1) {
    for (let i = tags.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [tags[i], tags[j]] = [tags[j], tags[i]];
    }
  }

  const tagLine = tags.join(' ');
  return [opening, body, tagLine].filter((p) => p && p.trim().length > 0).join('\n\n');
}

export const ACCOUNT_TIER_LIMITS = {
  new: { label: 'บัญชีใหม่ (New)', recommendedMax: 8 },
  warm: { label: 'บัญชีใช้งานปกติ (Warm)', recommendedMax: 15 },
  established: { label: 'บัญชีเก่า/เครดิตดี (Established)', recommendedMax: 20 },
};

/**
 * Evaluates anti-spam risk based on the Project Master Brief thresholds:
 * - Green: Delay >= 90s, batch 3-5, daily cap <= 15, variation present, repeat <= 1/day
 * - Yellow: Delay 30-89s, batch 6-10, daily cap 16-30, partial duplication, repeat 2/day
 * - Red: Delay < 30s, batch > 10, daily cap > 30, 100% duplicate content/link, repeat >= 3/day
 */
export function evaluateAntiSpamRisk(config, content = {}) {
  const warnings = [];
  let level = 'green'; // 'green' | 'yellow' | 'red'

  const escalate = (target) => {
    if (target === 'red') level = 'red';
    else if (target === 'yellow' && level === 'green') level = 'yellow';
  };

  if (!config?.enabled) {
    escalate('red');
    warnings.push({
      severity: 'red',
      text: 'ปิดใช้งานระบบป้องกันสแปม (Anti-Spam Guard) — มีความเสี่ยงสูงมากที่จะถูก Facebook ระงับการโพสต์ชั่วคราว',
    });
    return { level, warnings };
  }

  const minDelay = Number(config.minDelaySec ?? 90);
  const batchSize = Number(config.batchSize ?? 4);
  const dailyCap = Number(config.dailyCap ?? 15);
  const repeatPerDay = Number(config.repeatPerDay ?? 1);
  const tierLimit = ACCOUNT_TIER_LIMITS[config.accountTier || 'warm']?.recommendedMax ?? 15;

  // 1. Delay evaluation
  if (minDelay < 30) {
    escalate('red');
    warnings.push({
      severity: 'red',
      text: `ดีเลย์ขั้นต่ำ ${minDelay} วินาที (< 30 วินาที) เร็วเกินไป เสี่ยงโดนบล็อกทันที`,
    });
  } else if (minDelay < 90) {
    escalate('yellow');
    warnings.push({
      severity: 'yellow',
      text: `ดีเลย์ ${minDelay} วินาที (30–89 วินาที) ควรปรับเป็น ≥ 90 วินาทีเพื่อความปลอดภัยสูงสุด`,
    });
  }

  // 2. Batch size evaluation
  if (batchSize > 10) {
    escalate('red');
    warnings.push({
      severity: 'red',
      text: `จำนวนกลุ่มต่อรอบ (Batch) ${batchSize} กลุ่ม (> 10) สูงเกินเกณฑ์ปลอดภัย`,
    });
  } else if (batchSize > 5) {
    escalate('yellow');
    warnings.push({
      severity: 'yellow',
      text: `Batch ${batchSize} กลุ่ม (แนะนำ 3–5 กลุ่มต่อรอบ แล้วพักยาว 10–20 นาที)`,
    });
  }

  // 3. Daily cap evaluation
  if (dailyCap > 30) {
    escalate('red');
    warnings.push({
      severity: 'red',
      text: `โควต้าต่อวัน ${dailyCap} โพสต์ (> 30/วัน) เสี่ยงโดนจำกัดสิทธิ์บัญชี`,
    });
  } else if (dailyCap > 15 || dailyCap > tierLimit) {
    escalate('yellow');
    warnings.push({
      severity: 'yellow',
      text: `โควต้าต่อวัน ${dailyCap} โพสต์ สูงกว่าเกณฑ์แนะนำสำหรับบัญชีระดับนี้ (≤ ${tierLimit}/วัน)`,
    });
  }

  // 4. Repeat loop evaluation
  if (repeatPerDay >= 3) {
    escalate('red');
    warnings.push({
      severity: 'red',
      text: `โพสต์ซ้ำในกลุ่มเดิม ${repeatPerDay} รอบ/วัน (≥ 3 รอบ) เข้าข่ายสแปมซ้ำซ้อน`,
    });
  } else if (repeatPerDay === 2) {
    escalate('yellow');
    warnings.push({
      severity: 'yellow',
      text: `โพสต์ซ้ำ ${repeatPerDay} รอบ/วัน แนะนำให้เหลือ 1 รอบ/วัน หรือเว้นระยะห่างหลายชั่วโมง`,
    });
  }

  // 5. Content Variation Check
  const combinedText = `${content.opening_text || ''} ${content.description || ''}`;
  const hasRandomVar = /\{random:[^}]+\}/i.test(combinedText);
  const hasDynamicVar = /\{(group_name|date|time|number)\}/i.test(combinedText);
  const hasExternalUrl = /https?:\/\/\S+/i.test(combinedText);

  if (!hasRandomVar && !hasDynamicVar) {
    escalate('red');
    warnings.push({
      severity: 'red',
      text: 'เนื้อหาไม่มีตัวแปรสุ่ม {random:...} หรือ {group_name} ทำให้ข้อความซ้ำกัน 100% ทุกกลุ่ม',
    });
  } else if (!hasRandomVar) {
    escalate('yellow');
    warnings.push({
      severity: 'yellow',
      text: 'ยังไม่มีตัวแปร {random:คำ1|คำ2} แนะนำให้เพิ่มเพื่อกระจายรูปประโยคไม่ให้ซ้ำกัน',
    });
  }

  if (hasExternalUrl) {
    escalate('yellow');
    warnings.push({
      severity: 'yellow',
      text: 'ตรวจพบลิงก์ภายนอก (URL) ในข้อความ การแนบลิงก์เดิมซ้ำๆ หลายกลุ่มอาจถูกลดการมองเห็น',
    });
  }

  return { level, warnings };
}
