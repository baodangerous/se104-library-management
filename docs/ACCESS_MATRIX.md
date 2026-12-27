# Đối chiếu quyền thư viện

API kiểm tra quyền hiệu lực ở mỗi yêu cầu. Màn hình làm việc lấy danh sách từ `GET /api/v1/ops/permissions/me` khi mở, khi lấy lại tiêu điểm, sau khi nhận lỗi thiếu quyền và mỗi phút khi tab đang hiển thị. Đổi vai trò hoặc khóa tài khoản làm phiên cũ bị từ chối ở yêu cầu tiếp theo.

Admin kế thừa toàn bộ quyền đã định nghĩa. Thủ thư có thể nhận quyền nghiệp vụ trừ ACCOUNT_MANAGE và BACKUP_MANAGE. Độc giả chỉ có thể nhận CATALOG_VIEW và ACQ_REQUEST. Quyền xem công khai, dữ liệu cá nhân và điều kiện thẻ được kiểm tra riêng.

| Mã | Màn hình hoặc nghiệp vụ | Phạm vi chính |
|---|---|---|
| CATALOG_VIEW | Tra cứu nội bộ | Danh mục và bản sao. Một số nghiệp vụ có thể đọc dữ liệu cần thiết qua quyền của nghiệp vụ đó |
| CATALOG_EDIT | Kho sách, thể loại | Biên mục, bìa, tác giả, thể loại, môn học. Xóa sách, tác giả, gợi ý nhập sách vẫn dành cho Admin |
| COPY_MANAGE | Bản sao và kệ | Tạo, cập nhật, xem lịch sử bản sao |
| READER_MANAGE | Độc giả | Hồ sơ, cấp thẻ, cấp lại. Duyệt gia hạn thẻ vẫn dành cho Admin |
| CARD_LOCK | Thẻ | Khóa thẻ, báo mất thay độc giả |
| LOAN_CREATE | Cho mượn | Tạo phiếu, đặt và gia hạn thay độc giả |
| RETURN_PROCESS | Nhận trả | Tạo phiếu trả, cập nhật tình trạng bản sao |
| LOAN_OVERRIDE_APPROVE | Ngoại lệ mượn | Duyệt, từ chối |
| ACQ_REQUEST | Đề xuất | Đăng nhập để gửi. Góp ý công khai dùng đường dẫn riêng |
| ACQ_PLAN_APPROVE | Bổ sung | Kế hoạch, nhà cung cấp và đơn mua |
| ACQ_RECEIVE | Tiếp nhận | Ghi nhận hàng về |
| TRANSFER_CREATE | Điều chuyển | Lập phiếu |
| TRANSFER_APPROVE | Điều chuyển | Duyệt hoặc từ chối |
| TRANSFER_WAREHOUSE | Điều chuyển | Các bước vận chuyển, xuất nhập kho và xử lý thất lạc |
| INVENTORY_COUNT | Kiểm kê | Lập biên bản |
| INVENTORY_APPROVE | Kiểm kê | Duyệt điều chỉnh |
| DISPOSAL_PROPOSE | Thanh lý | Đề xuất |
| DISPOSAL_APPROVE | Thanh lý | Quyết định |
| FINANCE_COLLECT | Thu phạt | Lập phiếu, bồi thường, thu thay độc giả |
| FINANCE_RECONCILE | Đối soát | Xem và lập điều chỉnh |
| FINANCE_ADJUST_APPROVE | Đối soát | Xem và quyết định điều chỉnh |
| REGULATION_EDIT | Quy định | Cấu hình tham số, xem lịch sử, tạo chi nhánh |
| ACCOUNT_MANAGE | Tài khoản | Quản lý tài khoản, ma trận và phạm vi chi nhánh |
| AUDIT_VIEW | Nhật ký | Đọc nhật ký thao tác |
| BACKUP_MANAGE | Sao lưu | Sao lưu và phục hồi |

## Giới hạn

Chưa thêm mã mới cho báo cáo, dashboard, tin tức, ngành học và xét duyệt đặt phòng. Các chức năng này tiếp tục theo vai trò hiện có. Quyền áp dụng cho cả vai trò, không cấp riêng từng nhân viên.

## Kiểm tra lại

Build frontend trước khi chạy kiểm thử trình duyệt. Bộ kiểm thử dùng PostgreSQL trong bộ nhớ cùng dữ liệu mô phỏng, không cần mật khẩu thật.

```powershell
$env:TEST_WORKSPACE_UI='1'
node --import tsx --test tests/unit/admin/*.test.ts tests/unit/chatbot/*.test.ts tests/integration/*.test.mjs
```
