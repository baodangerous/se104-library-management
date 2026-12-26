-- Default data from migrate-operational.ts and shared/database/seedRooms.ts.
-- Keep existing assignments and any custom room data.
INSERT INTO quyen (maquyen, tenquyen, nhomchucnang) VALUES
  ('CATALOG_VIEW', 'Tra cứu tài liệu & bản sao', 'Danh mục tài liệu'),
  ('CATALOG_EDIT', 'Biên mục tài liệu & danh mục dùng chung', 'Danh mục tài liệu'),
  ('COPY_MANAGE', 'Quản lý bản sao vật lý & kệ sách', 'Danh mục tài liệu'),
  ('READER_MANAGE', 'Quản lý hồ sơ độc giả & thẻ thư viện', 'Độc giả & Thẻ'),
  ('CARD_LOCK', 'Khoá / mở khoá thẻ độc giả', 'Độc giả & Thẻ'),
  ('LOAN_CREATE', 'Cho mượn & gia hạn tài liệu', 'Lưu thông'),
  ('RETURN_PROCESS', 'Nhận trả & xử lý sự cố tài liệu', 'Lưu thông'),
  ('LOAN_OVERRIDE_APPROVE', 'Phê duyệt mượn vượt định mức', 'Lưu thông'),
  ('ACQ_REQUEST', 'Gửi đề xuất bổ sung tài liệu', 'Bổ sung tài liệu'),
  ('ACQ_PLAN_APPROVE', 'Duyệt đề xuất & kế hoạch mua sắm', 'Bổ sung tài liệu'),
  ('ACQ_RECEIVE', 'Tiếp nhận hàng theo đơn đặt mua', 'Bổ sung tài liệu'),
  ('TRANSFER_CREATE', 'Lập yêu cầu điều chuyển chi nhánh', 'Điều chuyển'),
  ('TRANSFER_APPROVE', 'Phê duyệt phiếu điều chuyển', 'Điều chuyển'),
  ('TRANSFER_WAREHOUSE', 'Xác nhận xuất kho / nhập kho', 'Điều chuyển'),
  ('INVENTORY_COUNT', 'Thực hiện kiểm kê chi nhánh', 'Kiểm kê & Thanh lý'),
  ('INVENTORY_APPROVE', 'Duyệt điều chỉnh tồn kho sau kiểm kê', 'Kiểm kê & Thanh lý'),
  ('DISPOSAL_PROPOSE', 'Đề xuất thanh lý bản sao hỏng/mất', 'Kiểm kê & Thanh lý'),
  ('DISPOSAL_APPROVE', 'Phê duyệt thanh lý tài liệu', 'Kiểm kê & Thanh lý'),
  ('FINANCE_COLLECT', 'Thu tiền phạt & bồi thường', 'Tài chính'),
  ('FINANCE_RECONCILE', 'Đối soát thu - chi theo kỳ', 'Tài chính'),
  ('FINANCE_ADJUST_APPROVE', 'Duyệt phiếu điều chỉnh chứng từ tài chính', 'Tài chính'),
  ('REGULATION_EDIT', 'Cấu hình quy định nghiệp vụ', 'Quản trị & Cấu hình'),
  ('ACCOUNT_MANAGE', 'Quản lý tài khoản & phân quyền', 'Quản trị & Cấu hình'),
  ('AUDIT_VIEW', 'Xem nhật ký thao tác hệ thống', 'Quản trị & Cấu hình'),
  ('BACKUP_MANAGE', 'Sao lưu & khôi phục dữ liệu', 'Quản trị & Cấu hình')
ON CONFLICT (maquyen) DO NOTHING;

INSERT INTO vaitroquyen (mavaitro, maquyen)
SELECT defaults.role_code, defaults.permission_code FROM (VALUES
  ('ADMIN', 'CATALOG_VIEW'),
  ('ADMIN', 'CATALOG_EDIT'),
  ('ADMIN', 'COPY_MANAGE'),
  ('ADMIN', 'READER_MANAGE'),
  ('ADMIN', 'CARD_LOCK'),
  ('ADMIN', 'LOAN_CREATE'),
  ('ADMIN', 'RETURN_PROCESS'),
  ('ADMIN', 'LOAN_OVERRIDE_APPROVE'),
  ('ADMIN', 'ACQ_REQUEST'),
  ('ADMIN', 'ACQ_PLAN_APPROVE'),
  ('ADMIN', 'ACQ_RECEIVE'),
  ('ADMIN', 'TRANSFER_CREATE'),
  ('ADMIN', 'TRANSFER_APPROVE'),
  ('ADMIN', 'TRANSFER_WAREHOUSE'),
  ('ADMIN', 'INVENTORY_COUNT'),
  ('ADMIN', 'INVENTORY_APPROVE'),
  ('ADMIN', 'DISPOSAL_PROPOSE'),
  ('ADMIN', 'DISPOSAL_APPROVE'),
  ('ADMIN', 'FINANCE_COLLECT'),
  ('ADMIN', 'FINANCE_RECONCILE'),
  ('ADMIN', 'FINANCE_ADJUST_APPROVE'),
  ('ADMIN', 'REGULATION_EDIT'),
  ('ADMIN', 'ACCOUNT_MANAGE'),
  ('ADMIN', 'AUDIT_VIEW'),
  ('ADMIN', 'BACKUP_MANAGE'),
  ('LIBRARIAN', 'CATALOG_VIEW'),
  ('LIBRARIAN', 'CATALOG_EDIT'),
  ('LIBRARIAN', 'COPY_MANAGE'),
  ('LIBRARIAN', 'ACQ_RECEIVE'),
  ('LIBRARIAN', 'READER_MANAGE'),
  ('LIBRARIAN', 'LOAN_CREATE'),
  ('LIBRARIAN', 'RETURN_PROCESS'),
  ('LIBRARIAN', 'TRANSFER_CREATE'),
  ('LIBRARIAN', 'TRANSFER_WAREHOUSE'),
  ('LIBRARIAN', 'INVENTORY_COUNT'),
  ('LIBRARIAN', 'DISPOSAL_PROPOSE'),
  ('LIBRARIAN', 'FINANCE_COLLECT'),
  ('READER', 'CATALOG_VIEW'),
  ('READER', 'ACQ_REQUEST')
) AS defaults(role_code, permission_code)
WHERE NOT EXISTS (SELECT 1 FROM vaitroquyen)
ON CONFLICT DO NOTHING;

INSERT INTO phonghop (maphong, tenphong, tang, succhua, trangthietbi, trangthai) VALUES
  ('P201', 'Phòng học nhóm A2.01', 'Tầng 2 – Khu Đọc mở', 6, 'Màn hình TV 65", bảng kính, Wi-Fi tốc độ cao', 'Sẵn sàng'),
  ('P202', 'Phòng học nhóm A2.02', 'Tầng 2 – Khu Đọc mở', 8, 'Máy chiếu HD, bảng trắng, ổ cắm âm bàn', 'Sẵn sàng')
ON CONFLICT (maphong) DO NOTHING;
