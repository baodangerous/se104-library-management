-- Thủ thư có thể xem và xử lý yêu cầu lập thẻ độc giả.
BEGIN;

INSERT INTO quyen (maquyen, tenquyen, nhomchucnang)
VALUES ('READER_MANAGE', 'Quản lý hồ sơ độc giả & thẻ thư viện', 'Độc giả & Thẻ')
ON CONFLICT (maquyen) DO NOTHING;

INSERT INTO vaitroquyen (mavaitro, maquyen)
VALUES ('LIBRARIAN', 'READER_MANAGE')
ON CONFLICT (mavaitro, maquyen) DO NOTHING;

COMMIT;
