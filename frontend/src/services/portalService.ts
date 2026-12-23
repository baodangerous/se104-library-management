import type {
  LibraryGuideData,
  LibraryPortalConfig,
  NganhHoc,
  TinHoatDong,
  TuSachChuyenDe,
} from '../types/portal';
import { apiRequest } from './apiClient';

let cachedMajors: NganhHoc[] = [];
let cachedNews: TinHoatDong[] = [];
let cachedShelves: TuSachChuyenDe[] = [];
const emptyConfig: LibraryPortalConfig = {
  tenDonVi: '', tenNgan: '', hotline: '', email: '', diaChi: '', gioMoCuaNgan: '',
  gioMoCuaChiTiet: [], khungGioDatPhong: [], noiQuyThuVien: [],
};
let cachedConfig: LibraryPortalConfig = emptyConfig;
let cachedGuide: LibraryGuideData = { tang: [], noiQuyTrucQuan: [], lienKetDatPhong: [] };
let hydration: Promise<void> | null = null;

export const portalService = {
  async hydrateFromServer(): Promise<void> {
    if (!hydration) {
      hydration = apiRequest<{
        majors?: NganhHoc[];
        news?: TinHoatDong[];
        shelves?: TuSachChuyenDe[];
        config?: LibraryPortalConfig | null;
        guide?: LibraryGuideData | null;
      }>('/public/portal-bundle').then((bundle) => {
        cachedMajors = bundle.majors ?? [];
        cachedNews = bundle.news ?? [];
        cachedShelves = bundle.shelves ?? [];
        cachedConfig = bundle.config ?? emptyConfig;
        cachedGuide = bundle.guide ?? { tang: [], noiQuyTrucQuan: [], lienKetDatPhong: [] };
      }).catch((error) => {
        hydration = null;
        throw error;
      });
    }
    return hydration!;
  },

  listMajors(): NganhHoc[] {
    return cachedMajors;
  },

  getMajorByCode(maNganh?: string): NganhHoc | undefined {
    if (!maNganh) return undefined;
    return cachedMajors.find((m) => m.MaNganh === maNganh);
  },

  getMajorName(maNganh?: string): string {
    if (!maNganh) return 'Chung';
    return cachedMajors.find((m) => m.MaNganh === maNganh)?.TenNganh || maNganh;
  },

  getMajorImage(maNganh?: string): string {
    const code = maNganh || 'CNTT';
    const major = cachedMajors.find((m) => m.MaNganh === code);
    return major?.HinhAnh || `/resources/majors/${code}.jpg`;
  },

  listNews(): TinHoatDong[] {
    return cachedNews;
  },

  async listNewsAsync(): Promise<TinHoatDong[]> {
    const rows = await apiRequest<TinHoatDong[]>('/public/tintuc');
    cachedNews = rows;
    return rows;
  },

  async createNews(payload: Omit<TinHoatDong, 'id'>): Promise<TinHoatDong> {
    const created = await apiRequest<TinHoatDong>('/tintuc', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    cachedNews = [created, ...cachedNews];
    return created;
  },

  async importCrawledNews(items: Array<{
    sourceId: string;
    title: string;
    publishedAt: string;
    category: string;
    imageUrl?: string;
    url?: string;
    summary: string;
  }>): Promise<{ imported: number; updatedExisting: number }> {
    const result = await apiRequest<{ imported: number; updatedExisting: number }>(
      '/admin/import-news',
      { method: 'POST', body: JSON.stringify({ items }) },
    );
    cachedNews = await apiRequest<TinHoatDong[]>('/public/news');
    return result;
  },

  async updateNews(id: string, payload: Partial<Omit<TinHoatDong, 'id'>>): Promise<TinHoatDong> {
    const updated = await apiRequest<TinHoatDong>(`/tintuc/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    cachedNews = cachedNews.map((n) => (n.id === id ? updated : n));
    return updated;
  },

  async removeNews(id: string): Promise<{ success: boolean }> {
    const res = await apiRequest<{ success: boolean }>(`/tintuc/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    cachedNews = cachedNews.filter((n) => n.id !== id);
    return res;
  },

  listThematicShelves(): TuSachChuyenDe[] {
    return cachedShelves;
  },

  getConfig(): LibraryPortalConfig {
    return cachedConfig;
  },

  getGuide(): LibraryGuideData {
    return cachedGuide;
  },

  async getPublicStats(): Promise<{ roomCount: number; readerCount: number }> {
    return apiRequest<{ roomCount: number; readerCount: number }>('/public/stats');
  },
};

