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

Phiên bản hiện tại cũng có các vai trò `HEAD_LIBRARIAN` và `CATALOGER`. Middleware phía backend kiểm soát quyền truy cập API theo vai trò và quyền hạn; quyền cụ thể tùy từng endpoint.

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

Frontend và backend là hai workspace có thể triển khai riêng. Frontend React/Vite được build thành tệp tĩnh và gọi Express API qua `VITE_API_BASE_URL`; backend kết nối Supabase PostgreSQL bằng `DATABASE_URL`. Khi phát triển cục bộ, Vite chuyển tiếp các request `/api` đến backend. Backend hiện là modular monolith: các nhóm route được chia theo nghiệp vụ nhưng dùng chung một tiến trình và cơ sở dữ liệu PostgreSQL; hiện tại ứng dụng chưa được triển khai thành các microservice độc lập.

![Sơ đồ kiến trúc](../image/README/1795856320380.png)

## Database

Ứng dụng sử dụng **Supabase PostgreSQL**. Schema và cấu trúc khởi tạo được mô tả trong `supabase/migrations/20261128000000_initial_schema.sql`. Schema cốt lõi gồm các bảng độc giả, sách, mượn–trả, tiền phạt và tham số; các chức năng mở rộng bổ sung bảng tài khoản, phân quyền, thẻ, bản sao, chi nhánh, đặt trước, mua sắm và dữ liệu cổng thông tin.

## Project Structure

```text
.
├── backend/                  # Express API
│   ├── package.json          # Phụ thuộc và lệnh chạy backend
│   ├── server.ts             # Điểm khởi chạy API
│   └── server/               # Xác thực, truy cập dữ liệu, bảo mật và route
├── frontend/                 # Ứng dụng React/Vite
│   ├── public/               # Hình ảnh và tài nguyên tĩnh
│   └── src/                  # Giao diện, dịch vụ và kiểu dữ liệu
├── shared/                   # Kiểu dữ liệu, quy tắc nghiệp vụ và dữ liệu dùng chung
├── supabase/                 # Migration PostgreSQL
├── tests/                    # Kiểm thử đơn vị và API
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

Tạo tệp `.env` ở thư mục gốc kho mã nguồn:

```dotenv
PORT=3000
DATABASE_URL=postgresql://postgres:<password>@db.<project-ref>.supabase.co:5432/postgres?sslmode=require
CORS_ORIGINS=http://localhost:5173
JWT_SECRET=<secret-at-least-32-characters>
SEED_DEMO_PASSWORD=<local-demo-password>
GEMINI_API_KEY=
VITE_API_BASE_URL=
VITE_DEV_API_PROXY_TARGET=http://localhost:3000
```

`DATABASE_URL` trỏ đến Supabase PostgreSQL; `JWT_SECRET` cần có ít nhất 32 ký tự. `CORS_ORIGINS` nhận danh sách origin frontend, phân tách bằng dấu phẩy. `VITE_API_BASE_URL` dùng khi frontend gọi backend ở origin riêng; để trống khi phát triển qua Vite proxy. `GEMINI_API_KEY` là tùy chọn cho tích hợp chatbot. Không commit `.env` hoặc thông tin xác thực thật.

Áp dụng migration `supabase/migrations/20261128000000_initial_schema.sql` lên dự án Supabase trước khi chạy backend.

### Run development server

Chạy hai lệnh sau trong hai terminal riêng, tại thư mục gốc:

```bash
npm run dev:backend
```

```bash
npm run dev:frontend
```

Frontend chạy tại `http://localhost:5173`; API health check ở `http://localhost:3000/api/health`.

### Build and checks

```bash
npm run build:backend
npm run build:frontend
npm run lint
npm test
npm run test:unit
```

Frontend build được xuất vào `frontend/dist/`. Backend chạy bằng `npm run start:backend` sau khi đã cấu hình biến môi trường.

## Project Documentation

- [Danh mục API](API_CATALOG.md)
- [Đối chiếu yêu cầu](REQUIREMENTS_TRACEABILITY.md)
- [Ghi chú triển khai](IMPLEMENTATION_NOTES.md)
- [Đặc tả thiết kế](DESIGN_SPEC.md)
