import { Router, type Request, type Response } from "express";
import { apiRouter } from "./router";
import { chatbotRouter } from "../../modules/chatbot/chatbot.routes";
import { createRateLimiter } from "../../middleware/security";

const knownMessages = new Map<string, string>([
  ["Email hoặc mật khẩu không chính xác.", "Email or password is incorrect."],
  [
    "RESEND_API_KEY bị từ chối hoặc không hợp lệ.",
    "Resend rejected the API key. Check RESEND_API_KEY in backend/.env.",
  ],
  [
    "Resend chưa cho phép sender/recipient này; kiểm tra domain của AUTH_EMAIL_FROM đã xác minh chưa.",
    "Resend blocked this sender or recipient. Verify the sender domain in Resend; onboarding@resend.dev can only send to your own Resend account email.",
  ],
  [
    "Địa chỉ sender hoặc recipient không hợp lệ; kiểm tra AUTH_EMAIL_FROM.",
    "Resend rejected the sender or recipient address. Check AUTH_EMAIL_FROM and the recipient address.",
  ],
  [
    "Resend không chấp nhận yêu cầu gửi thư.",
    "Resend rejected the email request. Check the backend terminal for the Resend status and code.",
  ],
  [
    "Không gửi được email xác nhận. Kiểm tra cấu hình Resend và thử lại.",
    "Could not send the verification email. Check the backend Resend configuration and try again.",
  ],
  [
    "Tên đăng nhập hoặc mật khẩu không chính xác.",
    "Invalid username or password.",
  ],
  ["Tài khoản này đang bị khóa.", "This account is locked."],
  [
    "Tài khoản hiện đang bị khóa. Liên hệ Quản trị viên.",
    "This account is locked. Contact an administrator.",
  ],
  [
    "Tài khoản không tồn tại hoặc đã bị xóa.",
    "The account does not exist or has been deleted.",
  ],
  [
    "Phiên đăng nhập đã hết hạn hoặc không hợp lệ.",
    "The session has expired or is invalid.",
  ],
  ["Vui lòng đăng nhập để tiếp tục.", "Authentication is required."],
  [
    "Bạn không có quyền truy cập chức năng này.",
    "You do not have permission to access this feature.",
  ],
  ["Chưa xác thực người dùng.", "User authentication is required."],
  ["Mật khẩu hiện tại không chính xác.", "The current password is incorrect."],
  [
    "Mật khẩu mới phải có tối thiểu 6 ký tự.",
    "The new password must contain at least 6 characters.",
  ],
  [
    "Xác nhận mật khẩu mới không khớp.",
    "Password confirmation does not match.",
  ],
  [
    "Mật khẩu mới phải khác mật khẩu hiện tại.",
    "The new password must differ from the current password.",
  ],
  ["Đổi mật khẩu thành công.", "Password changed successfully."],
  ["Ngày đặt phòng không hợp lệ.", "The booking date is invalid."],
  [
    "Không thể đặt phòng cho ngày trong quá khứ.",
    "Bookings cannot be made for a past date.",
  ],
  [
    "Phòng họp này hiện đang bảo trì.",
    "The room is currently under maintenance.",
  ],
  [
    "Bạn gửi câu hỏi quá nhanh. Vui lòng thử lại sau 1 phút.",
    "Too many requests. Please try again in one minute.",
  ],
  [
    "Origin không được phép truy cập API.",
    "This origin is not allowed to access the API.",
  ],
  ["Dữ liệu đầu vào không hợp lệ.", "The input is invalid."],
  [
    "Tên sách phải có ít nhất 2 ký tự.",
    "The book title must contain at least 2 characters.",
  ],
  ["Vui lòng chọn thể loại sách.", "Select a book category."],
  [
    "Năm xuất bản phải là số nguyên.",
    "The publication year must be a whole number.",
  ],
  ["Vui lòng nhập nhà xuất bản.", "Enter the publisher."],
  [
    "Trị giá sách phải lớn hơn hoặc bằng 0.",
    "The replacement cost must be zero or greater.",
  ],
  ["Vui lòng nhập ít nhất 1 tác giả.", "Enter at least one author."],
  [
    "Thể loại sách không tồn tại.",
    "The selected book category does not exist.",
  ],
  ["Ngày nhập sách không hợp lệ.", "The intake date is invalid."],
  ["Năm xuất bản không hợp lệ.", "The publication year is invalid."],
  [
    "Trị giá sách phải là số không âm.",
    "The replacement cost must be a non-negative number.",
  ],
  [
    "Họ tên độc giả phải có ít nhất 2 ký tự.",
    "The reader name must contain at least 2 characters.",
  ],
  ["Vui lòng chọn loại độc giả.", "Select a reader type."],
  ["Vui lòng nhập địa chỉ.", "Enter the reader's address."],
  ["Email không đúng định dạng.", "The email address is invalid."],
  ["Loại độc giả không tồn tại.", "The selected reader type does not exist."],
  [
    "Quá nhiều lần thử đăng nhập. Vui lòng đợi 1 phút.",
    "Too many login attempts. Please wait one minute.",
  ],
  [
    "Vui lòng nhập tên đăng nhập hoặc email UIT.",
    "Enter a username or UIT email address.",
  ],
  ["Vui lòng nhập mật khẩu.", "Enter a password."],
  ["Vui lòng nhập mật khẩu hiện tại.", "Enter the current password."],
  ["Vui lòng nhập mật khẩu mới.", "Enter a new password."],
  ["Vui lòng xác nhận mật khẩu mới.", "Confirm the new password."],
  ["Không tìm thấy tài khoản.", "The account was not found."],
  [
    "Không tìm thấy tài khoản thử nghiệm cho vai trò này.",
    "No demo account was found for this role.",
  ],
  ["Câu hỏi không hợp lệ.", "The question is invalid."],
  [
    "Vui lòng nhập lý do khoá thẻ.",
    "Enter a reason for locking the library card.",
  ],
  ["Không tìm thấy độc giả.", "The reader was not found."],
  ["Không tìm thấy phòng họp nhóm.", "The meeting room was not found."],
  ["Không tìm thấy lịch đặt phòng.", "The room booking was not found."],
  ["Không tìm thấy yêu cầu.", "The request was not found."],
  ["Không tìm thấy đầu sách.", "The book was not found."],
  ["Không tìm thấy thẻ độc giả.", "The library card was not found."],
  ["Không tìm thấy phiếu đặt trước.", "The reservation was not found."],
  ["Không tìm thấy chi tiết phiếu mượn.", "The loan detail was not found."],
  ["Không tìm thấy bản sao.", "The book copy was not found."],
  ["Không tìm thấy kế hoạch mua sắm.", "The acquisition plan was not found."],
  ["Không tìm thấy đơn đặt mua.", "The purchase order was not found."],
  ["Không tìm thấy phiếu thanh lý.", "The disposal record was not found."],
  ["Không tìm thấy tài liệu.", "The resource was not found."],
  ["Không tìm thấy bài đăng.", "The post was not found."],
]);

