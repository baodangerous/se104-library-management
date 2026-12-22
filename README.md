# [Library Management System – Group 19]

**Thành viên:**

- Leader: Lâm Chí Dĩnh - 23520291
- Member: Nguyễn Hoàng Lộc - 23520858
- Member: Nguyễn Thị Minh Thư - 23521543
- Member: Nguyễn Trường Vũ - 23521812
- Member: Nguyễn Lê Bảo Đăng - 23520230

**Bảng quản lý công việc:** [Bảng Trello](https://trello.com/b/N0dTGGkV)

**Bản mẫu UI/UX:** [Bản mẫu Figma](https://www.figma.com/design/3p0WUL6IEzAaIqDXvxXKQ9/Untitled?node-id=1-3&m=dev&t=G109chbhteKHOH2P-1)
**Tech Stack**

- Front-end: React 19, TypeScript, Vite, Tailwind CSS 4, Radix UI
- Back-end: Node.js, Express 4, TypeScript (`tsx`)
- Database: Supabase PostgreSQL

## Tách môi trường triển khai

API public dùng tiếng Anh cho URL, JSON field và lỗi. Dùng prefix `/api/v1`; không gọi trực tiếp các route nội bộ legacy.

- `frontend/`: React/Vite; deploy riêng lên Vercel, Netlify hoặc static hosting. Đặt `VITE_API_BASE_URL` thành URL backend trước khi build.
- `backend/`: Express API; deploy riêng lên Render, Railway, Fly.io hoặc container host. Cấu hình `DATABASE_URL`, `JWT_SECRET`, `CORS_ORIGINS`, `PORT` và các khóa tùy chọn ở host backend.
- `database/`: migrations và ghi chú kết nối; PostgreSQL chạy trên Supabase hoặc một PostgreSQL host riêng. Chỉ backend được giữ quyền truy cập DB.
- `shared/`: package mã nguồn chung. Trong monorepo, FE/BE dùng package này qua đường dẫn cục bộ; checkout độc lập cần cài package từ Git URL hoặc registry.

### Chạy FE và BE riêng

```bash
# Tại thư mục gốc, cài dependencies cho workspace
npm install

# Terminal 1: chạy backend (đọc backend/.env)
npm run dev:backend

# Terminal 2: chạy frontend
npm run dev:frontend
```

Trước khi chạy backend local, copy `backend/.env.example` thành `backend/.env`, rồi điền connection string PostgreSQL của Supabase và `JWT_SECRET`. Không đưa `DATABASE_URL` vào frontend hoặc commit file `.env`.

**Demo online:** [Sẽ được cập nhật]

## CI/CD Deployment

GitHub Actions runs lint and builds the frontend and backend for pushes and pull requests targeting `main`. Vercel deploys the complete frontend, including the staff workspace. Admin and library staff use the same app shell; the account-management page is restricted to `ADMIN`. Render deploys the Express API from `render.yaml` only after GitHub checks pass. Supabase remains the separate PostgreSQL host.

1. Import this repository into Vercel with the repository root (`.`). Set `VITE_API_BASE_URL` to the public Render API URL, for example `https://se104-library-api.onrender.com`, then deploy.
2. In Render, create a Blueprint from this repository and provide `DATABASE_URL` (Supabase PostgreSQL connection string) and `CORS_ORIGINS` (the exact Vercel site origin, such as `https://your-project.vercel.app`). Render generates `JWT_SECRET` automatically.
3. Apply `database/migrations/20261128000000_initial_schema.sql` to Supabase before the API starts. The API health check is `/api/v1/health`.

Keep database credentials in Render environment variables and `VITE_API_BASE_URL` in Vercel environment variables. Never commit secrets or `.env` files. The free Render service sleeps after inactivity and may take about a minute to wake up.

The staff workspace includes **Nhập dữ liệu & ảnh** for bulk book imports. Create a public Supabase Storage bucket named `book-covers`, then configure `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` only on the backend (local `backend/.env` or Render environment). Never expose the service-role key in frontend variables. Use the downloadable CSV template; the `coverFile` value must exactly match one selected image filename.

**About The Project**: Đây là hệ thống quản lý thư viện trên nền tảng web, hỗ trợ quản lý sách, độc giả, mượn và trả sách, tiền phạt và báo cáo hoạt động. Hệ thống được xây dựng theo mô hình client–server: frontend React/Vite giao tiếp với Express API; dữ liệu được lưu trên Supabase PostgreSQL.

**Project Documentation**

Nội dung chi tiết từ tính năng, vai trò, quy tắc nghiệp vụ đến kiến trúc, cơ sở dữ liệu, cài đặt và tài liệu dự án được chuyển sang [docs/PROJECT_GUIDE.md](docs/PROJECT_GUIDE.md).

- [Danh sách API](docs/API_CATALOG.md)
- [Yêu cầu đồ án](docs/REQUIREMENTS_TRACEABILITY.md)
- [Ghi chú triển khai](docs/IMPLEMENTATION_NOTES.md)
- [Đặc tả thiết kế](docs/DESIGN_SPEC.md)
- [Chatbot Gemini: chạy demo, cấu hình và kiểm thử](docs/CHATBOT.md)
