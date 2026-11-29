# Danh mục API — Hệ thống Quản lý Thư viện UIT

Tài liệu này là bản đồ endpoint để frontend, backend và người mới cùng tra cứu. Các đường dẫn dưới đây là **đường dẫn thực tế trong Express**, có tiền tố `/api` khi gọi từ trình duyệt. Ví dụ: `GET /api/public/sach`.

> Danh sách được đối chiếu với các router hiện có trong `backend/server/routes/`, `backend/server/portalRoutes.ts` và `backend/server/chatbotRoute.ts`. Mục **Đề xuất** là API nên có nếu triển khai chức năng tương ứng, không đồng nghĩa endpoint đã tồn tại.

## Quy ước chung

- Body và response dùng JSON, trừ endpoint tải backup/export.
- API cần đăng nhập dùng header `Authorization: Bearer <token>`.
- Ngày nên truyền theo định dạng `YYYY-MM-DD`.
- `:id`, `:maSach`, `:maDocGia` là path parameter.
- Phân quyền được kiểm tra ở backend. Bảng quyền dưới đây tóm tắt vai trò thường dùng; middleware/permission trong code là nguồn quyết định cuối cùng.
- Lỗi thường có dạng `{ "error": "..." }`; lỗi validate có thể trả thêm chi tiết theo field.

### Vai trò trong hệ thống

`ADMIN`, `HEAD_LIBRARIAN`, `LIBRARIAN`, `CATALOGER`, `READER`.

## 1. Sức khỏe hệ thống và xác thực

| Method | Endpoint | Truy cập | Mô tả |
| --- | --- | --- | --- |
| GET | `/api/health` | Công khai | Trạng thái server/SQLite, pragma và số index |
| POST | `/api/auth/login` | Công khai | Đăng nhập bằng tên đăng nhập và mật khẩu; trả JWT và user |
| POST | `/api/auth/demo-login` | Công khai/demo | Đăng nhập nhanh theo role đang có tài khoản hoạt động |
| GET | `/api/auth/me` | Đăng nhập | Lấy thông tin tài khoản từ token hiện tại |
| POST | `/api/auth/change-password` | Đăng nhập | Đổi mật khẩu của tài khoản hiện tại |

## 2. Tra cứu công khai và cổng thông tin

| Method | Endpoint | Truy cập | Mô tả |
| --- | --- | --- | --- |
| GET | `/api/public/sach` | Công khai | Tìm sách; query hỗ trợ `q`, `maTheLoai`, `tinhTrang` |
| GET | `/api/public/theloai` | Công khai | Danh sách thể loại và số lượng sách |
| GET | `/api/public/stats` | Công khai | Một số số liệu cổng thông tin |
| GET | `/api/public/thamso` | Công khai | Tham số quy định hiện hành được công khai |
| GET | `/api/public/rooms` | Công khai | Danh sách phòng học nhóm |
| GET | `/api/public/datphong?ngayDat=YYYY-MM-DD` | Công khai | Tra cứu lịch đặt phòng, có thể lọc ngày |
| POST | `/api/public/datphong` | Công khai | Tạo yêu cầu đặt phòng |
| PATCH | `/api/public/datphong/:id/cancel` | Công khai | Hủy yêu cầu đặt phòng theo mã |
| GET | `/api/public/yeucausach` | Công khai | Xem danh sách đề xuất tài liệu |
| POST | `/api/public/yeucausach` | Công khai | Gửi đề xuất bổ sung tài liệu |
| GET | `/api/public/tintuc` | Công khai | Danh sách tin tức/sự kiện |
| GET | `/api/public/nganhhoc` | Công khai | Danh sách ngành học |
| GET | `/api/public/tusach` | Công khai | Danh sách tủ sách chuyên đề |
| GET | `/api/public/portal-bundle` | Công khai | Gói dữ liệu portal gồm nội dung/config/hướng dẫn |
| GET | `/api/public/courses` | Công khai | Danh sách môn học và tài liệu liên quan |
| GET | `/api/public/books/:maSach/export` | Công khai | Xuất thông tin sách dạng trích dẫn/MARC theo implementation |
| GET | `/api/public/scholar-search` | Công khai | Tìm kiếm học thuật ngoài hệ thống qua tích hợp hiện tại |

