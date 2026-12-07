# Phân chia công việc dự án Quản lý thư viện

Tài liệu này chia phạm vi cho 5 thành viên theo vai trò FE, BE, 2 Fullstack và AI. Trạng thái được đối chiếu với các file hiện có trong source tại thời điểm lập bảng; “Đã có” nghĩa là đã có module triển khai, chưa mặc định rằng mọi luồng đã được kiểm thử hoàn chỉnh trên môi trường triển khai.

## Quy ước trạng thái

| Trạng thái | Ý nghĩa |
| --- | --- |
| Đã có | Source có giao diện, API hoặc logic tương ứng; cần kiểm tra tích hợp khi nghiệm thu. |
| Cần rà soát | Đã có một phần nhưng cần sửa, hoàn thiện hoặc xác minh theo yêu cầu. |
| Chưa xác nhận | Không đủ bằng chứng trong source để kết luận đã đáp ứng. |

## Phân công tổng quan

| Thành viên / vai trò | Phạm vi chính | Module/file liên quan | Trạng thái hiện tại | Công việc cần làm |
| --- | --- | --- | --- | --- |
| Thành viên 1 — FE | Giao diện dùng chung, cổng thông tin, responsive, điều hướng và tích hợp API phía client | `frontend/src/App.tsx`, `frontend/src/features/portal/`, `frontend/src/features/workspace/layout/`, `frontend/src/components/`, `frontend/src/services/apiClient.ts`, `frontend/src/styles/` | Đã có giao diện portal và workspace với nhiều trang nghiệp vụ | Rà soát trạng thái loading/error/empty, responsive và khả năng truy cập; kiểm tra các màn hình gọi đúng API; đồng bộ nhãn hiển thị theo nghiệp vụ hiện hành. |
| Thành viên 2 — BE | API nền tảng, xác thực/phân quyền, PostgreSQL, cấu hình môi trường và tính toàn vẹn dữ liệu | `backend/server.ts`, `backend/server/postgres.ts`, `backend/server/auth.ts`, `backend/server/security.ts`, `backend/server/routes/authRoutes.ts`, `backend/server/routes/adminRoutes.ts`, `database/migrations/` | Đã có Express API, JWT, bcrypt, Zod, Supabase PostgreSQL, migration và kiểm tra quyền | Ưu tiên đồng bộ tài liệu triển khai với implementation; kiểm tra migration trên PostgreSQL host sạch; rà soát rate limit, biến môi trường, backup/restore và transaction ở các luồng ghi nhiều bảng. |
| Thành viên 3 — Fullstack (nghiệp vụ thư viện) | Độc giả/thẻ, danh mục sách, mượn–trả, tiền phạt và lịch sử | `frontend/src/features/workspace/readers/`, `books/`, `loans/`, `returns/`, `fines/`, `reader-portal/`; `backend/server/routes/readerRoutes.ts`, `catalogRoutes.ts`, `circulationRoutes.ts`; `shared/lib/businessRules.ts` | Các màn hình, API và quy tắc chính đã có; có unit/integration tests liên quan | Rà soát quy tắc tuổi/thẻ/hạn trả, chống mượn trùng, kiểm soát tồn bản sao, trả một phần, tính phạt; xác nhận luồng bạn đọc chỉ truy cập dữ liệu của chính mình; bổ sung kiểm thử các trường hợp biên còn thiếu. |
| Thành viên 4 — Fullstack (vận hành & báo cáo) | Báo cáo BM7.1/BM7.2, quy định, tài khoản, backup, mua sắm, điều chuyển, kiểm kê và dịch vụ thư viện | `frontend/src/features/workspace/reports/`, `regulations/`, `admin/`, `acquisitions/`, `transfers/`, `inventory/`; `backend/server/routes/adminRoutes.ts`, `operationalRoutes.ts`, `portalRoutes.ts` | Các module vận hành và báo cáo đã có; nhiều phần vượt phạm vi báo cáo giữa kỳ | Sửa backup/restore để bao phủ hoặc xác định rõ các bảng dữ liệu mở rộng; kiểm tra BM7.2 với ngày báo cáo và sách chưa trả; rà soát sự nhất quán giữa nghiệp vụ, giao diện và tài liệu API. |
| Thành viên 5 — AI | Chatbot thư viện, truy xuất thông tin sách/ngành, trải nghiệm hội thoại và đánh giá chất lượng câu trả lời | `frontend/src/features/chatbot/`, `backend/server/chatbotRoute.ts`, `shared/services/`, `frontend/tests/unit/chatbot/libBotEngine.test.ts` | Đã có widget chatbot, engine cục bộ, route backend và kiểm thử logic cơ bản | Kiểm tra fallback khi thiếu `GEMINI_API_KEY`, kiểm soát câu trả lời theo dữ liệu thật, xử lý câu hỏi không có kết quả; bổ sung tập câu hỏi đánh giá và xác minh giới hạn tốc độ/API key khi tích hợp model ngoài. |

