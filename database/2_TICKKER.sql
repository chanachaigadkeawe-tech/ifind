-- ============================================================
-- TRIGGERS
-- ============================================================

DELIMITER //


-- ------------------------------------------------------------
-- TRIGGER 1: ตรวจสอบคำขอก่อนบันทึก
-- ------------------------------------------------------------

CREATE TRIGGER trg_claim_validate
BEFORE INSERT ON claims
FOR EACH ROW
BEGIN
    DECLARE v_owner INT DEFAULT NULL;
    DECLARE v_status VARCHAR(10) DEFAULT NULL;

    -- ตรวจสอบและล็อกโพสต์
    SELECT user_id, status
    INTO v_owner, v_status
    FROM item_posts
    WHERE post_id = NEW.post_id
    FOR UPDATE;

    -- ตรวจสอบว่าโพสต์มีอยู่จริง
    IF v_owner IS NULL THEN
        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'ไม่พบโพสต์นี้';
    END IF;

    -- ห้ามเจ้าของโพสต์ยื่นคำขอของตัวเอง
    IF v_owner = NEW.user_id THEN
        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT =
            'ไม่สามารถยื่นคำขอกับโพสต์ของตัวเองได้';
    END IF;

    -- รับคำขอเฉพาะโพสต์ที่ยัง OPEN
    IF v_status <> 'OPEN' THEN
        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT =
            'โพสต์นี้จบเคสแล้ว ไม่รับคำขอเพิ่ม';
    END IF;

    -- ป้องกันคำขอ PENDING ซ้ำจากผู้ใช้คนเดิม
    IF EXISTS (
        SELECT 1
        FROM claims
        WHERE post_id = NEW.post_id
          AND user_id = NEW.user_id
          AND claim_status = 'PENDING'
    ) THEN
        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT =
            'คุณมีคำขอที่รอตรวจสอบในโพสต์นี้อยู่แล้ว';
    END IF;
END //


-- ------------------------------------------------------------
-- TRIGGER 2: แจ้งเตือนเจ้าของเมื่อมีคำขอใหม่
-- ------------------------------------------------------------

CREATE TRIGGER trg_claim_created
AFTER INSERT ON claims
FOR EACH ROW
BEGIN
    INSERT INTO notifications
        (notice, user_id, claim_id)

    SELECT
        'มีคนยื่นคำขอเคลมสิ่งของของคุณ',
        p.user_id,
        NEW.claim_id

    FROM item_posts p
    WHERE p.post_id = NEW.post_id;
END //


-- ------------------------------------------------------------
-- TRIGGER 3: จำกัดรูปภาพไม่เกิน 3 รูปต่อโพสต์
-- ใช้กับทั้ง LOST และ FOUND
-- ------------------------------------------------------------

CREATE TRIGGER trg_images_max3
BEFORE INSERT ON images
FOR EACH ROW
BEGIN
    DECLARE v_post_id INT DEFAULT NULL;
    DECLARE v_img_count INT DEFAULT 0;

    -- ล็อกโพสต์ก่อนเพิ่มรูป
    SELECT post_id
    INTO v_post_id
    FROM item_posts
    WHERE post_id = NEW.post_id
    FOR UPDATE;

    IF v_post_id IS NULL THEN
        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'ไม่พบโพสต์นี้';
    END IF;

    -- นับจำนวนรูปภาพเดิม
    SELECT COUNT(*)
    INTO v_img_count
    FROM images
    WHERE post_id = NEW.post_id;

    IF v_img_count >= 3 THEN
        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT =
            'แต่ละโพสต์แนบรูปได้ไม่เกิน 3 รูป';
    END IF;
END //


-- ------------------------------------------------------------
-- TRIGGER 4: ป้องกันการย้ายรูปแล้วเกิน 3 รูป
-- ------------------------------------------------------------

CREATE TRIGGER trg_images_max3_update
BEFORE UPDATE ON images
FOR EACH ROW
BEGIN
    DECLARE v_post_id INT DEFAULT NULL;
    DECLARE v_img_count INT DEFAULT 0;

    -- ตรวจสอบเฉพาะกรณีเปลี่ยนโพสต์
    IF NEW.post_id <> OLD.post_id THEN

        -- ล็อกโพสต์ปลายทาง
        SELECT post_id
        INTO v_post_id
        FROM item_posts
        WHERE post_id = NEW.post_id
        FOR UPDATE;

        IF v_post_id IS NULL THEN
            SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'ไม่พบโพสต์ปลายทาง';
        END IF;

        -- นับรูปภาพในโพสต์ปลายทาง
        SELECT COUNT(*)
        INTO v_img_count
        FROM images
        WHERE post_id = NEW.post_id;

        IF v_img_count >= 3 THEN
            SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT =
                'โพสต์ปลายทางมีรูปครบ 3 รูปแล้ว';
        END IF;

    END IF;
