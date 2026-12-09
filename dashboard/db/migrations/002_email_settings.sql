-- 002: KOL email address + key/value settings (Gmail SMTP, notification switches)
ALTER TABLE recipients ADD COLUMN email VARCHAR(190) NULL AFTER name;

CREATE TABLE settings (
  name       VARCHAR(60) PRIMARY KEY,
  value      TEXT        NULL,          -- secrets (smtp_pass) are stored AES-256-GCM encrypted
  updated_at DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);
