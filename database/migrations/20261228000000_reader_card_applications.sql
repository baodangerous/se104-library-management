CREATE TABLE IF NOT EXISTS reader_card_applications (
  account_id INTEGER PRIMARY KEY REFERENCES taikhoan(mataikhoan) ON DELETE CASCADE,
  birth_date TEXT NOT NULL,
  address TEXT NOT NULL,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  rejection_reason TEXT
);

-- Only transfer verified registrations to newly created accounts.
WITH activated AS (
  INSERT INTO taikhoan (tendangnhap, email, hoten, matkhauhash, vaitro, trangthai, ngaytao)
  SELECT email, email, full_name, password_hash, 'READER', 'ACTIVE', CURRENT_DATE::text
  FROM pending_reader_registrations p
  WHERE email_verified_at IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM taikhoan t WHERE LOWER(t.email) = LOWER(p.email) OR LOWER(t.tendangnhap) = LOWER(p.email)
  )
  ON CONFLICT DO NOTHING RETURNING mataikhoan, email
), transferred AS (
  DELETE FROM pending_reader_registrations p USING activated a WHERE p.email = a.email
  RETURNING a.mataikhoan, p.birth_date, p.address, p.email_verified_at
)
INSERT INTO reader_card_applications (account_id, birth_date, address, submitted_at)
SELECT mataikhoan, birth_date, address, email_verified_at FROM transferred
WHERE NULLIF(TRIM(birth_date), '') IS NOT NULL AND NULLIF(TRIM(address), '') IS NOT NULL;
