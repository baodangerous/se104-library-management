const TOKEN_KEY = 'uit_library_jwt_v1';
const API_BASE_URL = ((import.meta.env && import.meta.env.VITE_API_BASE_URL) || '').replace(/\/+$/, '');

export function apiUrl(path: string): string {
  return `${API_BASE_URL}/api/v1${path}`;
}

export function getAuthToken(): string | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage.getItem(TOKEN_KEY) || window.sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | null, remember = false): void {
  try {
    if (typeof window === 'undefined') return;
    if (!token) {
      window.localStorage.removeItem(TOKEN_KEY);
      window.sessionStorage.removeItem(TOKEN_KEY);
    } else {
      const destination = remember ? window.localStorage : window.sessionStorage;
      const other = remember ? window.sessionStorage : window.localStorage;
      destination.setItem(TOKEN_KEY, token);
      other.removeItem(TOKEN_KEY);
    }
  } catch {
    // Chú thích: Bỏ qua lỗi lưu trữ của trình duyệt để không làm gián đoạn yêu cầu API.
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getAuthToken();
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const requestPath = toEnglishPath(path);
  const body = transformRequestBody(options.body);
  const res = await fetch(apiUrl(requestPath), {
    ...options,
    body,
    headers,
  });

  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!res.ok) {
    if (res.status === 403 && data?.code === 'PERMISSION_DENIED') {
      window.dispatchEvent?.(new Event('permissions-changed'));
    }
    if (res.status === 401 && token && token === getAuthToken()) {
      window.dispatchEvent?.(new Event('session-invalid'));
      setAuthToken(null);
    }
    // Chú thích: API trả lỗi nghiệp vụ trong `error`; ưu tiên hiển thị lỗi đó để người dùng biết cần sửa trường nào.
    const errorMessage =
      (typeof data?.error === 'string' && data.error) ||
      (typeof data?.message === 'string' && data.message) ||
      `Yêu cầu thất bại (${res.status}).`;
    const fallback: Record<number, string> = {
      400: 'Dữ liệu chưa hợp lệ. Vui lòng kiểm tra các trường đã nhập.',
      401: 'Vui lòng đăng nhập lại.',
      403: 'Tài khoản không có quyền thực hiện thao tác này.',
      404: 'Không tìm thấy dữ liệu yêu cầu.',
      409: 'Dữ liệu đã thay đổi hoặc trùng lặp. Vui lòng tải lại.',
    };
    if (res.status >= 500 || errorMessage === 'The request could not be completed.') {
      throw new Error(fallback[res.status] ?? 'Hệ thống chưa xử lý được yêu cầu. Vui lòng thử lại sau.');
    }
    throw new Error(errorMessage);
  }

  return toLegacyCase(data) as T;
}

function transformRequestBody(body: BodyInit | null | undefined): BodyInit | null | undefined {
  // Chú thích: Chỉ chuyển đổi JSON; giữ nguyên FormData, Blob và nội dung text của các endpoint tải tệp.
  if (typeof body !== 'string') return body;
  try {
    return JSON.stringify(toCamelCase(JSON.parse(body)));
  } catch {
    return body;
  }
}

