// สร้างฐานข้อมูล + ตาราง + trigger + stored procedure จากไฟล์ใน database/
// รัน: npm run setup-db   (ไม่แตะไฟล์ SQL ต้นฉบับ — แค่อ่านแล้วรันทีละคำสั่ง)
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const { baseConfig } = require('../config/db');

// แยกคำสั่งตาม DELIMITER แบบเดียวกับ MySQL Workbench
function splitSql(text) {
  const out = [];
  let delim = ';';
  let buf = '';
  for (const line of text.replace(/\r\n/g, '\n').split('\n')) {
    const m = /^\s*DELIMITER\s+(\S+)\s*$/i.exec(line);
    if (m) {
      if (buf.trim()) out.push(buf.trim());
      buf = '';
      delim = m[1];
      continue;
    }
    buf += line + '\n';
    if (buf.trimEnd().endsWith(delim) && !/^\s*--/.test(line)) {
      const stmt = buf.trimEnd().slice(0, -delim.length).trim();
      if (stmt) out.push(stmt);
      buf = '';
    }
  }
  if (buf.trim()) out.push(buf.trim());
  return out.filter((s) => s.replace(/--.*$/gm, '').trim() !== '');
}

(async () => {
  const dbName = process.env.DB_NAME || 'ifind';
  if (!/^[A-Za-z0-9_]+$/.test(dbName)) throw new Error('DB_NAME ใช้ได้เฉพาะ a-z A-Z 0-9 _');
  const conn = await mysql.createConnection({ ...baseConfig(false) });

  await conn.query(
    `CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`
  );
  await conn.query(`USE \`${dbName}\``);

  const [t] = await conn.query(
    "SELECT COUNT(*) n FROM information_schema.tables WHERE table_schema = ? AND table_name = 'users'",
    [dbName]
  );
  if (t[0].n > 0) {
    const [pw] = await conn.query(
      "SELECT COUNT(*) n FROM information_schema.columns WHERE table_schema = ? AND table_name='users' AND column_name='password_hash'",
      [dbName]
    );
    if (pw[0].n > 0) {
      console.error(`\n✗ ฐานข้อมูล "${dbName}" มีตารางของโปรเจกต์เก่า (มี password_hash) อยู่แล้ว`);
      console.error('  ให้ตั้ง DB_NAME=ifind (ชื่อใหม่) ใน .env แล้วรันใหม่\n');
      process.exit(1);
    }
    console.log(`ฐานข้อมูล "${dbName}" มีตารางอยู่แล้ว — ข้ามการสร้าง (ถ้าจะสร้างใหม่ ให้ DROP DATABASE ก่อน)`);
    await conn.end();
    return;
  }

  for (const file of ['1_ifind_DATA.sql', '2_TICKKER.sql']) {
    const stmts = splitSql(fs.readFileSync(path.join(__dirname, '..', 'database', file), 'utf8'));
    let n = 0;
    for (const s of stmts) {
      if (/^(CREATE\s+DATABASE|USE)\b/i.test(s)) continue; // ใช้ DB_NAME จาก .env แทน
      try {
        await conn.query(s);
        n++;
      } catch (e) {
        console.error(`\n✗ ผิดพลาดในไฟล์ ${file}:\n${s.slice(0, 200)}...\n→ ${e.code}: ${e.sqlMessage || e.message}`);
        if (e.errno === 1419) {
          console.error('  (ผู้ใช้ DB ไม่มีสิทธิ์สร้าง trigger/procedure — ถ้าเป็น MySQL ที่เปิด binary log ให้ตั้ง log_bin_trust_function_creators=1 หรือใช้ผู้ใช้ที่มีสิทธิ์ SUPER)');
        }
        process.exit(1);
      }
    }
    console.log(`✓ ${file}: รัน ${n} คำสั่ง`);
  }
  await conn.end();
  console.log(`\nเสร็จแล้ว: ฐานข้อมูล "${dbName}" พร้อมใช้งาน`);
})().catch((e) => {
  console.error('ผิดพลาด:', e.code || '', e.message);
  process.exit(1);
});
