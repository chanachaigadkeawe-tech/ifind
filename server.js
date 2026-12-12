require('dotenv').config();
const path = require('path');
const express = require('express');
const cookieSession = require('cookie-session');
const rateLimit = require('express-rate-limit');

const { BUILDINGS, parseLocation } = require('./config/buildings');
const { thaiDateTime, initial } = require('./lib/format');
const { noticeInfo } = require('./lib/notices');
const { attachUser, csrfCheck } = require('./lib/auth');
const { UPLOAD_DIR } = require('./lib/upload');

const app = express();
const isProd = process.env.NODE_ENV === 'production' || process.env.COOKIE_SECURE === '1';


// หลัง proxy ของ Render/คลาวด์ ต้องเชื่อ X-Forwarded-Proto ไม่งั้น cookie แบบ secure จะไม่ถูกตั้ง (ทำให้ฟอร์มขึ้น 403)
if (process.env.TRUST_PROXY === '1' || isProd) app.set('trust proxy', 1);
app.disable('x-powered-by');
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

if (!process.env.SESSION_SECRET || process.env.SESSION_SECRET.length < 16) {
  console.warn('⚠ ยังไม่ได้ตั้ง SESSION_SECRET (ควรยาวอย่างน้อย 32 ตัวอักษร) — ใช้ค่าชั่วคราวสำหรับทดสอบเท่านั้น');
}

// Security headers (ไม่มี inline script/style จึงตั้ง CSP เข้มได้)
app.use((req, res, next) => {
  res.set({
    'Content-Security-Policy':
      "default-src 'self'; img-src 'self' data: blob:; style-src 'self' https://fonts.googleapis.com; " +
      "font-src https://fonts.gstatic.com; script-src 'self'; form-action 'self'; frame-ancestors 'none'; " +
      "base-uri 'self'; object-src 'none'",
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
  });
  next();
});

app.use(express.urlencoded({ extended: false, limit: '50kb' }));
app.use(
  cookieSession({
    name: 'ifind.sid',
    keys: [process.env.SESSION_SECRET || 'dev-only-secret-change-me-please-0123456789'],
    maxAge: 7 * 24 * 3600 * 1000,
    httpOnly: true,
    sameSite: 'lax',
    // ไม่บังคับ flag Secure: cookie-session จะ "เงียบ" ไม่ตั้งคุกกี้เลยถ้าตรวจไม่เจอว่าเป็น HTTPS ผ่าน proxy (ทำให้ฟอร์มขึ้น 403)
    // Render ให้บริการผ่าน HTTPS เท่านั้นอยู่แล้ว
    secure: process.env.COOKIE_SECURE_STRICT === '1',
  })
);

app.use('/css', express.static(path.join(__dirname, 'public/css')));
app.use('/js', express.static(path.join(__dirname, 'public/js')));
app.use('/img', express.static(path.join(__dirname, 'public/img'), { maxAge: '7d' }));
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '1d', index: false, dotfiles: 'deny' }));

app.use(attachUser);
app.use((req, res, next) => {
  res.locals.buildings = BUILDINGS;
  res.locals.parseLocation = parseLocation;
  res.locals.fmt = thaiDateTime;
  res.locals.initial = initial;
  res.locals.noticeInfo = noticeInfo;
  res.locals.path = req.path;
  res.locals.flash = req.session.flash || null;
  if (req.session.flash) req.session.flash = null;
  next();
});

// POST ที่ไม่ใช่ multipart ตรวจ CSRF ที่นี่ (multipart ตรวจในเส้นทางหลัง multer)
app.use((req, res, next) => {
  if (req.method === 'POST' && !/^multipart\//i.test(req.headers['content-type'] || '')) return csrfCheck(req, res, next);
  next();
});

const limiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: true, legacyHeaders: false });
app.use(limiter);

app.use(require('./routes/auth'));
app.use(require('./routes/posts'));
app.use(require('./routes/claims'));
app.use(require('./routes/account'));

app.use((req, res) => res.status(404).render('error', { code: 404, message: 'ไม่พบหน้าที่ต้องการ' }));

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return;
  res.status(500).render('error', { code: 500, message: 'ระบบขัดข้องชั่วคราว กรุณาลองใหม่อีกครั้ง' });
});

const port = Number(process.env.PORT || 3000);
if (require.main === module) {
  app.listen(port, () => console.log(`iFind พร้อมใช้งานที่ http://localhost:${port}`));
}
module.exports = app;