## Đối chiếu theo nhóm chức năng

| Nhóm chức năng | Bằng chứng trong source | Đánh giá | Việc còn lại / người phụ trách |
| --- | --- | --- | --- |
| Giao diện portal và workspace | `frontend/src/features/portal/`, `frontend/src/features/workspace/` | Đã có nhiều trang và luồng thao tác | Kiểm tra trải nghiệm xuyên suốt, trạng thái lỗi và responsive — FE |
| Quản lý độc giả và thẻ | `readerRoutes.ts`, `operationalRoutes.ts`, `ReadersPage.tsx`, `ReaderPortalPage.tsx` | Đã có tạo/cập nhật độc giả, vòng đời thẻ và hồ sơ bạn đọc | Kiểm tra phân quyền và phạm vi dữ liệu của READER ở mọi endpoint — Fullstack nghiệp vụ |
| Danh mục và tra cứu sách | `catalogRoutes.ts`, `bookService.ts`, `BooksPage.tsx`, `CatalogSearchPage.tsx` | Đã có CRUD/tra cứu sách, tác giả, thể loại | Xác nhận tính khả dụng theo bản sao vật lý và tra cứu theo mọi trường được yêu cầu — FE + Fullstack nghiệp vụ |
| Mượn, trả, thu phạt | `circulationRoutes.ts`, `circulationService.ts`, các trang `loans/`, `returns/`, `fines/` | Đã có nghiệp vụ và transaction | Rà soát bản sao, đặt trước FIFO, trường hợp trả một phần và số tiền công nợ — Fullstack nghiệp vụ + BE |
| BM7.1 và BM7.2 | `adminRoutes.ts`, `ReportBM71Panel.tsx`, `ReportBM72Panel.tsx`, `reportService.ts` | Đã có lọc kỳ, hiển thị và xuất CSV | Xác minh kết quả với dữ liệu mẫu và tiêu chí trong báo cáo; kiểm tra ranh giới ngày — Fullstack vận hành |
| Thay đổi quy định | `adminRoutes.ts` (API `/thamso`), `RegulationsPage.tsx`, `shared/lib/businessRules.ts` | Đã có cấu hình tuổi, thẻ, năm xuất bản, hạn mức mượn | Mức phạt 1.000đ/ngày hiện có vẻ là hằng số trong rule; cần xác nhận có phải tham số hóa theo báo cáo không — BE + Fullstack nghiệp vụ |
| Phân quyền và bảo mật | `auth.ts`, `authRoutes.ts`, `security.ts`, các route có `requireRole`/`requirePermission` | Đã có JWT, băm mật khẩu và kiểm tra quyền ở backend | Rà soát endpoint công khai/đăng nhập, rate limiting và cấu hình production — BE |
| Sao lưu và khôi phục | `adminRoutes.ts` (`/hethong/backup`, `/hethong/restore`), `BackupPage.tsx` | Có chức năng nhưng snapshot hiện chỉ chứa 12 bảng nghiệp vụ | Bổ sung bảng mở rộng hoặc ghi rõ phạm vi; kiểm tra tính toàn vẹn và khả năng phục hồi trên bản sao dữ liệu — BE + Fullstack vận hành |
| Chatbot và AI | `chatbotRoute.ts`, `libBotEngine.ts`, `UitLibBotWidget.tsx` | Đã có chatbot lai model ngoài/fallback cục bộ | Xây bộ câu hỏi đánh giá, xác thực độ chính xác và hành vi lỗi — AI |
| Kiểm thử và nghiệm thu | `frontend/tests/unit/`, `backend/tests/rbac-and-sync.test.ts` | Có unit test và test API; một số test yêu cầu backend/database đang chạy | Chạy các test trong môi trường cấu hình đúng, bổ sung test cho yêu cầu chưa được phủ; ghi lại kết quả và lỗi còn mở — cả nhóm |

