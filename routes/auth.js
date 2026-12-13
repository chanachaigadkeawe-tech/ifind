const express = require('express');
const rateLimit = require('express-rate-limit');
const { pool } = require('../config/db');
const { KMUTT_EMAIL, flash } = require('../lib/auth');
const { safeNext } = require('../lib/format');

const { readContactsFromBody, encodeContacts, parseContacts } = require('../lib/contacts');
const router = express.Router();
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => res.status(429).render('error', { code: 429, message: 'ลองหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่' }),
});

function login(req, userId) {
  req.session = { userId, csrf: req.session.csrf }; // เปลี่ยน session ใหม่ทุกครั้งที่ login
}

router.get('/login', (req, res) => {
  if (req.user) return res.redirect('/');
  res.render('login', { error: null, email: '', next: safeNext(req.query.next || '/') });
});

router.post('/login', authLimiter, async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const nextUrl = safeNext(req.body.next || '/');
    if (!KMUTT_EMAIL.test(email)) {
      return res.status(400).render('login', { error: 'กรุณาใช้อีเมลมหาวิทยาลัยที่ลงท้ายด้วย @kmutt.ac.th', email, next: nextUrl });
    }
    const [rows] = await pool.execute('SELECT user_id FROM users WHERE email = ?', [email]);
    if (!rows.length) {
      return res.status(404).render('login', { error: 'ยังไม่พบอีเมลนี้ในระบบ กรุณาสมัครสมาชิกก่อน', email, next: nextUrl });
    }
    login(req, rows[0].user_id);
    res.redirect(nextUrl);
  } catch (e) {
    next(e);
  }
});

router.get('/register', (req, res) => {
  if (req.user) return res.redirect('/');
  res.render('register', { errors: {}, v: {} });
});

router.post('/register', authLimiter, async (req, res, next) => {
  try {
    const v = {
      first_name: String(req.body.first_name || '').trim(),
      last_name: String(req.body.last_name || '').trim(),
      email: String(req.body.email || '').trim().toLowerCase(),
      phone: String(req.body.phone || '').replace(/[\s-]/g, ''),
    };
    const errors = {};
    const c = readContactsFromBody(req.body);
    Object.assign(v, c.v);
    Object.assign(errors, c.errors);
    if (!v.first_name || v.first_name.length > 100) errors.first_name = 'กรุณากรอกชื่อ (ไม่เกิน 100 ตัวอักษร)';
    if (!v.last_name || v.last_name.length > 100) errors.last_name = 'กรุณากรอกนามสกุล (ไม่เกิน 100 ตัวอักษร)';
    if (!KMUTT_EMAIL.test(v.email)) errors.email = 'ใช้ได้เฉพาะอีเมลที่ลงท้ายด้วย @kmutt.ac.th';
    if (!/^0\d{9}$/.test(v.phone)) errors.phone = 'กรอกเบอร์โทร 10 หลัก ขึ้นต้นด้วย 0';

    if (!errors.email) {
      const [dup] = await pool.execute('SELECT 1 FROM users WHERE email = ?', [v.email]);
      if (dup.length) errors.email = 'อีเมลนี้สมัครสมาชิกแล้ว ไปที่หน้าเข้าสู่ระบบได้เลย';
    }
    if (Object.keys(errors).length) return res.status(400).render('register', { errors, v });

    try {
      const [r] = await pool.execute(
        'INSERT INTO users (first_name, last_name, email, phone, contact_note) VALUES (?, ?, ?, ?, ?)',
        [v.first_name, v.last_name, v.email, v.phone, encodeContacts(v)]
      );
      login(req, r.insertId);
      flash(req, 'ok', 'สมัครสมาชิกสำเร็จ ยินดีต้อนรับสู่ iFind');
      res.redirect('/');
    } catch (e) {
      if (e.code === 'ER_DUP_ENTRY') {
        return res.status(400).render('register', { errors: { email: 'อีเมลนี้สมัครสมาชิกแล้ว' }, v });
      }
      throw e;
    }
  } catch (e) {
    next(e);
  }
});

router.post('/logout', (req, res) => {
  req.session = null;
  res.redirect('/login');
});

module.exports = router;