## 3. Danh mục sách, thể loại và tác giả (Workspace)

| Method | Endpoint | Truy cập | Mô tả |
| --- | --- | --- | --- |
| GET | `/api/sach` | Đăng nhập | Tra cứu danh mục sách trong workspace |
| POST | `/api/sach` | Nhân viên có quyền catalog | Tạo sách/tài liệu |
| PUT | `/api/sach/:id` | Nhân viên có quyền catalog | Cập nhật thông tin sách |
| DELETE | `/api/sach/:id` | Nhân viên có quyền catalog | Xóa sách nếu không bị ràng buộc nghiệp vụ |
| GET | `/api/theloai` | Đăng nhập | Danh sách thể loại quản trị |
| POST | `/api/theloai` | Nhân viên có quyền catalog | Tạo thể loại |
| PUT | `/api/theloai/:id` | Nhân viên có quyền catalog | Cập nhật thể loại |
| DELETE | `/api/theloai/:id` | Nhân viên có quyền catalog | Xóa thể loại nếu không được sách sử dụng |
| GET | `/api/tacgia` | Đăng nhập | Danh sách tác giả |
| POST | `/api/tacgia` | Nhân viên có quyền catalog | Tạo tác giả |
| PUT | `/api/tacgia/:id` | Nhân viên có quyền catalog | Cập nhật tác giả |
| DELETE | `/api/tacgia/:id` | Nhân viên có quyền catalog | Xóa tác giả nếu không bị ràng buộc |
| GET | `/api/ops/books/:maSach/extras` | Công khai theo route hiện tại | Thông tin mở rộng: đánh giá, tài nguyên số, bản sao, môn học |
| POST | `/api/ops/books/:maSach/reviews` | Tài khoản gắn độc giả | Gửi đánh giá sách |

## 4. Độc giả và thẻ thư viện

| Method | Endpoint | Truy cập | Mô tả |
| --- | --- | --- | --- |
| GET | `/api/loaidocgia` | Đăng nhập | Danh sách loại độc giả |
| GET | `/api/docgia?q=&loai=` | Nhân viên thư viện | Tra cứu độc giả; lọc theo từ khóa/loại |
| POST | `/api/docgia` | Nhân viên thư viện | Lập hồ sơ độc giả và thông tin thẻ theo quy định hiện hành |
| PUT | `/api/docgia/:id` | Nhân viên thư viện | Cập nhật hồ sơ độc giả |
| DELETE | `/api/docgia/:id` | Nhân viên được cấp quyền | Xóa độc giả nếu không có dữ liệu giao dịch ràng buộc |
| GET | `/api/ops/cards/:maDocGia` | Đăng nhập có quyền phù hợp | Tra cứu thẻ của độc giả |
| POST | `/api/ops/cards/:maDocGia/renew` | Theo permission của route | Gia hạn/cấp lại thẻ theo luồng hiện có |
| GET | `/api/reader/profile` | `READER` | Hồ sơ, lịch sử mượn, phiếu thu và tham số; chỉ phạm vi độc giả đăng nhập |

## 5. Mượn, trả, đặt trước và gia hạn

