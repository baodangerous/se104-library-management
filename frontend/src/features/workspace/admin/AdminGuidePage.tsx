import {
  BookOpenCheck,
  CircleAlert,
  ClipboardList,
  Database,
  ShieldCheck,
} from "lucide-react";
import { Card, CardBody } from "../../../components/ui/card";
import { WorkspacePageHeader } from "../../../components/ui/workspace-header";

const guides = [
  {
    title: "Bắt đầu phiên làm việc",
    icon: ShieldCheck,
    steps: [
      "Đăng nhập bằng tài khoản được cấp vai trò Quản trị hệ thống.",
      "Kiểm tra trang Tổng quan để xem tình hình sách, độc giả, mượn trả và các cảnh báo.",
      "Dùng thanh điều hướng để mở từng nhóm chức năng. Quyền thao tác phụ thuộc vai trò tài khoản.",
    ],
  },
  {
    title: "Quản lý học liệu và độc giả",
    icon: ClipboardList,
    steps: [
      "Vào Tiếp nhận sách mới / Tra cứu sách để thêm, chỉnh sửa, tìm hoặc xem chi tiết sách.",
      "Vào Quản lý thể loại trong trang Thay đổi quy định để cập nhật mã và tên thể loại.",
      "Vào Quản lý ngành học để thêm, sửa hoặc xóa ngành; ngành đã được gán cho sách sẽ không xóa được.",
      "Trong trang Độc giả, dùng tab Chờ duyệt để duyệt hồ sơ cấp thẻ, gia hạn hoặc cấp lại thẻ.",
    ],
  },
  {
    title: "Quản lý tài khoản và quyền",
    icon: ShieldCheck,
    steps: [
      "Mở Thông tin người dùng để xem, tạo, cập nhật, khóa hoặc xóa tài khoản theo quy định.",
      "Chọn đúng vai trò: Quản trị viên, Thủ thư hoặc Độc giả.",
      "Khi tạo tài khoản, nhập email chính xác để hệ thống gửi thư thông báo. Không gửi mật khẩu qua email.",
      "Mở Phân quyền để chỉnh ma trận quyền theo vai trò và quản lý danh mục quyền.",
      "Mở Thông tin website để chỉnh banner, nội dung trang Giới thiệu, thông tin liên hệ và giờ phục vụ trên portal.",
    ],
  },
  {
    title: "Quy định, nghiệp vụ và báo cáo",
    icon: ClipboardList,
    steps: [
      "Mở Thay đổi quy định để cập nhật số sách tối đa, thời hạn mượn và mức phạt.",
      "Thủ thư thực hiện Cho mượn sách, Nhận trả sách và Lập phiếu thu tiền phạt theo dữ liệu độc giả/sách hiện có.",
      "Mở Lập báo cáo để xem báo cáo mượn sách BM7.1 hoặc trả trễ BM7.2 theo kỳ cần tra cứu.",
    ],
  },
  {
    title: "Sao lưu và khôi phục",
    icon: Database,
    steps: [
      "Mở Sao lưu & Khôi phục dữ liệu và tải file sao lưu về nơi lưu trữ an toàn.",
      "Trước khi khôi phục, kiểm tra đúng file và xác nhận vì dữ liệu nghiệp vụ hiện tại sẽ bị thay thế.",
      "Thử khôi phục bằng bản sao lưu trên môi trường thử nghiệm trước khi xử lý dữ liệu thật.",
    ],
  },
];

export function AdminGuidePage() {
  return (
    <div className="space-y-6">
      <WorkspacePageHeader
        eyebrow="Trợ giúp"
        title="Hướng dẫn sử dụng trang quản trị"
        description="Các bước thao tác thường dùng dành cho quản trị viên thư viện UIT."
      />
      <div className="grid gap-4 xl:grid-cols-2">
        {guides.map(({ title, icon: Icon, steps }) => (
          <Card key={title}>
            <CardBody className="p-5">
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                <Icon className="h-5 w-5 text-[#0054A6]" />
                {title}
              </h2>
              <ol className="mt-4 space-y-3">
                {steps.map((step, index) => (
                  <li
                    key={step}
                    className="flex gap-3 text-sm leading-6 text-slate-700"
                  >
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-blue-50 text-xs font-semibold text-[#0054A6]">
                      {index + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </CardBody>
          </Card>
        ))}
      </div>
      <div className="flex gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        <CircleAlert className="mt-0.5 h-5 w-5 shrink-0" />
        <p>
          Trước thao tác xóa hoặc khôi phục dữ liệu, hãy kiểm tra liên kết
          nghiệp vụ và xác nhận đúng đối tượng. Nếu giao diện báo lỗi, đọc nội
          dung thông báo rồi kiểm tra quyền tài khoản và dữ liệu bắt buộc.
        </p>
      </div>
      <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
        <BookOpenCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#0054A6]" />
        <p>
          Hướng dẫn này mô tả các luồng chính. Tên nút hoặc trường nhập có thể
          thay đổi theo bản cập nhật giao diện.
        </p>
      </div>
    </div>
  );
}
