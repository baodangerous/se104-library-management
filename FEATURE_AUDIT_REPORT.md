# Báo cáo audit chức năng hệ thống quản lý thư viện

Ngày audit: 2026-12-07  
Phạm vi: đọc source code, migration SQL, tài liệu và test hiện có. Không sửa source, không chạy migration, không thay đổi dữ liệu và không thực hiện kiểm thử runtime.

## Phần 1: Tổng quan

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS; một ứng dụng chung gồm cổng công khai, workspace thủ thư/quản lý và khu vực độc giả. Điểm vào [frontend/src/App.tsx](frontend/src/App.tsx); điều hướng/role ở [frontend/src/features/workspace/layout/navConfig.ts](frontend/src/features/workspace/layout/navConfig.ts).
- **Backend:** Express, TypeScript, PostgreSQL qua `pg`, JWT, bcryptjs, Zod. API v1 được ghép tại [backend/src/api/v1/router.ts](backend/src/api/v1/router.ts) và bọc hợp đồng tiếng Anh tại `backend/src/api/v1/adapter.ts`.
- **Database:** PostgreSQL, Supabase được hỗ trợ. Migration khởi tạo duy nhất trong `database/migrations/20261128000000_initial_schema.sql`. `backend/src/index.ts` chỉ kiểm tra kết nối, không tự áp dụng migration hoặc seed. Các hàm `migrateOperationalTables`, `migrateAndSeedPortalTables`, `migratePortalFeatures` trong `backend/src/database/migrations/` không được gọi từ điểm khởi chạy; chúng dùng kiểu adapter SQLite cũ.
- **Module chính:** auth; catalog và tác giả; độc giả/thẻ; lưu thông mượn-trả-đặt trước; tiền phạt; báo cáo; quy định; quản lý account/audit/backup; operations (chi nhánh, bản sao, mua sắm, điều chuyển, kiểm kê, thanh lý, bồi thường, điều chỉnh); portal; chatbot.
- **Kiểm thử hiện có:** `tests/unit/chatbot/*` và `tests/e2e/chatbot.spec.ts` chỉ bao phủ chatbot. Không thấy test tự động cho auth, quyền, độc giả, sách, mượn-trả, phạt, báo cáo hoặc migration.
- **Giới hạn kết luận:** không kết nối production database, không xác minh dữ liệu/credentials/deployment và không chạy app. `PARTIAL` nghĩa là logic có trong source nhưng hoạt động end-to-end chưa được chứng minh; `FAIL` là có lỗi tĩnh cụ thể trong source/schema; `UNVERIFIED` là cần chạy ở môi trường phù hợp.

## Phần 2: Feature Audit

