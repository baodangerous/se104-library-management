import type { DocGia, LoaiDocGia, ThamSo } from '../types/library';
import { apiRequest } from './apiClient';

export interface ReaderInput {
  MaTaiKhoan?: number;
  HoTen: string;
  MaLoaiDocGia: string;
  NgaySinh: string;
  DiaChi: string;
  Email: string;
  NgayLapThe: string;
}

export type CreatedReader = DocGia & { emailSent?: boolean };

export const readerService = {
  async list(search = '', loai = 'ALL'): Promise<DocGia[]> {
    const params = new URLSearchParams();
    if (search.trim()) params.set('q', search.trim());
    if (loai && loai !== 'ALL') params.set('loai', loai);
    const query = params.toString();
    return apiRequest<DocGia[]>(`/docgia${query ? `?${query}` : ''}`);
  },

  async listTypes(): Promise<LoaiDocGia[]> {
    return apiRequest<LoaiDocGia[]>('/loaidocgia');
  },

  async getParams(): Promise<ThamSo> {
    return apiRequest<ThamSo>('/thamso');
  },

  async create(payload: ReaderInput): Promise<CreatedReader> {
    return apiRequest<CreatedReader>('/docgia', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async update(maDocGia: string, payload: ReaderInput): Promise<DocGia> {
    return apiRequest<DocGia>(`/docgia/${encodeURIComponent(maDocGia)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async renewCard(maDocGia: string): Promise<{ success: boolean; expiresAt?: string }> {
    return apiRequest(`/ops/cards/${encodeURIComponent(maDocGia)}/renew`, { method: 'POST' });
  },

  async remove(maDocGia: string): Promise<{ success: boolean }> {
    return apiRequest<{ success: boolean }>(`/docgia/${encodeURIComponent(maDocGia)}`, {
      method: 'DELETE',
    });
  },
};

