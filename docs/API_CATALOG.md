# Danh mục API — Hệ thống Quản lý Thư viện UIT

Tài liệu này là bản đồ API phiên bản 1. Public contract dùng URL tiếng Anh theo kebab-case, field JSON camelCase và lỗi `{ "code": "...", "message": "..." }` bằng tiếng Anh. Ví dụ: `GET /api/v1/public/books`. Các route triển khai nội bộ cũ được adapter chuyển đổi tại biên API; client chỉ nên gọi `/api/v1`.

> Danh sách được đối chiếu với các router hiện có trong `backend/src/modules/`. Mục **Đề xuất** là API nên có nếu triển khai chức năng tương ứng, không đồng nghĩa endpoint đã tồn tại.

## Quy ước chung

- Body và response dùng JSON, trừ endpoint tải backup/export.
- API cần đăng nhập dùng header `Authorization: Bearer <token>`.
- Ngày nên truyền theo định dạng `YYYY-MM-DD`.
- Path parameter dùng tên tiếng Anh như `:id`, `:book-id`, `:reader-id`.
- Phân quyền được kiểm tra ở backend. Bảng quyền dưới đây tóm tắt vai trò thường dùng; middleware/permission trong code là nguồn quyết định cuối cùng.
- Lỗi có dạng `{ "code": "HTTP_400", "message": "..." }`; tất cả message contract v1 dùng tiếng Anh.
- Request và response dùng camelCase; ví dụ `readerId`, `bookIds`, `publishedYear`.
- API có thể trả status và code chuẩn, không dùng thông báo tiếng Việt ở contract v1.

## Tên endpoint phiên bản 1

| Chức năng | Endpoint |
| --- | --- |
| Health check | `GET /api/v1/health` |
| Đăng nhập | `POST /api/v1/auth/login` |
| Đăng ký độc giả | `POST /api/v1/auth/register` |
| Xác nhận email đăng ký | `POST /api/v1/auth/verify-registration` |
| Danh sách hồ sơ chờ duyệt | `GET /api/v1/auth/reader-registrations` |
| Duyệt hồ sơ và cấp thẻ | `POST /api/v1/auth/reader-registrations/:email/approve` |
| Từ chối hồ sơ đăng ký | `POST /api/v1/auth/reader-registrations/:email/reject` |
| Đăng nhập Google | `POST /api/v1/auth/google` |
| Quên mật khẩu | `POST /api/v1/auth/forgot-password` |
| Đặt lại mật khẩu | `POST /api/v1/auth/reset-password` |
| Đăng nhập demo | `POST /api/v1/auth/demo-login` |
| Hồ sơ hiện tại | `GET /api/v1/auth/me` |
| Sách công khai | `GET /api/v1/public/books` |
| Thể loại | `GET /api/v1/public/categories` |
| Độc giả | `/api/v1/readers` |
| Mượn và trả | `/api/v1/loans`, `/api/v1/returns` |
| Báo cáo | `/api/v1/reports/bm71`, `/api/v1/reports/bm72` |
| Vận hành | `/api/v1/ops/*` |

Chú thích tiếng Việt chỉ dùng trong source/docs giải thích; không xuất hiện trong key, path hoặc error message của API v1. Giá trị nội dung do người dùng nhập (ví dụ tên sách, nội dung tin) được giữ nguyên ngôn ngữ gốc.

### Vai trò trong hệ thống

`ADMIN`, `LIBRARIAN`, `READER`.

## 1. Sức khỏe hệ thống và xác thực