| ID | Module | Tính năng | Frontend | Backend | Database | Status | Ghi chú |
|---|---|---|---|---|---|---|---|
| A01 | Auth | Đăng nhập bằng username/password | `LoginModal.tsx`, `authService.ts` | `auth.routes.ts:58-95` | `TAIKHOAN.MatKhauHash` | PARTIAL | bcrypt compare, token 12 giờ và check trạng thái có trong source; runtime chưa chạy. |
| A02 | Auth | Đăng xuất/session restore | `App.tsx`, `authService.ts:11-63` | JWT + `/auth/me` | Không có bảng session/token | PARTIAL | Logout xóa token ở client; không có revoke server-side. Đổi mật khẩu không thu hồi token cũ. |
| A03 | Auth | Đăng nhập nhanh theo vai trò | `LoginModal.tsx`, `authService.ts:82-89` | `auth.routes.ts:97-130` | Lấy account ACTIVE | FAIL | Endpoint công khai nhận role và phát token của account đầu tiên, không yêu cầu password/điều kiện môi trường. Có thể lấy quyền ADMIN. |
| A04 | Auth | Phân quyền theo role và chi nhánh | Sidebar ẩn theo role | `requireRole`, `requirePermission`; `hasBranchScope` | `VAITROQUYEN`, `PHAMVICHINHANH` | FAIL | Role checks có; helper `hasBranchScope` chỉ được định nghĩa, không được gọi. Nhiều API ops/dashboard trả dữ liệu nhiều chi nhánh. |
| A05 | Auth | Bảo vệ hồ sơ độc giả | `ReaderPortalPage.tsx` | `portal.routes.ts:422-467` và `admin.routes.ts:882+` | DOCGIA, loans, receipts | FAIL | Route portal đăng ký trước route admin, chỉ yêu cầu login, không bắt role READER; nếu token không gắn reader thì lấy độc giả đầu tiên. |
| A06 | Auth | Mật khẩu được hash và validation | Login/change password, account form | `auth.routes.ts:136+`, `admin.routes.ts:436+` | `MatKhauHash` | PARTIAL | Hash bcrypt có; độ dài tối thiểu 6 ký tự. Chưa thấy chính sách mạnh hơn hoặc thu hồi phiên sau đổi/reset. |
| B01 | Độc giả | Danh sách, tìm kiếm, lọc độc giả | `ReadersPage`, `readerService.ts` | `readers.routes.ts:38+` | DOCGIA/LOAIDOCGIA | PARTIAL | Search/filter có; chưa có paging API, kết quả lọc ở backend trong bộ nhớ. |
| B02 | Độc giả | Thêm/cập nhật độc giả, kiểm tra tuổi | `ReaderFormModal.tsx` | `readers.routes.ts:98-227`; `catalogRules.ts` | DOCGIA, THAMSO | PARTIAL | Rule tuổi tại ngày lập thẻ và ngày hết hạn 6 tháng được tính; không có runtime test, email không unique ở schema. |
| B03 | Độc giả | Xóa/vô hiệu hóa độc giả | `ReadersPage` | `readers.routes.ts:228-275` | FK và lịch sử | PARTIAL | Chặn xóa nếu có lịch sử/công nợ; không có luồng vô hiệu hóa độc giả. Tài khoản có ACTIVE/LOCKED nhưng thẻ là đối tượng riêng. |
| B04 | Độc giả | Loại độc giả, lập thẻ, ngày hết hạn | `readerService`, form độc giả | `readers.routes.ts:31-160` | LOAIDOCGIA, THETHUVIEN | PARTIAL | Tạo thẻ và tính hạn có; nếu bản ghi không có `THETHUVIEN`, route mượn vẫn cho qua điều kiện active card. |
| C01 | Sách | Thêm/sửa/xóa/tra cứu sách | `BooksPage`, `BookFormModal`, `bookService` | `catalog.routes.ts` | SACH, SACH_TACGIA | PARTIAL | CRUD và filters có; chưa xác minh bằng API/DB thật. |
| C02 | Sách | Tác giả và thể loại | `AuthorsPanel`, `RegulationsPage` | `catalog.routes.ts:305+` | TACGIA, THELOAI | PARTIAL | CRUD có; xóa thể loại có chặn khi còn sách. |
| C03 | Sách | Quản lý nhà xuất bản riêng | `BookFormModal` có field publisher | Lưu trực tiếp `SACH.NhaXuatBan` | Không có bảng NHAXUATBAN | MISSING | Có nhập/lọc chuỗi NXB nhưng không có danh mục, CRUD hoặc FK nhà xuất bản. |
| C04 | Sách | Năm xuất bản, trị giá, nhập sách | Form sách | `validateBookIntake` và `catalog.routes.ts` | `SACH.NamXuatBan`, `TriGia`, `NgayNhap` | PARTIAL | Kiểm tra năm không tương lai, tuổi xuất bản tối đa theo THAMSO và trị giá không âm; chưa runtime test. |
| C05 | Sách | Số lượng và trạng thái bản sao | `BooksPage`, operations copies | `getBooksWithStatus`; `circulation.routes.ts` | BANSAO và chi tiết mượn | FAIL | Availability ở `getBooksWithStatus` tính theo việc có bất kỳ lượt mượn active của **đầu sách**, không theo số BANSAO sẵn sàng. Mượn nhiều bản cùng đầu sách bị coi là unavailable; chi tiết mượn không lưu `MaBanSao`. |
| C06 | Sách | Ảnh bìa | Upload trong `BookFormModal` | `catalog.routes.ts:30+` tải lên Supabase Storage | `SACH.AnhBia` | PARTIAL | Luồng upload có trong source; cần bucket/secret và kiểm thử quyền, loại MIME, kích thước, URL thực tế. |
| D01 | Mượn | Tạo phiếu và kiểm tra điều kiện | `LoansPage`, `useLoans.ts` | `circulation.routes.ts:87-230` | PHIEUMUON, CHITIETPHIEUMUON, THETHUVIEN | FAIL | Kiểm tra hạn thẻ, quá hạn, số lượng, sách có sẵn và hạn trả có; nhưng nếu không có bản ghi thẻ thì `totalCards === 0` không bị từ chối. Availability theo đầu sách làm sai với nhiều bản sao. |
| D02 | Mượn | Giới hạn 5 quyển/4 ngày và lịch sử | UI mượn/lịch sử | `validateBorrowEligibility` | THAMSO, loan detail | PARTIAL | Giá trị mặc định có trong schema; runtime DB cần được seed. Chặn trùng MaSach trong cùng phiếu, do đó không thể mượn nhiều bản sao của cùng đầu sách. |
| D03 | Mượn | Đặt trước, FIFO, giữ chỗ | Portal/workspace loans | `portal.routes.ts:262-355`, return handler | DATTRUOC | FAIL | Tạo/queue có; hủy đặt trước chỉ kiểm tra đăng nhập, không kiểm tra ownership hoặc role nên người dùng có thể hủy phiếu người khác. |
| E01 | Trả | Nhận trả, ngày thực tế, số ngày trễ, tiền phạt | `ReturnsPage`, return form | `circulation.routes.ts:345-520` | PHIEUTRA, CHITIETPHIEUTRA | PARTIAL | Validate ngày và tính 1.000/ngày; ghi nhận phiếu và tổng nợ trong transaction. Chưa runtime test. |
| E02 | Trả | Cập nhật trạng thái bản sao chính xác | Return form | `circulation.routes.ts:435+` | BANSAO không liên kết loan detail | FAIL | Trả theo `MaSach` và lấy một bản sao đang mượn đầu tiên, không biết bản sao nào thuộc lượt mượn này; lịch sử bản sao có thể lệch. |
| E03 | Trả | Lịch sử trả | `ReturnHistoryList` | `/phieutra` và reader profile | PHIEUTRA/CHITIETPHIEUTRA | PARTIAL | Có endpoint và UI; chưa có runtime evidence. |
| F01 | Tiền phạt | Tạo công nợ khi trả trễ | `FinesPage` | return handler | DOCGIA.TongNo + PHIEUTRA | PARTIAL | Cập nhật tổng nợ trong transaction; cần kiểm thử đồng thời và rounding. |
| F02 | Tiền phạt | Thu một phần/toàn bộ, không thu vượt nợ | `FineFormCard`, `useFines.ts` | `circulation.routes.ts:539-628`, `validateFinePayment` | PHIEUTHUTIENPHAT, DOCGIA | PARTIAL | Kiểm tra amount > 0 và <= nợ; logic có transaction nhưng chưa xác minh race/concurrency trên PostgreSQL. |
| F03 | Tiền phạt | Thanh toán online | Reader portal | `operations.routes.ts` payment flow | GIAODICHTHANHTOAN | PARTIAL | Theo `docs/IMPLEMENTATION_NOTES.md`, cổng VNPay/Momo/ZaloPay đang mô phỏng; không có xác thực callback/chữ ký nhà cung cấp thật. |
| G01 | Báo cáo | BM7.1 theo tháng/thể loại/tỷ lệ | `ReportsPage`, `ReportBM71Panel` | `admin.routes.ts:31-79` | THỂLOAI, loan details | PARTIAL | SQL tổng hợp và tính phần trăm có; chưa test đối chiếu số liệu thật. |
| G02 | Báo cáo | BM7.2 sách trễ hạn/đã trả trễ | `ReportBM72Panel` | `admin.routes.ts:82-173` | loan/return detail | PARTIAL | Lọc theo ngày có, sai định dạng ngày âm thầm chuyển về hôm nay thay vì trả 400. |
| G03 | Báo cáo | Lọc thời gian và xuất báo cáo | Bộ lọc và CSV export | `reportService.ts` | Các bảng nghiệp vụ | PARTIAL | CSV export BM7.1/BM7.2 có; chưa có bằng chứng export PDF. |
| H01 | Quy định | Thay đổi tuổi, hạn thẻ, tuổi sách, quota/thời hạn mượn | `RegulationsPage` | `admin.routes.ts:179-265` | THAMSO | PARTIAL | Validation có; GET `/thamso` chỉ requireAuth nên mọi role đăng nhập đọc được. Cập nhật không atomic với các ghi LICHSUCAUHINH. |
| H02 | Quy định | Quản lý thể loại và lưu lịch sử | Categories card | `catalog.routes.ts`, `admin.routes.ts` | THELOAI, LICHSUCAUHINH | PARTIAL | CRUD category có; cập nhật THAMSO chỉ ghi lịch sử cho 3/6 tham số, không ghi tuổi min/max và khoảng cách năm. |
| H03 | Quy định | QĐ1/QĐ2/QĐ4 | Shared business rules | `catalogRules.ts`, `circulationRules.ts` | THAMSO | PARTIAL | Giá trị 18–55, 6 tháng, 8 năm, 5 quyển, 4 ngày có; số lượng/phân loại A/B/C không được đảm bảo bằng schema hoặc logic. |
| I01 | Dashboard | KPI/hoạt động | `DashboardPage`, charts | `catalog.routes.ts`, `portal.routes.ts` | Nghiệp vụ cốt lõi | PARTIAL | Có tổng hợp; thống kê sách sẵn có kế thừa lỗi tính theo đầu sách. |
| I02 | Tìm kiếm/lọc | Portal và workspace | Service lọc client/server | Catalog endpoints | SACH, TACGIA, THELOAI | PARTIAL | Có tìm/lọc; đa phần tải toàn bộ dữ liệu rồi lọc client. |
| I03 | Phân trang | Bảng dữ liệu | `data-table.tsx` | API phần lớn không paging | Nhiều bảng | PARTIAL | Một số bảng chia trang ở client; endpoint list books/readers/loans không có pagination thống nhất, giới hạn cứng có nơi 300. |
| I04 | Trạng thái UI | Loading/error/toast | Nhiều hooks/pages | Error middleware/API adapter | — | PARTIAL | Nhiều màn có spinner/toast; chưa đủ bằng chứng mọi thao tác/page có error và empty states nhất quán. |
| I05 | Xác nhận xóa | CRUD screens | Dialog/components | DELETE handlers | — | PARTIAL | Có kiểm tra nghiệp vụ ở backend; không xác minh mọi thao tác xóa đều có confirm dialog. |
| I06 | Nhật ký | Audit thao tác | `AuditLogPage` | `writeAuditLog`, auth/route handlers | NHATKYTHAOTAC | PARTIAL | Có ghi nhiều thao tác thành công; không thấy log đăng nhập thất bại, và chưa chứng minh mọi mutation đều được log. |
| I07 | Responsive | Desktop/tablet/mobile | Tailwind responsive classes | — | — | UNVERIFIED | Không chạy trình duyệt ở nhiều viewport trong audit này. |
| X01 | Portal đặt phòng | Tạo/duyệt/hủy lịch | `ServicesPage`, staff requests | `portal.routes.ts:49-188` | DATPHONG CHECK | FAIL | API insert `Chờ duyệt` và status handler cho phép giá trị này, nhưng migration CHECK chỉ cho `Đã xác nhận`, `Đã hủy`; insert/update sẽ bị DB từ chối. Hủy công khai không xác thực. |
| X02 | Portal yêu cầu sách | Tạo/list/duyệt yêu cầu | `ServiceRequestsManagePage` | `portal.routes.ts:190-258` | YEUCAUTAILIEU CHECK | FAIL | Route/UI dùng `Đã duyệt mua`, `Đã bổ sung`; CHECK chỉ cho `Đã duyệt bổ sung`, `Đã có trong kho`. Cập nhật hai trạng thái sẽ fail DB. GET public trả toàn bộ họ tên/email/lý do người gửi. |
| X03 | Sao lưu/khôi phục | JSON backup | `BackupPage` | `admin.routes.ts:622-878` | Chỉ 12 bảng cốt lõi | FAIL | Không phải backup DB đầy đủ: bỏ qua account, log, cards, copies, portal và operations. Restore xóa/rebuild tập bảng lõi nhưng không restore các bảng khác; nguy cơ mất/liên kết dữ liệu không đồng bộ. |
| X04 | Operations mở rộng | Mua sắm, chuyển, kiểm kê, thanh lý, bồi thường | Các workspace pages | `operations.routes.ts` | Nhiều bảng migration | PARTIAL | Nhiều route và rule có; branch scope, race conditions và tích hợp thực tế chưa được kiểm chứng. |
| X05 | Khởi tạo DB mới | Bootstrap tham số và admin đầu tiên | Không có setup wizard | Startup không migrate/seed | Migration không có INSERT seed cốt lõi | FAIL | Chạy migration mới tạo bảng nhưng không tạo THAMSO row, loại độc giả/thể loại hoặc account; login không thể hoạt động nếu chưa có seed thủ công. `getThamSo()` ném lỗi khi thiếu row. |
| X06 | Test coverage | Regression cho nghiệp vụ | — | Chỉ chatbot tests | — | UNVERIFIED | Không có test tự động cho các feature được audit; các test cases dưới đây chưa chạy. |