## Các điểm phải chốt trước khi nghiệm thu

| Ưu tiên | Vấn đề | Hiện trạng quan sát được | Đầu mối |
| --- | --- | --- | --- |
| Cao | Tài liệu triển khai không đồng bộ | `docs/IMPLEMENTATION_NOTES.md` và một số mô tả cũ còn ghi SQLite; backend hiện yêu cầu `DATABASE_URL` và dùng Supabase PostgreSQL | BE |
| Cao | Backup/restore thiếu bảng mở rộng | Endpoint backup/restore chỉ xuất/nhập 12 bảng cốt lõi, trong khi migration có thêm thẻ, bản sao, chi nhánh và dữ liệu vận hành | BE + Fullstack vận hành |
| Cao | Phạm vi hồ sơ bạn đọc | Có route `/reader/profile` trong nhiều router; cần xác minh route thực tế và đảm bảo READER luôn bị giới hạn vào hồ sơ liên kết của mình | BE + Fullstack nghiệp vụ |
| Trung bình | Mức phạt chưa cấu hình động | Mức 1.000đ/ngày xuất hiện trong rule/UI/chatbot; chưa thấy trường mức phạt trong cấu hình tham số chính | BE + Fullstack nghiệp vụ |
| Trung bình | Lưu trữ báo cáo | BM7.1/BM7.2 được tính khi truy vấn và xuất CSV; chưa thấy bảng/API lưu bản báo cáo đã lập | Fullstack vận hành |
| Trung bình | Hiệu năng định lượng | Chưa thấy kết quả đo chứng minh truy vấn ≤3 giây và thao tác lưu ≤5 giây | BE + FE |
| Trung bình | Hoàn thiện bộ test | Có kiểm thử, nhưng cần xác định test nào chạy được với Supabase hiện tại và đối chiếu từng yêu cầu nghiệp vụ | Cả nhóm |

## Quy ước phối hợp

| Hoạt động | Người tham gia | Kết quả cần bàn giao |
| --- | --- | --- |
| Thống nhất API contract trước khi làm màn hình hoặc route mới | FE, BE, Fullstack liên quan | Endpoint, request/response, quyền truy cập và trạng thái lỗi được ghi rõ |
| Mỗi chức năng nghiệp vụ hoàn thành cả UI, API và dữ liệu | Fullstack phụ trách + FE/BE hỗ trợ | Có luồng thao tác đầu-cuối và bằng chứng kiểm thử |
| Thay đổi schema hoặc biến môi trường | BE chủ trì, Fullstack liên quan rà soát | Migration cập nhật, hướng dẫn cấu hình và dữ liệu tương thích |
| Tích hợp chatbot với dữ liệu thư viện | AI chủ trì, BE hỗ trợ API, FE hỗ trợ widget | Câu trả lời có nguồn dữ liệu phù hợp và fallback hoạt động |
| Nghiệm thu cuối | Cả 5 thành viên | Checklist chức năng, test đã chạy, lỗi tồn đọng và giới hạn đã biết |

> Có thể thay “Thành viên 1–5” bằng tên thành viên thực tế sau khi nhóm thống nhất phân công. Các trạng thái trong tài liệu này là đánh giá tĩnh từ source, không thay thế cho kiểm thử đầu-cuối trên môi trường chạy.

