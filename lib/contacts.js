// ช่องทางติดต่อเสริม (Line / Instagram / Facebook) เก็บรวมในคอลัมน์ users.contact_note เดิม ไม่เพิ่มคอลัมน์ใหม่
// รูปแบบ:  Line: xxx\nInstagram: yyy\nFacebook: zzz   (ใส่เฉพาะช่องที่กรอก)
// ข้อมูลเก่าที่เป็นข้อความธรรมดา (Line ID ล้วน) จะถูกอ่านเป็น Line
const LABELS = [['line', 'Line'], ['instagram', 'Instagram'], ['facebook', 'Facebook']];
const MAX = { line: 50, instagram: 50, facebook: 100 }; // รวมกับป้ายชื่อแล้วไม่เกิน 255

function parseContacts(note) {
  const out = { line: '', instagram: '', facebook: '' };
  const text = String(note || '').trim();
  if (!text) return out;
  let matched = false;
  for (const row of text.split('\n')) {
    const m = /^(Line|Instagram|Facebook): ?(.*)$/.exec(row.trim());
    if (m) { out[m[1].toLowerCase()] = m[2].trim(); matched = true; }
  }
  if (!matched) out.line = text.slice(0, 255);
  return out;
}

function readContactsFromBody(body) {
  const v = {};
  const errors = {};
  for (const [key] of LABELS) {
    const raw = String((body && body[key]) || '').replace(/[\r\n]+/g, ' ').trim();
    v[key] = raw;
    if (raw.length > MAX[key]) errors[key] = `ยาวเกินไป (ไม่เกิน ${MAX[key]} ตัวอักษร)`;
  }
  return { v, errors };
}

function encodeContacts(c) {
  const rows = LABELS.filter(([k]) => c[k]).map(([k, label]) => `${label}: ${c[k]}`);
  return rows.length ? rows.join('\n') : null;
}

module.exports = { parseContacts, readContactsFromBody, encodeContacts };
