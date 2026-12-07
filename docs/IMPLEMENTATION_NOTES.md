# IMPLEMENTATION_NOTES.md — Ghi chú cài đặt & vận hành

## 1. Kiến trúc triển khai
- **Frontend**: React 19 + TypeScript + Vite + Tailwind CSS v4 (`frontend/`), deploy thành static site riêng; gọi API qua `VITE_API_BASE_URL`.
- **Backend**: Express REST API + JWT + `bcryptjs` + Zod (`backend/`), deploy riêng; secrets và `DATABASE_URL` chỉ được cấu hình trên backend host.
- **Database**: PostgreSQL host riêng (Supabase được hỗ trợ); migrations nằm ở `database/migrations/`. Chỉ backend kết nối database.
- **Shared**: package `@se104/library-shared` chứa kiểu dữ liệu, quy tắc và seed data. Monorepo dùng `file:../shared`; checkout FE/BE riêng cần cài package từ Git URL hoặc registry.
- FE, BE và database được deploy/vận hành riêng; backend hiện là một API service duy nhất.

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
npm test         # Chạy kiểm thử tích hợp API (backend/tests/rbac-and-sync.test.ts)
```