function toEnglishPath(path: string): string {
  // Chú thích: Ánh xạ path đang dùng trong giao diện sang URL tiếng Anh.
  const aliases: Array<[RegExp, string]> = [
    [/^\/public\/sach(?=\/|\?|$)/, '/public/books'], [/^\/public\/theloai(?=\/|\?|$)/, '/public/categories'],
    [/^\/public\/thamso(?=\/|\?|$)/, '/public/regulations'], [/^\/public\/datphong(?=\/|\?|$)/, '/public/room-bookings'],
    [/^\/datphong(?=\/|\?|$)/, '/room-bookings'],
    [/^\/public\/yeucausach(?=\/|\?|$)/, '/public/book-requests'], [/^\/public\/tintuc(?=\/|\?|$)/, '/public/news'],
    [/^\/public\/nganhhoc(?=\/|\?|$)/, '/public/majors'], [/^\/public\/tusach(?=\/|\?|$)/, '/public/collections'],
    [/^\/sach(?=\/|\?|$)/, '/books'], [/^\/theloai(?=\/|\?|$)/, '/categories'], [/^\/tacgia(?=\/|\?|$)/, '/authors'],
    [/^\/docgia(?=\/|\?|$)/, '/readers'], [/^\/loaidocgia(?=\/|\?|$)/, '/reader-types'], [/^\/phieumuon(?=\/|\?|$)/, '/loans'],
    [/^\/phieutra(?=\/|\?|$)/, '/returns'], [/^\/phieuthu(?=\/|\?|$)/, '/fine-payments'], [/^\/dattruoc(?=\/|\?|$)/, '/reservations'],
    [/^\/thamso(?=\/|\?|$)/, '/regulations'], [/^\/taikhoan(?=\/|\?|$)/, '/accounts'], [/^\/nhatky(?=\/|\?|$)/, '/audit-logs'],
    [/^\/baocao\/saved(?=\/|\?|$)/, '/reports/saved'], [/^\/baocao\/bm71/, '/reports/bm71'], [/^\/baocao\/bm72/, '/reports/bm72'], [/^\/baocao(?=\/|\?|$)/, '/reports'],
    [/^\/tintuc(?=\/|\?|$)/, '/news'], [/^\/docgia\/([^/]+)\/dang-muon$/, '/readers/$1/active-loans'],
    [/^\/docgia\/([^/]+)\/lich-su-muon$/, '/readers/$1/loan-history'], [/^\/hethong\/backup$/, '/system/backup'],
    [/^\/public\/datphong\/([^/]+)\/status$/, '/public/room-bookings/$1/status'],
    [/^\/public\/yeucausach\/([^/]+)\/status$/, '/public/book-requests/$1/status'],
    [/^\/tintuc(?=\/|\?|$)/, '/portal/news'],
  ];
  let result = path;
  for (const [pattern, replacement] of aliases) result = result.replace(pattern, replacement);
  result = result.replace(/\/ops\/([^/?]+)/, (_match, route: string) => `/ops/${route.replace(/_/g, '-')}`);
  result = result.replace(/\/baocao\//, '/reports/');
  result = result.replace(/\/dang-muon$/, '/active-loans');
  result = result.replace(/\/public\/sach\/([^/]+)\/export$/, '/public/books/$1/export');
  return result;
}

function toCamelCase(value: unknown): unknown {
  // Chú thích: Chuẩn hóa field payload legacy thành camelCase trước khi gọi API.
  if (Array.isArray(value)) return value.map(toCamelCase);
  if (!value || typeof value !== 'object') return value;
  const aliases: Record<string, string> = {
    TenDangNhap: 'username', tenDangNhap: 'username', Email: 'email', MatKhau: 'password', MatKhauHienTai: 'currentPassword', MatKhauMoi: 'newPassword', XacNhanMatKhau: 'confirmPassword', VaiTro: 'role',
    MaDocGia: 'readerId', MaSach: 'bookId', MaSachList: 'bookIds', MaChiTietMuonList: 'loanDetailIds', NgayTra: 'returnDate', NgayMuon: 'loanDate',
    MaTheLoai: 'categoryId', MaTheLoaiThayThe: 'replacementCategoryId', maTheLoai: 'categoryId', TieuDe: 'title', TomTat: 'summary', NoiDung: 'content', TrangThai: 'status', tinhTrang: 'status', MaPhong: 'roomId', NgayDat: 'date',
    KhungGio: 'timeSlot', NguoiDat: 'requesterName', MaSoSV: 'studentCode', HoTen: 'fullName', DiaChi: 'address', NgaySinh: 'birthDate', MaLoaiDocGia: 'readerTypeId',
    TenSach: 'bookTitle', TenTacGia: 'authorName', TacGiaIds: 'authorIds', TacGiaList: 'authors', NhaXuatBan: 'publisher', NamXuatBan: 'publishedYear', TriGia: 'replacementCost',
    MaCN: 'branchId', MaBanSao: 'copyId', MaPhieuMuon: 'loanId', MaPhieuTra: 'returnId', SoTienThu: 'fineAmount', SoTien: 'paymentAmount',
    MaTaiKhoan: 'accountId', MaTacGia: 'authorId', MaChiTietMuon: 'detailId', NgayGiaHan: 'renewalDate', MaLichSuGiaHan: 'renewalId', HanTraCu: 'oldDueDate', HanTraMoi: 'newDueDate', LichSuGiaHan: 'renewalHistory', MaChiTietTra: 'returnDetailId', MaPhieuThu: 'receiptId', MaThamSo: 'parameterId',
    TenTheLoai: 'categoryName', SoLuotMuon: 'loanCount', TongSoLuotMuon: 'totalLoanCount', TongSach: 'totalBooks', SachCoSan: 'availableBooks', SachDangMuon: 'loanedBooks',
    MaNhatKy: 'logId', ThoiGian: 'occurredAt', HanhDong: 'action', BangTacDong: 'affectedTable', TenLoaiDocGia: 'readerTypeName', SoLuongSach: 'bookCount',
    TongNo: 'totalDebt', SoSachDangMuon: 'activeLoanCount', SoSachQuaHan: 'overdueLoanCount', HanTra: 'dueDate', TienPhat: 'fine', DaTra: 'returned', SoLanGiaHan: 'renewalCount',
    HoTenDocGia: 'readerName', TongTienPhat: 'totalFine', ChiTiet: 'detail', SoNgayTraTre: 'lateDays', NgayThu: 'collectedAt', TongNoTruocThu: 'debtBeforeCollection', ConLai: 'remainingDebt',
    TenCN: 'branchName', SDT: 'phoneNumber', ViTri: 'location', ViTriKe: 'shelfLocation', TrangThaiCu: 'previousStatus', TrangThaiMoi: 'newStatus',
    NgayHetHan: 'cardExpiresAt', NgayLapThe: 'cardCreatedAt', MaThe: 'cardId', MaTheMoi: 'newCardId',
    MaKeHoach: 'planId', TenKeHoach: 'planName', NganSach: 'budget', NganSachDaDung: 'spentBudget', NgayBatDau: 'startDate', NgayKetThuc: 'endDate', NguoiDuyet: 'approver',
    MaNCC: 'supplierId', TenNCC: 'supplierName', MaDonDatMua: 'orderId', NguoiLap: 'creator', TongTien: 'totalAmount', TenTaiLieuDat: 'orderedItemName', SoLuongDat: 'orderedQuantity', DonGia: 'unitPrice', ThanhTien: 'lineTotal',
    MaPhieuTiepNhan: 'receiptRecordId', NgayNhan: 'receivedAt', SoLuongThucNhan: 'receivedQuantity', TinhTrangHang: 'itemCondition', GhiChuChenhLech: 'discrepancyNote', NguoiTiepNhan: 'receiver',
    SoPhieuDC: 'transferId', ChiNhanhGui: 'sendingBranch', ChiNhanhNhan: 'receivingBranch', NgayDuyet: 'approvedAt', NgayXuatKho: 'dispatchedAt', NgayNhapKho: 'receivedAtWarehouse', LichSu: 'history',
    NgayKiemKe: 'inventoriedAt', SoLuongHeThong: 'systemQuantity', SoLuongThucTe: 'actualQuantity', ChenhLech: 'difference', SoPhieuTL: 'disposalId', NgayThanhLy: 'disposedAt', NguoiDeXuat: 'proposer',
    SoPhieuBT: 'compensationId', LoaiSuCo: 'incidentType', TriGiaTaiLieu: 'itemValue', PhiXuLy: 'processingFee', TongBoiThuong: 'totalCompensation', MaGD: 'transactionId', KenhThanhToan: 'paymentChannel', MaGD_CongThanhToan: 'providerTransactionId', ThoiGianGD: 'transactionTime',
    MaPhieuDieuChinh: 'adjustmentId', LoaiChungTu: 'documentType', MaChungTuGoc: 'originalDocumentId', SoTienDieuChinh: 'adjustmentAmount', SoLuongThem: 'extraQuantity', HanApDung: 'validUntil', MaDanhGia: 'reviewId', NgayDanhGia: 'reviewedAt',
    MaTNS: 'resourceId', DuongDanFile: 'filePath', DinhDangFile: 'fileFormat', SoLuotMuonDongThoi: 'concurrentLoanLimit', ThoiHanDRM_Ngay: 'drmDurationDays',
    LyDo: 'reason', QuyetDinh: 'decision', BatBuoc: 'required', MaNganh: 'majorId', NgonNgu: 'language', NguonTaiLieu: 'source', ChuDe: 'subject',
    NoiBat: 'featured', MaKeSach: 'bookShelfId', MaKe: 'shelfId', AnhBia: 'coverImage', MoTa: 'description',
    TenNganh: 'majorName',
    TuoiToiThieu: 'tuoiToiThieu', TuoiToiDa: 'tuoiToiDa', ThoiHanThe: 'thoiHanThe', KhoangCachNamXuatBan: 'khoangCachNamXuatBan',
    SoSachMuonToiDa: 'soSachMuonToiDa', SoNgayMuonToiDa: 'soNgayMuonToiDa',
    TienPhatMoiNgay: 'tienPhatMoiNgay', SoLanGiaHanToiDa: 'soLanGiaHanToiDa',
    LyDoPhat: 'fineReason', NguoiLapPhieu: 'issuedBy', MaBaoCao: 'reportId', LoaiBaoCao: 'reportType', KyBaoCao: 'reportPeriod', DuLieuJson: 'reportDataJson', ThoiDiemLap: 'generatedAt',
    Khoa: 'faculty', BacDaoTao: 'degreeLevel', MauSac: 'color', Icon: 'icon', ChuongTrinh: 'curriculum', MoTaNgan: 'shortDescription',
    tieuDe: 'title', NgayDang: 'publishedAt', ngayDang: 'publishedAt', ChuyenMuc: 'category', chuyenMuc: 'category', HinhAnh: 'imageUrl', hinhAnh: 'imageUrl', DuongDan: 'url', duongDan: 'url', tomTat: 'summary',
    TenTaiLieu: 'itemName', TacGia: 'author', NguoiGui: 'sender', NgayGui: 'submittedAt', MaYeuCau: 'requestId', TrangThaiDon: 'orderState',
    MaQuyen: 'permissionId', SoSao: 'rating', SoLuong: 'quantity', TinhTrang: 'copyStatus', MucDich: 'purpose',
    MaVaiTro: 'roleId', TenVaiTro: 'roleName', MaCauHinh: 'configurationId', NhomChucNang: 'featureGroup', ChiNhanhCu: 'previousBranch', ChiNhanhMoi: 'newBranch',
    MaMon: 'courseId', TenMon: 'courseName', HocKy: 'semester', SoTaiLieu: 'resourceCount', TaiLieu: 'resources', KenhGui: 'deliveryChannel', LoaiTB: 'notificationType',
    MaLichSu: 'recordId',
  };
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [aliases[key] || camelizeLegacyKey(key), toCamelCase(entry)]));
}

