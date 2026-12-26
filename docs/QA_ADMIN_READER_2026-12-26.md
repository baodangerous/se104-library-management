# Báo cáo kiểm thử thư viện • Admin và độc giả

## Kết quả sau khi sửa trên nhánh `debug-admin`

Đã sửa 16 nhóm vấn đề trong báo cáo ban đầu. Bộ kiểm thử quản trị, chatbot và tích hợp đạt 48/48. Kiểm tra kiểu dữ liệu của frontend và backend đều đạt.

| Phạm vi | Kết quả kiểm tra lại |
| --- | --- |
| Website dùng chung | Hai tài khoản đăng nhập đúng giao diện và đăng xuất thành công. BM71 ghi nhận 1 lượt mượn, tỷ lệ 100%. Xuất APA thành công. Chatbot hướng dẫn đăng ký thẻ và chờ duyệt. |
| Cấu hình dùng chung | Đã thêm phòng A2.01, A2.02 và khởi tạo 25 quyền quản trị viên, 12 quyền thủ thư, 2 quyền độc giả. Một số API vẫn kiểm tra trực tiếp vai trò. |
| Trình duyệt với dữ liệu riêng | Đăng tin, đánh giá sách, gia hạn lượt mượn và đặt phòng thành công. Khi thiếu cấu hình giờ, giao diện dùng 4 khung giờ mặc định. |
| Dịch vụ với dữ liệu riêng | Kiểm tra hàng chờ giữ sách, mượn trả, báo cáo, thu phạt, chặn giao dịch trùng, quản lý bản sao, quyền, kệ, môn học, phê duyệt và xuất trích dẫn. Thanh toán chỉ mô phỏng. |

Chạy lại các ca tích hợp bằng `npm run test:library`. Bộ kiểm thử dùng PGlite trong bộ nhớ và không ghi giao dịch vào database chung. Chưa thử tải đồng thời trên PostgreSQL dùng chung.

## Báo cáo ban đầu trước khi sửa

Các lỗi, khuyến nghị và giới hạn dưới đây mô tả lần kiểm thử ban đầu.

Ngày 26/12/2026 · Nhánh `debug-admin` · HEAD `537e5c7` cùng các thay đổi cục bộ lúc chạy thử.

**Khuyến nghị trước demo** — Ưu tiên sửa gia hạn sách, giữ chỗ, báo cáo BM71, thanh toán trực tuyến và cấu hình quyền. Những luồng này có thể chặn thao tác hoặc trả thành công dù dữ liệu sai. Danh sách dưới đây nhóm lỗi theo nguyên nhân, tránh tính trùng các lần gọi.

## Phạm vi và cách đọc kết quả

- **Web** — Dùng hai tài khoản được cung cấp, mở 22 mục admin và 6 mục độc giả trên Chromium tại `127.0.0.1:5173`. Theo dõi lỗi JavaScript, HTTP, tải lại, đăng xuất và kiểm tra một số biểu mẫu. Không tạo giao dịch nghiệp vụ trên database chung. Đăng nhập có ghi nhật ký theo thiết kế.
- **Thử riêng** — Chromium hoặc các hàm dịch vụ thật của frontend gọi Express API v1 trên database PGlite tách biệt, khởi tạo từ các migration. Dùng tài khoản và dữ liệu giả, mô phỏng cách PostgreSQL trả số đếm bigint dưới dạng chuỗi. Kiểm tra cả dữ liệu sau thao tác. Các ca cần quyền chi tiết được chạy thêm với quyền mẫu chỉ trên bản thử.
- Các đường dẫn bên dưới có tiền tố `/api/v1`. **P1** cần xử lý trước demo. **P2** ảnh hưởng chức năng riêng. **P3** gây khó hiểu hoặc thiếu hướng dẫn. HTTP 200/201 chỉ chứng minh máy chủ chấp nhận yêu cầu.

## P1 • Chặn nghiệp vụ hoặc sai dữ liệu

