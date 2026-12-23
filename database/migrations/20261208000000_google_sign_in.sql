-- Chú thích: Email liên kết Google là tùy chọn, nhưng mỗi email chỉ gắn với một tài khoản.
ALTER TABLE TAIKHOAN ADD COLUMN IF NOT EXISTS Email TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_taikhoan_email_lower
  ON TAIKHOAN (LOWER(Email))
  WHERE Email IS NOT NULL AND LENGTH(TRIM(Email)) > 0;