| Method | Endpoint | Truy cập | Mô tả |
| --- | --- | --- | --- |
| GET | `/api/v1/health` | Công khai | Trạng thái server và kết nối PostgreSQL |
| POST | `/api/v1/auth/login` | Công khai | Đăng nhập bằng email và password; trả JWT và user |
| POST | `/api/v1/auth/register` | Công khai | Họ tên, email và mật khẩu từ 8 ký tự gồm chữ hoa, chữ thường, số và ký tự đặc biệt (tối đa 72 byte) |
| POST | `/api/v1/auth/verify-registration` | Công khai | Xác nhận email để kích hoạt tài khoản đăng nhập ngay |
| GET | `/api/v1/auth/card-application` | `READER` | Xem trạng thái hồ sơ thẻ và lý do từ chối |
| POST | `/api/v1/auth/card-application` | `READER` | Gửi ngày sinh và địa chỉ để xin thẻ lần đầu hoặc gửi lại sau khi bị từ chối |
| GET | `/api/v1/auth/reader-registrations/count` | `ADMIN`, `LIBRARIAN` | Số hồ sơ thẻ đang chờ duyệt |
| GET | `/api/v1/auth/reader-registrations` | `ADMIN`, `LIBRARIAN` | Danh sách hồ sơ thẻ đang chờ duyệt |
| POST | `/api/v1/auth/reader-registrations/:email/approve` | `ADMIN`, `LIBRARIAN` | Cấp thẻ cho tài khoản hiện có, gửi email kết quả |
| POST | `/api/v1/auth/reader-registrations/:email/reject` | `ADMIN`, `LIBRARIAN` | Ghi lý do từ chối bắt buộc và gửi email thông báo |
| POST | `/api/v1/auth/google` | Công khai | Xác minh Google credential và đăng nhập tài khoản đã liên kết email |
| POST | `/api/v1/auth/forgot-password` | Công khai | Gửi email chứa liên kết đặt lại mật khẩu nếu tài khoản tồn tại |
| POST | `/api/v1/auth/reset-password` | Công khai | Đặt mật khẩu mới bằng token một lần còn hạn |
| POST | `/api/v1/auth/demo-login` | Công khai/demo | Đăng nhập nhanh theo role đang có tài khoản hoạt động |
| GET | `/api/v1/auth/me` | Đăng nhập | Lấy thông tin tài khoản từ token hiện tại |
| POST | `/api/v1/auth/change-password` | Đăng nhập | Đổi mật khẩu của tài khoản hiện tại |

## 2. Tra cứu công khai và cổng thông tin

| Method | Endpoint | Truy cập | Mô tả |
| --- | --- | --- | --- |
| GET | `/api/v1/public/books` | Công khai | Tìm sách; query hỗ trợ `q`, `categoryId`, `status` |
| GET | `/api/v1/public/categories` | Công khai | Danh sách thể loại và số lượng sách |
| GET | `/api/v1/public/stats` | Công khai | Một số số liệu cổng thông tin |
| GET | `/api/v1/public/regulations` | Công khai | Tham số quy định hiện hành được công khai |
| GET | `/api/v1/public/rooms` | Công khai | Danh sách phòng học nhóm |
| GET | `/api/v1/public/room-bookings?date=YYYY-MM-DD` | Công khai | Tra cứu lịch đặt phòng, có thể lọc ngày |
| POST | `/api/v1/public/room-bookings` | Nhân viên hoặc độc giả có thẻ còn hiệu lực | Tạo yêu cầu đặt phòng |
| PATCH | `/api/v1/public/room-bookings/:id/cancel` | Công khai | Hủy yêu cầu đặt phòng theo mã |
| GET | `/api/v1/public/book-requests` | Công khai | Xem danh sách đề xuất tài liệu |
| POST | `/api/v1/public/book-requests` | Công khai | Gửi đề xuất bổ sung tài liệu |
| GET | `/api/v1/public/news` | Công khai | Danh sách tin tức/sự kiện |
| GET | `/api/v1/public/majors` | Công khai | Danh sách ngành học |
| GET | `/api/v1/public/collections` | Công khai | Danh sách tủ sách chuyên đề |
| GET | `/api/v1/public/portal-bundle` | Công khai | Gói dữ liệu portal gồm nội dung/config/hướng dẫn |
| GET | `/api/v1/public/courses` | Công khai | Danh sách môn học và tài liệu liên quan |
| GET | `/api/v1/public/books/:bookId/export` | Công khai | Xuất thông tin sách dạng trích dẫn/MARC theo implementation |
| GET | `/api/v1/public/scholar-search` | Công khai | Tìm kiếm học thuật ngoài hệ thống qua tích hợp hiện tại |

## 3. Danh mục sách, thể loại và tác giả (Workspace)