END //


-- ============================================================
-- STORED PROCEDURES
-- ============================================================


-- ------------------------------------------------------------
-- PROCEDURE 1: ตรวจสอบเพิ่มเติม
-- เจ้าของโพสต์เป็นผู้เรียกใช้
-- ------------------------------------------------------------

CREATE PROCEDURE sp_review_claim(
    IN p_claim_id INT,
    IN p_owner_id INT
)
BEGIN
    DECLARE v_post_id INT DEFAULT NULL;
    DECLARE v_owner INT DEFAULT NULL;
    DECLARE v_post_status VARCHAR(10) DEFAULT NULL;
    DECLARE v_claimant INT DEFAULT NULL;
    DECLARE v_claim_status VARCHAR(10) DEFAULT NULL;

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    START TRANSACTION;

    -- ค้นหาโพสต์ที่เกี่ยวข้องกับคำขอ
    SELECT post_id
    INTO v_post_id
    FROM claims
    WHERE claim_id = p_claim_id;

    IF v_post_id IS NULL THEN
        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'ไม่พบคำขอนี้';
    END IF;

    -- ล็อกโพสต์และตรวจสอบเจ้าของ
    SELECT user_id, status
    INTO v_owner, v_post_status
    FROM item_posts
    WHERE post_id = v_post_id
    FOR UPDATE;

    -- ล็อกและตรวจสอบคำขอ
    SELECT user_id, claim_status
    INTO v_claimant, v_claim_status
    FROM claims
    WHERE claim_id = p_claim_id
      AND post_id = v_post_id
    FOR UPDATE;

    IF v_owner IS NULL
       OR v_owner <> p_owner_id
       OR v_claimant IS NULL
       OR v_claim_status <> 'PENDING'
       OR v_post_status <> 'OPEN' THEN

        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT =
            'ไม่พบคำขอ คุณไม่ใช่เจ้าของโพสต์ หรือคำขอถูกดำเนินการแล้ว';
    END IF;

    -- ตรวจสอบว่าเคยกดตรวจสอบเพิ่มเติมแล้วหรือไม่
    IF EXISTS (
        SELECT 1
        FROM notifications
        WHERE claim_id = p_claim_id
          AND user_id = v_claimant
          AND notice =
            'เจ้าของโพสต์ขอตรวจสอบเพิ่มเติม ดูช่องทางติดต่อได้ที่หน้าคำขอ'
    ) THEN

        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT =
            'คำขอนี้ถูกกดตรวจสอบเพิ่มเติมไปแล้ว';
    END IF;

    -- แจ้งเตือนผู้ยื่นคำขอ
    INSERT INTO notifications
        (notice, user_id, claim_id)
    VALUES (
        'เจ้าของโพสต์ขอตรวจสอบเพิ่มเติม ดูช่องทางติดต่อได้ที่หน้าคำขอ',
        v_claimant,
        p_claim_id
    );

    COMMIT;
END //


-- ------------------------------------------------------------
-- PROCEDURE 2: อนุมัติคำขอ
-- ต้องผ่านการตรวจสอบเพิ่มเติมก่อน
-- ------------------------------------------------------------

