import { portalService } from "./portalService";
import type { Sach, TacGia, ThamSo, TheLoai } from "../types/library";
import type { NgonNguSach, NguonTaiLieu } from "../types/portal";
import { apiRequest, getAuthToken } from "./apiClient";
import { matchesVietnameseSearch } from "./rules/searchUtils";

export interface BookInput {
  TenSach: string;
  MaTheLoai: string;
  NamXuatBan: number;
  NhaXuatBan: string;
  NgayNhap: string;
  TriGia: number;
  TacGiaList: string[];
  MaNganh?: string;
  NgonNgu?: NgonNguSach;
  NguonTaiLieu?: NguonTaiLieu;
  ChuDe?: string;
  NoiBat?: boolean;
  MaKeSach?: string;
  bookShelfId?: string;
  MoTa?: string;
  AnhBia?: string;
  SoLuong?: number;
}

export interface BookSearchFilters {
  q?: string;
  maTheLoai?: string;
  maNganh?: string;
  nguon?: string;
  ngonNgu?: string;
  tinhTrang?: string;
  chuDe?: string;
  noiBat?: boolean;
  hideBorrowerName?: boolean;
}

export type BookEntryOptionKind = 'publisher' | 'language' | 'source' | 'subject';

function normalizeBookMetadata(value: string | null | undefined): string {
  return (value ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi');
}

function sameAuthors(left: string[] | undefined, right: string[] | undefined): boolean {
  const normalize = (items: string[] | undefined) => (items ?? [])
    .map(normalizeBookMetadata)
    .filter(Boolean)
    .sort();
  return JSON.stringify(normalize(left)) === JSON.stringify(normalize(right));
}

export function applyClientFilters(
  books: Sach[],
  filters?: BookSearchFilters,
): Sach[] {
  let rows = books.map((b) => ({
    ...b,
    TenNganh: b.TenNganh || portalService.getMajorName(b.MaNganh),
  }));
  if (filters?.q?.trim()) {
    rows = rows.filter((b) =>
      matchesVietnameseSearch(filters.q!, [
        b.MaSach,
        b.TenSach,
        b.NhaXuatBan,
        b.TenTheLoai,
        b.TenNganh,
        b.MaNganh,
        b.MoTa,
        ...b.TacGiaList,
      ]),
    );
  }
  if (filters?.maTheLoai && filters.maTheLoai !== "ALL") {
    rows = rows.filter((b) => b.MaTheLoai === filters.maTheLoai);
  }
  if (filters?.maNganh && filters.maNganh !== "ALL") {
    rows = rows.filter((b) => b.MaNganh === filters.maNganh);
  }
  if (filters?.nguon && filters.nguon !== "ALL") {
    rows = rows.filter((b) => b.NguonTaiLieu === filters.nguon);
  }
  if (filters?.ngonNgu && filters.ngonNgu !== "ALL") {
    rows = rows.filter((b) => b.NgonNgu === filters.ngonNgu);
  }
  if (filters?.tinhTrang && filters.tinhTrang !== "ALL") {
    rows = rows.filter((b) => b.TinhTrang === filters.tinhTrang);
  }
  if (filters?.chuDe && filters.chuDe !== "ALL") {
    rows = rows.filter((b) => b.ChuDe === filters.chuDe);
  }
  if (filters?.noiBat) {
    rows = rows.filter((b) => b.NoiBat);
  }
  return rows;
}

export const bookService = {
  async list(filters?: BookSearchFilters): Promise<Sach[]> {
    const endpoint =
      !filters?.hideBorrowerName && getAuthToken() ? "/sach" : "/public/sach";
    const raw = await apiRequest<Sach[]>(endpoint);
    return applyClientFilters(raw, filters);
  },

  async findDuplicate(payload: BookInput): Promise<Sach | undefined> {
    const books = await this.list();
    return books.find((book) =>
      normalizeBookMetadata(book.TenSach) === normalizeBookMetadata(payload.TenSach) &&
      sameAuthors(book.TacGiaList, payload.TacGiaList) &&
      book.MaTheLoai === payload.MaTheLoai &&
      normalizeBookMetadata(book.NhaXuatBan) === normalizeBookMetadata(payload.NhaXuatBan) &&
      Number(book.NamXuatBan) === Number(payload.NamXuatBan),
    );
  },

  async listPublic(filters?: BookSearchFilters): Promise<Sach[]> {
    const raw = await apiRequest<Sach[]>("/public/sach");
    return applyClientFilters(raw, { ...filters, hideBorrowerName: true });
  },

  async listCategories(): Promise<TheLoai[]> {
    return apiRequest<TheLoai[]>("/public/theloai");
  },

  async listPublicCategories(): Promise<TheLoai[]> {
    return apiRequest<TheLoai[]>("/public/theloai");
  },

  async getParams(): Promise<ThamSo> {
    return apiRequest<ThamSo>("/thamso");
  },

  async getPublicParams(): Promise<ThamSo> {
    return apiRequest<ThamSo>("/public/thamso");
  },

  async create(payload: BookInput): Promise<Sach> {
    return apiRequest<Sach>("/sach", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  async uploadCover(file: File): Promise<string> {
    const result = await apiRequest<{ storageUrl: string }>(
      "/admin/book-covers",
      {
        method: "POST",
        headers: {
          "Content-Type": file.type,
        },
        body: file,
      },
    );
    return result.storageUrl;
  },

  async listEntryOptions(kind: BookEntryOptionKind): Promise<string[]> {
    const rows = await apiRequest<Array<{ value: string }>>(`/bookEntryOptions/${kind}`);
    return rows.map((row) => row.value).filter(Boolean);
  },

  async addEntryOption(kind: BookEntryOptionKind, value: string): Promise<void> {
    await apiRequest(`/bookEntryOptions/${kind}`, { method: 'POST', body: JSON.stringify({ value }) });
  },

  async removeEntryOption(kind: BookEntryOptionKind, value: string): Promise<void> {
    await apiRequest(`/bookEntryOptions/${kind}/${encodeURIComponent(value)}`, { method: 'DELETE' });
  },

  async update(maSach: string, payload: BookInput): Promise<Sach> {
    return apiRequest<Sach>(`/sach/${encodeURIComponent(maSach)}`, {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  },

  async remove(maSach: string): Promise<{ success: boolean }> {
    return apiRequest<{ success: boolean }>(
      `/sach/${encodeURIComponent(maSach)}`,
      {
        method: "DELETE",
      },
    );
  },

  async listAuthors(): Promise<(TacGia & { SoLuongSach?: number })[]> {
    return apiRequest<(TacGia & { SoLuongSach?: number })[]>("/tacgia");
  },

  async createAuthor(
    TenTacGia: string,
  ): Promise<TacGia & { SoLuongSach?: number }> {
    return apiRequest<TacGia & { SoLuongSach?: number }>("/tacgia", {
      method: "POST",
      body: JSON.stringify({ TenTacGia }),
    });
  },

  async updateAuthor(
    id: number,
    TenTacGia: string,
  ): Promise<TacGia & { SoLuongSach?: number }> {
    return apiRequest<TacGia & { SoLuongSach?: number }>(`/tacgia/${id}`, {
      method: "PUT",
      body: JSON.stringify({ TenTacGia }),
    });
  },

  async removeAuthor(id: number): Promise<{ success: boolean }> {
    return apiRequest<{ success: boolean }>(`/tacgia/${id}`, {
      method: "DELETE",
    });
  },
};