| Method | Endpoint | Truy cập | Mô tả |
| --- | --- | --- | --- |
| GET | `/api/v1/books` | Đăng nhập | Tra cứu danh mục sách trong workspace |
| POST | `/api/v1/books` | Nhân viên có quyền catalog | Tạo sách/tài liệu |
| POST | `/api/v1/admin/book-covers` | `ADMIN`, `LIBRARIAN` | Tải ảnh bìa lên Supabase Storage; gửi nội dung ảnh nhị phân với `Content-Type` là MIME ảnh được hỗ trợ |
| PUT | `/api/v1/books/:bookId` | Nhân viên có quyền catalog | Cập nhật thông tin sách |
| DELETE | `/api/v1/books/:bookId` | Nhân viên có quyền catalog | Xóa sách nếu không bị ràng buộc nghiệp vụ |
| GET | `/api/v1/categories` | Đăng nhập | Danh sách thể loại quản trị |
| POST | `/api/v1/categories` | Nhân viên có quyền catalog | Tạo thể loại |
| PUT | `/api/v1/categories/:categoryId` | Nhân viên có quyền catalog | Cập nhật thể loại |
| DELETE | `/api/v1/categories/:categoryId` | Nhân viên có quyền catalog | Xóa thể loại nếu không được sách sử dụng |
| GET | `/api/v1/authors` | Đăng nhập | Danh sách tác giả |
| POST | `/api/v1/authors` | Nhân viên có quyền catalog | Tạo tác giả |
| PUT | `/api/v1/authors/:authorId` | Nhân viên có quyền catalog | Cập nhật tác giả |
| DELETE | `/api/v1/authors/:authorId` | Nhân viên có quyền catalog | Xóa tác giả nếu không bị ràng buộc |
| GET | `/api/v1/ops/books/:bookId/extras` | Công khai theo route hiện tại | Thông tin mở rộng: đánh giá, tài nguyên số, bản sao, môn học |
| POST | `/api/v1/ops/books/:bookId/reviews` | Tài khoản gắn độc giả | Gửi đánh giá sách |

## 4. Độc giả và thẻ thư viện

| Method | Endpoint | Truy cập | Mô tả |
| --- | --- | --- | --- |
| GET | `/api/v1/reader-types` | Đăng nhập | Danh sách loại độc giả |
| GET | `/api/v1/readers?q=&readerType=` | Nhân viên thư viện | Tra cứu độc giả; lọc theo từ khóa/loại |
| POST | `/api/v1/readers` | Nhân viên thư viện | Lập hồ sơ độc giả và thông tin thẻ theo quy định hiện hành |
| PUT | `/api/v1/readers/:id` | Nhân viên thư viện | Cập nhật hồ sơ độc giả |
| DELETE | `/api/v1/readers/:id` | Nhân viên được cấp quyền | Xóa độc giả nếu không có dữ liệu giao dịch ràng buộc |
| GET | `/api/v1/ops/cards/:readerId` | Đăng nhập có quyền phù hợp | Tra cứu thẻ của độc giả |
| POST | `/api/v1/ops/cards/:readerId/renew` | Chủ thẻ hoặc nhân viên | Gia hạn 6 tháng khi admin duyệt, tính từ ngày muộn hơn giữa ngày duyệt và ngày hết hạn |
| POST | `/api/v1/ops/cards/:readerId/report-lost` | Chủ thẻ hoặc nhân viên | Khóa thẻ ngay, thay yêu cầu gia hạn bằng yêu cầu cấp lại |
| GET | `/api/v1/ops/card-requests` | Đăng nhập | Trạng thái của chính độc giả hoặc danh sách chờ theo vai trò nhân viên |
| POST | `/api/v1/ops/card-requests/:id/decision` | Admin duyệt hoặc từ chối gia hạn, admin hoặc thủ thư xác nhận cấp lại | `approveCard` và `denialNote` khi từ chối |
| GET | `/api/v1/reader/profile` | `READER` | Hồ sơ, lịch sử mượn, phiếu thu và tham số; chỉ phạm vi độc giả đăng nhập |

## 5. Mượn, trả, đặt trước và gia hạn