function camelizeLegacyKey(key: string): string {
  // Chú thích: Đổi key legacy còn lại sang camelCase để API không nhận thêm tên PascalCase cũ.
  return key.replace(/^[A-Z]/, (letter) => letter.toLowerCase());
}

function toLegacyCase<T>(value: T): T {
  // Chú thích: Tạm giữ model nội bộ hiện tại để UI không cần đổi đồng loạt trong lần chuyển API.
  if (Array.isArray(value)) return value.map(toLegacyCase) as T;
  if (!value || typeof value !== 'object') return value;
  const aliases: Record<string, string> = {
    readerId: 'MaDocGia', bookId: 'MaSach', bookTitle: 'TenSach', categoryId: 'MaTheLoai', replacementCategoryId: 'MaTheLoaiThayThe', status: 'TrangThai',
    maTheLoai: 'MaTheLoai', tenTheLoai: 'TenTheLoai',
    maLoaiDocGia: 'MaLoaiDocGia', tenLoaiDocGia: 'TenLoaiDocGia',
    bookIds: 'MaSachList', loanDetailIds: 'MaChiTietMuonList', returnDate: 'NgayTra', loanDate: 'NgayMuon',
    readerTypeId: 'MaLoaiDocGia', authorName: 'TenTacGia',
    paymentAmount: 'SoTien', reason: 'LyDo', subject: 'ChuDe', coverImage: 'AnhBia',
    fullName: 'HoTen', username: 'TenDangNhap', role: 'VaiTro', accountId: 'MaTaiKhoan',
    loanId: 'MaPhieuMuon', returnId: 'MaPhieuTra', fineAmount: 'SoTienThu',
    title: 'TieuDe', summary: 'TomTat', content: 'NoiDung', roomId: 'MaPhong', date: 'NgayDat', timeSlot: 'KhungGio',
    query: 'q', month: 'thang', year: 'nam', permission: 'MaQuyen', decision: 'QuyetDinh', required: 'BatBuoc',
    // API v1 also returns these aliases for accounts, audit entries and catalog rows.
    cardStatus: 'TrangThai', tenDangNhap: 'TenDangNhap', tenSach: 'TenSach', tenTacGia: 'TenTacGia',
    publisher: 'NhaXuatBan', publishedYear: 'NamXuatBan', replacementCost: 'TriGia', ngayNhap: 'NgayNhap',
    majorId: 'MaNganh', majorName: 'TenNganh', language: 'NgonNgu', source: 'NguonTaiLieu',
    genre: 'ChuDe', featured: 'NoiBat', bookShelfId: 'MaKeSach', shelfId: 'MaKe', shelfPosition: 'ViTri',
    copyStatus: 'TinhTrang', currentHolder: 'NguoiDangMuon', currentDueDate: 'HanTraHienTai',
    faculty: 'Khoa', degreeLevel: 'BacDaoTao', color: 'MauSac', totalFine: 'TongTienPhat',
    cardId: 'MaThe', newCardId: 'MaTheMoi', inventoryId: 'MaBBKK', incidentValue: 'TriGiaTaiLieu',
    authors: 'TacGiaList', authorIds: 'TacGiaIds', description: 'MoTa', branchId: 'MaCN',
    copyId: 'MaBanSao', birthDate: 'NgaySinh', address: 'DiaChi',
    email: 'Email',
    tuoiToiThieu: 'TuoiToiThieu', tuoiToiDa: 'TuoiToiDa', thoiHanThe: 'ThoiHanThe', khoangCachNamXuatBan: 'KhoangCachNamXuatBan',
    soSachMuonToiDa: 'SoSachMuonToiDa', soNgayMuonToiDa: 'SoNgayMuonToiDa',
    tienPhatMoiNgay: 'TienPhatMoiNgay', soLanGiaHanToiDa: 'SoLanGiaHanToiDa',
    fineReason: 'LyDoPhat', issuedBy: 'NguoiLapPhieu', reportId: 'MaBaoCao', reportType: 'LoaiBaoCao', reportPeriod: 'KyBaoCao', reportDataJson: 'DuLieuJson', generatedAt: 'ThoiDiemLap',
    readerTypeName: 'TenLoaiDocGia', totalDebt: 'TongNo', activeLoanCount: 'SoSachDangMuon', overdueLoanCount: 'SoSachQuaHan',
    categoryName: 'TenTheLoai', bookCount: 'SoLuongSach', authorId: 'MaTacGia', createdAt: 'NgayTao', cardCreatedAt: 'NgayLapThe', cardExpiresAt: 'NgayHetHan',
    quantity: 'SoLuong',
    soLuotMuon: 'SoLuotMuon', loanCount: 'SoLuotMuon', purpose: 'MucDich',
    dueDate: 'HanTra', fine: 'TienPhat', returned: 'DaTra', renewalCount: 'SoLanGiaHan', renewalDate: 'NgayGiaHan', renewalId: 'MaLichSuGiaHan', oldDueDate: 'HanTraCu', newDueDate: 'HanTraMoi', renewalHistory: 'LichSuGiaHan', readerName: 'HoTenDocGia',
    detail: 'ChiTiet', detailId: 'MaChiTietMuon', returnDetailId: 'MaChiTietTra', lateDays: 'SoNgayTraTre', receiptId: 'MaPhieuThu', collectedAt: 'NgayThu',
    debtBeforeCollection: 'TongNoTruocThu', remainingDebt: 'ConLai', parameterId: 'MaThamSo', logId: 'MaNhatKy', occurredAt: 'ThoiGian', action: 'HanhDong',
    affectedTable: 'BangTacDong', details: 'ChiTiet', branchName: 'TenCN', phoneNumber: 'SDT', shelfCode: 'MaKe', location: 'ViTri', shelfLocation: 'ViTriKe',
    previousStatus: 'TrangThaiCu', newStatus: 'TrangThaiMoi', previousBranch: 'ChiNhanhCu', newBranch: 'ChiNhanhMoi', performedBy: 'NguoiThucHien',
    reasonForLock: 'LyDoKhoa', permissionId: 'MaQuyen', permissionName: 'TenQuyen', featureGroup: 'NhomChucNang',
    configurationId: 'MaCauHinh', value: 'GiaTri', effectiveFrom: 'NgayHieuLuc', effectiveUntil: 'NgayHetHieuLuc', changedBy: 'NguoiThayDoi', changeReason: 'LyDoThayDoi',
    planId: 'MaKeHoach', planName: 'TenKeHoach', budget: 'NganSach', spentBudget: 'NganSachDaDung', startDate: 'NgayBatDau', endDate: 'NgayKetThuc', approver: 'NguoiDuyet',
    supplierId: 'MaNCC', supplierName: 'TenNCC', orderId: 'MaDonDatMua', orderDate: 'NgayDat', orderStatus: 'TrangThai', creator: 'NguoiLap', totalAmount: 'TongTien',
    orderDetailId: 'MaChiTietDat', orderedItemName: 'TenTaiLieuDat', orderedQuantity: 'SoLuongDat', unitPrice: 'DonGia', lineTotal: 'ThanhTien',
    receiptRecordId: 'MaPhieuTiepNhan', receivedAt: 'NgayNhan', receivedQuantity: 'SoLuongThucNhan', itemCondition: 'TinhTrangHang', discrepancyNote: 'GhiChuChenhLech', receiver: 'NguoiTiepNhan',
    transferId: 'SoPhieuDC', sendingBranch: 'ChiNhanhGui', receivingBranch: 'ChiNhanhNhan', createdDate: 'NgayLap', approvedAt: 'NgayDuyet', dispatchedAt: 'NgayXuatKho', receivedAtWarehouse: 'NgayNhapKho', history: 'LichSu',
    inventoriedAt: 'NgayKiemKe', systemQuantity: 'SoLuongHeThong', actualQuantity: 'SoLuongThucTe', difference: 'ChenhLech',
    disposalId: 'SoPhieuTL', disposedAt: 'NgayThanhLy', proposer: 'NguoiDeXuat', compensationId: 'SoPhieuBT', incidentType: 'LoaiSuCo', itemValue: 'TriGiaTaiLieu', processingFee: 'PhiXuLy', totalCompensation: 'TongBoiThuong',
    transactionId: 'MaGD', paymentChannel: 'KenhThanhToan', providerTransactionId: 'MaGD_CongThanhToan', transactionTime: 'ThoiGianGD', adjustmentId: 'MaPhieuDieuChinh', documentType: 'LoaiChungTu', originalDocumentId: 'MaChungTuGoc', adjustmentAmount: 'SoTienDieuChinh',
    exceptionId: 'MaNgoaiLe', extraQuantity: 'SoLuongThem', validUntil: 'HanApDung', reviewId: 'MaDanhGia', rating: 'SoSao', reviewedAt: 'NgayDanhGia', resourceId: 'MaTNS', filePath: 'DuongDanFile', fileFormat: 'DinhDangFile', concurrentLoanLimit: 'SoLuotMuonDongThoi', drmDurationDays: 'ThoiHanDRM_Ngay',
    orderTotal: 'TongTien', orderReceiptId: 'MaPhieuTiepNhan', orderState: 'TrangThaiDon', requestId: 'MaYeuCau', itemName: 'TenTaiLieu', author: 'TacGia', sender: 'NguoiGui', submittedAt: 'NgayGui',
    roleId: 'MaVaiTro', roleName: 'TenVaiTro', tenVaiTro: 'TenVaiTro', hethong: 'HeThong', courseId: 'MaMon', courseName: 'TenMon', semester: 'HocKy', resourceCount: 'SoTaiLieu', resources: 'TaiLieu',
    deliveryChannel: 'KenhGui', notificationType: 'LoaiTB', publishedAt: 'NgayDang', category: 'ChuyenMuc', imageUrl: 'HinhAnh', url: 'DuongDan', shortDescription: 'MoTaNgan',
    khoa: 'Khoa', bacDaoTao: 'BacDaoTao', mauSac: 'MauSac', icon: 'Icon', curriculum: 'ChuongTrinh', chuongTrinh: 'ChuongTrinh', moTaNgan: 'MoTaNgan',
    receivedDate: 'NgayNhap', bookStatus: 'TinhTrang', branchScope: 'PhamViChiNhanh', stars: 'SoSao',
    totalLoanCount: 'TongSoLuotMuon', totalBooks: 'TongSach', availableBooks: 'SachCoSan', loanedBooks: 'SachDangMuon', recordId: 'MaLichSu',
  };
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [aliases[key] || key, toLegacyCase(entry)])) as T;
}




