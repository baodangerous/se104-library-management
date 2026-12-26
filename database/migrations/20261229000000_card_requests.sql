-- Resolve any duplicate account links explicitly before applying this migration.
CREATE UNIQUE INDEX IF NOT EXISTS uq_taikhoan_reader ON taikhoan(madocgia) WHERE madocgia IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_current_card ON thethuvien(madocgia) WHERE trangthai = 'Đang dùng';

CREATE TABLE IF NOT EXISTS card_requests (
  id SERIAL PRIMARY KEY,
  reader_id TEXT NOT NULL REFERENCES docgia(madocgia) ON DELETE CASCADE,
  card_id TEXT NOT NULL REFERENCES thethuvien(mathe) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('RENEW', 'LOST')),
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  rejection TEXT,
  UNIQUE (reader_id)
);