| Method | Endpoint | Truy cập | Mô tả |
| --- | --- | --- | --- |
| GET | `/api/phieumuon` | Nhân viên thư viện | Danh sách phiếu mượn kèm chi tiết |
| POST | `/api/phieumuon` | Nhân viên thư viện | Lập phiếu mượn; body gồm `MaDocGia`, `MaSachList`, tùy chọn `NgayMuon` |
| GET | `/api/docgia/:id/dang-muon` | Nhân viên thư viện | Các chi tiết mượn chưa trả của độc giả |
| GET | `/api/phieutra` | Nhân viên thư viện | Danh sách phiếu trả kèm chi tiết và số ngày trễ |
| POST | `/api/phieutra` | Nhân viên thư viện | Nhận trả; body gồm `MaDocGia`, `MaChiTietMuonList`, tùy chọn `NgayTra` |
| GET | `/api/phieuthu` | Nhân viên thư viện | Lịch sử phiếu thu tiền phạt |
| POST | `/api/phieuthu` | Nhân viên thư viện | Thu tiền phạt; kiểm tra số thu không vượt công nợ và cập nhật trong transaction |
| GET | `/api/dattruoc` | Đăng nhập | Danh sách đặt trước theo phạm vi user |
| POST | `/api/dattruoc` | Đăng nhập | Đặt trước một sách |
| PATCH | `/api/dattruoc/:id/cancel` | Đăng nhập | Hủy đặt trước theo quyền sở hữu/kiểm tra backend |
| POST | `/api/phieumuon/renew` | Đăng nhập | Gia hạn chi tiết mượn theo điều kiện hiện hành |

Các thao tác lập phiếu mượn/trả/thu tiền có kiểm tra dữ liệu nghiệp vụ ở backend. Khi tích hợp frontend, cần dùng response trả về để cập nhật giao diện; không tự suy luận giao dịch thành công chỉ từ thao tác gửi request.

## 6. Báo cáo, quy định và dashboard

| Method | Endpoint | Truy cập | Mô tả |
| --- | --- | --- | --- |
| GET | `/api/dashboard/summary` | Nhân viên thư viện | Dashboard số liệu tổng quan |
| GET | `/api/baocao/bm71?thang=MM&nam=YYYY` | Nhân viên thư viện | Lượt mượn theo thể loại và tỷ lệ |
| GET | `/api/baocao/bm72?ngay=YYYY-MM-DD` | Nhân viên thư viện | Danh sách sách quá hạn/chậm trả theo ngày báo cáo |
| GET | `/api/thamso` | Đăng nhập | Xem tham số quy định |
| PUT | `/api/thamso` | Admin/role được cấp quyền | Cập nhật tham số; lịch sử cấu hình được lưu theo module nghiệp vụ |
| GET | `/api/ops/regulations/history` | Nhân viên thư viện được cấp quyền | Xem lịch sử thay đổi cấu hình |

## 7. Tài khoản, phân quyền, nhật ký và sao lưu

| Method | Endpoint | Truy cập | Mô tả |
| --- | --- | --- | --- |
| GET | `/api/taikhoan` | `ADMIN`, `HEAD_LIBRARIAN` theo phạm vi được phép | Danh sách tài khoản |
| POST | `/api/taikhoan` | Admin/quản lý được cấp quyền | Tạo tài khoản |
| PUT | `/api/taikhoan/:id` | Admin/quản lý được cấp quyền | Cập nhật/khóa tài khoản theo payload hỗ trợ |
| DELETE | `/api/taikhoan/:id` | Admin/quản lý được cấp quyền | Xóa tài khoản theo ràng buộc |
| GET | `/api/ops/permissions/matrix` | `ADMIN`, `HEAD_LIBRARIAN` | Xem quyền, phân quyền vai trò, phạm vi chi nhánh |
| PUT | `/api/ops/permissions/role` | `ADMIN` | Bật/tắt một quyền cho vai trò |
| PUT | `/api/ops/permissions/branch-scope` | `ADMIN`, `HEAD_LIBRARIAN` | Bật/tắt phạm vi chi nhánh cho tài khoản |
| GET | `/api/nhatky` | `ADMIN`, `HEAD_LIBRARIAN` | Tra cứu nhật ký thao tác |
| GET | `/api/hethong/backup` | `ADMIN` | Tải/tạo bản sao lưu theo implementation |
| POST | `/api/hethong/restore` | `ADMIN` | Khôi phục dữ liệu từ bản backup được cung cấp |

## 8. Chi nhánh, bản sao, mua sắm và vận hành

