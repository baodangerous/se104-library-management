import type {
  ChiTietPhieuMuon,
  DocGia,
  NhatKyThaoTac,
  PhieuThuTienPhat,
  TaiKhoan,
  ThamSo,
  TheLoai,
  UserRole,
} from '../types/library';
import { apiRequest } from './apiClient';

export interface ReaderProfileData {
  docGia: DocGia | null;
  lichSuMuon: ChiTietPhieuMuon[];
  phieuThuPhat: PhieuThuTienPhat[];
  thamSo: ThamSo;
}

export const adminService = {
  async getParams(): Promise<ThamSo> {
    return apiRequest<ThamSo>('/thamso');
  },

  async updateParams(payload: Omit<ThamSo, 'MaThamSo'>, applyToExistingCards = false): Promise<ThamSo> {
    return apiRequest<ThamSo>('/thamso', {
      method: 'PUT',
      body: JSON.stringify({ ...payload, ApDungTheCu: applyToExistingCards }),
    });
  },

  async canEditCategories(): Promise<boolean> {
    const access = await apiRequest<{ canEdit: boolean }>('/theloai/access');
    return access.canEdit === true;
  },

  async listCategories(): Promise<TheLoai[]> {
    const rows = await apiRequest<Array<Record<string, unknown>>>('/theloai');
    return rows.map((row) => ({
      MaTheLoai: String(row.MaTheLoai ?? row.categoryId ?? row.maTheLoai ?? row.matheloai ?? ''),
      TenTheLoai: String(row.TenTheLoai ?? row.categoryName ?? row.tenTheLoai ?? row.tentheloai ?? ''),
      SoLuongSach: Number(row.SoLuongSach ?? row.bookCount ?? row.soLuongSach ?? row.soluongsach ?? 0),
    }));
  },

  async createCategory(payload: { MaTheLoai: string; TenTheLoai: string }): Promise<TheLoai> {
    return apiRequest<TheLoai>('/theloai', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateCategory(maTheLoai: string, payload: { MaTheLoai: string; TenTheLoai: string }): Promise<TheLoai> {
    return apiRequest<TheLoai>(`/theloai/${encodeURIComponent(maTheLoai)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async deleteCategory(maTheLoai: string, maTheLoaiThayThe?: string): Promise<{ success: boolean; booksMoved?: number }> {
    return apiRequest<{ success: boolean }>(`/theloai/${encodeURIComponent(maTheLoai)}`, {
      method: 'DELETE',
      body: JSON.stringify(maTheLoaiThayThe ? { replacementCategoryId: maTheLoaiThayThe } : {}),
    });
  },

  async listAccounts(): Promise<TaiKhoan[]> {
    return apiRequest<TaiKhoan[]>('/taikhoan');
  },

  async createAccount(payload: {
    TenDangNhap: string;
    HoTen: string;
    Email: string;
    VaiTro: UserRole;
    MaDocGia: string | null;
  }): Promise<TaiKhoan & { emailSent: boolean }> {
    return apiRequest<TaiKhoan & { emailSent: boolean }>('/taikhoan', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async resendActivation(id: number): Promise<{ emailSent: boolean }> {
    return apiRequest('/accounts/' + id + '/resend-activation', { method: 'POST' });
  },

  async updateAccount(
    maTaiKhoan: number,
    payload: {
      HoTen?: string;
      Email?: string | null;
      VaiTro?: UserRole;
      TrangThai?: 'ACTIVE' | 'LOCKED';
      MaDocGia?: string | null;
      MatKhauMoi?: string;
    }
  ): Promise<TaiKhoan> {
    return apiRequest<TaiKhoan>(`/taikhoan/${maTaiKhoan}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async deleteAccount(maTaiKhoan: number): Promise<{ success: boolean }> {
    return apiRequest<{ success: boolean }>(`/taikhoan/${maTaiKhoan}`, {
      method: 'DELETE',
    });
  },

  async listAuditLogs(limit = 150): Promise<NhatKyThaoTac[]> {
    return apiRequest<NhatKyThaoTac[]>(`/nhatky?limit=${limit}`);
  },

  async exportBackup(): Promise<Record<string, unknown>> {
    return apiRequest<Record<string, unknown>>('/hethong/backup');
  },

  async restoreBackup(snapshot: Record<string, unknown>): Promise<{ success: boolean }> {
    return apiRequest<{ success: boolean }>('/hethong/restore', {
      method: 'POST',
      body: JSON.stringify(snapshot),
    });
  },

  async getReaderProfile(): Promise<ReaderProfileData> {
    return apiRequest<ReaderProfileData>('/reader/profile');
  },
};

