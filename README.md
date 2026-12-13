# iFind – KMUTT Lost & Found

เว็บแจ้งของหาย/พบของ มจธ. — Node.js + Express + EJS + MySQL
ใช้ฐานข้อมูล, trigger และ stored procedure ตามไฟล์ที่ให้มา **โดยไม่แก้ไขไฟล์ SQL** (`database/1_ifind_DATA.sql`, `database/2_TICKKER.sql`)

## โครงสร้าง
```
server.js            จุดเริ่มต้น (session, CSP, CSRF, routes)
config/db.js         ตั้งค่าเชื่อมต่อ MySQL (อ่านจาก .env)
config/buildings.js  รายชื่ออาคาร (แก้ที่เดียว ใช้ทุกหน้า)
routes/              auth, posts, claims, account
views/               หน้า EJS ทั้ง 11 หน้า + ประกาศของฉัน/ประวัติคำขอ + partials
public/              css, js, รูปตัวอย่าง
database/            SQL ต้นฉบับ 2 ไฟล์
scripts/setup-db.js  สร้างฐานข้อมูลจากไฟล์ SQL (รองรับ DELIMITER)
scripts/seed.js      ข้อมูลตัวอย่าง
uploads/             รูปที่ผู้ใช้อัปโหลด
```

## ติดตั้ง (Windows / VS Code)
1. ติดตั้ง Node.js LTS และ MySQL 8 (หรือใช้ MySQL บนคลาวด์)
2. เปิดโฟลเดอร์ใน VS Code → เปิด Terminal แล้วรัน `npm install`
3. คัดลอก `.env.example` เป็น `.env` แล้วใส่รหัสผ่าน MySQL ของคุณ (`DB_PASSWORD=`) และตั้ง `SESSION_SECRET` ให้ยาว ๆ
4. `npm run setup-db`   → สร้างฐานข้อมูล `ifind` + 6 ตาราง + 4 trigger + 3 procedure
5. `npm run seed`       → (ไม่บังคับ) ข้อมูลตัวอย่าง
6. `npm start` แล้วเปิด http://localhost:3000

บัญชีทดสอบ (หลัง seed): `demo1@kmutt.ac.th`, `demo2@kmutt.ac.th`, `demo3@kmutt.ac.th`
(มีคำขอตัวอย่างจาก demo2 ไปที่ประกาศ "บัตรนักศึกษาสีส้ม" ของ demo1 ให้ลองตรวจสอบ/อนุมัติได้เลย)

### ถ้าใช้ MySQL Workbench แทน
เปิดไฟล์ `database/1_ifind_DATA.sql` แล้วรันทั้งไฟล์ จากนั้นเปิด `database/2_TICKKER.sql` แล้วรันทั้งไฟล์ (Ctrl+Shift+Enter) — Workbench รองรับ `DELIMITER` เอง

## ขึ้นเว็บจริง (Render + Aiven)
- Aiven: สร้างฐานข้อมูลชื่อ `ifind` (ฐานข้อมูล `defaultdb` เดิมมีตารางโปรเจกต์เก่าอยู่ ห้ามใช้ร่วม) แล้วรัน `npm run setup-db` จากเครื่องคุณโดยตั้ง `.env` ชี้ Aiven และ `DB_SSL=1`
  - ถ้าขึ้น error 1419 (ไม่มีสิทธิ์สร้าง trigger) ให้แจ้งผู้ดูแล/ตั้ง `log_bin_trust_function_creators=1` ใน Aiven
- Render Web Service: Build `npm install`, Start `npm start`, Env: `DB_HOST DB_PORT DB_USER DB_PASSWORD DB_NAME=ifind DB_SSL=1 SESSION_SECRET COOKIE_SECURE=1 TRUST_PROXY=1`
- ห้ามอัปโหลด `.env` ขึ้น GitHub (มี .gitignore ให้แล้ว)
- Render แพ็กเกจฟรีจะ **ลบไฟล์ใน uploads/ เมื่อรีสตาร์ท** รูปที่อัปโหลดจะหายและแสดงรูปแทน (ฐานข้อมูลยังอยู่) — ถ้าต้องการถาวรต้องใช้ disk หรือที่เก็บไฟล์ภายนอก

## การตัดสินใจที่ควรรู้ (ตามที่สเปกให้ตกลงก่อน)
1. **ที่เก็บอาคาร – ไม่แก้ SQL**: เก็บในคอลัมน์ `location_note` เป็นข้อความ `N11 อาคารคณะเทคโนโลยีสารสนเทศ · ชั้น 3 ห้อง 301` (ส่วนหลัง "·" คือช่องบริเวณที่ไม่บังคับ) กรองด้วย `LIKE 'N11 %'` ถ้าอยากให้มีคอลัมน์/ตารางอาคารแยก ต้องแก้ SQL ซึ่งยังไม่ได้ทำ
2. **ล็อกอินด้วยอีเมลอย่างเดียว (ไม่มีรหัสผ่าน) ตามสเปก**: ใครรู้อีเมลของคนอื่นก็ล็อกอินแทนได้ เหมาะกับการสาธิตเท่านั้น ถ้าใช้จริงควรยืนยันอีเมล (ลิงก์/รหัส OTP ทางอีเมล) ซึ่งต้องมี SMTP และตกลงวิธีกันก่อน — ไม่ได้เพิ่มตาราง/คอลัมน์ใด ๆ
3. **ตั้งค่าแจ้งเตือน**: ฐานข้อมูลไม่มีคอลัมน์รองรับ จึงเก็บในเบราว์เซอร์ (เปิด/ปิดตัวเลขบนกระดิ่ง) การแจ้งเตือนยังบันทึกลง DB เสมอ
4. **หลักฐานเพิ่มเติม**: ตาราง `claims` มีช่อง `proof_detail` ช่องเดียว จึงรวมเป็นช่องเดียว
5. **สถานะสมาชิก** ในโปรไฟล์ เป็นป้ายคงที่ (ไม่มีคอลัมน์ในฐานข้อมูล)
6. ผู้ลงประกาศไม่ถูกแสดงชื่อในหน้าสาธารณะ; ข้อมูลติดต่อแสดงเฉพาะในหน้าคำขอตามกติกาข้อ 5.4

## ความปลอดภัยที่ทำไว้
Session แบบ cookie เซ็นลายเซ็น (`user_id` มาจากเซิร์ฟเวอร์เท่านั้น), CSRF token ทุกฟอร์ม, CSP ไม่มี inline script, Parameterized query ทั้งหมด, ตรวจชนิดไฟล์รูปจากไบต์จริง (ไม่รับ SVG), จำกัดขนาด 5MB/รูป, rate limit, ป้องกัน open-redirect
