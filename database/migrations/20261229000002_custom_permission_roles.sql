-- Cho phép quản trị viên tạo nhóm vai trò tùy chỉnh và gán quyền theo ma trận.
BEGIN;

CREATE TABLE IF NOT EXISTS nhomquyen (
  mavaitro TEXT PRIMARY KEY,
  tenvaitro TEXT NOT NULL,
  hethong BOOLEAN NOT NULL DEFAULT FALSE
);

INSERT INTO nhomquyen (mavaitro, tenvaitro, hethong) VALUES
  ('ADMIN', 'Quản trị hệ thống', TRUE),
  ('LIBRARIAN', 'Thủ thư', TRUE),
  ('READER', 'Độc giả UIT', TRUE)
ON CONFLICT (mavaitro) DO NOTHING;

ALTER TABLE taikhoan DROP CONSTRAINT IF EXISTS taikhoan_vaitro_check;
ALTER TABLE taikhoan DROP CONSTRAINT IF EXISTS fk_taikhoan_nhomquyen;
ALTER TABLE taikhoan
  ADD CONSTRAINT fk_taikhoan_nhomquyen
  FOREIGN KEY (vaitro) REFERENCES nhomquyen(mavaitro);

COMMIT;