## Phần 3: Bug Report

| Bug ID | Tính năng | Mô tả lỗi | Mức độ | Nguyên nhân | Hướng xử lý |
|---|---|---|---|---|---|
| BUG-01 | Authentication | Bất kỳ client nào cũng gọi `POST /auth/demo-login` để lấy token của role chọn, kể cả ADMIN. | Critical | Endpoint không xác thực, không guard môi trường demo. | Tắt hoàn toàn trên production hoặc buộc xác thực demo riêng, không dùng account thật; thêm test unauthenticated. |
| BUG-02 | Reader profile | User bất kỳ đã đăng nhập, kể cả librarian/account không gắn độc giả, có thể đọc hồ sơ và lịch sử của bản ghi DOCGIA đầu tiên. | Critical | Route đầu tiên ở portal chỉ `requireAuth` và fallback `SELECT MaDocGia ... LIMIT 1`; router được mount trước admin route. | Chỉ cho READER và bắt buộc `req.user.MaDocGia`; bỏ fallback dữ liệu người khác. |
| BUG-03 | Dữ liệu cá nhân portal | GET public book requests trả toàn bộ email, người gửi và lý do. | High | `SELECT * FROM YEUCAUTAILIEU` trên route public. | Chỉ staff được lấy danh sách; public API trả trạng thái của request bằng token/ID khó đoán và field tối thiểu. |
| BUG-04 | Đặt phòng | Người ngoài có thể hủy lịch bằng mã đặt phòng; endpoint GET public cũng liệt kê email và thông tin người đặt. | High | GET/cancel public, không có owner token/login hay xác nhận quyền sở hữu. | Bảo vệ listing, chỉ trả availability; hủy yêu cầu ownership/secret xác nhận hoặc staff auth. |
| BUG-05 | Đặt trước sách | Người dùng đăng nhập có thể hủy reservation của reader khác bằng ID. | High | PATCH cancel chỉ `requireAuth`, cập nhật theo ID mà không so owner/role. | Kiểm tra `MaDocGia` của reader hoặc role staff; chỉ cho hủy trạng thái đang hoạt động. |
| BUG-06 | Đặt phòng | Tạo lịch mới với status `Chờ duyệt` bị DB CHECK từ chối. | High | `portal.routes.ts:95` khác CHECK ở migration lines 446-456. | Thống nhất enum API, TypeScript và schema/migration; kiểm thử create/status round-trip. |
| BUG-07 | Yêu cầu sách | Cập nhật sang `Đã duyệt mua` hoặc `Đã bổ sung` bị DB CHECK từ chối. | High | Route `portal.routes.ts:240` và UI không khớp CHECK migration lines 459-469. | Chọn một bộ trạng thái thống nhất rồi migration/contract/test theo bộ đó. |
| BUG-08 | Mượn/trả/tồn kho | Số bản sao vật lý không được phản ánh đúng: catalog availability theo title, loan detail không liên kết copy, return chọn copy bất kỳ. | High | `getBooksWithStatus()` và schema `CHITIETPHIEUMUON` không có MaBanSao; copy workflow tách khỏi loan identity. | Gắn loan detail với copy ID, khóa/chọn copy trong transaction, tính tồn kho từ BANSAO. |
| BUG-09 | Phân quyền chi nhánh | Tài khoản giới hạn chi nhánh vẫn có thể gọi endpoint không lọc/kiểm tra branch scope. | High | `hasBranchScope` không được sử dụng; nhiều list/operations endpoints trả toàn hệ thống. | Áp scope ở mọi query/mutation và kiểm thử cross-branch access. |
| BUG-10 | Bootstrap | Database mới không có THAMSO/account seed; app không có đường tạo admin đầu tiên. | High | Migration chỉ CREATE/ALTER/INDEX; startup chỉ `SELECT 1`; seed functions không được gọi. | Tạo quy trình seed an toàn, idempotent và bootstrap admin qua secret/environment hoặc CLI. |
| BUG-11 | Backup/restore | Restore JSON có thể thay dữ liệu cốt lõi nhưng không phục hồi các bảng mở rộng và account; file không phải backup có thể khôi phục toàn hệ thống. | High | Snapshot/schema chỉ liệt kê 12 bảng; restore xóa nhiều bảng phụ thuộc. | Dùng native PostgreSQL backup/restore hoặc snapshot versioned bao phủ đầy đủ schema, xác minh trước restore. |
| BUG-12 | Session | Access token còn hiệu lực đến 12 giờ sau đổi mật khẩu; không có revoke session. | Medium | JWT stateless, không lưu `tokenVersion`/session ID. | Thêm token version/revoke list hoặc rotation và thu hồi phiên khi reset/đổi mật khẩu. |
| BUG-13 | Báo cáo BM7.2 | Ngày filter sai format bị im lặng đổi thành hôm nay. | Low | Handler dùng `isValidIsoDate ? value : today`. | Trả 400 cho ngày không hợp lệ để tránh báo cáo sai mà không biết. |
| BUG-14 | Quy định | Lịch sử hiệu lực thiếu tuổi min/max và khoảng cách năm; update chính không nằm chung transaction với insert lịch sử. | Medium | `trackConfigChange` chỉ gọi cho 3 tham số; nhiều câu SQL độc lập. | Ghi lịch sử đủ trường và transaction hóa cập nhật + lịch sử. |