| Mã | API và môi trường | Cách tái hiện và kết quả | Tiêu chí sửa xong |
|---|---|---|---|
| 01 | `POST /loans/renew` · Thử riêng, trình duyệt admin và dịch vụ độc giả | Mượn cuốn còn hạn rồi nhấn Gia hạn. **500**. Frontend gửi `loanDetailId`, adapter nhận `detailId`. Handler nhận mã rỗng, chuyển thành `NaN` rồi truy vấn cột số nguyên. | Cả hai vai trò gia hạn được phiếu hợp lệ, hạn trả và số lần tăng đúng một lần. Mã không hợp lệ trả 400. Đây là gia hạn sách, khác với gia hạn thẻ. |
| 02 | `POST /reservations`, `POST /loans`, `GET /reservations` · Thử riêng | Một bản sẵn sàng, A đặt trước rồi nhân viên đặt cho B. Cả hai lần **201**, cả hai đều “Đã giữ chỗ”. Cho B mượn thành công, cả hai phiếu vẫn giữ chỗ. | Số lượt giữ không vượt tồn kho có thể cấp. B chờ đến lượt. Khi giao sách cho người giữ chỗ phải đóng đúng yêu cầu, cập nhật hàng chờ trong cùng giao dịch. |
| 03 | `GET /reports/bm71?month=12&year=2026` · Web và thử riêng | Web có 1 lượt nhưng trả chuỗi `"01"`. Với 2 lượt trên 4 thể loại, bản thử trả `"02000"`, tỷ lệ thể loại duy nhất có sách mượn là **0,1%**. Dữ liệu dòng là `soLuotMuon`, giao diện và CSV đọc `SoLuotMuon`. | Ép COUNT về số trước phép cộng và chuẩn hóa tên trường. Tổng 2, tỷ lệ 100%, bảng, biểu đồ và CSV khớp nhau. |
| 04 | `POST /ops/finance/online-pay` · Thử riêng | Trả muộn phát sinh 8.000 đ, thu tại quầy 1.000 đ, thử thanh toán trực tuyến 1.000 đ. **400** với lỗi SQL `function max(integer, real) does not exist`. | Dùng `GREATEST` phù hợp PostgreSQL. Kiểm tra số dư còn 6.000 đ và không ghi trùng. Đây là chức năng mô phỏng, chưa xác minh thanh toán thật. |
| 05 | `GET /ops/permissions/matrix` và các API yêu cầu quyền · Web và thử riêng | Web trả **200** nhưng bảng `quyen` và `vaitroquyen` đều có **0 dòng**. Bản thử mặc định tái hiện **403** cho 7 thao tác ở bảng dưới. Nhãn “Toàn quyền” trên dashboard dễ gây hiểu nhầm. | Khởi tạo danh mục và gán quyền đúng vai trò, kiểm thử lại cả tài khoản được cấp quyền và tài khoản phải bị từ chối. Không bỏ kiểm tra quyền. |
| 06 | `POST /ops/copies` · Thử riêng có quyền | Gửi `SoLuong=2` cho đầu sách có 1 bản. **201** nhưng chỉ tạo 1 mã đuôi `-11`. Frontend gửi `soLuong`, adapter nhận `quantity`, mặc định thành 1. Số đếm chuỗi nối với chỉ số. | Tạo đủ 2 mã duy nhất, kiểm tra biến động tồn kho và lịch sử bản sao. |

### Phân biệt thiếu quyền với lỗi ứng dụng

| Lệnh | Quyền trống trên bản thử | Đã cấp quyền trên bản thử |
|---|---|---|
| POST /ops/acquisitions/plans | 403 | 201, tiếp tục tạo đơn và nhận đủ hàng |
| POST /ops/inventory | 403 | 201, duyệt kiểm kê 200 |
| POST /ops/transfers | 403 | 201, duyệt → xuất kho → nhập kho → hoàn tất đều 200 |
| POST /ops/disposals | 403 | 201, bước duyệt vẫn lỗi 400 |
| POST /ops/overrides/:id/decision | 403 | 400 |
| POST /ops/copies | 403 | 201 nhưng sai số lượng |
| PATCH /ops/copies/:id | 403 | 400 |

## P2 • Thao tác lỗi hoặc mất dữ liệu đầu vào

| Mã | API | Kết quả tái hiện và hướng xử lý |
|---|---|---|
| 07 | `POST /ops/books/:id/reviews` | Thử trên trình duyệt với điểm hợp lệ và nhận xét. **400**, nhận NaN. Frontend gửi `soSao`, adapter nhận `rating`. Kiểm tra điểm và nội dung sau tải lại. |
| 08 | `GET /public/books/:id/export?format=apa` | **404** trên web với S-DEMO-001. Bản thử lỗi cả APA, IEEE, BibTeX, MARC21 và Dublin Core. Adapter đổi thành `/public/sach/:id/export` trong khi handler đăng ký `/public/books/:id/export`. Sau khi sửa đường dẫn cần kiểm tra nội dung clipboard. |
| 09 | `POST /news`, `PUT /news/:id` | Trình duyệt gửi bài đầy đủ nhận **400**. Sửa tin mẫu nhận **200** nhưng đọc lại vẫn là tiêu đề, mô tả và ngày cũ. Adapter tạo `TieuDe/TomTat`, handler đọc `tieuDe/tomTat`. Kiểm tra cả tạo và sửa bằng cách tải lại từ database. |
| 10 | `POST /ops/shelves`, `POST /ops/courses/link` | **500** khi tạo kệ hoặc gắn sách với môn học có sẵn. Cả hai dùng `INSERT OR REPLACE` mà lớp PostgreSQL từ chối. Chuyển sang `INSERT … ON CONFLICT` theo khóa của từng bảng. |
| 11 | `POST /ops/overrides/:id/decision`, `POST /ops/disposals/:id/decision`, `POST /ops/finance/adjustments/:id/decision` | Trên bản thử đã có quyền, tạo phiếu thành công nhưng duyệt trả **400**. Adapter đổi `decision` thành `QuyetDinh`, ba handler vẫn đòi `decision`. Kiểm tra cả duyệt và từ chối. |
| 12 | `PATCH /ops/copies/:id` | Đổi bản sao sang “Đang sửa” trả **400** sau khi đã cấp quyền. Chuẩn hóa `TinhTrang` sang `copyStatus`. Kiểm tra lịch sử và trạng thái mới. |
| 13 | `GET /public/rooms`, `POST /public/room-bookings` | Web trả **200** với danh sách trống, bảng phòng có 0 dòng. Không thể chọn phòng. Bản thử có phòng tạo được **201**, nhưng mục đích `QA group` bị thay bằng “Thảo luận nhóm học tập”. Kiểm tra ánh xạ `mucDich/MucDich`. Duyệt và hủy hoạt động trên bản thử. |
| 14 | `GET /notifications` | Sau duyệt đặt phòng, phản hồi **200**, phần tử có `tieuDe` trong khi giao diện đọc `TieuDe`. Thiếu tiêu đề khi hiển thị. Đánh dấu đọc riêng và đọc tất cả đều 200. |

