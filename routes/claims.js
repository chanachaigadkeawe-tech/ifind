const express = require('express');
const { pool } = require('../config/db');
const { requireLogin, flash } = require('../lib/auth');
const { NOTICE } = require('../lib/notices');

const router = express.Router();
router.use(['/claims'], requireLogin);

// ดูคำขอได้เฉพาะ "เจ้าของประกาศ" และ "ผู้ส่งคำขอ" เท่านั้น
async function loadClaim(claimId, userId) {
  const [rows] = await pool.execute(
    `SELECT cl.claim_id, cl.proof_detail, cl.claim_status, cl.claimed_at, cl.user_id AS claimant_id,
            p.post_id, p.post_type, p.title, p.status AS post_status, p.location_note, p.user_id AS owner_id,
            cat.category_name,
            (SELECT i.image_url FROM images i WHERE i.post_id = p.post_id ORDER BY i.image_id LIMIT 1) AS cover
       FROM claims cl JOIN item_posts p ON p.post_id = cl.post_id JOIN categories cat ON cat.category_id = p.category_id
      WHERE cl.claim_id = ?`,
    [claimId]
  );
  const c = rows[0];
  if (!c || (c.claimant_id !== userId && c.owner_id !== userId)) return null;
  return c;
}

router.get('/claims/:id(\\d+)', async (req, res, next) => {
  try {
    const me = req.user.user_id;
    const claim = await loadClaim(req.params.id, me);
    if (!claim) return res.status(404).render('error', { code: 404, message: 'ไม่พบคำขอนี้' });

    // "ตรวจสอบเพิ่มเติมแล้ว" = มี notification ของผู้ส่งคำขอ claim_id นี้ ที่ข้อความตรงกับใน stored procedure
    const [rv] = await pool.execute(
      'SELECT 1 FROM notifications WHERE claim_id = ? AND user_id = ? AND notice = ? LIMIT 1',
      [claim.claim_id, claim.claimant_id, NOTICE.REVIEW]
    );
    const reviewed = rv.length > 0;
    const showContacts = claim.claim_status === 'APPROVED' || (claim.claim_status === 'PENDING' && reviewed);

    const cols = (alias) => `${alias}.user_id, ${alias}.first_name, ${alias}.last_name` + (showContacts ? `, ${alias}.email, ${alias}.phone, ${alias}.contact_note` : '');
    const [[claimant]] = await pool.execute(`SELECT ${cols('u')} FROM users u WHERE u.user_id = ?`, [claim.claimant_id]);
    const [[owner]] = await pool.execute(`SELECT ${cols('u')} FROM users u WHERE u.user_id = ?`, [claim.owner_id]);

    res.render('claim', {
      claim, claimant, owner, reviewed, showContacts,
      isOwner: claim.owner_id === me,
      canAct: claim.owner_id === me && claim.claim_status === 'PENDING' && claim.post_status === 'OPEN',
    });
  } catch (e) { next(e); }
});

// เรียก stored procedure ด้วย user_id จาก session (ไม่รับจากฟอร์ม) แล้วแสดงข้อความจากฐานข้อมูลเมื่อไม่ผ่านเงื่อนไข
const ACTIONS = {
  review: ['sp_review_claim', 'ส่งการตรวจสอบเพิ่มเติมแล้ว ข้อมูลติดต่อของทั้งสองฝ่ายแสดงในหน้านี้'],
  approve: ['sp_approve_claim', 'อนุมัติคำขอแล้ว ประกาศนี้ปิดเรียบร้อย'],
  reject: ['sp_reject_claim', 'ปฏิเสธคำขอแล้ว'],
};

router.post('/claims/:id(\\d+)/:action(review|approve|reject)', async (req, res, next) => {
  const claimId = Number(req.params.id);
  const [proc, okMsg] = ACTIONS[req.params.action];
  try {
    const claim = await loadClaim(claimId, req.user.user_id);
    if (!claim || claim.owner_id !== req.user.user_id) {
      return res.status(403).render('error', { code: 403, message: 'เฉพาะเจ้าของประกาศเท่านั้นที่จัดการคำขอนี้ได้' });
    }
    try {
      await pool.execute(`CALL ${proc}(?, ?)`, [claimId, req.user.user_id]); // proc มาจากตารางคงที่ด้านบน ไม่ใช่ input ผู้ใช้
      flash(req, 'ok', okMsg);
    } catch (e) {
      if (e.sqlState === '45000') flash(req, 'err', e.sqlMessage || e.message);
      else throw e;
    }
    res.redirect(`/claims/${claimId}`);
  } catch (e) { next(e); }
});

// ผู้ส่งคำขอลบคำขอของตัวเองได้ (เฉพาะที่ยังรอตรวจสอบ หรือถูกปฏิเสธแล้ว) คำขอที่อนุมัติแล้วเป็นหลักฐานของประกาศที่ปิด จึงไม่ให้ลบ
router.post('/claims/:id(\\d+)/delete', async (req, res, next) => {
  try {
    const claim = await loadClaim(Number(req.params.id), req.user.user_id);
    if (!claim || claim.claimant_id !== req.user.user_id) {
      return res.status(403).render('error', { code: 403, message: 'ลบได้เฉพาะคำขอของตัวเอง' });
    }
    if (claim.claim_status === 'APPROVED') {
      flash(req, 'err', 'คำขอที่อนุมัติแล้วลบไม่ได้');
      return res.redirect(`/claims/${claim.claim_id}`);
    }
    await pool.execute('DELETE FROM claims WHERE claim_id = ? AND user_id = ? AND claim_status <> ?', [claim.claim_id, req.user.user_id, 'APPROVED']);
    flash(req, 'ok', 'ลบคำขอแล้ว');
    res.redirect('/my/claims');
  } catch (e) { next(e); }
});

module.exports = router;
