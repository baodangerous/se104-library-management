-- Một số đầu sách mẫu để thử chức năng tra cứu và tiếp nhận sách.
BEGIN;

INSERT INTO theloai (matheloai, tentheloai)
VALUES ('GT', 'Giáo trình')
ON CONFLICT (matheloai) DO NOTHING;

INSERT INTO chinhanh (macn, tencn, diachi, sdt)
VALUES ('CN01', 'Thư viện Trung tâm UIT (Cơ sở chính)', 'Tòa nhà A, Khu phố 6, P. Linh Trung, TP. Thủ Đức', '(028) 3725 2002')
ON CONFLICT (macn) DO NOTHING;

INSERT INTO kesach (make, macn, vitri)
VALUES ('KE01-A1', 'CN01', 'Tầng 1 – Dãy A – Kệ CNTT & Giáo trình')
ON CONFLICT (make) DO NOTHING;

INSERT INTO sach (masach, tensach, matheloai, namxuatban, nhaxuatban, ngaynhap, trigia, manganh, ngonngu, nguontailieu, chude, noibat, makesach, mota)
VALUES
  ('S-DEMO-001', 'Designing Data-Intensive Applications', 'GT', 2025, 'O''Reilly Media', '2026-12-23', 520000, 'HTTT', 'Tiếng Anh', 'Sách Ngoại văn', 'Hệ thống phân tán', 1, 'T1-CNTT-01', 'Kiến trúc hệ thống dữ liệu hiện đại, khả năng mở rộng, độ tin cậy và xử lý luồng.'),
  ('S-DEMO-002', 'Hands-On Machine Learning with Scikit-Learn, Keras, and TensorFlow', 'GT', 2022, 'O''Reilly Media', '2026-12-23', 480000, 'KHMT', 'Tiếng Anh', 'Sách Ngoại văn', 'Học máy', 1, 'T1-CNTT-01', 'Hướng dẫn thực hành các phương pháp học máy và học sâu bằng Python.'),
  ('S-DEMO-003', 'Computer Networking: A Top-Down Approach', 'GT', 2021, 'Pearson', '2026-12-23', 390000, 'MMT', 'Tiếng Anh', 'Sách Ngoại văn', 'Mạng máy tính', 0, 'T1-CNTT-01', 'Giới thiệu mạng máy tính theo hướng từ ứng dụng đến các tầng giao thức.'),
  ('S-DEMO-004', 'Cấu trúc dữ liệu và giải thuật', 'GT', 2023, 'NXB ĐHQG-HCM', '2026-12-23', 185000, 'KHMT', 'Tiếng Việt', 'Giáo trình UIT', 'Lập trình', 1, 'T1-CNTT-01', 'Tài liệu nhập môn về cấu trúc dữ liệu, thuật toán và phân tích độ phức tạp.'),
  ('S-DEMO-005', 'Fundamentals of Software Architecture', 'GT', 2020, 'O''Reilly Media', '2026-12-23', 420000, 'CNPM', 'Tiếng Anh', 'Sách Ngoại văn', 'Kiến trúc phần mềm', 0, 'T1-CNTT-01', 'Các nền tảng về phong cách kiến trúc, đặc tính kiến trúc và đánh đổi thiết kế phần mềm.')
ON CONFLICT (masach) DO NOTHING;

INSERT INTO tacgia (tentacgia)
VALUES ('Martin Kleppmann'), ('Aurélien Géron'), ('James F. Kurose'), ('Keith W. Ross'), ('Khoa Kỹ thuật Phần mềm UIT'), ('Mark Richards'), ('Neal Ford')
ON CONFLICT (tentacgia) DO NOTHING;

INSERT INTO sach_tacgia (masach, matacgia)
SELECT links.masach, tg.matacgia
FROM (VALUES
  ('S-DEMO-001', 'Martin Kleppmann'),
  ('S-DEMO-002', 'Aurélien Géron'),
  ('S-DEMO-003', 'James F. Kurose'),
  ('S-DEMO-003', 'Keith W. Ross'),
  ('S-DEMO-004', 'Khoa Kỹ thuật Phần mềm UIT'),
  ('S-DEMO-005', 'Mark Richards'),
  ('S-DEMO-005', 'Neal Ford')
) AS links(masach, tentacgia)
JOIN tacgia tg ON tg.tentacgia = links.tentacgia
ON CONFLICT (masach, matacgia) DO NOTHING;

INSERT INTO bansao (mabansao, masach, macn, make, tinhtrang, ngaynhap)
SELECT 'BS-' || s.masach || '-01', s.masach, 'CN01', 'KE01-A1', 'Sẵn sàng', s.ngaynhap
FROM sach s WHERE s.masach IN ('S-DEMO-001', 'S-DEMO-002', 'S-DEMO-003', 'S-DEMO-004', 'S-DEMO-005')
ON CONFLICT (mabansao) DO NOTHING;

INSERT INTO lichsutrangthaibansao (mabansao, trangthaicu, trangthaimoi, chinhanhcu, chinhanhmoi, thoigian, nguoithuchien, lydo)
SELECT 'BS-' || s.masach || '-01', NULL, 'Sẵn sàng', NULL, 'CN01', NOW(), 'system', 'Dữ liệu sách mẫu'
FROM sach s WHERE s.masach IN ('S-DEMO-001', 'S-DEMO-002', 'S-DEMO-003', 'S-DEMO-004', 'S-DEMO-005')
ON CONFLICT DO NOTHING;

INSERT INTO book_entry_options (kind, value)
VALUES ('publisher', 'O''Reilly Media'), ('publisher', 'Pearson'), ('publisher', 'NXB ĐHQG-HCM'),
       ('language', 'Tiếng Việt'), ('language', 'Tiếng Anh'),
       ('source', 'Giáo trình UIT'), ('source', 'Sách Ngoại văn'),
       ('subject', 'Hệ thống phân tán'), ('subject', 'Học máy'), ('subject', 'Mạng máy tính'), ('subject', 'Lập trình'), ('subject', 'Kiến trúc phần mềm')
ON CONFLICT (kind, value) DO NOTHING;

COMMIT;
