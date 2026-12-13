const express = require('express');
const { pool } = require('../config/db');
const { byCode, encodeLocation } = require('../config/buildings');
const { requireLogin, csrfCheck, flash } = require('../lib/auth');
const { receiveImages, validateFiles, saveFiles, removeFiles } = require('../lib/upload');

const router = express.Router();
const PAGE_SIZE = 12;

async function categories() {
  const [rows] = await pool.execute('SELECT category_id, category_name FROM categories ORDER BY category_id');
  return rows;
}

const escapeLike = (s) => s.replace(/[\\%_]/g, (c) => '\\' + c);

// ---------- หน้าแรก ----------
router.get('/', async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim().slice(0, 100);
    const type = ['LOST', 'FOUND'].includes(req.query.type) ? req.query.type : '';
    const building = byCode.has(req.query.building) ? req.query.building : '';
    const status = ['OPEN', 'RESOLVED'].includes(req.query.status) ? req.query.status : '';
    const cats = await categories();
    const category = cats.some((c) => String(c.category_id) === String(req.query.category)) ? Number(req.query.category) : 0;
    const page = Math.max(1, Math.min(1000, parseInt(req.query.page, 10) || 1));

    const where = [];
    const params = [];
    if (q) { where.push("p.title LIKE CONCAT('%', ?, '%')"); params.push(escapeLike(q)); }
    if (type) { where.push('p.post_type = ?'); params.push(type); }
    if (building) { where.push("p.location_note LIKE CONCAT(?, ' %')"); params.push(building); } // เว้นวรรคกัน N1 ชน N11
    if (status) { where.push('p.status = ?'); params.push(status); }
    if (category) { where.push('p.category_id = ?'); params.push(category); }
    const W = where.length ? 'WHERE ' + where.join(' AND ') : '';

    const [[{ total }]] = await pool.execute(`SELECT COUNT(*) AS total FROM item_posts p ${W}`, params);
    const offset = (page - 1) * PAGE_SIZE;
    const [posts] = await pool.execute(
      `SELECT p.post_id, p.post_type, p.title, p.location_note, p.status, p.created_at, c.category_name,
              (SELECT i.image_url FROM images i WHERE i.post_id = p.post_id ORDER BY i.image_id LIMIT 1) AS cover
         FROM item_posts p JOIN categories c ON c.category_id = p.category_id
         ${W} ORDER BY p.created_at DESC, p.post_id DESC LIMIT ${PAGE_SIZE} OFFSET ${offset}`,
      params
    );
    const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const qs = new URLSearchParams();
    if (q) qs.set('q', q);
    if (type) qs.set('type', type);
    if (building) qs.set('building', building);
    if (status) qs.set('status', status);
    if (category) qs.set('category', category);
    res.render('home', { posts, total, page, pages, qs: qs.toString(), f: { q, type, building, status, category }, cats });
  } catch (e) { next(e); }
});

// ---------- รายละเอียดประกาศ ----------
router.get('/posts/:id(\\d+)', async (req, res, next) => {
  try {
    const [rows] = await pool.execute(
      `SELECT p.*, c.category_name FROM item_posts p JOIN categories c ON c.category_id = p.category_id WHERE p.post_id = ?`,
      [req.params.id]
    );
    if (!rows.length) return res.status(404).render('error', { code: 404, message: 'ไม่พบประกาศนี้' });
    const post = rows[0];
    const [images] = await pool.execute('SELECT image_id, image_url FROM images WHERE post_id = ? ORDER BY image_id', [post.post_id]);
    const isOwner = !!req.user && req.user.user_id === post.user_id;
    let claims = [];
    let myClaim = null;
    if (isOwner) {
      [claims] = await pool.execute(
        `SELECT cl.claim_id, cl.claim_status, cl.claimed_at, u.first_name, u.last_name
           FROM claims cl JOIN users u ON u.user_id = cl.user_id WHERE cl.post_id = ? ORDER BY cl.claimed_at DESC, cl.claim_id DESC`,
        [post.post_id]
      );
    } else if (req.user) {
      const [mine] = await pool.execute(
        'SELECT claim_id, claim_status FROM claims WHERE post_id = ? AND user_id = ? ORDER BY claim_id DESC LIMIT 1',
        [post.post_id, req.user.user_id]
      );
      myClaim = mine[0] || null;
    }
    res.render('item', { post, images, isOwner, claims, myClaim, errors: null, proof: '' });
  } catch (e) { next(e); }
});

// ---------- ส่งคำขอ ----------
router.post('/posts/:id(\\d+)/claims', requireLogin, async (req, res, next) => {
  try {
    const proof = String(req.body.proof_detail || '').trim();
    const postId = Number(req.params.id);
    if (!proof || proof.length > 2000) {
      flash(req, 'err', 'กรุณากรอกรายละเอียดยืนยัน (ไม่เกิน 2,000 ตัวอักษร)');
      return res.redirect(`/posts/${postId}#claim-form`);
    }
    try {
      // user_id มาจาก session เท่านั้น; ตรวจเงื่อนไขอื่นด้วย trigger trg_claim_validate
      const [r] = await pool.execute('INSERT INTO claims (proof_detail, user_id, post_id) VALUES (?, ?, ?)', [proof, req.user.user_id, postId]);
      flash(req, 'ok', 'ส่งคำขอเรียบร้อยแล้ว รอเจ้าของประกาศตรวจสอบ');
      return res.redirect(`/claims/${r.insertId}`);
    } catch (e) {
      if (e.sqlState === '45000') {
        flash(req, 'err', e.sqlMessage || e.message);
        return res.redirect(`/posts/${postId}`);
      }
      if (e.code === 'ER_NO_REFERENCED_ROW_2') return res.status(404).render('error', { code: 404, message: 'ไม่พบประกาศนี้' });
      throw e;
    }
  } catch (e) { next(e); }
});