function translateMessage(message: string): string {
  // Chú thích: Chuyển các thông báo lỗi nghiệp vụ cũ sang câu tiếng Anh an toàn cho API v1.
  const known = knownMessages.get(message);
  if (known) return known;
  if (message.startsWith("Độc giả đang còn nợ phạt")) {
    return "The reader has an outstanding fine. Please pay it before renewing the library card.";
  }
  const futureYear = message.match(
    /^Năm xuất bản \((\d+)\) không được lớn hơn năm nhập \((\d+)\)\.$/,
  );
  if (futureYear)
    return `Publication year (${futureYear[1]}) cannot be later than intake year (${futureYear[2]}).`;
  const publicationWindow = message.match(
    /^Chỉ tiếp nhận sách xuất bản trong vòng (\d+) năm so với năm nhập \(sách này cách (\d+) năm\)\.$/,
  );
  if (publicationWindow)
    return `Only books published within ${publicationWindow[1]} years of the intake year can be accepted (this book is ${publicationWindow[2]} years old).`;
  const readerAge = message.match(
    /^Tuổi độc giả tại ngày lập thẻ \((\d+) tuổi\) phải từ (\d+) đến (\d+) tuổi theo quy định thư viện\.$/,
  );
  if (readerAge)
    return `Reader age on the card issue date (${readerAge[1]}) must be between ${readerAge[2]} and ${readerAge[3]} under library rules.`;
  if (message === "Ngày sinh không hợp lệ (định dạng YYYY-MM-DD).")
    return "The birth date is invalid (expected YYYY-MM-DD).";
  if (message === "Ngày lập thẻ không hợp lệ (định dạng YYYY-MM-DD).")
    return "The card issue date is invalid (expected YYYY-MM-DD).";
  if (
    /\b(sqlstate|column |relation |constraint |invalid input syntax|syntax error|duplicate key|postgres|function .*does not exist|violates |undefined table|insert into|select .* from)\b/i.test(
      message,
    )
  )
    return "The request could not be completed.";
  if (/[\u00C0-\u024F\u1E00-\u1EFF]/.test(message))
    return "The request could not be completed.";
  return message;
}