## Phần 4: Test Cases

Actual Result của các test dưới đây là **Chưa chạy** vì yêu cầu audit chỉ đọc source; Status là `UNVERIFIED`. Khi thực hiện, dùng database test riêng và dữ liệu giả.

| Test ID | Chức năng | Tiền điều kiện | Dữ liệu kiểm thử | Các bước thực hiện | Expected Result | Actual Result | Status |
|---|---|---|---|---|---|---|---|
| T-A01 | Đăng nhập hợp lệ | Có account ACTIVE | Đúng username/password | POST `/auth/login`; gọi `/auth/me` bằng token | 200, token hợp lệ, đúng user | Chưa chạy | UNVERIFIED |
| T-A02 | Đăng nhập sai/locked | Account locked và account tồn tại | Sai password; locked user | Thử login lần lượt | 401/403, không phát token | Chưa chạy | UNVERIFIED |
| T-A03 | Demo login không xác thực | Không token | `role=ADMIN` | POST `/auth/demo-login` | Production phải từ chối; source hiện có khả năng phát token (BUG-01) | Chưa chạy | UNVERIFIED |
| T-A04 | Phân quyền API | Token READER/LIBRARIAN/ADMIN | Gọi `/taikhoan`, `/reader/profile`, endpoint khác chi nhánh | Gọi endpoint bằng từng role | 403 hoặc chỉ dữ liệu đúng scope; kiểm tra leak (BUG-02/09) | Chưa chạy | UNVERIFIED |
| T-A05 | Đổi mật khẩu và phiên cũ | Có token hiện hành | Mật khẩu mới hợp lệ | Đổi mật khẩu rồi dùng token cũ | Theo policy: phiên cũ bị thu hồi | Chưa chạy | UNVERIFIED |
| T-B01 | Lập thẻ trong giới hạn tuổi | THAMSO 18–55, hạn 6 tháng | Ngày sinh đúng 18, 55 tuổi; rồi 17/56 | Tạo độc giả | Boundary hợp lệ; ngoài biên bị 400; ngày hết hạn +6 tháng | Chưa chạy | UNVERIFIED |
| T-B02 | Validation độc giả | Staff token | Email sai, ngày sinh sai, loại không tồn tại | POST `/docgia` | 400, DB không đổi | Chưa chạy | UNVERIFIED |
| T-B03 | Xóa độc giả có lịch sử/nợ | Có loan/receipt hoặc TongNo > 0 | Reader đã có giao dịch | DELETE `/docgia/:id` | Từ chối, lịch sử giữ nguyên | Chưa chạy | UNVERIFIED |
| T-C01 | Nhập sách theo tuổi xuất bản | Có THAMSO | Đúng 8 năm, 9 năm, năm tương lai, trị giá âm | POST `/sach` | Boundary 8 năm được nhận; các giá trị sai bị từ chối | Chưa chạy | UNVERIFIED |
| T-C02 | Mượn nhiều bản sao cùng title | Có 2 BANSAO ready cùng MaSach | Cùng MaSach 2 lần trong một phiếu | Tạo phiếu mượn 2 copy | 2 bản ghi copy riêng; source hiện dedupe title (BUG-08) | Chưa chạy | UNVERIFIED |
| T-C03 | Upload cover an toàn | Supabase Storage test bucket | JPEG hợp lệ, MIME giả, quá kích thước, no auth | Upload qua API | Chỉ file hợp lệ và role được phép; URL công khai trả đúng | Chưa chạy | UNVERIFIED |
| T-D01 | Mượn hợp lệ | Có độc giả, thẻ active, sách sẵn sàng | 1–5 quyển, hạn trả 4 ngày | POST `/phieumuon` | Phiếu và chi tiết được tạo; copy status chuyển mượn | Chưa chạy | UNVERIFIED |
| T-D02 | Mượn boundary/quota | Reader đang giữ 4 hoặc 5 quyển | Mượn thêm 1 hoặc 2 | Tạo phiếu | 5 được phép; vượt 5 bị từ chối | Chưa chạy | UNVERIFIED |
| T-D03 | Mượn với thiếu thẻ/quá hạn | Reader thiếu card row hoặc có loan overdue | MaDocGia và sách hợp lệ | POST `/phieumuon` | Không có thẻ hoặc đang quá hạn phải bị chặn | Chưa chạy | UNVERIFIED |
| T-D04 | Đặt trước và hủy chéo user | Hai reader, một reservation | Token reader B + ID của reader A | PATCH cancel | 403; source hiện chưa check owner (BUG-05) | Chưa chạy | UNVERIFIED |
| T-E01 | Trả đúng hạn/trễ hạn | Loan active | Trả đúng hạn, trễ 1 ngày, ngày trước ngày mượn | POST `/phieutra` | Phạt 0/1.000; ngày sai bị từ chối | Chưa chạy | UNVERIFIED |
| T-E02 | Trả hai copy cùng title | Hai loan details cùng MaSach | Trả riêng từng detail | Tạo phiếu trả từng detail | Đúng copy tương ứng chuyển trạng thái; kiểm tra BUG-08 | Chưa chạy | UNVERIFIED |
| T-F01 | Thu phạt boundary | Reader có nợ 100.000 | 0, 1, 100.000, 100.001 | POST `/phieuthu` | 0/overpay bị từ chối; payment <= debt cập nhật còn nợ | Chưa chạy | UNVERIFIED |
| T-F02 | Thu đồng thời | Reader có nợ 100.000 | Hai request 70.000 song song | Gửi cùng lúc | Tổng thu không vượt nợ, không âm debt | Chưa chạy | UNVERIFIED |
| T-G01 | BM7.1 đối chiếu | Seed mượn nhiều thể loại trong tháng | Tháng/năm hợp lệ, tháng 0/13 | GET `/baocao/bm71` | Counts/tỷ lệ khớp fixture; ngày sai bị 400 | Chưa chạy | UNVERIFIED |
| T-G02 | BM7.2 đối chiếu | Có overdue active và returned late | Ngày biên hạn và ngày sau hạn | GET `/baocao/bm72` | Chỉ hàng trễ tính đúng số ngày/phạt | Chưa chạy | UNVERIFIED |
| T-H01 | Cập nhật quy định | Admin/HEAD và reader tokens | Tuổi min>=max, số âm, hợp lệ | PUT `/thamso` theo role | Invalid bị 400; reader bị 403; lịch sử ghi đủ thay đổi | Chưa chạy | UNVERIFIED |
| T-X01 | Đặt phòng status DB constraint | DB từ migration mới | Create room booking; duyệt | POST rồi PATCH status | Trạng thái route và CHECK thống nhất; source hiện mismatch (BUG-06) | Chưa chạy | UNVERIFIED |
| T-X02 | Yêu cầu sách status DB constraint | DB từ migration mới | Chuyển sang hai trạng thái terminal | PATCH status | Không vi phạm CHECK; source hiện mismatch (BUG-07) | Chưa chạy | UNVERIFIED |
| T-X03 | Public privacy/cancel | Không token | GET requests/bookings, cancel bằng ID | Gọi endpoint public | Không lộ PII hoặc sửa record người khác; kiểm tra BUG-03/04 | Chưa chạy | UNVERIFIED |
| T-X04 | Bootstrap database trống | DB test mới, chỉ apply migration | Không seed thủ công | Start backend, login, GET THAMSO | Có hướng dẫn/seed tạo account và config; source hiện thiếu (BUG-10) | Chưa chạy | UNVERIFIED |
| T-X05 | Backup/restore round-trip | DB test chứa dữ liệu mọi module | Export rồi restore sang DB sạch | Dùng BackupPage/API | Tất cả bảng và quan hệ được khôi phục; kiểm tra BUG-11 | Chưa chạy | UNVERIFIED |
| T-I01 | Responsive và lỗi mạng | FE test, API stub down | Desktop/tablet/mobile; timeout/500 | Mở các màn core và thao tác | Layout không tràn, loading/error/empty states rõ | Chưa chạy | UNVERIFIED |