// ---------- ลบประกาศ (เฉพาะเจ้าของ) ----------
router.post('/posts/:id(\\d+)/delete', requireLogin, async (req, res, next) => {
  try {
    const [rows] = await pool.execute('SELECT user_id FROM item_posts WHERE post_id = ?', [req.params.id]);
    if (!rows.length) return res.status(404).render('error', { code: 404, message: 'ไม่พบประกาศนี้' });
    if (rows[0].user_id !== req.user.user_id) {
      return res.status(403).render('error', { code: 403, message: 'ลบได้เฉพาะประกาศของตัวเอง' });
    }
    const [imgs] = await pool.execute('SELECT image_url FROM images WHERE post_id = ?', [req.params.id]);
    // images / claims ถูกลบตาม (ON DELETE CASCADE), notifications ที่อ้างคำขอนั้นจะเหลืออยู่แต่ claim_id = NULL
    await pool.execute('DELETE FROM item_posts WHERE post_id = ? AND user_id = ?', [req.params.id, req.user.user_id]);
    await removeFiles(imgs.map((i) => i.image_url).filter((u) => /^\/uploads\/[\w.-]+$/.test(u)).map((u) => u.slice('/uploads/'.length)));
    flash(req, 'ok', 'ลบประกาศแล้ว');
    res.redirect('/my');
  } catch (e) { next(e); }
});

// ---------- ฟอร์มลงประกาศ ----------
const TYPES = { lost: 'LOST', found: 'FOUND' };

router.get('/report/:type(lost|found)', requireLogin, async (req, res, next) => {
  try {
    res.render('report', { kind: req.params.type, cats: await categories(), errors: {}, v: {} });
  } catch (e) { next(e); }
});

router.post('/report/:type(lost|found)', requireLogin, receiveImages, csrfCheck, async (req, res, next) => {
  const kind = req.params.type;
  const postType = TYPES[kind];
  let savedNames = [];
  let conn;
  try {
    const cats = await categories();
    const v = {
      title: String(req.body.title || '').trim(),
      category_id: String(req.body.category_id || ''),
      building: String(req.body.building || ''),
      area: String(req.body.area || '').trim(),
      description: String(req.body.description || '').trim(),
    };
    const errors = {};
    if (req.uploadError) errors.images = req.uploadError;
    if (!v.title || v.title.length > 200) errors.title = 'กรุณากรอกชื่อสิ่งของ (ไม่เกิน 200 ตัวอักษร)';
    if (!cats.some((c) => String(c.category_id) === v.category_id)) errors.category_id = 'กรุณาเลือกหมวดหมู่';
    if (!byCode.has(v.building)) errors.building = kind === 'lost' ? 'กรุณาเลือกอาคารที่คาดว่าทำหาย' : 'กรุณาเลือกอาคารที่พบ';
    if (v.area.length > 150) errors.area = 'ระบุบริเวณได้ไม่เกิน 150 ตัวอักษร';
    if (v.description.length > 5000) errors.description = 'รายละเอียดยาวเกินไป';

    let valid = [];
    if (!errors.images) {
      const r = validateFiles(req.files);
      if (r.error) errors.images = r.error;
      else valid = r.files;
    }
    if (!errors.images) {
      if (postType === 'FOUND' && valid.length < 1) errors.images = 'แจ้งพบของต้องแนบรูปอย่างน้อย 1 รูป';
      if (valid.length > 3) errors.images = 'แนบรูปได้ไม่เกิน 3 รูป';
    }
    if (Object.keys(errors).length) return res.status(400).render('report', { kind, cats, errors, v });

    conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [r] = await conn.execute(
        'INSERT INTO item_posts (post_type, title, description, location_note, user_id, category_id) VALUES (?, ?, ?, ?, ?, ?)',
        [postType, v.title, v.description, encodeLocation(v.building, v.area), req.user.user_id, Number(v.category_id)]
      );
      savedNames = await saveFiles(valid);
      for (const n of savedNames) {
        await conn.execute('INSERT INTO images (image_url, post_id) VALUES (?, ?)', [`/uploads/${n}`, r.insertId]);
      }
      await conn.commit();
      flash(req, 'ok', 'ลงประกาศเรียบร้อยแล้ว');
      res.redirect(`/posts/${r.insertId}`);
    } catch (e) {
      await conn.rollback().catch(() => {});
      await removeFiles(savedNames);
      if (e.sqlState === '45000') {
        errors.images = e.sqlMessage;
        return res.status(400).render('report', { kind, cats, errors, v });
      }
      throw e;
    }
  } catch (e) {
    next(e);
  } finally {
    if (conn) conn.release();
  }
});

module.exports = router;
