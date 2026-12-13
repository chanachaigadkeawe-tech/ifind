const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const multer = require('multer');

const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');
const MAX_BYTES = 5 * 1024 * 1024;
// GitHub ไม่เก็บโฟลเดอร์ว่าง จึงสร้าง uploads/ เองตอนเริ่มระบบ (ถ้าไม่มี การอัปโหลดรูปจะ error 500)
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const parser = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 3, fields: 20, fieldSize: 20 * 1024 },
  fileFilter: (req, file, cb) =>
    /^image\/(jpeg|png|webp|gif)$/.test(file.mimetype) ? cb(null, true) : cb(new Error('BAD_TYPE')),
}).array('images', 3);

// ตรวจชนิดไฟล์จากไบต์แรก (ไม่เชื่อ mimetype/นามสกุลที่ผู้ใช้ส่งมา)
function sniffExt(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.slice(0, 4).toString('latin1') === 'GIF8') return 'gif';
  if (buf.slice(0, 4).toString('latin1') === 'RIFF' && buf.slice(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return null;
}

// middleware: อ่าน multipart แล้วเก็บ error ไว้ที่ req.uploadError เพื่อให้หน้าฟอร์มแสดงผลได้
function receiveImages(req, res, next) {
  parser(req, res, (err) => {
    if (err) {
      req.files = [];
      if (err.code === 'LIMIT_FILE_SIZE') req.uploadError = 'ไฟล์รูปแต่ละรูปต้องไม่เกิน 5 MB';
      else if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') req.uploadError = 'แนบรูปได้ไม่เกิน 3 รูป';
      else if (err.message === 'BAD_TYPE') req.uploadError = 'รองรับเฉพาะไฟล์รูป JPG, PNG, WEBP, GIF';
      else req.uploadError = 'อัปโหลดรูปไม่สำเร็จ ลองใหม่อีกครั้ง';
      req.body = req.body || {};
    }
    next();
  });
}

// ตรวจไบต์จริงของทุกไฟล์ → คืน [{buf, ext}] หรือโยนข้อความผิดพลาด
function validateFiles(files) {
  const out = [];
  for (const f of files || []) {
    const ext = sniffExt(f.buffer);
    if (!ext) return { error: 'ไฟล์ที่แนบไม่ใช่รูปภาพที่รองรับ (JPG, PNG, WEBP, GIF)' };
    out.push({ buf: f.buffer, ext });
  }
  return { files: out };
}

async function saveFiles(valid) {
  const saved = [];
  for (const f of valid) {
    const name = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}.${f.ext}`;
    await fs.promises.writeFile(path.join(UPLOAD_DIR, name), f.buf, { flag: 'wx' });
    saved.push(name);
  }
  return saved;
}

async function removeFiles(names) {
  await Promise.all(names.map((n) => fs.promises.unlink(path.join(UPLOAD_DIR, n)).catch(() => {})));
}

module.exports = { UPLOAD_DIR, receiveImages, validateFiles, saveFiles, removeFiles };
