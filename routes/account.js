const express = require('express');
const { pool } = require('../config/db');
const { requireLogin, flash } = require('../lib/auth');

const { readContactsFromBody, encodeContacts, parseContacts } = require('../lib/contacts');
const router = express.Router();
router.use(['/notifications', '/api', '/profile', '/my', '/settings'], requireLogin);

// ---------- แจ้งเตือน ----------
router.get('/notifications', async (req, res, next) => {
  try {
    const [items] = await pool.execute(
      `SELECT n.notification_id, n.notice, n.is_read, n.notified_at, n.claim_id, p.title AS post_title
         FROM notifications n
         LEFT JOIN claims c ON c.claim_id = n.claim_id
         LEFT JOIN item_posts p ON p.post_id = c.post_id
        WHERE n.user_id = ? ORDER BY n.notified_at DESC, n.notification_id DESC LIMIT 100`,
      [req.user.user_id]
    );
    res.render('notifications', { items });
  } catch (e) { next(e); }
});

// กดแจ้งเตือน → ตั้ง is_read = TRUE แล้วไปหน้าคำขอที่เกี่ยวข้อง
router.get('/notifications/:id(\\d+)/go', async (req, res, next) => {
  try {
    const [rows] = await pool.execute('SELECT claim_id FROM notifications WHERE notification_id = ? AND user_id = ?', [req.params.id, req.user.user_id]);
    if (!rows.length) return res.redirect('/notifications');
    await pool.execute('UPDATE notifications SET is_read = TRUE WHERE notification_id = ? AND user_id = ?', [req.params.id, req.user.user_id]);
    res.redirect(rows[0].claim_id ? `/claims/${rows[0].claim_id}` : '/notifications');
  } catch (e) { next(e); }
});

router.post('/notifications/read-all', async (req, res, next) => {
  try {
    await pool.execute('UPDATE notifications SET is_read = TRUE WHERE user_id = ? AND is_read = FALSE', [req.user.user_id]);
    res.redirect('/notifications');
  } catch (e) { next(e); }
});

router.get('/api/unread-count', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ count: res.locals.unread });
});

// ---------- โปรไฟล์ ----------
router.get('/profile', (req, res) => res.render('profile'));

// ---------- ประกาศของฉัน ----------
router.get('/my', async (req, res, next) => {
  try {
    const type = ['LOST', 'FOUND'].includes(req.query.type) ? req.query.type : '';
    const [[s]] = await pool.execute(
      `SELECT COUNT(*) AS total, COALESCE(SUM(status='OPEN'),0) AS open_n, COALESCE(SUM(status='RESOLVED'),0) AS done_n,
              COALESCE(SUM(post_type='LOST'),0) AS lost_n, COALESCE(SUM(post_type='FOUND'),0) AS found_n
         FROM item_posts WHERE user_id = ?`,
      [req.user.user_id]
    );
    const [posts] = await pool.execute(
      `SELECT p.post_id, p.post_type, p.title, p.status, p.location_note, p.created_at,
              (SELECT i.image_url FROM images i WHERE i.post_id = p.post_id ORDER BY i.image_id LIMIT 1) AS cover,
              (SELECT COUNT(*) FROM claims c WHERE c.post_id = p.post_id AND c.claim_status = 'PENDING') AS pending_n
         FROM item_posts p WHERE p.user_id = ? ${type ? 'AND p.post_type = ?' : ''}
        ORDER BY p.created_at DESC, p.post_id DESC`,
      type ? [req.user.user_id, type] : [req.user.user_id]
    );
    res.render('my', { posts, stats: s, type });
  } catch (e) { next(e); }
});

router.get('/my/claims', async (req, res, next) => {
  try {
    const [claims] = await pool.execute(
      `SELECT c.claim_id, c.claim_status, c.claimed_at, p.post_id, p.title, p.post_type,
              (SELECT i.image_url FROM images i WHERE i.post_id = p.post_id ORDER BY i.image_id LIMIT 1) AS cover
         FROM claims c JOIN item_posts p ON p.post_id = c.post_id
        WHERE c.user_id = ? ORDER BY c.claimed_at DESC, c.claim_id DESC`,
      [req.user.user_id]
    );
    res.render('my-claims', { claims });
  } catch (e) { next(e); }
});

// ---------- ตั้งค่า ----------
router.get('/settings', (req, res) => res.render('settings', { errors: {}, v: Object.assign({}, req.user, parseContacts(req.user.contact_note)) }));

router.post('/settings', async (req, res, next) => {
  try {
    const v = {
      first_name: String(req.body.first_name || '').trim(),
      last_name: String(req.body.last_name || '').trim(),
      phone: String(req.body.phone || '').replace(/[\s-]/g, ''),
    };
    const errors = {};
    const c = readContactsFromBody(req.body);
    Object.assign(v, c.v);
    Object.assign(errors, c.errors);
    if (!v.first_name || v.first_name.length > 100) errors.first_name = 'กรุณากรอกชื่อ (ไม่เกิน 100 ตัวอักษร)';
    if (!v.last_name || v.last_name.length > 100) errors.last_name = 'กรุณากรอกนามสกุล (ไม่เกิน 100 ตัวอักษร)';
    if (!/^0\d{9}$/.test(v.phone)) errors.phone = 'กรอกเบอร์โทร 10 หลัก ขึ้นต้นด้วย 0';
    if (Object.keys(errors).length) return res.status(400).render('settings', { errors, v });

    await pool.execute('UPDATE users SET first_name = ?, last_name = ?, phone = ?, contact_note = ? WHERE user_id = ?', [
      v.first_name, v.last_name, v.phone, encodeContacts(v), req.user.user_id,
    ]);
    flash(req, 'ok', 'บันทึกข้อมูลแล้ว');
    res.redirect('/settings');
  } catch (e) { next(e); }
});

module.exports = router;
