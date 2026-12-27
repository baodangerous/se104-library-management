# Đưa thư viện UIT lên Vercel Hobby

Một project chạy cả React và Express. Dữ liệu vẫn ở Supabase hiện tại. Chạy lệnh trong PowerShell tại thư mục chứa `vercel.json`. Không chọn riêng `frontend` hoặc `backend`.

## 1. Chuẩn bị

- Đổi mật khẩu các tài khoản thử nghiệm đã chia sẻ trước khi mở website công khai. Không dùng dữ liệu cá nhân thật cho buổi demo.
- Đăng nhập [Vercel](https://vercel.com/login) bằng tài khoản cá nhân, chọn gói Hobby. Dùng một project riêng cho bản demo nếu project hiện có đang phục vụ nhóm.
- Để giữ chi phí 0 đồng, dùng Supabase Free và API key thuộc project Gemini Free Tier. Không bật thanh toán hay mua tên miền. Khi vượt hạn mức, dịch vụ có thể tạm ngừng.
- Không đưa mật khẩu, chuỗi kết nối hoặc khóa API vào Git, ảnh chụp, biến VITE_ hoặc nội dung chat.

## 2. Liên kết project từ máy cá nhân

```powershell
Set-Location D:\se104-library-management
pnpm dlx vercel login
pnpm dlx vercel link
```

Hoàn tất đăng nhập trên trình duyệt. Khi liên kết, chọn phạm vi cá nhân, tạo project mới nếu chưa có, đặt tên riêng và giữ thư mục gốc là `./`. Nếu được hỏi tải biến môi trường về máy, có thể chọn No. Dùng [vercel link](https://vercel.com/docs/cli/link) để liên kết, chưa chạy lệnh deploy ở bước này.

Mở project trên [Dashboard](https://vercel.com/dashboard). Trong Settings → Domains, lấy tên miền production được cấp, ví dụ `uit-library-example.vercel.app`. Nếu chưa thấy tên miền, dùng tên miền dự kiến khi thiết lập, rồi đối chiếu sau lần deploy đầu và sửa lại nếu khác.

Trong phần Build and Deployment, để Root Directory ở gốc repo, Node.js 24.x, tắt các override cũ nếu có. Cấu hình [vercel.json](../vercel.json) đã khai báo Vite, `npm ci`, `npm run build:vercel` và `frontend/dist`. API được chuyển đến một Function Node.js. Không thêm quy tắc chuyển mọi đường dẫn về index.html. Giao diện dùng hash routing.

## 3. Khai báo biến cho Production

Vào Settings → Environment Variables. Chọn Production và lưu từng biến. Đánh dấu Sensitive cho các khóa và mật khẩu khi có thể. Không nhập dấu nháy quanh giá trị. Không import nguyên file .env của local.

| Biến | Giá trị cần điền |
| --- | --- |
| DATABASE_URL | Supabase → Connect → Transaction pooler, cổng 6543. Với cấu hình hiện tại đã thử, có thể sao chép URL pooler từ backend/.env và chỉ thay cổng 5432 bằng 6543 trên Vercel. Giữ nguyên mật khẩu đã mã hóa URL. |
| DB_POOL_MAX | 2 |
| JWT_SECRET | Chuỗi ngẫu nhiên mới dành riêng cho production. Lệnh bên dưới tạo 48 byte ngẫu nhiên. |
| FRONTEND_URL | https://uit-library-example.vercel.app, thay bằng domain thực, không thêm dấu / cuối |
| CORS_ORIGINS | Giống hệt FRONTEND_URL, có https:// |
| ENABLE_DEMO_LOGIN | false |
| AUTH_EMAIL_PROVIDER | gmail |
| GMAIL_USER | Email gửi thư từ backend/.env |
| GMAIL_APP_PASSWORD | Mật khẩu ứng dụng Gmail từ backend/.env |
| GEMINI_API_KEY | Khóa Gemini Free Tier |
| GEMINI_MODEL | gemini-3.5-flash-lite |
| CHATBOT_AI_ENABLED | true |
| CHATBOT_TIMEOUT_MS | 8000 |

Tạo riêng JWT_SECRET trên máy và sao chép kết quả vào Vercel.

```powershell
node -e "console.log(require('node:crypto').randomBytes(48).toString('hex'))"
```

- Nếu cần tải ảnh bìa lên Storage, thêm SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY và SUPABASE_STORAGE_BUCKET từ backend/.env. Chỉ dùng service role ở backend.
- Nếu dùng Google Login, thêm GOOGLE_CLIENT_ID và VITE_GOOGLE_CLIENT_ID cùng giá trị client ID công khai và thêm origin production vào Authorized JavaScript origins của OAuth client.
- Bỏ trống hoặc xóa VITE_API_BASE_URL, VITE_DEV_API_PROXY_TARGET và PORT trên Vercel. Trang web tự gọi /api/v1 cùng domain.
- Không cần chạy lại migration hay tạo lại tài khoản cho database hiện tại.

## 4. Deploy và kiểm tra

```powershell
pnpm dlx vercel deploy --prod
```

Lệnh [deploy](https://vercel.com/docs/cli/deploy) gửi bản local, kể cả các tệp chưa commit mà Vercel không bỏ qua. Kiểm tra đúng project trước khi xác nhận. Không cần push GitHub để dùng cách này. Để tự động deploy từ GitHub về sau, phải đưa cấu hình mới lên nhánh mà Vercel theo dõi trước.

Thay URL ví dụ bằng domain chính thức đã cấp.

```powershell
$site = 'https://uit-library-example.vercel.app'
Invoke-RestMethod "$site/api/v1/health"
(Invoke-RestMethod "$site/api/v1/public/books").Count
```

- Mong đợi UP, postgresql và số đầu sách khớp dữ liệu hiện có. Kiểm tra trang chủ và đăng nhập bằng cửa sổ riêng tư.
- Thử đăng ký bằng email bạn kiểm soát. Liên kết xác nhận phải trỏ về tên miền production. Thử đăng nhập, xem hàng chờ duyệt thẻ, tra sách và hỏi chatbot. Thao tác ghi sẽ thay đổi database chung.
- Mỗi lần sửa biến môi trường, chạy lại lệnh deploy hoặc Redeploy trong Dashboard. Dùng domain production ổn định thay cho URL riêng của từng lần deploy.

## 5. Xử lý lỗi

| Triệu chứng | Cần kiểm tra |
| --- | --- |
| API trả HTML hoặc 404 | Thư mục gốc, bản vercel.json, function api/library.js và build command |
| API trả 500 | Logs trên Vercel, JWT_SECRET tối thiểu 32 ký tự, DATABASE_URL đúng pooler, project Supabase đang hoạt động |
| Đăng nhập hoặc gửi biểu mẫu bị 403 do origin | CORS_ORIGINS phải khớp chính xác tên miền đang mở |
| Link email trỏ localhost | Sửa FRONTEND_URL rồi deploy lại, yêu cầu gửi email mới |
| Không nhận thư | Kiểm tra cấu hình Gmail, mật khẩu ứng dụng, Spam và Logs. Gửi SMTP trên Vercel cần thử thực tế. |
| Ảnh bìa lớn không tải được | Giảm kích thước ảnh. Vercel Functions có giới hạn dung lượng request riêng. |

Bản demo dùng các gói miễn phí, không có cam kết hoạt động liên tục. Lịch sử hội thoại trong bộ nhớ có thể mất khi Function khởi động lại hoặc chuyển instance. Tài khoản và sách vẫn được lưu ở Supabase.
