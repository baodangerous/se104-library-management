# Database

Database được host độc lập trên Supabase PostgreSQL hoặc một PostgreSQL provider khác. Repo chỉ giữ migration; dữ liệu và credential không nằm trong thư mục này.

## Khởi tạo

1. Tạo project PostgreSQL trên database host.
2. Áp dụng `migrations/20261128000000_initial_schema.sql` bằng SQL editor hoặc migration runner.
3. Lấy connection string TLS và đặt thành `DATABASE_URL` trên backend host.
4. Không đưa connection string vào frontend hoặc biến `VITE_*`.

Frontend chỉ gọi backend API. Backend là thành phần duy nhất được mở kết nối trực tiếp đến database.