| Method | Endpoint | Truy cập | Mô tả |
| --- | --- | --- | --- |
| GET | `/api/v1/loans` | Nhân viên thư viện | Danh sách phiếu mượn kèm chi tiết |
| POST | `/api/v1/loans` | Nhân viên thư viện | Lập phiếu mượn; body gồm `readerId`, `bookIds`, tùy chọn `loanDate` |
| GET | `/api/v1/readers/:id/active-loans` | Nhân viên thư viện | Các chi tiết mượn chưa trả của độc giả |
| GET | `/api/v1/returns` | Nhân viên thư viện | Danh sách phiếu trả kèm chi tiết và số ngày trễ |
| POST | `/api/v1/returns` | Nhân viên thư viện | Nhận trả; body gồm `readerId`, `loanDetailIds`, tùy chọn `returnDate` |
| GET | `/api/v1/fine-payments` | Nhân viên thư viện | Lịch sử phiếu thu tiền phạt |
| POST | `/api/v1/fine-payments` | Nhân viên thư viện | Thu tiền phạt; kiểm tra số thu không vượt công nợ và cập nhật trong transaction |
| GET | `/api/v1/reservations` | Đăng nhập | Danh sách đặt trước theo phạm vi user |
| POST | `/api/v1/reservations` | Đăng nhập | Đặt trước một sách |
| PATCH | `/api/v1/reservations/:id/cancel` | Đăng nhập | Hủy đặt trước theo quyền sở hữu/kiểm tra backend |
| POST | `/api/v1/loans/renew` | Đăng nhập | Gia hạn chi tiết mượn theo điều kiện hiện hành |

Các thao tác lập phiếu mượn/trả/thu tiền có kiểm tra dữ liệu nghiệp vụ ở backend. Khi tích hợp frontend, cần dùng response trả về để cập nhật giao diện; không tự suy luận giao dịch thành công chỉ từ thao tác gửi request.

## 6. Báo cáo, quy định và dashboard

| Method | Endpoint | Truy cập | Mô tả |
| --- | --- | --- | --- |
| GET | `/api/v1/dashboard/summary` | Nhân viên thư viện | Dashboard số liệu tổng quan |
| GET | `/api/v1/reports/bm71?month=MM&year=YYYY` | Nhân viên thư viện | Lượt mượn theo thể loại và tỷ lệ |
| GET | `/api/v1/reports/bm72?date=YYYY-MM-DD` | Nhân viên thư viện | Danh sách sách quá hạn/chậm trả theo ngày báo cáo |
| GET | `/api/v1/regulations` | Đăng nhập | Xem tham số quy định |
| PUT | `/api/v1/regulations` | Admin/role được cấp quyền | Cập nhật tham số; lịch sử cấu hình được lưu theo module nghiệp vụ |
| GET | `/api/v1/ops/regulations/history` | Nhân viên thư viện được cấp quyền | Xem lịch sử thay đổi cấu hình |

## 7. Tài khoản, phân quyền, nhật ký và sao lưu

| Method | Endpoint | Truy cập | Mô tả |
| --- | --- | --- | --- |
| GET | `/api/v1/accounts` | `ADMIN` | Danh sách tài khoản |
| POST | `/api/v1/accounts` | `ADMIN` | Tạo tài khoản PENDING không cần mật khẩu. Kiểm tra emailSent để biết thư mời đã được gửi hay chưa |
| POST | `/api/v1/accounts/:id/resend-activation` | `ADMIN` | Gửi lại lời mời cho tài khoản PENDING và vô hiệu hóa liên kết cũ |
| POST | `/api/v1/auth/activate` | Công khai | Gửi token, newPassword và confirmPassword trùng nhau (8–128 ký tự). Liên kết dùng một lần trong 30 phút. Khi thành công, tài khoản chuyển sang ACTIVE |
| PUT | `/api/v1/accounts/:id` | `ADMIN` | Cập nhật/khóa tài khoản theo payload hỗ trợ |
| DELETE | `/api/v1/accounts/:id` | `ADMIN` | Xóa tài khoản theo ràng buộc |
| GET | `/api/v1/ops/permissions/matrix` | `ADMIN` | Xem quyền, phân quyền vai trò, phạm vi chi nhánh |
| PUT | `/api/v1/ops/permissions/role` | `ADMIN` | Bật/tắt một quyền cho vai trò |
| PUT | `/api/v1/ops/permissions/branch-scope` | `ADMIN` | Bật/tắt phạm vi chi nhánh cho tài khoản |
| GET | `/api/v1/audit-logs` | `ADMIN` | Tra cứu nhật ký thao tác |
| GET | `/api/v1/system/backup` | `ADMIN` | Xuất JSON một tập con 12 bảng nghiệp vụ; không thay thế backup PostgreSQL đầy đủ |
| POST | `/api/v1/system/restore` | `ADMIN` | Khôi phục tập con dữ liệu từ JSON tương ứng; không thay thế khôi phục PostgreSQL đầy đủ |

## 8. Chi nhánh, bản sao, mua sắm và vận hành

