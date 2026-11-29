# IMPLEMENTATION_NOTES.md — Ghi chú cài đặt & vận hành

## 1. Kiến trúc triển khai
- **Frontend**: workspace React 19 + TypeScript + Vite + Tailwind CSS v4 (`frontend/`), build thành static files và cấu hình API origin qua `VITE_API_BASE_URL`.
- **Backend**: workspace Express REST API + JWT (`Bearer` token) + `bcryptjs` + Zod (`backend/`); backend chỉ phục vụ API.
- **Shared**: package nội bộ `@se104/library-shared` chứa kiểu dữ liệu, quy tắc nghiệp vụ và seed data được hai workspace sử dụng.
- **Database**: SQLite (`better-sqlite3`, mặc định `data/uit_library.sqlite`) với WAL, transaction, khởi tạo tự động và migration qua `backend/server/`.
- Hai workspace có thể build/deploy thành hai dịch vụ riêng. Backend hiện vẫn là modular monolith dùng chung SQLite; chưa tách thành microservices độc lập.

## 2. Tài khoản trải nghiệm (5 vai trò)
Mật khẩu mặc định cho tất cả tài khoản seed: `Uit@2026` (hoặc dùng nút đăng nhập nhanh trên `LoginModal`):
- **ADMIN**: `admin@uit.edu.vn`
- **HEAD_LIBRARIAN**: `head@uit.edu.vn`
- **LIBRARIAN**: `thuthu@uit.edu.vn`
- **CATALOGER**: `bienmuc@uit.edu.vn`
- **READER**: `22520101@gm.uit.edu.vn`

## 3. Các điểm lưu ý & tích hợp mô phỏng
- **Cổng thanh toán trực tuyến (`VNPay`, `Momo`, `ZaloPay`)**: Xử lý giao dịch thật trên SQLite (`GIAODICHTHANHTOAN` + cập nhật `DOCGIA.TongNo` + kiểm tra trùng mã `MaGD_CongThanhToan`), phần xác thực cổng thanh toán bên thứ ba được mô phỏng nội bộ.
- **Tài nguyên số (`TAINGUYENSO`)**: Lưu metadata DRM (định dạng, số lượt đồng thời, thời hạn đọc) gắn với đầu sách thật trong SQLite; tệp PDF vật lý không lưu trên CDN ngoài.

## 4. Cách chạy & kiểm thử
```bash
npm install
npm run dev:backend  # Terminal 1: API at http://localhost:3000
npm run dev:frontend # Terminal 2: Vite at http://localhost:5173
npm run lint     # Kiểm tra TypeScript (tsc --noEmit)
npm run build:backend
npm run build:frontend
npm test         # Chạy kiểm thử tích hợp API & SQLite (tests/rbac-and-sync.test.ts)
```