## P3 • Hướng dẫn người dùng

- **15 — Chatbot.** Hỏi “Tôi muốn đăng ký thẻ độc giả” nhận hướng dẫn chung về tìm sách và dịch vụ. Nên chỉ đúng đường dẫn Đăng nhập → Thẻ & Lịch sử mượn → Đăng ký thẻ độc giả, kèm thông tin cần điền và bước chờ duyệt.
- **16 — Thông báo lỗi.** Đặt trùng cùng sách cho cùng độc giả trả 409 đúng, nhưng giao diện chỉ nhận “The request could not be completed.” Các lỗi thiếu quyền cũng bị gom chung. Giữ mã lỗi nghiệp vụ, trả hướng dẫn tiếng Việt và tránh lộ lỗi SQL cho người dùng.

## Luồng đã kiểm tra thành công

| Môi trường | Kết quả quan sát |
|---|---|
| Web chung | Đăng nhập hai vai trò, giữ phiên sau tải lại, đăng xuất có xác nhận và xóa token. 22 mục admin và 6 mục độc giả mở được. Không có lỗi HTTP khi tải ban đầu. |
| Web chung | Độc giả thấy 7 tài liệu, mở được chi tiết và thẻ QR. Admin chọn DG002 và một sách thì nút cho mượn bật. Mục nhận trả hiển thị 0 cuốn, khớp truy vấn sách chưa trả tại thời điểm kiểm tra. |
| Web chung | Chatbot trả đúng quy định 5 quyển / 4 ngày, tìm được 1 tài liệu cho “Tìm sách lập trình”, từ chối câu hỏi “1 + 1 bằng mấy?” đúng phạm vi. Không xác định yêu cầu nào do Gemini xử lý. |
| Trình duyệt riêng | Đăng ký và xác minh bằng email mô phỏng, xin thẻ, từ chối có lý do, gửi lại, duyệt, cập nhật số hồ sơ. Chặn liên kết trùng. Duyệt gia hạn thẻ từ 26/06/2027 đến 26/12/2027, chặn duyệt lại. Báo mất khóa thẻ, cấp lại giữ nguyên hạn. |
| Trình duyệt riêng | Chọn sách trước khi chọn độc giả, kiểm tra hạn mức, cho mượn hai bản cùng đầu sách, nhận trả từng bản, sau cùng không còn sách đang mượn. |
| Dịch vụ riêng | Tạo, sửa, xóa sách, thể loại, hồ sơ độc giả. Đổi quy định số ngày mượn và đổi mật khẩu mẫu. Tạo, hủy đặt trước, từ chối yêu cầu trùng. Gửi và duyệt đề xuất tài liệu. Ghi nhận phạt trả trễ và thu tiền tại quầy. |

## Gợi ý kiểm thử lại sau sửa

1. Chuẩn hóa tên trường theo từng API. Dùng cùng hàm dịch vụ frontend trong kiểm thử tích hợp. So sánh dữ liệu đã lưu với dữ liệu nhập, kể cả khi HTTP thành công.
2. Chạy lại trên PostgreSQL với ít nhất hai độc giả, hai thể loại có lượt mượn, một đầu sách chỉ có một bản và một đầu sách có nhiều bản. Đối chiếu tổng số, hạn trả, tiền phạt và hàng chờ.
3. Chạy hai bộ dữ liệu quyền, một bộ tối thiểu và một bộ đầy đủ theo thiết kế. Xác nhận giao diện ẩn hoặc giải thích thao tác bị chặn.
4. Sau đó mới thử lại trên bản dùng chung bằng giao dịch mẫu đã được phép tạo.

**Giới hạn** — Chưa kiểm thử từng nút hay toàn bộ API. Chưa thử khôi phục backup, nhập hàng loạt, gửi email thật, xác thực Google, thanh toán thật, DRM hoặc tải đồng thời. Không thực hiện sửa code nghiệp vụ, chạy migration hay thay đổi quyền trên database chung. Không có mật khẩu, token hay nội dung hồ sơ thật trong báo cáo.
