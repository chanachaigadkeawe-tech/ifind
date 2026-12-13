// ข้อมูลตัวอย่างสำหรับทดสอบ/พรีเซนต์: npm run seed  (ข้ามถ้ามีผู้ใช้อยู่แล้ว)
const { pool } = require('../config/db');
const { encodeLocation } = require('../config/buildings');

(async () => {
  const [[{ n }]] = await pool.query('SELECT COUNT(*) n FROM users');
  if (n > 0) { console.log('มีข้อมูลผู้ใช้อยู่แล้ว — ข้ามการ seed'); return pool.end(); }

  const users = [
    ['สมศรี', 'ทดสอบหนึ่ง', 'demo1@kmutt.ac.th', '0811111111', 'Line ID: demo1_line\nInstagram: demo1.ig'],
    ['สมชาย', 'ทดสอบสอง', 'demo2@kmutt.ac.th', '0822222222', null],
    ['มาลี', 'ทดสอบสาม', 'demo3@kmutt.ac.th', '0833333333', 'Line ID: demo3_line\nFacebook: Demo Three'],
  ];
  const ids = [];
  for (const u of users) {
    const [r] = await pool.execute('INSERT INTO users (first_name,last_name,email,phone,contact_note) VALUES (?,?,?,?,?)', u);
    ids.push(r.insertId);
  }
  const posts = [
    ['FOUND', 'บัตรนักศึกษาสีส้ม', 'พบบัตรนักศึกษา วางอยู่บนโต๊ะ', 'N10', 'ชั้น 2 โซนอ่านหนังสือ', ids[0], 2, ['card']],
    ['FOUND', 'กระเป๋าสะพายสีน้ำตาล', 'มีซิปสองช่อง ไม่มีของข้างใน', 'N11', 'หน้าลิฟต์ ชั้น 1', ids[0], 1, ['bag']],
    ['LOST', 'โทรศัพท์ สีดำ เคสใส', 'หายระหว่างเรียน คาบบ่าย', 'N17', 'ห้อง 301', ids[1], 3, ['phone']],
    ['LOST', 'พวงกุญแจห้องพัก', 'พวงกุญแจมีตุ๊กตาสีส้มห้อยอยู่', 'S14', '', ids[1], 5, []],
    ['FOUND', 'พวงกุญแจ', 'เจอที่โรงอาหาร', 'S2', '', ids[2], 5, ['key']],
  ];
  const postIds = [];
  for (const [t, title, d, b, area, uid, cat, imgs] of posts) {
    const [r] = await pool.execute(
      'INSERT INTO item_posts (post_type,title,description,location_note,user_id,category_id) VALUES (?,?,?,?,?,?)',
      [t, title, d, encodeLocation(b, area), uid, cat]
    );
    postIds.push(r.insertId);
    for (const i of imgs) await pool.execute('INSERT INTO images (image_url, post_id) VALUES (?,?)', [`/img/sample-${i}.svg`, r.insertId]);
  }
  // คำขอตัวอย่าง: trigger จะสร้างแจ้งเตือนถึงเจ้าของประกาศให้เอง
  await pool.execute('INSERT INTO claims (proof_detail,user_id,post_id) VALUES (?,?,?)', ['บัตรเป็นของฉัน มีสติ๊กเกอร์ดาวที่มุมบัตร', ids[1], postIds[0]]);
  console.log('เพิ่มข้อมูลตัวอย่างแล้ว — ล็อกอินทดสอบด้วย demo1@kmutt.ac.th / demo2@kmutt.ac.th / demo3@kmutt.ac.th');
  await pool.end();
})().catch((e) => { console.error(e); process.exit(1); });