function toCamelCase(value: string): string {
  // Chú thích: Đổi key legacy dạng MaSach thành camelCase mà không đổi tên cột trong database.
  return value.charAt(0).toLowerCase() + value.slice(1);
}

const fieldAliases: Record<string, string> = {
  username: "TenDangNhap",
  password: "MatKhau",
  currentPassword: "MatKhauHienTai",
  newPassword: "MatKhauMoi",
  confirmPassword: "XacNhanMatKhau",
  readerId: "MaDocGia",
  bookId: "MaSach",
  bookIds: "MaSachList",
  loanDetailIds: "MaChiTietMuonList",
  returnDate: "NgayTra",
  loanDate: "NgayMuon",
  // Chú thích: Dùng key payload tiếng Anh cho schema legacy tương ứng.
  date: "NgayDat",
  timeSlot: "KhungGio",
  roomId: "MaPhong",
  requesterName: "NguoiDat",
  studentCode: "MaSoSV",
  nguoiDat: "NguoiDat",
  maSoSV: "MaSoSV",
  fullName: "HoTen",
  email: "Email",
  address: "DiaChi",
  categoryId: "MaTheLoai",
  replacementCategoryId: "MaTheLoaiThayThe",
  title: "TieuDe",
  summary: "TomTat",
  content: "NoiDung",
  status: "TrangThai",
  birthDate: "NgaySinh",
  readerTypeId: "MaLoaiDocGia",
  readerType: "loai",
  bookTitle: "TenSach",
  authorName: "TenTacGia",
  authors: "TacGiaList",
  publisher: "NhaXuatBan",
  publishedYear: "NamXuatBan",
  replacementCost: "TriGia",
  receivedDate: "NgayNhap",
  ngayNhap: "NgayNhap",
  fineAmount: "SoTienThu",
  permission: "MaQuyen",
  maQuyen: "MaQuyen",
  maVaiTro: "MaVaiTro",
  role: "VaiTro",
  branchId: "MaCN",
  copyId: "MaBanSao",
  loanId: "MaPhieuMuon",
  returnId: "MaPhieuTra",
  paymentAmount: "SoTien",
  reason: "LyDo",
  decision: "QuyetDinh",
  required: "BatBuoc",
  query: "q",
  month: "thang",
  year: "nam",
  majorId: "MaNganh",
  language: "NgonNgu",
  source: "NguonTaiLieu",
  subject: "ChuDe",
  featured: "NoiBat",
  shelfId: "MaKe",
  bookShelfId: "MaKeSach",
  coverImage: "AnhBia",
  description: "MoTa",
  majorName: "TenNganh",
  matchedBooks: "matchedBooks",
  params: "params",
  configured: "configured",
  text: "text",
  tuoiToiThieu: "TuoiToiThieu",
  tuoiToiDa: "TuoiToiDa",
  thoiHanThe: "ThoiHanThe",
  khoangCachNamXuatBan: "KhoangCachNamXuatBan",
  soSachMuonToiDa: "SoSachMuonToiDa",
  soNgayMuonToiDa: "SoNgayMuonToiDa",
  tienPhatMoiNgay: "TienPhatMoiNgay",
  soLanGiaHanToiDa: "SoLanGiaHanToiDa",
  fineReason: "LyDoPhat",
  issuedBy: "NguoiLapPhieu",
  reportId: "MaBaoCao",
  reportType: "LoaiBaoCao",
  reportPeriod: "KyBaoCao",
  reportDataJson: "DuLieuJson",
  generatedAt: "ThoiDiemLap",
  accountId: "MaTaiKhoan",
  readerTypeName: "TenLoaiDocGia",
  totalDebt: "TongNo",
  activeLoanCount: "SoSachDangMuon",
  overdueLoanCount: "SoSachQuaHan",
  categoryName: "TenTheLoai",
  bookCount: "SoLuongSach",
  quantity: "SoLuong",
  authorId: "MaTacGia",
  createdAt: "NgayTao",
  cardCreatedAt: "NgayLapThe",
  cardExpiresAt: "NgayHetHan",
  dueDate: "HanTra",
  fine: "TienPhat",
  returned: "DaTra",
  renewalCount: "SoLanGiaHan",
  readerName: "HoTenDocGia",
  totalFine: "TongTienPhat",
  detail: "ChiTiet",
  loanDetailId: "MaChiTietMuon",
  detailId: "MaChiTietMuon",
  renewalDate: "NgayGiaHan",
  renewalHistory: "LichSuGiaHan",
  renewalId: "MaLichSuGiaHan",
  oldDueDate: "HanTraCu",
  newDueDate: "HanTraMoi",
  purpose: "MucDich",
  roleId: "MaVaiTro",
  roleName: "TenVaiTro",
  returnDetailId: "MaChiTietTra",
  lateDays: "SoNgayTraTre",
  receiptId: "MaPhieuThu",
  collectedAt: "NgayThu",
  debtBeforeCollection: "TongNoTruocThu",
  remainingDebt: "ConLai",
  parameterId: "MaThamSo",
  logId: "MaNhatKy",
  occurredAt: "ThoiGian",
  action: "HanhDong",
  affectedTable: "BangTacDong",
  details: "ChiTiet",
  branchName: "TenCN",
  phoneNumber: "SDT",
  shelfCode: "MaKe",
  location: "ViTri",
  shelfLocation: "ViTriKe",
  previousStatus: "TrangThaiCu",
  newStatus: "TrangThaiMoi",
  previousBranch: "ChiNhanhCu",
  newBranch: "ChiNhanhMoi",
  performedBy: "NguoiThucHien",
  reasonForLock: "LyDoKhoa",
  permissionId: "MaQuyen",
  permissionName: "TenQuyen",
  featureGroup: "NhomChucNang",
  branchScope: "PhamViChiNhanh",
  configurationId: "MaCauHinh",
  value: "GiaTri",
  effectiveFrom: "NgayHieuLuc",
  effectiveUntil: "NgayHetHieuLuc",
  changedBy: "NguoiThayDoi",
  changeReason: "LyDoThayDoi",
  planId: "MaKeHoach",
  planName: "TenKeHoach",
  budget: "NganSach",
  spentBudget: "NganSachDaDung",
  startDate: "NgayBatDau",
  endDate: "NgayKetThuc",
  approver: "NguoiDuyet",
  supplierId: "MaNCC",
  supplierName: "TenNCC",
  orderId: "MaDonDatMua",
  orderDate: "NgayDat",
  orderStatus: "TrangThai",
  creator: "NguoiLap",
  totalAmount: "TongTien",
  orderDetailId: "MaChiTietDat",
  orderedItemName: "TenTaiLieuDat",
  orderedQuantity: "SoLuongDat",
  unitPrice: "DonGia",
  lineTotal: "ThanhTien",
  receiptRecordId: "MaPhieuTiepNhan",
  receivedAt: "NgayNhan",
  receivedQuantity: "SoLuongThucNhan",
  itemCondition: "TinhTrangHang",
  discrepancyNote: "GhiChuChenhLech",
  receiver: "NguoiTiepNhan",
  transferId: "SoPhieuDC",
  sendingBranch: "ChiNhanhGui",
  receivingBranch: "ChiNhanhNhan",
  createdDate: "NgayLap",
  approvedAt: "NgayDuyet",
  dispatchedAt: "NgayXuatKho",
  receivedAtWarehouse: "NgayNhapKho",
  history: "LichSu",
  inventoryId: "MaBBKK",
  inventoriedAt: "NgayKiemKe",
  systemQuantity: "SoLuongHeThong",
  actualQuantity: "SoLuongThucTe",
  difference: "ChenhLech",
  disposalId: "SoPhieuTL",
  disposedAt: "NgayThanhLy",
  proposer: "NguoiDeXuat",
  compensationId: "SoPhieuBT",
  incidentType: "LoaiSuCo",
  itemValue: "TriGiaTaiLieu",
  processingFee: "PhiXuLy",
  totalCompensation: "TongBoiThuong",
  transactionId: "MaGD",
  paymentChannel: "KenhThanhToan",
  providerTransactionId: "MaGD_CongThanhToan",
  transactionTime: "ThoiGianGD",
  adjustmentId: "MaPhieuDieuChinh",
  documentType: "LoaiChungTu",
  originalDocumentId: "MaChungTuGoc",
  adjustmentAmount: "SoTienDieuChinh",
  exceptionId: "MaNgoaiLe",
  extraQuantity: "SoLuongThem",
  validUntil: "HanApDung",
  reviewId: "MaDanhGia",
  rating: "SoSao",
  reviewedAt: "NgayDanhGia",
  resourceId: "MaTNS",
  filePath: "DuongDanFile",
  fileFormat: "DinhDangFile",
  concurrentLoanLimit: "SoLuotMuonDongThoi",
  drmDurationDays: "ThoiHanDRM_Ngay",
  enabled: "enabled",
  nextStatus: "nextStatus",
  requestId: "MaYeuCau",
  itemName: "TenTaiLieu",
  author: "TacGia",
  sender: "NguoiGui",
  submittedAt: "NgayGui",
  faculty: "Khoa",
  degreeLevel: "BacDaoTao",
  color: "MauSac",
  curriculum: "ChuongTrinh",
  publishedAt: "NgayDang",
  category: "ChuyenMuc",
  imageUrl: "HinhAnh",
  url: "DuongDan",
  loanCount: "SoLuotMuon",
  totalLoanCount: "TongSoLuotMuon",
  totalBooks: "TongSach",
  availableBooks: "SachCoSan",
  loanedBooks: "SachDangMuon",
  orderTotal: "TongTien",
  orderReceiptId: "MaPhieuTiepNhan",
  orderState: "TrangThaiDon",
  totalSystemCash: "totalSystemCash",
  totalOnline: "totalOnline",
  totalApprovedAdjustments: "totalApprovedAdjustments",
  netReconciled: "netReconciled",
  branches: "branches",
  shelves: "shelves",
  permissions: "permissions",
  rolePermissions: "rolePermissions",
  branchScopes: "branchScopes",
  sessions: "sessions",
  disposals: "disposals",
  compensations: "compensations",
  onlineTransactions: "onlineTransactions",
  adjustments: "adjustments",
  reviews: "reviews",
  digital: "digital",
  copies: "copies",
  courses: "courses",
  suggestions: "suggestions",
  receipts: "receipts",
  plans: "plans",
  suppliers: "suppliers",
  orders: "orders",
  newCardId: "MaTheMoi",
  cardId: "MaThe",
  cardStatus: "TrangThai",
  bookStatus: "TinhTrang",
  copyStatus: "TinhTrang",
  shelfPosition: "ViTri",
  courseId: "MaMon",
  courseName: "TenMon",
  semester: "HocKy",
  resourceCount: "SoTaiLieu",
  resources: "TaiLieu",
  stars: "SoSao",
  incidentValue: "TriGiaTaiLieu",
  genre: "ChuDe",
  authorIds: "TacGiaIds",
  recordId: "MaLichSu",
  currentHolder: "NguoiDangMuon",
  currentDueDate: "HanTraHienTai",
  tieuDe: "tieuDe",
  ngayDang: "ngayDang",
  chuyenMuc: "chuyenMuc",
  hinhAnh: "hinhAnh",
  duongDan: "duongDan",
  tomTat: "tomTat",
  id: "id",
  time: "time",
  phone: "phone",
  token: "token",
  success: "success",
  ok: "ok",
  count: "count",
  available: "available",
  loaned: "loaned",
  ready: "ready",
  monthlyLoans: "monthlyLoans",
  popularCategories: "popularCategories",
  yearLabel: "yearLabel",
  borrower: "borrower",
  subtitle: "subtitle",
  maTheLoai: "categoryId",
  tinhTrang: "status",
  loai: "type",
  tenDangNhap: "username",
  tenSach: "bookTitle",
  tenTheLoai: "categoryName",
  tenTacGia: "authorName",
  soLuotMuon: "loanCount",
  tongSoLuotMuon: "totalLoanCount",
  tongSach: "totalBooks",
  sachCoSan: "availableBooks",
  sachDangMuon: "loanedBooks",
  khoa: "khoa",
  bacDaoTao: "bacDaoTao",
  mauSac: "mauSac",
  icon: "icon",
  chuongTrinh: "chuongTrinh",
  moTaNgan: "moTaNgan",
  MaVaiTro: "roleId",
  MaCauHinh: "configurationId",
  NhomChucNang: "featureGroup",
  MaChiTietDat: "orderDetailId",
  ChiNhanhCu: "previousBranch",
  ChiNhanhMoi: "newBranch",
  MaLichSu: "recordId",
  MaMon: "courseId",
  TenMon: "courseName",
  HocKy: "semester",
  SoTaiLieu: "resourceCount",
  TaiLieu: "resources",
  KenhGui: "deliveryChannel",
  LoaiTB: "notificationType",
  TieuDe: "title",
  MaYeuCau: "requestId",
  NguoiGui: "sender",
  NgayGui: "submittedAt",
  TenTaiLieu: "itemName",
  TacGia: "author",
  TrangThaiDon: "orderState",
  MoTaNgan: "shortDescription",
  SoLuong: "quantity",
};

