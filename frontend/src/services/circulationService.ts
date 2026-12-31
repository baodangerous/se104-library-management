import type {
  DashboardSummary,
  PhieuMuon,
  PhieuThuTienPhat,
  PhieuTra,
} from '../types/library';
import { apiRequest } from './apiClient';
import { todayIsoDate } from './rules/dateUtils';

type RecentTransaction = DashboardSummary['giaoDichGanDay'][number];
type DashboardResponse = Omit<DashboardSummary, 'giaoDichGanDay'> & {
  giaoDichGanDay: (Omit<RecentTransaction, 'loai'> & { readerType: RecentTransaction['loai'] })[];
};

export interface ActiveBorrowedItem {
  MaChiTietMuon: number;
  MaPhieuMuon: string;
  MaSach: string;
  TenSach: string;
  TenTheLoai: string;
  NgayMuon: string;
  HanTra: string;
}

export const circulationService = {
  async getDashboardSummary(): Promise<DashboardSummary> {
    const summary = await apiRequest<DashboardResponse>('/dashboard/summary');
    // API v1 maps "loai" to "readerType" even for circulation transactions.
    return {
      ...summary,
      giaoDichGanDay: summary.giaoDichGanDay.map(({ readerType, ...tx }) => ({
        ...tx,
        loai: readerType,
      })),
    };
  },

  async listLoans(): Promise<PhieuMuon[]> {
    return apiRequest<PhieuMuon[]>('/phieumuon');
  },

  async createLoan(payload: {
    MaDocGia: string;
    NgayMuon: string;
    MaSachList: string[];
  }): Promise<{ MaPhieuMuon: string; HanTra: string }> {
    return apiRequest<{ MaPhieuMuon: string; HanTra: string }>('/phieumuon', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateLoan(maPhieuMuon: string, payload: { MaDocGia: string; NgayMuon: string; MaSachList: string[] }): Promise<{ success: boolean }> {
    return apiRequest(`/phieumuon/${encodeURIComponent(maPhieuMuon)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async listReaderActiveLoans(maDocGia: string): Promise<ActiveBorrowedItem[]> {
    return apiRequest<ActiveBorrowedItem[]>(
      `/docgia/${encodeURIComponent(maDocGia)}/dang-muon`
    );
  },

  async listReturns(): Promise<PhieuTra[]> {
    return apiRequest<PhieuTra[]>('/phieutra');
  },

  async createReturn(payload: {
    MaDocGia: string;
    NgayTra: string;
    MaChiTietMuonList: number[];
  }): Promise<{
    MaPhieuTra: string;
    TongTienPhat: number;
    TongNoMoi: number;
    HeldReservations: Array<{ MaSach: string; HoTenDocGia: string }>;
  }> {
    return apiRequest('/phieutra', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateReturn(maPhieuTra: string, payload: { MaDocGia: string; NgayTra: string; MaChiTietMuonList: number[] }): Promise<{ success: boolean; TongTienPhat: number }> {
    return apiRequest(`/phieutra/${encodeURIComponent(maPhieuTra)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async renewLoanItem(
    maChiTietMuon: number,
    ngayGiaHan: string = todayIsoDate()
  ): Promise<{ MaChiTietMuon: number; HanTraMoi: string; SoLanGiaHan: number }> {
    return apiRequest('/phieumuon/renew', {
      method: 'POST',
      body: JSON.stringify({ MaChiTietMuon: maChiTietMuon, NgayGiaHan: ngayGiaHan }),
    });
  },

  async listFineReceipts(): Promise<PhieuThuTienPhat[]> {
    return apiRequest<PhieuThuTienPhat[]>('/phieuthu');
  },

  async createFineReceipt(payload: {
    MaDocGia: string;
    NgayThu: string;
    SoTienThu: number;
    MaPhieuTra?: string;
    LyDoPhat?: string;
  }): Promise<PhieuThuTienPhat> {
    return apiRequest<PhieuThuTienPhat>('/phieuthu', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};

