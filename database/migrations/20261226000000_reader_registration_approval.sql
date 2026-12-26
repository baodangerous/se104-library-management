-- Chú thích: Lưu thông tin lập thẻ trong lúc chờ email xác nhận và duyệt thủ thư.
ALTER TABLE pending_reader_registrations
  ADD COLUMN IF NOT EXISTS birth_date TEXT;

ALTER TABLE pending_reader_registrations
  ADD COLUMN IF NOT EXISTS address TEXT;

ALTER TABLE pending_reader_registrations
  ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS ix_pending_reader_registrations_review
  ON pending_reader_registrations (email_verified_at, created_at DESC);
