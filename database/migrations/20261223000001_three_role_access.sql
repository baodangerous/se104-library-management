-- Gộp vai trò quản lý thư viện vào ADMIN và biên mục vào LIBRARIAN.
BEGIN;

UPDATE taikhoan
SET vaitro = CASE
  WHEN vaitro = 'HEAD_LIBRARIAN' THEN 'ADMIN'
  WHEN vaitro = 'CATALOGER' THEN 'LIBRARIAN'
  ELSE vaitro
END
WHERE vaitro IN ('HEAD_LIBRARIAN', 'CATALOGER');

INSERT INTO vaitroquyen (mavaitro, maquyen)
SELECT CASE
    WHEN mavaitro = 'HEAD_LIBRARIAN' THEN 'ADMIN'
    WHEN mavaitro = 'CATALOGER' THEN 'LIBRARIAN'
  END,
  maquyen
FROM vaitroquyen
WHERE mavaitro IN ('HEAD_LIBRARIAN', 'CATALOGER')
ON CONFLICT (mavaitro, maquyen) DO NOTHING;

DELETE FROM vaitroquyen WHERE mavaitro IN ('HEAD_LIBRARIAN', 'CATALOGER');

ALTER TABLE taikhoan DROP CONSTRAINT IF EXISTS taikhoan_vaitro_check;
ALTER TABLE taikhoan
  ADD CONSTRAINT taikhoan_vaitro_check
  CHECK (vaitro IN ('ADMIN', 'LIBRARIAN', 'READER'));

COMMIT;