| Method | Endpoint | Truy cập | Mô tả |
| --- | --- | --- | --- |
| GET | `/api/v1/ops/branches` | Công khai theo route hiện tại | Danh sách chi nhánh và kệ |
| POST | `/api/v1/ops/branches` | Admin/quản lý | Tạo chi nhánh |
| POST | `/api/v1/ops/shelves` | Admin/quản lý | Tạo kệ sách |
| GET | `/api/v1/ops/copies` | Đăng nhập | Tra cứu bản sao |
| POST | `/api/v1/ops/copies` | Nhân viên có quyền catalog | Tạo bản sao vật lý |
| PATCH | `/api/v1/ops/copies/:copyId/status` | Nhân viên được cấp quyền | Cập nhật trạng thái bản sao |
| GET | `/api/v1/ops/copies/:copyId/history` | Đăng nhập | Lịch sử trạng thái/điều chuyển bản sao |
| GET | `/api/v1/ops/acquisitions` | Admin, quản lý, cataloger, librarian theo quyền | Kế hoạch, nhà cung cấp, đơn đặt, tiếp nhận và đề xuất |
| POST | `/api/v1/ops/acquisitions/plans` | Người có permission mua sắm | Tạo kế hoạch mua sắm |
| POST | `/api/v1/ops/acquisitions/suppliers` | Admin/quản lý/cataloger | Tạo nhà cung cấp |
| POST | `/api/v1/ops/acquisitions/orders` | Người có quyền mua sắm | Tạo đơn đặt mua |
| POST | `/api/v1/ops/acquisitions/receipts` | Nhân viên được cấp quyền | Ghi nhận tiếp nhận tài liệu |
| GET | `/api/v1/ops/transfers` | Đăng nhập | Danh sách điều chuyển |
| POST | `/api/v1/ops/transfers` | Nhân viên được cấp quyền | Tạo phiếu điều chuyển |
| POST | `/api/v1/ops/transfers/:recordId/decision` | Người duyệt được cấp quyền | Cập nhật quyết định/trạng thái điều chuyển |
| GET | `/api/v1/ops/inventory` | Đăng nhập | Dữ liệu kiểm kê |
| POST | `/api/v1/ops/inventory` | Nhân viên được cấp quyền | Tạo biên bản kiểm kê |
| POST | `/api/v1/ops/disposals` | Nhân viên được cấp quyền | Tạo phiếu thanh lý |
| GET | `/api/v1/ops/finance/reconcile` | Nhân viên tài chính được cấp quyền | Đối soát phiếu thu, thanh toán và điều chỉnh |
| POST | `/api/v1/ops/finance/adjustments` | Nhân viên được cấp quyền | Tạo phiếu điều chỉnh tài chính chờ duyệt |
| POST | `/api/v1/ops/finance/adjustments/:recordId/decision` | Quản lý có permission | Duyệt/từ chối điều chỉnh |
| POST | `/api/v1/ops/finance/online-pay` | Đăng nhập; reader chỉ thanh toán khoản của mình | Ghi nhận thanh toán mô phỏng, có kiểm tra mã giao dịch trùng |
| GET | `/api/v1/ops/overrides` | Đăng nhập | Xem yêu cầu ngoại lệ định mức |
| POST | `/api/v1/ops/overrides` | Đăng nhập | Gửi yêu cầu ngoại lệ mượn |
| POST | `/api/v1/ops/overrides/:exceptionId/decision` | Người duyệt có permission | Duyệt/từ chối yêu cầu ngoại lệ |

Một số endpoint vận hành có quyền chi tiết qua `requirePermission`; hãy kiểm tra route trước khi gọi bằng vai trò cụ thể.

## 9. Tính năng portal bổ sung và chatbot

