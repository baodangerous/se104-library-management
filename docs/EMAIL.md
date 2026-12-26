# Gửi email tài khoản bằng Gmail SMTP

1. Đăng nhập Gmail dùng cho đồ án và bật [Xác minh 2 bước](https://myaccount.google.com/signinoptions/two-step-verification).
2. Mở [Mật khẩu ứng dụng](https://myaccount.google.com/apppasswords), nhập tên **UIT Library** rồi chọn **Tạo**. Sao chép mật khẩu 16 ký tự. Nếu không có tùy chọn này, xem [điều kiện tài khoản Google](https://support.google.com/accounts/answer/185833?hl=vi).
3. Điền các biến sau trong `backend/.env`. Dùng mật khẩu ứng dụng, không dùng mật khẩu đăng nhập Gmail.

```dotenv
AUTH_EMAIL_PROVIDER=gmail
GMAIL_USER="dia-chi-gui@gmail.com"
GMAIL_APP_PASSWORD="mat-khau-ung-dung"
FRONTEND_URL="http://127.0.0.1:5173"
```

4. Từ thư mục gốc chạy `node --import tsx backend/scripts/verify-gmail.ts`. Lệnh kiểm tra kết nối và đăng nhập SMTP, không gửi thư. Nếu đổi mật khẩu tài khoản Google, hãy tạo lại mật khẩu ứng dụng.
5. Khởi động lại backend bằng `npm run dev:backend`. Trong **Tài khoản & Phân quyền**, chọn **Gửi lại thư mời** cho một tài khoản thử đang chờ. Mở thư mới nhất trong 30 phút và tự đặt mật khẩu. Kiểm tra cả thư rác.

Gmail dùng TLS qua cổng 465. Chỉ backend được nhận mật khẩu ứng dụng. Khi thử trên máy khác, đổi `FRONTEND_URL` thành URL mà người nhận truy cập được. Địa chỉ local chỉ hoạt động trên máy chạy frontend.

[Render Free chặn cổng SMTP](https://render.com/docs/free). Nếu dùng backend Render Free, đặt `AUTH_EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `AUTH_EMAIL_FROM` với tên miền gửi đã xác minh và `FRONTEND_URL` là URL frontend đã triển khai. Cấu hình cũ thiếu biến chọn dịch vụ vẫn dùng Resend. Hệ thống không tự chuyển nhà cung cấp khi gửi lỗi.