| Method | Endpoint | Truy cập | Mô tả |
| --- | --- | --- | --- |
| GET | `/api/ops/branches` | Công khai theo route hiện tại | Danh sách chi nhánh và kệ |
| POST | `/api/ops/branches` | Admin/quản lý | Tạo chi nhánh |
| POST | `/api/ops/shelves` | Admin/quản lý | Tạo kệ sách |
| GET | `/api/ops/copies` | Đăng nhập | Tra cứu bản sao |
| POST | `/api/ops/copies` | Nhân viên có quyền catalog | Tạo bản sao vật lý |
| PATCH | `/api/ops/copies/:maBanSao/status` | Nhân viên được cấp quyền | Cập nhật trạng thái bản sao |
| GET | `/api/ops/copies/:maBanSao/history` | Đăng nhập | Lịch sử trạng thái/điều chuyển bản sao |
| GET | `/api/ops/acquisitions` | Admin, quản lý, cataloger, librarian theo quyền | Kế hoạch, nhà cung cấp, đơn đặt, tiếp nhận và đề xuất |
| POST | `/api/ops/acquisitions/plans` | Người có permission mua sắm | Tạo kế hoạch mua sắm |
| POST | `/api/ops/acquisitions/suppliers` | Admin/quản lý/cataloger | Tạo nhà cung cấp |
| POST | `/api/ops/acquisitions/orders` | Người có quyền mua sắm | Tạo đơn đặt mua |
| POST | `/api/ops/acquisitions/receipts` | Nhân viên được cấp quyền | Ghi nhận tiếp nhận tài liệu |
| GET | `/api/ops/transfers` | Đăng nhập | Danh sách điều chuyển |
| POST | `/api/ops/transfers` | Nhân viên được cấp quyền | Tạo phiếu điều chuyển |
| POST | `/api/ops/transfers/:soPhieu/decision` | Người duyệt được cấp quyền | Cập nhật quyết định/trạng thái điều chuyển |
| GET | `/api/ops/inventory` | Đăng nhập | Dữ liệu kiểm kê |
| POST | `/api/ops/inventory` | Nhân viên được cấp quyền | Tạo biên bản kiểm kê |
| POST | `/api/ops/disposals` | Nhân viên được cấp quyền | Tạo phiếu thanh lý |
| GET | `/api/ops/finance/reconcile` | Nhân viên tài chính được cấp quyền | Đối soát phiếu thu, thanh toán và điều chỉnh |
| POST | `/api/ops/finance/adjustments` | Nhân viên được cấp quyền | Tạo phiếu điều chỉnh tài chính chờ duyệt |
| POST | `/api/ops/finance/adjustments/:maPhieu/decision` | Quản lý có permission | Duyệt/từ chối điều chỉnh |
| POST | `/api/ops/finance/online-pay` | Đăng nhập; reader chỉ thanh toán khoản của mình | Ghi nhận thanh toán mô phỏng, có kiểm tra mã giao dịch trùng |
| GET | `/api/ops/overrides` | Đăng nhập | Xem yêu cầu ngoại lệ định mức |
| POST | `/api/ops/overrides` | Đăng nhập | Gửi yêu cầu ngoại lệ mượn |
| POST | `/api/ops/overrides/:maNgoaiLe/decision` | Người duyệt có permission | Duyệt/từ chối yêu cầu ngoại lệ |

Một số endpoint vận hành có quyền chi tiết qua `requirePermission`; hãy kiểm tra route trước khi gọi bằng vai trò cụ thể.

## 9. Tính năng portal bổ sung và chatbot

| Method | Endpoint | Truy cập | Mô tả |
| --- | --- | --- | --- |
| POST | `/api/public/datphong/:id/status` | Nhân viên thư viện | Duyệt/cập nhật trạng thái đặt phòng |
| PATCH | `/api/public/yeucausach/:id/status` | Nhân viên được cấp quyền | Cập nhật trạng thái yêu cầu tài liệu |
| POST | `/api/tintuc` | Admin/quản lý được cấp quyền | Tạo tin portal |
| PUT | `/api/tintuc/:id` | Admin/quản lý được cấp quyền | Cập nhật tin portal |
| DELETE | `/api/tintuc/:id` | Admin/quản lý được cấp quyền | Xóa tin portal |
| POST | `/api/chatbot/ask` | Công khai, có rate limit | Hỏi chatbot; body gồm `query` và `context` theo schema |
| GET | `/api/notifications` | Đăng nhập | Danh sách thông báo của người dùng |
| PATCH | `/api/notifications/:id/read` | Đăng nhập | Đánh dấu một thông báo đã đọc |
| POST | `/api/notifications/read-all` | Đăng nhập | Đánh dấu toàn bộ thông báo đã đọc |
| POST | `/api/ops/books/:maSach/digital-open` | Đăng nhập | Mở/ghi nhận lượt đọc tài nguyên số theo quyền và điều kiện |