const englishFieldAliases: Record<string, string> = Object.fromEntries(
  Object.entries(fieldAliases).map(([english, legacy]) => [legacy, english]),
);

// Chú thích: Một số truy vấn PostgreSQL trả tên cột camelCase viết thường chữ đầu.
// Chuẩn hóa chúng để FE nhận cùng hợp đồng tiếng Anh như các response legacy PascalCase.
const legacyCamelFieldAliases: Record<string, string> = {
  maTheLoai: "categoryId",
  tenTheLoai: "categoryName",
  maLoaiDocGia: "readerTypeId",
  tenLoaiDocGia: "readerTypeName",
};

function toEnglish(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(toEnglish);
  if (value instanceof Date) return value.toISOString();
  if (value && typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      const translatedKey =
        /^[A-Z][a-zA-Z0-9_]*$/.test(key) ||
        /^[a-z]+[A-Z]/.test(key) ||
        /^[a-z]+$/.test(key)
          ? englishFieldAliases[key] || legacyCamelFieldAliases[key] || key
          : key;
      result[translatedKey] = toEnglish(entry);
    }
    return result;
  }
  return value;
}

function fromEnglishBody(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(fromEnglishBody);
  if (!value || typeof value !== "object") return value;
  const result: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    const legacyKey = camelToLegacy(key);
    result[legacyKey] = fromEnglishBody(entry);
  }
  return result;
}

