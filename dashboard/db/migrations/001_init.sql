-- 001: users, events (campaigns), recipients (KOLs/affiliates), activity log
CREATE TABLE users (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  username      VARCHAR(60)  NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE events (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name          VARCHAR(150) NOT NULL,
  slug          VARCHAR(160) NOT NULL UNIQUE,
  description   VARCHAR(500) NULL,
  created_at    DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  -- last successful push to the public tracker; NULL = not on the tracker
  published_at  DATETIME     NULL,
  publish_error VARCHAR(500) NULL
);

CREATE TABLE recipients (
  id                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  event_id          INT UNSIGNED NOT NULL,
  list_group        VARCHAR(150) NOT NULL DEFAULT '',
  seq_no            INT UNSIGNED NULL,
  status            ENUM('PENDING','SHIPPED','DELIVERED','LACK_INFO','RETURNED','REMOVED') NOT NULL DEFAULT 'PENDING',
  tracking_no       VARCHAR(60)  NULL,
  name              VARCHAR(150) NOT NULL,
  notes             VARCHAR(255) NULL,
  ig_link           VARCHAR(255) NULL,
  tiktok_link       VARCHAR(255) NULL,
  items             JSON         NULL,  -- {"POT CONCEALER SKINTONES": "Rose Beige, Creme", ...}; product columns differ per event
  house             VARCHAR(150) NULL,
  street            VARCHAR(150) NULL,
  barangay          VARCHAR(150) NULL,
  city              VARCHAR(150) NULL,
  province          VARCHAR(150) NULL,
  zip               VARCHAR(10)  NULL,
  landmark          VARCHAR(255) NULL,
  contact           VARCHAR(40)  NULL,
  emergency_contact VARCHAR(80)  NULL,
  created_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_recipients_event FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
  INDEX idx_recipients_event_status (event_id, status, id),
  INDEX idx_recipients_tracking (tracking_no)
);

CREATE TABLE activity_log (
  id         BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id    INT UNSIGNED NULL,
  event_id   INT UNSIGNED NULL,
  action     VARCHAR(40)  NOT NULL,
  detail     VARCHAR(500) NULL,
  created_at DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_activity_event (event_id, id)
);
