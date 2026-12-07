# Database

Database được host độc lập trên Supabase PostgreSQL hoặc một PostgreSQL provider khác. Repo chỉ giữ migration; dữ liệu và credential không nằm trong thư mục này.

## Khởi tạo

1. Tạo project PostgreSQL trên database host.
2. Áp dụng `migrations/20261128000000_initial_schema.sql` bằng SQL editor hoặc migration runner.
3. Lấy connection string TLS và đặt thành `DATABASE_URL` trên backend host.
4. Không đưa connection string vào frontend hoặc biến `VITE_*`.

Frontend chỉ gọi backend API. Backend là thành phần duy nhất được mở kết nối trực tiếp đến database.

## Lưu ảnh bìa sách

1. Trong Supabase, mở **Storage** và tạo public bucket tên `book-covers`.
2. Đặt `SUPABASE_URL` và `SUPABASE_SERVICE_ROLE_KEY` trong `backend/.env` khi chạy local; trên Render, đặt cùng hai biến tại Environment. Có thể giữ `SUPABASE_STORAGE_BUCKET=book-covers`.
3. Chỉ backend được dùng service-role key. Frontend gọi API có xác thực để upload; URL ảnh công khai được lưu ở cột `SACH.AnhBia`.

Không bật service-role key trong biến `VITE_*` hoặc đưa key vào Git.
