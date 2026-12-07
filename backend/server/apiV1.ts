import { Router, type Request, type Response } from "express";
import { apiRouter } from "./routes/index";
import { chatbotRouter } from "./chatbotRoute";
import { createRateLimiter } from "./security";

const knownMessages = new Map<string, string>([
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
  ["Không tìm thấy phiếu điều chuyển.", "The transfer record was not found."],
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
  fullName: "HoTen",
  email: "Email",
  address: "DiaChi",
  categoryId: "MaTheLoai",
  title: "TieuDe",
  summary: "TomTat",
  content: "NoiDung",
  status: "TrangThai",
  birthDate: "NgaySinh",
  readerTypeId: "MaLoaiDocGia",
  bookTitle: "TenSach",
  authorName: "TenTacGia",
  authors: "TacGiaList",
  publisher: "NhaXuatBan",
  publishedYear: "NamXuatBan",
  replacementCost: "TriGia",
  fineAmount: "SoTienThu",
  permission: "MaQuyen",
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
  accountId: "MaTaiKhoan",
  readerTypeName: "TenLoaiDocGia",
  totalDebt: "TongNo",
  activeLoanCount: "SoSachDangMuon",
  overdueLoanCount: "SoSachQuaHan",
  categoryName: "TenTheLoai",
  bookCount: "SoLuongSach",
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
  detailId: "MaChiTietMuon",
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
  quantity: "SoLuong",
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
};

const englishFieldAliases: Record<string, string> = Object.fromEntries(
  Object.entries(fieldAliases).map(([english, legacy]) => [legacy, english]),
);

function toEnglish(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(toEnglish);
  if (value && typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      const translatedKey =
        /^[A-Z][a-zA-Z0-9_]*$/.test(key) ||
        /^[a-z]+[A-Z]/.test(key) ||
        /^[a-z]+$/.test(key)
          ? englishFieldAliases[key] || key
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
  const aliases: Array<[RegExp, string]> = [
    [/^\/public\/books(?=\/|$)/, "/public/sach"],
    [/^\/public\/categories(?=\/|$)/, "/public/theloai"],
    [/^\/public\/regulations(?=\/|$)/, "/public/thamso"],
    [/^\/public\/room-bookings(?=\/|$)/, "/public/datphong"],
    [/^\/public\/book-requests(?=\/|$)/, "/public/yeucausach"],
    [/^\/public\/news(?=\/|$)/, "/public/tintuc"],
    [/^\/public\/majors(?=\/|$)/, "/public/nganhhoc"],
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
    [/^\/readers(?=\/|$)/, "/docgia"],
    [/^\/reader-types(?=\/|$)/, "/loaidocgia"],
    [/^\/loans(?=\/|$)/, "/phieumuon"],
    [/^\/readers\/([^/]+)\/active-loans$/, "/docgia/$1/dang-muon"],
    [/^\/readers\/([^/]+)\/loan-history$/, "/docgia/$1/lich-su-muon"],
    [/^\/system\/backup$/, "/hethong/backup"],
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
  result = result.replace(
    /\/ops\/(.*)/,
    (_match, rest: string) => `/ops/${rest.replace(/_/g, "-")}`,
  );
  result = result.replace(/\/dang-muon$/, "/active-loans");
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
  const [pathname, query = ""] = originalPath.split("?");
  req.url = `${normalizePath(pathname)}${query ? `?${query}` : ""}`;
  req.query = fromEnglishQuery(req.query) as Request["query"];
  req.body = pathname.startsWith("/chatbot/")
    ? req.body
    : fromEnglishBody(req.body);
  if (pathname === "/auth/login")
    req.body = { TenDangNhap: req.body?.username, MatKhau: req.body?.password };
  if (pathname === "/auth/change-password")
    req.body = {
      MatKhauHienTai: req.body?.currentPassword,
      MatKhauMoi: req.body?.newPassword,
      XacNhanMatKhau: req.body?.confirmPassword,
    };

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
  const originalSend = res.send.bind(res);
  res.send = ((body?: unknown) => {
    // Chú thích: Đồng bộ response dạng text/HTML với response JSON của hợp đồng mới.
    if (typeof body === "string" && res.statusCode >= 400) {
      return originalJson({
        code: `HTTP_${res.statusCode}`,
        message: translateMessage(body),
      });
    }
    if (
      body &&
      typeof body === "object" &&
      !Array.isArray(body) &&
      "error" in body
    ) {
      const error = (body as { error: unknown }).error;
      const message =
        typeof error === "string"
          ? translateMessage(error)
          : "The request could not be completed.";
      return originalJson({ code: `HTTP_${res.statusCode}`, message });
    }
    return originalSend(body);
  }) as Response["send"];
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
  res
    .status(404)
    .json({
      code: "NOT_FOUND",
      message: `No API route matches ${req.method} ${req.path}.`,
    });
});