## 10. API đề xuất còn thiếu hoặc cần hoàn thiện

Các mục sau phục vụ định hướng sản phẩm; không thấy endpoint tương ứng hoàn chỉnh trong route hiện tại hoặc cần nâng cấp trước khi dùng thực tế.

| Ưu tiên | API đề xuất | Mục đích |
| --- | --- | --- |
| Cao | `POST /api/payment/intents` | Tạo yêu cầu thanh toán với amount, reader, provider và mã idempotency do server quản lý |
| Cao | `POST /api/payment/webhooks/:provider` | Nhận callback đã ký từ VNPay/MoMo/ZaloPay; xác minh chữ ký/trạng thái trước khi ghi công nợ |
| Cao | `GET /api/payment/:id` | Tra cứu trạng thái giao dịch thanh toán từ backend |
| Cao | `GET /api/reader/loans` | API bạn đọc chỉ xem các khoản mượn của chính họ |
| Cao | `GET /api/reader/fines` | Xem nợ hiện tại và lịch sử phát sinh/thu phạt của chính mình |
| Trung bình | `GET /api/public/sach/:maSach` | Chi tiết một sách, thống nhất với endpoint tra cứu danh sách |
| Trung bình | `POST /api/auth/logout` hoặc cơ chế thu hồi token | Đăng xuất/thu hồi phiên có hiệu lực phía server nếu cần |
| Trung bình | `GET /api/reports/inventory` | Báo cáo tồn kho/bản sao theo chi nhánh và trạng thái |
| Trung bình | `GET /api/ops/audit-logs` với filter/pagination | Tìm kiếm nhật ký có phân trang, lọc actor/action/time |
| Sau | `GET /api/reader/card` | Tách thông tin thẻ và trạng thái khỏi profile tổng hợp |
| Sau | `GET /api/openapi.json` | Công bố OpenAPI/Swagger cho frontend và tích hợp ngoài |

## 11. Mẫu gọi API

Đăng nhập:

```http
POST /api/auth/login
Content-Type: application/json

{
  "TenDangNhap": "admin@uit.edu.vn",
  "MatKhau": "Uit@2026"
}
```

Tạo phiếu mượn sau khi lấy token:

```http
POST /api/phieumuon
Authorization: Bearer <token>
Content-Type: application/json

{
  "MaDocGia": "DG001",
  "MaSachList": ["S001", "S002"]
}
```

## 12. Mã nguồn route tương ứng

- `backend/server/routes/authRoutes.ts`: đăng nhập và tài khoản phiên.
- `backend/server/routes/catalogRoutes.ts`: tra cứu, sách, thể loại, tác giả.
- `backend/server/routes/readerRoutes.ts`: hồ sơ độc giả.
- `backend/server/routes/circulationRoutes.ts`: mượn, trả, thu tiền, báo cáo.
- `backend/server/routes/adminRoutes.ts`: quy định, tài khoản, nhật ký, backup và báo cáo quản trị.
- `backend/server/routes/operationalRoutes.ts`: bản sao, thẻ, phân quyền và vận hành mở rộng.
- `backend/server/routes/portalFeaturesRoutes.ts`: môn học, thông báo, tài nguyên số và tìm kiếm học thuật.
- `backend/server/portalRoutes.ts`: portal, đặt trước, gia hạn và dashboard.
- `backend/server/chatbotRoute.ts`: chatbot.