function camelToLegacy(value: string): string {
  if (fieldAliases[value]) return fieldAliases[value];
  if (
    /^(Ma|Ten|Ngay|So|Tong|Han|Chi|Da|Loai|Vai|Trang|Ho|Dia|Nguon|TacGia|Anh|Noi|The|Phieu|Tieu|Tom|Kieu|Khung|Nguoi|Yeu|Muc|Bat|Quyet|Ly|Tien|Tuoi|Thoi|Khoang|Email|SDT)/.test(
      value,
    )
  )
    return value;
  return value.replace(/[A-Z]/g, (letter) => letter.toUpperCase());
}

function legacyPath(path: string): string {
  // Chú thích: Khôi phục đúng tên path param CamelCase được các handler legacy đọc.
  path = path
    .replace(/:bookId/g, ":maSach")
    .replace(/:readerId/g, ":maDocGia")
    .replace(/:copyId/g, ":maBanSao")
    .replace(/:recordId/g, ":soPhieu")
    .replace(/:inventoryId/g, ":maBBKK")
    .replace(/:exceptionId/g, ":maNgoaiLe")
    .replace(/:loanDetailId/g, ":maChiTietMuon");
  if (/^\/public\/books\/[^/]+\/export\/?$/.test(path)) return path;
  const aliases: Array<[RegExp, string]> = [
    [/^\/public\/books(?=\/|$)/, "/public/sach"],
    [/^\/public\/categories(?=\/|$)/, "/public/theloai"],
    [/^\/public\/regulations(?=\/|$)/, "/public/thamso"],
    [/^\/public\/room-bookings(?=\/|$)/, "/public/datphong"],
    [/^\/room-bookings(?=\/|$)/, "/datphong"],
    [/^\/public\/feedback$/, "/public/feedback"],
    [/^\/public\/book-requests(?=\/|$)/, "/public/yeucausach"],
    [/^\/public\/news(?=\/|$)/, "/public/tintuc"],
    [/^\/public\/majors(?=\/|$)/, "/public/nganhhoc"],
    [/^\/majors(?=\/|$)/, "/nganhhoc"],
    [/^\/public\/collections(?=\/|$)/, "/public/tusach"],
    [/^\/public\/rooms(?=\/|$)/, "/public/rooms"],
    [/^\/public\/portal-bundle(?=\/|$)/, "/public/portal-bundle"],
    [/^\/public\/scholar-search(?=\/|$)/, "/public/scholar-search"],
    [/^\/dashboard\/summary$/, "/dashboard/summary"],
    [
      /^\/public\/room-bookings\/([^/]+)\/status$/,
      "/public/datphong/$1/status",
    ],
    [
      /^\/public\/book-requests\/([^/]+)\/status$/,
      "/public/yeucausach/$1/status",
    ],
    [/^\/public\/stats(?=\/|$)/, "/public/stats"],
    [/^\/public\/courses(?=\/|$)/, "/public/courses"],
    [/^\/books(?=\/|$)/, "/sach"],
    [/^\/categories(?=\/|$)/, "/theloai"],
    [/^\/authors(?=\/|$)/, "/tacgia"],
    [/^\/readers\/([^/]+)\/active-loans\/?$/, "/docgia/$1/dang-muon"],
    [/^\/readers\/([^/]+)\/loan-history\/?$/, "/docgia/$1/lich-su-muon"],
    [/^\/readers(?=\/|$)/, "/docgia"],
    [/^\/reader-types(?=\/|$)/, "/loaidocgia"],
    [/^\/loans(?=\/|$)/, "/phieumuon"],
    [/^\/system\/backup$/, "/hethong/backup"],
    [/^\/system\/restore$/, "/hethong/restore"],
    [/^\/returns(?=\/|$)/, "/phieutra"],
    [/^\/fine-payments(?=\/|$)/, "/phieuthu"],
    [/^\/reservations(?=\/|$)/, "/dattruoc"],
    [/^\/regulations(?=\/|$)/, "/thamso"],
    [/^\/accounts(?=\/|$)/, "/taikhoan"],
    [/^\/audit-logs(?=\/|$)/, "/nhatky"],
    [/^\/notifications(?=\/|$)/, "/notifications"],
    [/^\/reader\/profile$/, "/reader/profile"],
    [/^\/ops\/(.*)/, "/ops/$1"],
    [/^\/portal\/news(?=\/|$)/, "/tintuc"],
    [/^\/reports\/saved(?=\/|$)/, "/baocao/saved"],
    [/^\/reports\/bm-?71$/, "/baocao/bm71"],
    [/^\/reports\/bm-?72$/, "/baocao/bm72"],
    [/^\/reports(?=\/|$)/, "/baocao"],
    [/^\/news(?=\/|$)/, "/tintuc"],
  ];
  let result = path;
  for (const [pattern, replacement] of aliases)
    result = result.replace(pattern, replacement);
  result = result.replace(
    /\/([a-z][a-z0-9-]*)\//g,
    (_match, segment: string) =>
      `/${segment.replace(/-([a-z])/g, (_part, letter: string) => letter.toUpperCase())}/`,
  );
  return result;
}