CREATE PROCEDURE sp_approve_claim(
    IN p_claim_id INT,
    IN p_owner_id INT
)
BEGIN
    DECLARE v_post_id INT DEFAULT NULL;
    DECLARE v_owner INT DEFAULT NULL;
    DECLARE v_post_status VARCHAR(10) DEFAULT NULL;
    DECLARE v_claimant INT DEFAULT NULL;
    DECLARE v_claim_status VARCHAR(10) DEFAULT NULL;

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    START TRANSACTION;

    -- ค้นหาโพสต์ของคำขอ
    SELECT post_id
    INTO v_post_id
    FROM claims
    WHERE claim_id = p_claim_id;

    IF v_post_id IS NULL THEN
        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'ไม่พบคำขอนี้';
    END IF;

    -- ล็อกโพสต์ก่อนดำเนินการ
    SELECT user_id, status
    INTO v_owner, v_post_status
    FROM item_posts
    WHERE post_id = v_post_id
    FOR UPDATE;

    -- ล็อกคำขอ
    SELECT user_id, claim_status
    INTO v_claimant, v_claim_status
    FROM claims
    WHERE claim_id = p_claim_id
      AND post_id = v_post_id
    FOR UPDATE;

    -- ตรวจสอบสิทธิ์และสถานะ
    IF v_owner IS NULL
       OR v_owner <> p_owner_id
       OR v_claimant IS NULL
       OR v_claim_status <> 'PENDING'
       OR v_post_status <> 'OPEN' THEN

        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT =
            'ไม่พบคำขอ คุณไม่ใช่เจ้าของโพสต์ หรือคำขอถูกดำเนินการแล้ว';
    END IF;

    -- ต้องผ่านการตรวจสอบเพิ่มเติมก่อน
    IF NOT EXISTS (
        SELECT 1
        FROM notifications
        WHERE claim_id = p_claim_id
          AND user_id = v_claimant
          AND notice =
            'เจ้าของโพสต์ขอตรวจสอบเพิ่มเติม ดูช่องทางติดต่อได้ที่หน้าคำขอ'
    ) THEN

        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT =
            'กรุณากดตรวจสอบเพิ่มเติมและตรวจสอบหลักฐานก่อนอนุมัติ';
    END IF;

    -- แจ้งเตือนผู้ยื่นคำขออื่นที่ยังรออยู่
    INSERT INTO notifications
        (notice, user_id, claim_id)

    SELECT
        'คำขอเคลมของคุณถูกปฏิเสธ (สิ่งของถูกส่งคืนเจ้าของแล้ว)',
        user_id,
        claim_id

    FROM claims
    WHERE post_id = v_post_id
      AND claim_id <> p_claim_id
      AND claim_status = 'PENDING';

    -- ปฏิเสธคำขออื่นในโพสต์เดียวกัน
    UPDATE claims
    SET claim_status = 'REJECTED'
    WHERE post_id = v_post_id
      AND claim_id <> p_claim_id
      AND claim_status = 'PENDING';

    -- อนุมัติคำขอที่เลือก
    UPDATE claims
    SET claim_status = 'APPROVED'
    WHERE claim_id = p_claim_id;

    -- แจ้งเตือนผู้ที่ได้รับอนุมัติ
    INSERT INTO notifications
        (notice, user_id, claim_id)
    VALUES (
        'คำขอเคลมของคุณได้รับการอนุมัติแล้ว',
        v_claimant,
        p_claim_id
    );

    -- เปลี่ยนสถานะโพสต์
    UPDATE item_posts
    SET status = 'RESOLVED'
    WHERE post_id = v_post_id;

    COMMIT;
END //


-- ------------------------------------------------------------
-- PROCEDURE 3: ปฏิเสธคำขอ
-- ไม่จำเป็นต้องกดตรวจสอบเพิ่มเติมก่อน
-- ------------------------------------------------------------

CREATE PROCEDURE sp_reject_claim(
    IN p_claim_id INT,
    IN p_owner_id INT
)
BEGIN
    DECLARE v_post_id INT DEFAULT NULL;
    DECLARE v_owner INT DEFAULT NULL;
    DECLARE v_claimant INT DEFAULT NULL;
    DECLARE v_claim_status VARCHAR(10) DEFAULT NULL;

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        RESIGNAL;
    END;

    START TRANSACTION;

    -- ค้นหาโพสต์ที่เกี่ยวข้อง
    SELECT post_id
    INTO v_post_id
    FROM claims
    WHERE claim_id = p_claim_id;

    IF v_post_id IS NULL THEN
        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT = 'ไม่พบคำขอนี้';
    END IF;

    -- ล็อกโพสต์และตรวจสอบเจ้าของ
    SELECT user_id
    INTO v_owner
    FROM item_posts
    WHERE post_id = v_post_id
    FOR UPDATE;

    -- ล็อกคำขอ
    SELECT user_id, claim_status
    INTO v_claimant, v_claim_status
    FROM claims
    WHERE claim_id = p_claim_id
      AND post_id = v_post_id
    FOR UPDATE;

    IF v_owner IS NULL
       OR v_owner <> p_owner_id
       OR v_claimant IS NULL
       OR v_claim_status <> 'PENDING' THEN

        SIGNAL SQLSTATE '45000'
        SET MESSAGE_TEXT =
            'ไม่พบคำขอ คุณไม่ใช่เจ้าของโพสต์ หรือคำขอถูกดำเนินการแล้ว';
    END IF;

    -- เปลี่ยนสถานะเป็น REJECTED
    UPDATE claims
    SET claim_status = 'REJECTED'
    WHERE claim_id = p_claim_id;

    -- แจ้งเตือนผู้ยื่นคำขอ
    INSERT INTO notifications
        (notice, user_id, claim_id)
    VALUES (
        'คำขอเคลมของคุณถูกปฏิเสธ',
        v_claimant,
        p_claim_id
    );

    COMMIT;
END //

DELIMITER ;

