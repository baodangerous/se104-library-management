import { BookOpenCheck, CircleAlert, ClipboardList, ShieldCheck } from "lucide-react";
import { Card, CardBody } from "../../../components/ui/card";
import { WorkspacePageHeader } from "../../../components/ui/workspace-header";
import type { UserRole } from "../../../types/library";

type GuideSection = { title: string; steps: string[]; rules?: string[] };

const adminSections: GuideSection[] = [
  {
    title: "Duyệt yêu cầu và lập thẻ độc giả",
    steps: [
      "Mở Thông tin độc giả → Chờ duyệt, chọn một hồ sơ để xem thông tin người đăng ký.",
      "Đối chiếu họ tên, ngày sinh, email, loại độc giả và địa chỉ với thông tin được cung cấp.",
      "Chọn Duyệt để lập thẻ, hoặc Từ chối và nhập lý do để người đăng ký biết cần bổ sung gì.",
      "Theo dõi yêu cầu gia hạn tại Yêu cầu gia hạn thẻ; chọn duyệt/từ chối. Có thể gia hạn thủ công từ danh sách độc giả.",
    ],
    rules: [
      "Tuổi tại ngày lập thẻ phải nằm trong khoảng tuổi tối thiểu và tối đa ở quy định hiện hành.",
      "Không lập trùng thẻ cho tài khoản đã có thẻ hoặc hồ sơ đang chờ duyệt.",
      "Gia hạn thẻ bị chặn nếu độc giả còn nợ phạt hoặc còn sách quá hạn chưa trả.",
    ],
  },
  {
    title: "Tiếp nhận và quản lý sách",
    steps: [
      "Mở Tiếp nhận sách mới, điền tên sách, thể loại, năm xuất bản, nhà xuất bản, trị giá và ít nhất một tác giả.",
      "Chọn hoặc nhập các gợi ý cho tác giả, ngành học, ngôn ngữ, nguồn và chủ đề; thêm ảnh bìa nếu có.",
      "Nếu hệ thống báo sách có thông tin trùng, kiểm tra kết quả rồi chọn bổ sung vào đầu sách cũ hoặc tạo đầu sách mới.",
      "Vào Thông tin sách để tìm, xem chi tiết, chỉnh sửa hoặc xóa đầu sách.",
    ],
    rules: [
      "Tên sách tối thiểu 2 ký tự; phải chọn thể loại và có ít nhất một tác giả.",
      "Năm xuất bản phải hợp lệ, không sau năm nhập; độ cũ tối đa căn cứ quy định hiện hành. Trị giá không âm.",
      "Không xóa đầu sách đang có lượt mượn chưa trả, lịch sử mượn/trả hoặc lịch sử đặt trước.",
    ],
  },
  {
    title: "Độc giả, tài khoản và phân quyền",
    steps: [
      "Trong Thông tin độc giả, tìm độc giả rồi mở hồ sơ để chỉnh sửa; xem lịch sử mượn, trả và gia hạn khi cần.",
      "Trong Thông tin người dùng, tạo hoặc sửa tài khoản, chọn vai trò và trạng thái phù hợp.",
      "Trong Phân quyền, chọn/bỏ chọn quyền trong ma trận rồi bấm Lưu thay đổi ở cuối bảng.",
      "Quản lý nhóm quyền tùy chỉnh tại phần nhóm quyền; chuyển tài khoản khỏi nhóm trước khi xóa nhóm.",
    ],
    rules: [
      "Không xóa độc giả đang mượn sách, có lịch sử mượn/trả hoặc còn nợ phạt.",
      "Không thể tự khóa, tự xóa hoặc tự hạ quyền tài khoản admin đang đăng nhập; hệ thống phải luôn còn ít nhất một admin hoạt động.",
      "Ba vai trò ADMIN, LIBRARIAN và READER là vai trò hệ thống, không thể xóa. Nhóm quyền đang được tài khoản sử dụng cũng không thể xóa.",
    ],
  },
  {
    title: "Lập phiếu mượn và nhận trả",
    steps: [
      "Mở Mượn / Trả sách → Cho mượn sách, chọn độc giả từ danh sách và chọn các sách còn sẵn.",
      "Kiểm tra phần điều kiện mượn và hạn trả dự kiến, sau đó xác nhận lập phiếu.",
      "Khi nhận sách, chuyển sang Nhận trả sách, chọn độc giả và các quyển đang mượn được trả trong lần này.",
      "Kiểm tra ngày trả và tiền phạt hệ thống tính, rồi xác nhận lập phiếu trả.",
      "Muốn sửa phiếu, mở lịch sử tương ứng, chọn chỉnh sửa, cập nhật thông tin rồi xác nhận lưu.",
    ],
    rules: [
      "Thẻ phải đang dùng và còn hạn; ngày mượn không trước ngày lập thẻ.",
      "Không cho mượn khi độc giả có sách quá hạn, vượt hạn mức hoặc sách không còn đủ số lượng sẵn sàng.",
      "Hạn trả được tính theo số ngày mượn trong quy định. Trả trễ bị tính theo mức phạt mỗi ngày.",
      "Không sửa phiếu trả đã liên kết với phiếu thu tiền phạt; ngày lập phiếu mượn do hệ thống ghi nhận không chỉnh sửa được.",
    ],
  },
  {
    title: "Thu phạt, báo cáo và cấu hình thư viện",
    steps: [
      "Mở Lập phiếu thu tiền phạt, chọn độc giả, nhập số tiền/lý do và xác nhận đã đóng nếu độc giả thanh toán đủ.",
      "Mở Lập báo cáo, chọn loại báo cáo và kỳ cần xem rồi tạo/xem kết quả.",
      "Trong Thay đổi quy định, bấm Chỉnh sửa ngay cạnh từng tham số, nhập giá trị và xác nhận lưu.",
      "Trong Thông tin website, cập nhật nội dung giới thiệu, banner, liên hệ và giờ phục vụ; kiểm tra lại trên cổng thư viện.",
    ],
    rules: [
      "Khoản thu phải lớn hơn 0 và không vượt tổng nợ hiện tại; có thể ghi nhận thanh toán một phần.",
      "Tham số tuổi, thời hạn thẻ, khoảng cách năm xuất bản, hạn mức mượn và số ngày mượn phải là số nguyên dương; tuổi tối thiểu phải nhỏ hơn tuổi tối đa, tuổi tối đa không quá 120. Mức phạt mỗi ngày có thể bằng 0.",
      "Khi đổi thời hạn thẻ, tùy chọn áp dụng cho thẻ cũ sẽ cập nhật hạn thẻ hiện có; hãy kiểm tra xác nhận trước khi lưu.",
    ],
  },
];

