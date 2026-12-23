# Đăng nhập bằng Google

1. Tạo OAuth Client ID loại **Web application** trong Google Cloud Console. Thêm `http://localhost:5173` vào **Authorized JavaScript origins**. Khi deploy, thêm domain FE đang dùng.
2. Chạy migration `database/migrations/20261208000000_google_sign_in.sql` trong Supabase SQL Editor.
3. Tạo/cập nhật `frontend/.env` từ `.env.example` và đặt `VITE_GOOGLE_CLIENT_ID` bằng OAuth Client ID.
4. Đặt cùng Client ID vào `GOOGLE_CLIENT_ID` trong `backend/.env` (và biến môi trường trên Render khi deploy).
5. Khởi động lại FE và BE. Trong trang quản lý tài khoản, sửa tài khoản cần liên kết và nhập email Google đã xác minh.

## Đăng ký và khôi phục mật khẩu

1. Chạy migration `database/migrations/20261223000000_auth_registration_and_recovery.sql` sau migration Google sign-in.
2. Tạo tài khoản Resend, xác minh domain/người gửi rồi đặt `RESEND_API_KEY` và `AUTH_EMAIL_FROM` trong `backend/.env`. Khi deploy, thêm các biến này vào Render.
3. Đặt `FRONTEND_URL` thành địa chỉ FE thực tế. Địa chỉ này được dùng trong email xác nhận và khôi phục mật khẩu.
4. Người dùng tự đăng ký vai trò độc giả; tài khoản chỉ hoạt động sau khi xác nhận email. Nhân viên và quản trị viên tiếp tục được tạo bởi admin.

“Nhớ đăng nhập” lưu phiên trên thiết bị hiện tại; nếu bỏ chọn thì phiên kết thúc khi đóng tab. Không lưu mật khẩu.

Google chỉ xác thực danh tính. Backend chỉ cấp phiên nếu email khớp chính xác với một tài khoản thư viện đang hoạt động đã được liên kết; không tự tạo tài khoản hoặc cấp vai trò.
