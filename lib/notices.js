// ข้อความแจ้งเตือนต้องตรงกับที่ trigger / stored procedure ใน SQL สร้าง (ใช้เทียบด้วยข้อความตรง ๆ)
const NOTICE = {
  NEW_CLAIM: 'มีคนยื่นคำขอเคลมสิ่งของของคุณ',
  REVIEW: 'เจ้าของโพสต์ขอตรวจสอบเพิ่มเติม ดูช่องทางติดต่อได้ที่หน้าคำขอ',
  APPROVED: 'คำขอเคลมของคุณได้รับการอนุมัติแล้ว',
  REJECTED: 'คำขอเคลมของคุณถูกปฏิเสธ',
  AUTO_REJECTED: 'คำขอเคลมของคุณถูกปฏิเสธ (สิ่งของถูกส่งคืนเจ้าของแล้ว)',
};

const META = new Map([
  [NOTICE.NEW_CLAIM, { title: 'มีคำขอใหม่ในประกาศของคุณ', tone: 'info' }],
  [NOTICE.REVIEW, { title: 'เจ้าของประกาศขอตรวจสอบเพิ่มเติม', tone: 'info' }],
  [NOTICE.APPROVED, { title: 'คำขอของคุณได้รับการอนุมัติ', tone: 'good' }],
  [NOTICE.REJECTED, { title: 'คำขอของคุณถูกปฏิเสธ', tone: 'bad' }],
  [NOTICE.AUTO_REJECTED, { title: 'คำขอถูกปฏิเสธอัตโนมัติ', tone: 'bad' }],
]);

function noticeInfo(text) {
  return META.get(text) || { title: 'การแจ้งเตือน', tone: 'info' };
}

module.exports = { NOTICE, noticeInfo };