function normalizePath(path: string): string {
  // Chú thích: Ánh xạ URL tiếng Anh về route nội bộ để không đổi logic nghiệp vụ hiện có.
  return legacyPath(path);
}

function fromEnglishQuery(value: unknown): unknown {
  // Chú thích: Chuẩn hóa query camelCase về tên legacy để router cũ nhận đúng bộ lọc.
  if (Array.isArray(value)) return value.map(fromEnglishQuery);
  if (!value || typeof value !== "object") return value;
  const result: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value))
    result[camelToLegacy(key)] = fromEnglishQuery(entry);
  return result;
}

const routeAdapter = Router();
routeAdapter.use((req: Request, res: Response, next) => {
  // Chú thích: Chuẩn hóa lỗi phát sinh trước router, chẳng hạn lỗi CORS và giới hạn tốc độ.
  // Chatbot retains its shared response contract, including Sach cards.
  if (req.path.startsWith("/chatbot/")) {
    res.setHeader("X-API-Version", "1");
    res.setHeader("X-API-Contract", "chatbot");
    next();
    return;
  }
  const originalJson = res.json.bind(res);
  res.json = ((body: unknown) => {
    if (
      body &&
      typeof body === "object" &&
      !Array.isArray(body) &&
      "error" in body
    ) {
      const value = (body as { error: unknown }).error;
      const message =
        typeof value === "string"
          ? translateMessage(value)
          : "The request could not be completed.";
      return originalJson({ code: `HTTP_${res.statusCode}`, message });
    }
    return originalJson(toEnglish(body));
  }) as Response["json"];
  next();
});
routeAdapter.use((req: Request, res: Response, next) => {
  // Chú thích: Giữ route nghiệp vụ hiện tại, chỉ đổi ngôn ngữ hợp đồng tại biên API.
  const originalPath = req.url;
  const originalBody = req.body;
  const [pathname, query = ""] = originalPath.split("?");
  req.url = `${normalizePath(pathname)}${query ? `?${query}` : ""}`;
  req.query = fromEnglishQuery(req.query) as Request["query"];
  req.body = pathname.startsWith("/chatbot/")
    ? req.body
    : fromEnglishBody(req.body);
  if (pathname === "/ops/permissions/role") {
    // Chú thích: Chuẩn hóa trực tiếp từ payload gốc để endpoint ma trận quyền
    // không phụ thuộc vào cách alias camelCase chung xử lý MaVaiTro/MaQuyen.
    const body = originalBody as Record<string, unknown> | undefined;
    req.body = {
      MaVaiTro: body?.roleId ?? body?.maVaiTro ?? body?.MaVaiTro,
      MaQuyen: body?.permissionId ?? body?.maQuyen ?? body?.MaQuyen,
      enabled: body?.enabled,
    };
  }
  if (/^\/news(?:\/[^/]+)?$/.test(pathname) && req.body) {
    const { TieuDe, TomTat, NgayDang, HinhAnh, DuongDan, ChuyenMuc } = req.body;
    req.body = {
      tieuDe: TieuDe,
      tomTat: TomTat,
      ngayDang: NgayDang,
      hinhAnh: HinhAnh,
      duongDan: DuongDan,
      chuyenMuc: ChuyenMuc,
    };
  }
  if (pathname === "/auth/login")
    req.body = {
      Email: originalBody?.email,
      MatKhau: originalBody?.password,
    };
  if (pathname === "/auth/change-password")
    req.body = {
      MatKhauHienTai: originalBody?.currentPassword,
      MatKhauMoi: originalBody?.newPassword,
      XacNhanMatKhau: originalBody?.confirmPassword,
    };

  // Chatbot retains its shared response contract, including Sach cards.
  if (req.path.startsWith("/chatbot/")) {
    res.setHeader("X-API-Version", "1");
    res.setHeader("X-API-Contract", "chatbot");
    next();
    return;
  }
  const originalJson = res.json.bind(res);
  res.json = ((body: unknown) => {
    if (
      body &&
      typeof body === "object" &&
      !Array.isArray(body) &&
      "error" in body
    ) {
      const error = body as { error: unknown };
      const message =
        typeof error.error === "string"
          ? translateMessage(error.error)
          : "The request could not be completed.";
      return originalJson({ code: `HTTP_${res.statusCode}`, message });
    }
    return originalJson(toEnglish(body));
  }) as Response["json"];
  res.setHeader("X-API-Version", "1");
  res.setHeader("X-API-Contract", "english");
  next();
});

routeAdapter.use(apiRouter);
routeAdapter.use(
  "/chatbot",
  createRateLimiter({
    windowMs: 60_000,
    max: 30,
    message: "Too many requests. Please try again in one minute.",
  }),
  chatbotRouter,
);

export const apiV1Router = Router();
apiV1Router.use(routeAdapter);
apiV1Router.use((req, res) => {
  res.status(404).json({
    code: "NOT_FOUND",
    message: `No API route matches ${req.method} ${req.path}.`,
  });
});
