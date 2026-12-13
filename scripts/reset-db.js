// ล้างฐานข้อมูลทั้งหมดแล้วสร้างใหม่ให้ว่างเปล่า (ไม่ใส่ข้อมูลตัวอย่าง): npm run reset-db  (ถ้าต้องการข้อมูลตัวอย่างค่อยรัน npm run seed)
// คำเตือน: ข้อมูลทุกอย่างในฐานข้อมูล DB_NAME จะหายถาวร (ผู้ใช้ ประกาศ คำขอ แจ้งเตือน)
require('dotenv').config();
const readline = require('readline');
const { execFileSync } = require('child_process');
const path = require('path');
const mysql = require('mysql2/promise');
const { baseConfig } = require('../config/db');

(async () => {
  const dbName = process.env.DB_NAME || 'ifind';
  if (!/^[A-Za-z0-9_]+$/.test(dbName)) throw new Error('DB_NAME ใช้ได้เฉพาะ a-z A-Z 0-9 _');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const ans = await new Promise((r) => rl.question(`จะลบฐานข้อมูล "${dbName}" บน ${process.env.DB_HOST} ทั้งหมดและสร้างใหม่ ข้อมูลเดิมกู้คืนไม่ได้\nพิมพ์ ${dbName} เพื่อยืนยัน: `, r));
  rl.close();
  if (ans.trim() !== dbName) { console.log('ยกเลิก ไม่มีอะไรถูกลบ'); return; }

  const conn = await mysql.createConnection(baseConfig(false));
  await conn.query(`DROP DATABASE IF EXISTS \`${dbName}\``);
  await conn.end();
  console.log(`ลบ "${dbName}" แล้ว กำลังสร้างใหม่...`);
  for (const s of ['setup-db.js']) execFileSync(process.execPath, [path.join(__dirname, s)], { stdio: 'inherit' });
})().catch((e) => { console.error(e.message); process.exit(1); });