## Phần 5: Đánh giá tổng thể

Tổng số nhóm tính năng trong bảng audit: **44**.

| Status | Số lượng |
|---|---:|
| PASS | 0 |
| PARTIAL | 30 |
| FAIL | 11 |
| MISSING | 1 |
| UNVERIFIED | 2 |

Không có `PASS` vì chưa chạy kiểm thử runtime. Các nhóm `FAIL` là A03, A04, A05, C05, D01, D03, E02, X01, X02, X03 và X05. Tổng: **44 nhóm = 30 PARTIAL + 11 FAIL + 1 MISSING + 2 UNVERIFIED; PASS 0**.

### Bản đồ vị trí bằng chứng

Các vị trí dưới đây là điểm vào logic chính; chi tiết kết luận/giới hạn nằm ở bảng Feature Audit và Bug Report.

| ID | Vị trí source chính |
|---|---|
| A01–A03, A06 | `backend/src/modules/auth/auth.routes.ts:58-130,136-190`; `frontend/src/services/authService.ts:40-100` |
| A02, A04 | `backend/src/middleware/auth.ts:7-31,47-108,112-159`; `backend/src/modules/operations/operations.routes.ts:467-545`; `rg` audit cho thấy `hasBranchScope` chỉ có khai báo tại `backend/src/middleware/auth.ts:112` |
| A05 | `backend/src/modules/portal/portal.routes.ts:422-467`; route mount precedence `backend/src/api/v1/router.ts:11-19` |
| B01–B04 | `backend/src/modules/readers/readers.routes.ts:31-275`; `shared/services/rules/catalogRules.ts:12-74`; `database/migrations/20261128000000_initial_schema.sql:3-25,188-205` |
| C01–C04, C06 | `backend/src/modules/catalog/catalog.routes.ts:30-99,107-145,305-700`; `shared/services/rules/catalogRules.ts:41-74`; `frontend/src/services/bookService.ts:1-180` |
| C05, D01–D02, E02 | `backend/src/shared/route-utils.ts:10-137`; `backend/src/modules/circulation/circulation.routes.ts:87-230,345-475`; schema `database/migrations/20261128000000_initial_schema.sql:50-74,142-185` |
| D03, E01, E03, F01–F02 | `backend/src/modules/portal/portal.routes.ts:262-355`; `backend/src/modules/circulation/circulation.routes.ts:345-628`; `shared/services/rules/circulationRules.ts:20-119` |
| F03, X04 | `docs/IMPLEMENTATION_NOTES.md:13-16`; `backend/src/modules/operations/operations.routes.ts` |
| G01–G02 | `backend/src/modules/admin/admin.routes.ts:31-173`; frontend `frontend/src/features/workspace/reports/ReportsPage.tsx`, `ReportBM71Panel.tsx`, `ReportBM72Panel.tsx` |
| G03 | `frontend/src/services/reportService.ts:1-47`; report UI `frontend/src/features/workspace/reports/ReportsPage.tsx` |
| H01–H03 | `backend/src/modules/admin/admin.routes.ts:179-265,281-402`; `shared/services/rules/catalogRules.ts:76-107`; `database/migrations/20261128000000_initial_schema.sql:89-100,215-226` |
| I01–I06 | `frontend/src/features/workspace/dashboard/DashboardPage.tsx`; `frontend/src/components/ui/data-table.tsx:5-75`; representative async UI `frontend/src/features/workspace/loans/useLoans.ts`, `fines/useFines.ts`, `reports/useReports.ts`; log API `backend/src/modules/admin/admin.routes.ts:609-620` |
| I07 | Chưa thực hiện browser/viewport run; source UI nằm trong `frontend/src/features/**` |
| X01–X02 | `backend/src/modules/portal/portal.routes.ts:49-188,190-258`; SQL CHECK `database/migrations/20261128000000_initial_schema.sql:446-469`; shared states `shared/types/portal.ts:45-65` |
| X03 | `backend/src/modules/admin/admin.routes.ts:622-878`; `frontend/src/features/workspace/admin/BackupPage.tsx` |
| X05 | `backend/src/index.ts:1-90`; `backend/src/shared/route-utils.ts:6-9`; migration seed search: migration SQL không có INSERT cho THAMSO/TAIKHOAN/LOAIDOCGIA/THELOAI |
| X06 | Test inventory: `tests/unit/chatbot/*`, `tests/e2e/chatbot.spec.ts`; không có test nghiệp vụ khác trong repository |

