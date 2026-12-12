CREATE DATABASE ifind
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE ifind;

-- 1. USERS
CREATE TABLE users (
    user_id INT AUTO_INCREMENT PRIMARY KEY,
    first_name VARCHAR(100) NOT NULL,
    last_name VARCHAR(100) NOT NULL,
    email VARCHAR(150) NOT NULL UNIQUE,
    phone VARCHAR(10),
    contact_note VARCHAR(255),
    CONSTRAINT chk_kmutt_email CHECK (email LIKE '%@kmutt.ac.th')
);

-- 2. CATEGORIES
CREATE TABLE categories (
    category_id INT AUTO_INCREMENT PRIMARY KEY,
    category_name VARCHAR(100) NOT NULL UNIQUE
);

-- 3. ITEM_POSTS
CREATE TABLE item_posts (
    post_id INT AUTO_INCREMENT PRIMARY KEY,
    post_type ENUM('LOST', 'FOUND') NOT NULL,
    title VARCHAR(200) NOT NULL,
    description TEXT NOT NULL,
    location_note VARCHAR(255) NOT NULL,
    status ENUM('OPEN', 'RESOLVED') NOT NULL DEFAULT 'OPEN',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    user_id INT NOT NULL,
    category_id INT NOT NULL,
    CONSTRAINT fk_posts_user FOREIGN KEY (user_id) REFERENCES users(user_id),
    CONSTRAINT fk_posts_category FOREIGN KEY (category_id) REFERENCES categories(category_id)
);

-- 4. IMAGES
CREATE TABLE images (
    image_id INT AUTO_INCREMENT PRIMARY KEY,
    image_url VARCHAR(500) NOT NULL,
    imaged_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    post_id INT NOT NULL,
    CONSTRAINT fk_images_post FOREIGN KEY (post_id) REFERENCES item_posts(post_id)
        ON DELETE CASCADE
);

-- 5. CLAIMS
CREATE TABLE claims (
    claim_id INT AUTO_INCREMENT PRIMARY KEY,
    proof_detail TEXT NOT NULL,
    claim_status ENUM('PENDING', 'APPROVED', 'REJECTED') NOT NULL DEFAULT 'PENDING',
    claimed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    user_id INT NOT NULL,
    post_id INT NOT NULL,
    CONSTRAINT fk_claims_user FOREIGN KEY (user_id) REFERENCES users(user_id),
    CONSTRAINT fk_claims_post FOREIGN KEY (post_id) REFERENCES item_posts(post_id)
        ON DELETE CASCADE
);

-- 6. NOTIFICATIONS
CREATE TABLE notifications (
    notification_id INT AUTO_INCREMENT PRIMARY KEY,
    notice VARCHAR(255) NOT NULL,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    notified_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    user_id INT NOT NULL,
    claim_id INT,
    CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users(user_id),
    CONSTRAINT fk_notif_claim FOREIGN KEY (claim_id) REFERENCES claims(claim_id)
        ON DELETE SET NULL
);

-- ==========================================
-- ข้อมูลตั้งต้น
-- ==========================================
INSERT INTO categories (category_name) VALUES
('กระเป๋า / เครื่องแต่งกาย และเครื่องประดับ'),
('เอกสารและบัตร'),
('อุปกรณ์อิเล็กทรอนิกส์'),
('อุปกรณ์การเรียน'),
('กุญแจและของใช้ส่วนตัว'),
('อื่น ๆ');