| Method | Endpoint | Truy cập | Mô tả |
| --- | --- | --- | --- |
| POST | `/api/v1/public/room-bookings/:id/status` | Nhân viên thư viện | Duyệt/cập nhật trạng thái đặt phòng |
| PATCH | `/api/v1/public/book-requests/:id/status` | Nhân viên được cấp quyền | Cập nhật trạng thái yêu cầu tài liệu |
| POST | `/api/v1/portal/news` | Admin/quản lý được cấp quyền | Tạo tin portal |
| PUT | `/api/v1/portal/news/:id` | Admin/quản lý được cấp quyền | Cập nhật tin portal |
| DELETE | `/api/v1/portal/news/:id` | Admin/quản lý được cấp quyền | Xóa tin portal |
| POST | `/api/v1/chatbot/ask` | Công khai, có rate limit | Body `{ query, sessionId? }`; server tự lấy dữ liệu. Trả văn bản, thẻ sách, nguồn và điều hướng |
| DELETE | `/api/v1/chatbot/sessions/:id` | Mã phiên ngẫu nhiên, có rate limit | Xóa ngữ cảnh hội thoại công khai |
| GET | `/api/v1/notifications` | Đăng nhập | Danh sách thông báo của người dùng |
| PATCH | `/api/v1/notifications/:id/read` | Đăng nhập | Đánh dấu một thông báo đã đọc |
| POST | `/api/v1/notifications/read-all` | Đăng nhập | Đánh dấu toàn bộ thông báo đã đọc |
| POST | `/api/v1/ops/books/:bookId/digital-open` | Đăng nhập | Mở/ghi nhận lượt đọc tài nguyên số theo quyền và điều kiện |

## 10. API đề xuất còn thiếu hoặc cần hoàn thiện

Các mục sau phục vụ định hướng sản phẩm; không thấy endpoint tương ứng hoàn chỉnh trong route hiện tại hoặc cần nâng cấp trước khi dùng thực tế.

| Ưu tiên | API đề xuất | Mục đích |
| --- | --- | --- |
| Cao | `POST /api/v1/payment/intents` | Tạo yêu cầu thanh toán với amount, reader, provider và mã idempotency do server quản lý |
| Cao | `POST /api/v1/payment/webhooks/:provider` | Nhận callback đã ký từ VNPay/MoMo/ZaloPay; xác minh chữ ký/trạng thái trước khi ghi công nợ |
| Cao | `GET /api/v1/payment/:id` | Tra cứu trạng thái giao dịch thanh toán từ backend |
| Cao | `GET /api/v1/reader/loans` | API bạn đọc chỉ xem các khoản mượn của chính họ |
| Cao | `GET /api/v1/reader/fines` | Xem nợ hiện tại và lịch sử phát sinh/thu phạt của chính mình |
| Trung bình | `GET /api/v1/public/books/:bookId` | Chi tiết một sách, thống nhất với endpoint tra cứu danh sách |
| Trung bình | `POST /api/v1/auth/logout` hoặc cơ chế thu hồi token | Đăng xuất/thu hồi phiên có hiệu lực phía server nếu cần |
| Trung bình | `GET /api/v1/reports/inventory` | Báo cáo tồn kho/bản sao theo chi nhánh và trạng thái |
| Trung bình | `GET /api/v1/ops/audit-logs` với filter/pagination | Tìm kiếm nhật ký có phân trang, lọc actor/action/time |
| Sau | `GET /api/v1/reader/card` | Tách thông tin thẻ và trạng thái khỏi profile tổng hợp |
| Sau | `GET /api/v1/openapi.json` | Công bố OpenAPI/Swagger cho frontend và tích hợp ngoài |

## 11. Mẫu gọi API

Đăng nhập:

```http
POST /api/v1/auth/login
Content-Type: application/json

{
  "email": "admin@uit.edu.vn",
  "password": "Uit@2026"
}
```

Tạo phiếu mượn sau khi lấy token:

```http
POST /api/v1/loans
Authorization: Bearer <token>
Content-Type: application/json

{
  "readerId": "DG001",
  "bookIds": ["S001", "S002"]
}
```

## 12. Mã nguồn route tương ứng

- `backend/src/modules/auth/auth.routes.ts`: đăng nhập và tài khoản phiên.
- `backend/src/modules/catalog/catalog.routes.ts`: tra cứu, sách, thể loại, tác giả.
- `backend/src/modules/readers/readers.routes.ts`: hồ sơ độc giả.
- `backend/src/modules/circulation/circulation.routes.ts`: mượn, trả, thu tiền, báo cáo.
- `backend/src/modules/admin/admin.routes.ts`: quy định, tài khoản, nhật ký, backup và báo cáo quản trị.
- `backend/src/modules/operations/operations.routes.ts`: bản sao, thẻ, phân quyền và vận hành mở rộng.
- `backend/src/modules/portal/portal-features.routes.ts`: môn học, thông báo, tài nguyên số và tìm kiếm học thuật.
- `backend/src/modules/portal/portal.routes.ts`: portal, đặt trước, gia hạn và dashboard.
- `backend/src/modules/chatbot/chatbot.routes.ts`: chatbot.