Ưu tiên xử lý:

1. **Critical:** tắt/khóa demo login production; chặn truy cập hồ sơ độc giả chéo user.
2. **High:** bỏ leak PII và hủy public/cross-owner; thống nhất CHECK enum đặt phòng/yêu cầu sách; gắn loan detail với bản sao; enforce branch scope.
3. **High:** bổ sung bootstrap/seed an toàn và cải thiện backup/restore toàn hệ thống.
4. **Medium:** quản lý NXB, đầy đủ lịch sử quy định, pagination API, test backend nghiệp vụ, session revocation.
5. **Low:** xử lý invalid date report rõ ràng, kiểm tra responsive và chuẩn hóa empty/error/confirmation states.

## Phần 6: Kế hoạch hoàn thiện

### Critical

- Khóa `POST /auth/demo-login` khỏi production và kiểm thử unauthenticated role escalation.
- Sửa reader profile để chỉ cho phép account READER đọc đúng hồ sơ liên kết; xóa fallback lấy độc giả đầu tiên.

### High

- Bảo vệ danh sách yêu cầu sách và lịch đặt phòng; không trả PII public.
- Yêu cầu xác thực quyền sở hữu khi hủy phòng/đặt trước.
- Đồng bộ enum status giữa UI, API, shared types và migration SQL.
- Thiết kế liên kết `CHITIETPHIEUMUON` với `BANSAO`; dùng transaction/locking để không cho mượn cùng copy hai lần đồng thời.
- Enforce `PHAMVICHINHANH` ở mọi endpoint đọc/ghi cần giới hạn chi nhánh.
- Tạo seed/bootstrap admin/config có kiểm soát; chạy migration qua quy trình deployment có version và kiểm tra kết quả.
- Thay JSON backup subset bằng PostgreSQL backup thật hoặc snapshot đầy đủ có versioning, validation và rollback.

### Medium

- Thêm bảng/danh mục nhà xuất bản nếu yêu cầu nghiệp vụ cần quản lý riêng.
- Ghi lịch sử cho đầy đủ tham số quy định, transaction hóa update + audit.
- Thêm pagination server-side cho catalog, độc giả, mượn-trả, log và operations.
- Bổ sung integration tests cho API/PostgreSQL, auth/RBAC, boundary nghiệp vụ và constraint DB; ưu tiên test hồi quy cho BUG-01 đến BUG-11.
- Xác định chính sách revoke token và tăng cường password policy.

### Low

- Báo lỗi rõ khi ngày báo cáo sai định dạng.
- Kiểm tra thêm PDF export nếu nghiệp vụ cần ngoài CSV.
- Chạy kiểm tra UI trên desktop/tablet/mobile và rà soát loading/error/empty/confirm cho mọi thao tác.