const readerSections: GuideSection[] = [
  {
    title: "Đăng ký, đăng nhập và thẻ độc giả",
    steps: [
      "Đăng ký bằng email và xác nhận email theo thư hệ thống gửi đến.",
      "Đăng nhập, mở Thẻ độc giả/Đăng ký thẻ, điền ngày sinh, loại độc giả và địa chỉ rồi gửi yêu cầu.",
      "Theo dõi trạng thái yêu cầu. Sau khi admin hoặc thủ thư duyệt, thẻ và hạn thẻ sẽ xuất hiện trong trang Thẻ độc giả.",
      "Mở Thông tin cá nhân để cập nhật tên, địa chỉ hoặc đổi mật khẩu.",
    ],
    rules: [
      "Tài khoản có thể đăng nhập trước khi được lập thẻ, nhưng cần thẻ được duyệt để dùng nghiệp vụ mượn và đặt trước.",
      "Tuổi tại ngày lập thẻ phải nằm trong khoảng quy định hiện hành; mỗi tài khoản chỉ có một hồ sơ/thẻ đang chờ xử lý.",
    ],
  },
  {
    title: "Tra cứu và đặt trước sách",
    steps: [
      "Mở Tra cứu sách, tìm theo tên, tác giả hoặc dùng bộ lọc thể loại/ngành học.",
      "Chọn một đầu sách để xem tác giả, thông tin xuất bản và số lượng còn sẵn.",
      "Nếu có chức năng đặt trước, bấm Đặt trước và theo dõi trạng thái ở Mượn trả sách.",
      "Khi sách được giữ cho bạn, đến quầy thư viện để hoàn tất mượn; có thể hủy phiếu đặt trước khi phiếu chưa được xử lý.",
    ],
    rules: [
      "Đặt trước cần tài khoản độc giả đã liên kết thẻ còn hiệu lực; không thể tạo hai yêu cầu đang chờ/đã giữ cho cùng một sách.",
      "Số sách hiển thị còn sẵn có thể thay đổi theo các giao dịch đang được xử lý; thủ thư xác nhận tồn thực tế khi lập phiếu.",
    ],
  },
  {
    title: "Theo dõi mượn trả và gia hạn sách",
    steps: [
      "Mở Mượn trả sách để xem sách đang mượn, hạn trả, các phiếu trả, lịch sử gia hạn, đặt trước và tiền phạt.",
      "Với quyển đủ điều kiện, chọn Gia hạn và kiểm tra hạn trả mới được hệ thống báo.",
      "Mang sách đến quầy để trả; tiền phạt (nếu có) được tính theo số ngày trễ và mức đang áp dụng.",
    ],
    rules: [
      "Không thể gia hạn sách đã trả, đã quá hạn, khi thẻ hết hạn, đã gia hạn đủ 2 lần hoặc có độc giả khác đang chờ sách.",
      "Mỗi lượt gia hạn cộng thêm số ngày mượn hiện hành vào hạn trả cũ.",
      "Hạn mức sách đang mượn và số ngày mượn được cấu hình bởi thư viện; số liệu hiện hành xem tại trang Nội quy.",
    ],
  },
  {
    title: "Gia hạn thẻ và đặt phòng",
    steps: [
      "Khi thẻ hết hạn, mở Thẻ độc giả và gửi yêu cầu gia hạn; chờ admin/thủ thư duyệt.",
      "Mở Đặt phòng học nhóm, chọn phòng, ngày, khung giờ và mục đích rồi gửi yêu cầu.",
      "Theo dõi trạng thái đặt phòng; chỉ hủy yêu cầu của chính mình khi yêu cầu chưa được xử lý.",
    ],
    rules: [
      "Chỉ gửi yêu cầu gia hạn thẻ khi thẻ đã hết hạn; không gửi yêu cầu thứ hai khi còn yêu cầu đang chờ.",
      "Cần thanh toán hết nợ phạt và trả sách quá hạn trước khi gia hạn thẻ.",
      "Khung giờ phải nằm trong giờ phục vụ, phòng phải sẵn sàng và chưa có người đặt trùng ngày/giờ.",
    ],
  },
];

