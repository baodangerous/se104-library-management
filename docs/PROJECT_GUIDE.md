# Project Guide

## Features

Các mô-đun sau thể hiện phạm vi cốt lõi của dự án:

- **Quản lý độc giả:** đăng ký độc giả, quản lý loại độc giả và hồ sơ, theo dõi thời hạn thẻ.
- **Quản lý sách:** tiếp nhận và quản lý sách, thể loại, tác giả và nhà xuất bản.
- **Tra cứu sách:** tìm theo mã sách, tên sách, tác giả, thể loại hoặc nhà xuất bản; xem tình trạng sẵn có.
- **Quản lý mượn sách:** lập phiếu mượn, kiểm tra điều kiện và tình trạng sách, tính hạn trả, theo dõi các lượt mượn đang hoạt động.
- **Quản lý trả sách:** ghi nhận sách và ngày trả thực tế, xác định trường hợp trả trễ và tính tiền phạt.
- **Quản lý tiền phạt:** theo dõi công nợ độc giả, thu tiền phạt, cập nhật số dư còn nợ và xem lịch sử thu.
- **Báo cáo và thống kê:** thống kê lượt mượn theo thể loại (BM7.1) và tình hình trả sách trễ hạn (BM7.2).
- **Cấu hình thư viện:** quản lý giới hạn độ tuổi làm thẻ, thời hạn thẻ, thể loại, khoảng năm xuất bản và giới hạn mượn sách.

Phiên bản hiện tại còn có các mô-đun vận hành và cổng thông tin như đặt trước sách, quản lý chi nhánh/bản sao, mua sắm, điều chuyển, kiểm kê, thông báo, thông tin tài nguyên số, cổng thông tin công khai và chatbot. Đây là các chức năng mở rộng ngoài phạm vi cốt lõi nêu trên.

## User Roles

Yêu cầu dự án xác định ba vai trò chính:

- **ADMIN:** quản trị viên phụ trách quản lý toàn hệ thống.
- **LIBRARIAN:** thủ thư phụ trách danh mục, độc giả, quy trình mượn trả và tiền phạt.
- **READER:** bạn đọc tra cứu danh mục và xem thông tin thư viện của mình.

Phiên bản hiện tại cũng có các vai trò `ADMIN` và `LIBRARIAN`. Middleware phía backend kiểm soát quyền truy cập API theo vai trò và quyền hạn; quyền cụ thể tùy từng endpoint.

## Business Rules

Các giá trị ban đầu theo yêu cầu dự án:


| Quy định                                |                                   Giá trị ban đầu |
| ------------------------------------------- | ------------------------------------------------------: |
| Độ tuổi tối thiểu của độc giả    |                                              18 tuổi |
| Độ tuổi tối đa của độc giả       |                                              55 tuổi |
| Thời hạn thẻ thư viện                |                                              6 tháng |
| Tuổi xuất bản tối đa khi tiếp nhận |                                                8 năm |
| Số sách tối đa mỗi lượt mượn     |                                              5 quyển |
| Thời hạn mượn tối đa                |                                               4 ngày |
| Tiền phạt trả trễ                     |                                  1.000 VND mỗi ngày |
| Giới hạn thanh toán tiền phạt        | Không vượt quá số nợ hiện tại của độc giả |

Các giá trị quy định và hành vi nghiệp vụ được triển khai trong API và cơ sở dữ liệu. Ngày hết hạn thẻ và hạn trả đã ghi nhận được giữ nguyên khi quy định thay đổi.

## System Architecture

Frontend React/Vite, backend Express và PostgreSQL là ba phần triển khai riêng. Frontend gọi API qua `VITE_API_BASE_URL`; chỉ backend nhận `DATABASE_URL`. Khi phát triển trong monorepo, Vite chuyển tiếp `/api` đến backend local. Backend hiện là một API service duy nhất.

```text
Frontend (Vite) ──HTTPS/JSON──▶ Backend API (Express) ──TLS──▶ PostgreSQL host
     Host riêng                   Host riêng                  Host riêng
```

## Database

Ứng dụng kết nối PostgreSQL host riêng (Supabase được hỗ trợ). Migration khởi tạo nằm trong `database/migrations/20261128000000_initial_schema.sql`. Schema cốt lõi gồm các bảng độc giả, sách, mượn–trả, tiền phạt và tham số; các chức năng mở rộng bổ sung bảng tài khoản, phân quyền, thẻ, bản sao, chi nhánh, đặt trước, mua sắm và dữ liệu cổng thông tin.

## Project Structure

