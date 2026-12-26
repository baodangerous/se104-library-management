BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE taikhoan
  ADD COLUMN IF NOT EXISTS activation_hash TEXT,
  ADD COLUMN IF NOT EXISTS activation_expires_at TIMESTAMPTZ,
  DROP CONSTRAINT IF EXISTS taikhoan_trangthai_check;
ALTER TABLE taikhoan ADD CONSTRAINT taikhoan_trangthai_check
  CHECK (trangthai IN ('ACTIVE', 'LOCKED', 'PENDING'));
CREATE UNIQUE INDEX IF NOT EXISTS uq_taikhoan_activation_hash
  ON taikhoan (activation_hash) WHERE activation_hash IS NOT NULL;
COMMIT;
