const crypto = require('crypto');
const { pool } = require('../config/db');
const { safeNext } = require('./format');

const KMUTT_EMAIL = /^[A-Za-z0-9._%+\-]{1,64}@kmutt\.ac\.th$/i;

// โหลดผู้ใช้จาก session ทุกคำขอ (user_id มาจาก session ฝั่งเซิร์ฟเวอร์เท่านั้น)
async function attachUser(req, res, next) {
  try {
    if (!req.session.csrf) req.session.csrf = crypto.randomBytes(24).toString('hex');
    res.locals.csrfToken = req.session.csrf;
    res.locals.me = null;
    res.locals.unread = 0;
    req.user = null;
    if (req.session.userId) {
      const [rows] = await pool.execute(
        'SELECT user_id, first_name, last_name, email, phone, contact_note FROM users WHERE user_id = ?',
        [req.session.userId]
      );
      if (rows.length) {
        req.user = rows[0];
        res.locals.me = rows[0];
        const [c] = await pool.execute('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND is_read = FALSE', [
          rows[0].user_id,
        ]);
        res.locals.unread = c[0].n;
      } else {
        req.session = null; // ผู้ใช้ถูกลบ → ล้างเซสชัน
        req.session = { csrf: crypto.randomBytes(24).toString('hex') };
        res.locals.csrfToken = req.session.csrf;
      }
    }
    next();
  } catch (e) {
    next(e);
  }
}

function requireLogin(req, res, next) {
  if (req.user) return next();
  if (req.method === 'GET') return res.redirect('/login?next=' + encodeURIComponent(safeNext(req.originalUrl)));
  return res.redirect('/login');
}

function sameToken(a, b) {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
}

// ตรวจ CSRF token ของทุกฟอร์ม POST (ฟอร์มอัปโหลดไฟล์เรียกซ้ำหลัง multer อ่าน body แล้ว)
function csrfCheck(req, res, next) {
  if (sameToken(req.body && req.body._csrf, req.session && req.session.csrf)) return next();
  res.status(403);
  return res.render('error', { code: 403, message: 'ฟอร์มหมดอายุหรือไม่ถูกต้อง กรุณากลับไปโหลดหน้าใหม่แล้วลองอีกครั้ง' });
}

function flash(req, type, text) {
  req.session.flash = { type, text };
}

module.exports = { KMUTT_EMAIL, attachUser, requireLogin, csrfCheck, flash };
