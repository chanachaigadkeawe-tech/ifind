const MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];

// รับ 'YYYY-MM-DD HH:MM:SS' (เวลาไทยจากฐานข้อมูล) → '12 ธ.ค. 2569 14:50'
function thaiDateTime(s, withTime = true) {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/.exec(String(s || ''));
  if (!m) return '';
  const d = `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${Number(m[1]) + 543}`;
  return withTime && m[4] ? `${d} ${m[4]}:${m[5]} น.` : d;
}

function initial(name) {
  return Array.from(String(name || '?').trim())[0] || '?';
}

// ป้องกัน open redirect: รับเฉพาะ path ภายในเว็บ
function safeNext(next) {
  if (typeof next !== 'string') return '/';
  if (!next.startsWith('/') || next.startsWith('//') || next.includes('\\') || /[\r\n]/.test(next)) return '/';
  return next;
}

module.exports = { thaiDateTime, initial, safeNext };
