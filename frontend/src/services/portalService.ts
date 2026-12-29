import type {
  LibraryGuideData,
  LibraryPortalConfig,
  NganhHoc,
  PortalContactInfo,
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
        const incomingConfig = bundle.config as (LibraryPortalConfig & { Email?: string; DiaChi?: string }) | null | undefined;
        cachedConfig = incomingConfig ? {
          ...emptyConfig,
          ...incomingConfig,
          email: incomingConfig.email || incomingConfig.Email || '',
          diaChi: incomingConfig.diaChi || incomingConfig.DiaChi || '',
        } : emptyConfig;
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

  async getPortalContactInfo(): Promise<PortalContactInfo> {
    return apiRequest<PortalContactInfo>('/portal-contact');
  },

  async savePortalContactInfo(payload: PortalContactInfo): Promise<PortalContactInfo> {
    const saved = await apiRequest<PortalContactInfo>('/portal-contact', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    cachedConfig = {
      ...cachedConfig,
      hotline: saved.hotline,
      email: saved.emailAddress,
      diaChi: saved.physicalAddress,
      aboutPage: saved.aboutPage,
      gioMoCuaNgan: summarizeWeeklySchedule(saved.weeklySchedule),
      gioMoCuaTuan: saved.weeklySchedule,
      gioMoCuaChiTiet: saved.weeklySchedule.map((day) => ({
        thu: ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'][day.dayOfWeek] || '',
        gio: day.isOpen ? `${day.startTime} – ${day.endTime}` : 'Nghỉ phục vụ',
        ghiChu: '',
      })),
    };
    return saved;
  },

  getGuide(): LibraryGuideData {
    return cachedGuide;
  },

  async getPublicStats(): Promise<{ roomCount: number; readerCount: number }> {
    return apiRequest<{ roomCount: number; readerCount: number }>('/public/stats');
  },
};

function summarizeWeeklySchedule(schedule: PortalContactInfo['weeklySchedule']): string {
  const order = [1, 2, 3, 4, 5, 6, 0];
  const labels = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
  const byDay = new Map(schedule.map((item) => [item.dayOfWeek, item]));
  const describe = (item: PortalContactInfo['weeklySchedule'][number]) => item.isOpen ? `${item.startTime}–${item.endTime}` : 'Nghỉ';
  const groups: string[] = [];
  for (let index = 0; index < order.length;) {
    const start = index;
    const value = describe(byDay.get(order[index])!);
    while (index + 1 < order.length && describe(byDay.get(order[index + 1])!) === value) index += 1;
    groups.push(`${labels[order[start]]}${index === start ? '' : `–${labels[order[index]]}`}: ${value}`);
    index += 1;
  }
  return groups.join(' | ');
}