export function AdminGuidePage({ role = "ADMIN" }: { role?: UserRole }) {
  const isReader = role === "READER";
  const sections = isReader ? readerSections : adminSections;
  const roleName = isReader ? "độc giả" : "quản trị viên";

  return (
    <div className="space-y-6">
      <WorkspacePageHeader
        eyebrow="Trợ giúp"
        title={`Hướng dẫn sử dụng dành cho ${roleName}`}
        description="Mỗi mục ghi các bước thao tác trên web và điều kiện hệ thống kiểm tra khi lưu."
      />
      <div className="grid gap-4 xl:grid-cols-2">
        {sections.map(({ title, steps, rules }) => (
          <Card key={title}>
            <CardBody className="p-5">
              <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                <ClipboardList className="h-5 w-5 text-[#0054A6]" />
                {title}
              </h2>
              <ol className="mt-4 space-y-3">
                {steps.map((step, index) => (
                  <li key={step} className="flex gap-3 text-sm leading-6 text-slate-700">
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-blue-50 text-xs font-semibold text-[#0054A6]">
                      {index + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
              {rules?.length ? (
                <div className="mt-5 border-t border-slate-100 pt-4">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-amber-900">
                    <CircleAlert className="h-4 w-4" /> Điều kiện và ràng buộc
                  </h3>
                  <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-6 text-slate-700">
                    {rules.map((rule) => <li key={rule}>{rule}</li>)}
                  </ul>
                </div>
              ) : null}
            </CardBody>
          </Card>
        ))}
      </div>
      <div className="flex items-start gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-950">
        <BookOpenCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#0054A6]" />
        <p>
          Các mức tuổi, hạn mức mượn, số ngày mượn, thời hạn thẻ và tiền phạt lấy theo cấu hình hiện hành. Độc giả xem ở mục Nội quy; quản trị viên xem và cập nhật tại Thay đổi quy định. Khi hệ thống báo không đủ điều kiện, đọc thông báo cạnh biểu mẫu để biết dữ liệu cần xử lý.
        </p>
      </div>
      {!isReader && (
        <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#0054A6]" />
          <p>Thao tác xóa, đổi vai trò, sửa phiếu mượn/trả và khôi phục dữ liệu có thể ảnh hưởng đến lịch sử nghiệp vụ; hãy đọc hộp thoại xác nhận trước khi tiếp tục.</p>
        </div>
      )}
    </div>
  );
}
