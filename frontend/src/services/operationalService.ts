import type {
  ChiNhanh,
  DanhGiaSach,
  GiaoDichThanhToan,
  KeSach,
  LichSuCauHinh,
  NgoaiLeMuon,
  PhamViChiNhanh,
  PhieuDieuChinh,
  QuyenItem,
  VaiTroItem,
  TaiNguyenSo,
  TheThuVien,
  UserRole,
  VaiTroQuyen,
} from '../types/library';
import { apiRequest } from './apiClient';

export interface CardState {
  currentCard?: string | null;
  cardAction?: 'RENEW' | 'LOST';
  denialNote?: string;
}

export interface CardQueueItem {
  queueId: number;
  readerCode: string;
  physicalCard: string;
  currentExpiry: string;
  applicantName: string;
  sentTime: string;
  cardAction: 'RENEW' | 'LOST';
}

export interface CardRenewalHistoryItem {
  id: number;
  readerId: string;
  cardId: string;
  previousExpiry: string;
  newExpiry: string;
  source: 'THU_CONG' | 'DUYET_YEU_CAU' | 'AP_DUNG_QUY_DINH' | string;
  occurredAt: string;
  performedBy?: string | null;
}

export const operationalService = {
  async listCardRenewalHistory(readerId: string): Promise<CardRenewalHistoryItem[]> {
    return apiRequest<CardRenewalHistoryItem[]>(`/ops/cards/${encodeURIComponent(readerId)}/renewal-history`);
  },
  cardState(): Promise<CardState> {
    return apiRequest('/ops/card-requests');
  },
  cardQueue(): Promise<CardQueueItem[]> {
    return apiRequest('/ops/card-requests');
  },
  decideCard(queueId: number, approveCard: boolean, denialNote?: string) {
    return apiRequest('/ops/card-requests/' + queueId + '/decision', {
      method: 'POST', body: JSON.stringify({ approveCard, denialNote }),
    });
  },
  // Branches & Shelves
  getBranches(): Promise<{ branches: ChiNhanh[]; shelves: KeSach[] }> {
    return apiRequest('/ops/branches');
  },
  createBranch(payload: ChiNhanh): Promise<ChiNhanh> {
    return apiRequest('/ops/branches', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  createShelf(payload: { MaKe: string; MaCN: string; ViTri: string }): Promise<KeSach> {
    return apiRequest('/ops/shelves', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // Card Lifecycle
  listCards(maDocGia: string): Promise<TheThuVien[]> {
    return apiRequest(`/ops/cards/${encodeURIComponent(maDocGia)}`);
  },
  renewCard(maDocGia: string): Promise<{ success: boolean; expiresAt?: string }> {
    return apiRequest(`/ops/cards/${encodeURIComponent(maDocGia)}/renew`, { method: 'POST' });
  },
  lockCard(maDocGia: string, LyDoKhoa: string): Promise<{ ok: boolean }> {
    return apiRequest(`/ops/cards/${encodeURIComponent(maDocGia)}/lock`, {
      method: 'POST',
      body: JSON.stringify({ LyDoKhoa }),
    });
  },
  reportLostCard(maDocGia: string, physicalCard: string): Promise<{ success: boolean }> {
    return apiRequest(`/ops/cards/${encodeURIComponent(maDocGia)}/report-lost`, { method: 'POST', body: JSON.stringify({ physicalCard }) });
  },

  // Permissions & Branch Scope
  getPermissionMatrix(): Promise<{
    roles: VaiTroItem[];
    permissions: QuyenItem[];
    rolePermissions: VaiTroQuyen[];
    branchScopes: PhamViChiNhanh[];
    branches: ChiNhanh[];
  }> {
    return apiRequest('/ops/permissions/matrix');
  },
  listRoles(): Promise<VaiTroItem[]> {
    return apiRequest('/ops/permissions/roles');
  },
  createRole(payload: Pick<VaiTroItem, 'MaVaiTro' | 'TenVaiTro'>): Promise<VaiTroItem> {
    return apiRequest('/ops/permissions/roles', {
      method: 'POST',
      body: JSON.stringify({ roleId: payload.MaVaiTro, roleName: payload.TenVaiTro }),
    });
  },
  updateRole(role: string, payload: Pick<VaiTroItem, 'TenVaiTro'>): Promise<VaiTroItem> {
    return apiRequest(`/ops/permissions/roles/${encodeURIComponent(role)}`, {
      method: 'PUT',
      body: JSON.stringify({ roleName: payload.TenVaiTro }),
    });
  },
  deleteRole(role: string): Promise<{ ok: boolean }> {
    return apiRequest(`/ops/permissions/roles/${encodeURIComponent(role)}`, { method: 'DELETE' });
  },
  toggleRolePermission(payload: {
    MaVaiTro: UserRole | string;
    MaQuyen: string;
    enabled: boolean;
  }): Promise<{ ok: boolean }> {
    return apiRequest('/ops/permissions/role', {
      method: 'PUT',
      body: JSON.stringify({
        roleId: payload.MaVaiTro,
        permissionId: payload.MaQuyen,
        enabled: payload.enabled,
      }),
    });
  },
  createPermission(payload: Pick<QuyenItem, 'MaQuyen' | 'TenQuyen' | 'NhomChucNang'>): Promise<QuyenItem> {
    return apiRequest('/ops/permissions', { method: 'POST', body: JSON.stringify(payload) });
  },
  updatePermission(maQuyen: string, payload: Pick<QuyenItem, 'TenQuyen' | 'NhomChucNang'>): Promise<QuyenItem> {
    return apiRequest(`/ops/permissions/${encodeURIComponent(maQuyen)}`, { method: 'PUT', body: JSON.stringify(payload) });
  },
  deletePermission(maQuyen: string): Promise<{ ok: boolean }> {
    return apiRequest(`/ops/permissions/${encodeURIComponent(maQuyen)}`, { method: 'DELETE' });
  },
  toggleBranchScope(payload: {
    MaTaiKhoan: number;
    MaCN: string;
    enabled: boolean;
  }): Promise<{ ok: boolean }> {
    return apiRequest('/ops/permissions/branch-scope', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  // Effective-dated Config History
  getRegulationHistory(): Promise<LichSuCauHinh[]> {
    return apiRequest('/ops/regulations/history');
  },

  // Finance Reconciliation, Adjustments & Online Payment
  getFinanceReconcile(): Promise<{
    totalSystemCash: number;
    totalOnline: number;
    totalApprovedAdjustments: number;
    netReconciled: number;
    onlineTransactions: GiaoDichThanhToan[];
    adjustments: PhieuDieuChinh[];
  }> {
    return apiRequest('/ops/finance/reconcile');
  },
  createAdjustment(payload: {
    LoaiChungTu: 'PhieuPhat' | 'GiaoDichThanhToan';
    MaChungTuGoc: string;
    SoTienDieuChinh: number;
    LyDo: string;
  }): Promise<{ MaPhieuDieuChinh: string }> {
    return apiRequest('/ops/finance/adjustments', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  decideAdjustment(maPhieu: string, decision: 'Đã duyệt' | 'Từ chối'): Promise<{ ok: boolean }> {
    return apiRequest(`/ops/finance/adjustments/${encodeURIComponent(maPhieu)}/decision`, {
      method: 'POST',
      body: JSON.stringify({ decision }),
    });
  },
  // Quota Overrides
  listOverrides(): Promise<NgoaiLeMuon[]> {
    return apiRequest('/ops/overrides');
  },
  createOverride(payload: {
    MaDocGia: string;
    SoLuongThem: number;
    LyDo: string;
    HanApDung: string;
  }): Promise<{ MaNgoaiLe: string }> {
    return apiRequest('/ops/overrides', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
  decideOverride(maNgoaiLe: string, decision: 'Đã duyệt' | 'Từ chối'): Promise<{ ok: boolean }> {
    return apiRequest(`/ops/overrides/${encodeURIComponent(maNgoaiLe)}/decision`, {
      method: 'POST',
      body: JSON.stringify({ decision }),
    });
  },

  // Book Extras (Copies, Digital Resource, Reviews, Courses)
  getBookExtras(maSach: string): Promise<{
    reviews: DanhGiaSach[];
    digital: TaiNguyenSo | null;
    courses: Array<{ MaMon: string; TenMon: string; MaNganh: string; HocKy: string; BatBuoc: number }>;
  }> {
    return apiRequest(`/ops/books/${encodeURIComponent(maSach)}/extras`);
  },
  submitBookReview(maSach: string, payload: { SoSao: number; NoiDung: string }): Promise<{ ok: boolean }> {
    return apiRequest(`/ops/books/${encodeURIComponent(maSach)}/reviews`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // Course Reserves, Citations, Notifications, DRM, OpenAlex Scholar Search
  getCourses(): Promise<
    Array<{
      MaMon: string;
      TenMon: string;
      MaNganh: string;
      HocKy: string;
      SoTaiLieu: number;
      TaiLieu: Array<{ MaSach: string; TenSach: string; BatBuoc: number }>;
    }>
  > {
    return apiRequest('/public/courses');
  },
  async exportCitation(
    maSach: string,
    format: 'bibtex' | 'ieee' | 'apa' | 'marc21' | 'dublincore'
  ): Promise<{ format: string; content: string }> {
    const result = await apiRequest<{ format: string; NoiDung: string }>(
      `/public/books/${encodeURIComponent(maSach)}/export?format=${format}`
    );
    return { format: result.format, content: result.NoiDung };
  },
  openDigitalResource(maSach: string): Promise<{
    MaTNS: string;
    DinhDangFile: string;
    HanDRM: string;
    Watermark: string;
    ActiveReaders: number;
    MaxConcurrent: number;
    PreviewText: string;
  }> {
    return apiRequest(`/ops/books/${encodeURIComponent(maSach)}/digital-open`, { method: 'POST' });
  },
  searchScholar(q: string): Promise<{
    source: string;
    results: Array<{
      id: string;
      title: string;
      year: number | null;
      citedBy: number;
      doi: string;
      venue: string;
      authors: string;
    }>;
  }> {
    return apiRequest(`/public/scholar-search?q=${encodeURIComponent(q)}`);
  },
  getNotifications(): Promise<{
    unreadCount: number;
    items: Array<{
      MaTB: number;
      LoaiTB: string;
      TieuDe: string;
      NoiDung: string;
      KenhGui: string;
      ThoiGianGui: string;
      DaDoc: number;
    }>;
  }> {
    return apiRequest('/notifications');
  },
  markNotificationRead(id: number): Promise<{ ok: boolean }> {
    return apiRequest(`/notifications/${id}/read`, { method: 'PATCH' });
  },
  markAllNotificationsRead(): Promise<{ ok: boolean }> {
    return apiRequest('/notifications/read-all', { method: 'POST' });
  },
};