```text
.
├── backend/                  # Express API
│   ├── package.json          # Phụ thuộc và lệnh chạy backend
│   ├── .env.example          # Mẫu cấu hình riêng của backend
│   └── src/                  # Mã nguồn API
│       ├── index.ts          # Điểm khởi chạy API
│       ├── api/v1/           # Ghép route và chuyển đổi hợp đồng API v1
│       ├── modules/          # Route theo nghiệp vụ: auth, catalog, readers, ...
│       ├── database/         # PostgreSQL client, adapter truy vấn và migration
│       ├── middleware/       # Xác thực và bảo mật HTTP
│       ├── shared/           # Helper dùng chung giữa các module
│       └── docs/             # OpenAPI và Swagger UI
├── frontend/                 # Ứng dụng React/Vite
│   ├── public/               # Hình ảnh và tài nguyên tĩnh
│   └── src/                  # Giao diện, dịch vụ và kiểu dữ liệu
├── shared/                   # Kiểu dữ liệu, quy tắc nghiệp vụ và dữ liệu dùng chung
├── database/                 # Migration PostgreSQL và ghi chú host
│   └── migrations/
├── docs/                     # Tài liệu dự án
└── package.json              # Workspace và lệnh cấp kho mã nguồn
```

## Installation & Setup

### Prerequisites

- Node.js và npm.
- Một dự án Supabase PostgreSQL và connection string.
- Git để sao chép kho mã nguồn.

### Clone and install

```bash
git clone <repository-url>
cd se104-library-management
npm install
```

### Environment configuration

Khi chạy local, copy `backend/.env.example` thành `backend/.env` rồi điền thông tin Supabase. Khi deploy riêng backend, đặt các biến này trong environment variables của backend host:

```dotenv
PORT=3000
DATABASE_URL=postgresql://postgres:<password>@db.<project-ref>.supabase.co:5432/postgres?sslmode=require
CORS_ORIGINS=http://localhost:5173
JWT_SECRET=<secret-at-least-32-characters>
GEMINI_API_KEY=
GEMINI_MODEL=gemini-3.5-flash-lite
CHATBOT_AI_ENABLED=true
CHATBOT_TIMEOUT_MS=8000
```

`DATABASE_URL` trỏ đến PostgreSQL host; `JWT_SECRET` cần có ít nhất 32 ký tự. `CORS_ORIGINS` nhận danh sách origin frontend, phân tách bằng dấu phẩy. `GEMINI_API_KEY` là tùy chọn cho tích hợp chatbot. Thiếu key hoặc API lỗi sẽ dùng bộ xử lí theo quy tắc. Xem [hướng dẫn chatbot và demo độc lập](CHATBOT.md). Không commit `.env` hoặc thông tin xác thực thật.

Áp dụng migration `database/migrations/20261128000000_initial_schema.sql` lên PostgreSQL host trước khi chạy backend.

Frontend deploy riêng với `VITE_API_BASE_URL` trỏ đến backend. Cấu hình `CORS_ORIGINS` theo domain frontend; chỉ backend được nhận `DATABASE_URL`.

### Run development server

Tài khoản do quản trị viên tạo cần migration `database/migrations/20261227000000_admin_account_activation.sql`.
Đặt `FRONTEND_URL` trỏ đến website mà người nhận mở được, cấu hình [Gmail SMTP hoặc Resend](EMAIL.md) trên backend.
Ở màn hình Tài khoản & Phân quyền, chọn Tạo tài khoản rồi gửi lời mời. Nếu dịch vụ email từ chối, tài khoản vẫn chờ kích hoạt.
Chọn Gửi lại thư mời sau khi sửa cấu hình. Liên kết cũ sẽ mất hiệu lực ngay khi cấp liên kết mới.
Người nhận mở email và tự đặt mật khẩu trong 30 phút. Chỉ sau đó họ mới có thể đăng nhập.
Nếu địa chỉ của tài khoản đang chờ bị nhập sai, xóa lời mời bằng cách xóa tài khoản đang chờ rồi tạo lại với địa chỉ đúng.

Chạy hai lệnh sau trong hai terminal riêng, tại thư mục gốc:

```bash
npm run dev:backend
```

```bash
npm run dev:frontend
```

Frontend chạy tại `http://localhost:5173`; API health check ở `http://localhost:3000/api/v1/health`.

### Build and checks

```bash
npm run build:backend
npm run build:frontend
npm run lint
```

Frontend build được xuất vào `frontend/dist/`. Backend chạy bằng `npm run start:backend` sau khi đã cấu hình biến môi trường.

## Project Documentation

- [Danh mục API](API_CATALOG.md)
- [Đối chiếu yêu cầu](REQUIREMENTS_TRACEABILITY.md)
- [Ghi chú triển khai](IMPLEMENTATION_NOTES.md)
- [Đặc tả thiết kế](DESIGN_SPEC.md)
