import { registrationPasswordError } from "@se104/library-shared/lib/registrationPassword";
import type { Response } from "express";
import { z } from "zod";
import type { ThamSo } from "@se104/library-shared/types/library";
import { postgres } from "../database/postgres";

export function rejectWeakPassword(res: Response, password: string): boolean {
  const message = registrationPasswordError(password);
  if (!message) return false;
  res.status(400).json({ code: "WEAK_PASSWORD", message });
  return true;
}

export async function getThamSo(): Promise<ThamSo> {
  const row = await postgres.one<ThamSo>(
    "SELECT * FROM thamso WHERE mathamso = 1",
  );
  if (!row) throw new Error("Thiếu cấu hình thư viện trong bảng THAMSO.");
  return row;
}

export interface BookWithStatus {
  MaSach: string;
  TenSach: string;
  MaTheLoai: string;
  TenTheLoai: string;
  NamXuatBan: number;
  NhaXuatBan: string;
  NgayNhap: string;
  TriGia: number;
  MaNganh: string;
  NgonNgu: string;
  NguonTaiLieu: string;
  ChuDe?: string;
  NoiBat: boolean;
  MaKeSach: string;
  AnhBia?: string;
  MoTa?: string;
  TacGiaList: string[];
  TacGiaIds: number[];
  TinhTrang: "Có sẵn" | "Đang mượn";
  SoLuong: number;
  SoLuongDangMuon: number;
  SoLuongTong: number;
  NguoiDangMuon: string | null;
  HanTraHienTai: string | null;
}

interface BookQueryRow {
  MaSach: string;
  TenSach: string;
  MaTheLoai: string;
  TenTheLoai: string;
  NamXuatBan: number;
  NhaXuatBan: string;
  NgayNhap: string;
  TriGia: number;
  MaNganh: string | null;
  NgonNgu: string | null;
  NguonTaiLieu: string | null;
  ChuDe: string | null;
  NoiBat: boolean | number;
  MaKeSach: string | null;
  AnhBia: string | null;
  MoTa: string | null;
  TacGiaJoined: string | null;
  TacGiaIdsJoined: string | null;
  TinhTrang: "Có sẵn" | "Đang mượn";
  SoLuong: number;
  SoLuongDangMuon: number;
  SoLuongTong: number;
  NguoiDangMuon: string | null;
  HanTraHienTai: string | null;
}

export async function getBooksWithStatus(filters?: {
  q?: string;
  maTheLoai?: string;
  tinhTrang?: string;
}): Promise<BookWithStatus[]> {
  const rows = await postgres.query<BookQueryRow>(
    `SELECT
       s.masach, s.tensach, s.matheloai, tl.tentheloai, s.namxuatban, s.nhaxuatban,
       s.ngaynhap, s.trigia, s.manganh, s.ngonngu, s.nguontailieu, s.chude, s.noibat,
       s.makesach, s.anhbia, s.mota,
       (SELECT STRING_AGG(tg.tentacgia, ', ')
          FROM sach_tacgia st JOIN tacgia tg ON tg.matacgia = st.matacgia
         WHERE st.masach = s.masach) AS "TacGiaJoined",
       (SELECT STRING_AGG(tg.matacgia::text, ',')
          FROM sach_tacgia st JOIN tacgia tg ON tg.matacgia = st.matacgia
         WHERE st.masach = s.masach) AS "TacGiaIdsJoined",
       COALESCE((SELECT q.soluong::int FROM soluongsach q WHERE q.masach = s.masach), 0) AS "SoLuong",
       (SELECT COUNT(*)::int FROM chitietphieumuon ct
          LEFT JOIN chitietphieutra tr ON tr.machitietmuon = ct.machitietmuon
         WHERE ct.masach = s.masach AND tr.machitiettra IS NULL) AS "SoLuongDangMuon",
       (COALESCE((SELECT q.soluong::int FROM soluongsach q WHERE q.masach = s.masach), 0) +
        (SELECT COUNT(*)::int FROM chitietphieumuon ct
          LEFT JOIN chitietphieutra tr ON tr.machitietmuon = ct.machitietmuon
         WHERE ct.masach = s.masach AND tr.machitiettra IS NULL)) AS "SoLuongTong",
       CASE WHEN COALESCE((SELECT q.soluong FROM soluongsach q WHERE q.masach = s.masach), 0) > 0
         THEN 'Có sẵn' ELSE 'Đang mượn' END AS "TinhTrang",
       (SELECT dg.hoten FROM chitietphieumuon ct
          JOIN phieumuon pm ON pm.maphieumuon = ct.maphieumuon
          JOIN docgia dg ON dg.madocgia = pm.madocgia
          LEFT JOIN chitietphieutra tr ON tr.machitietmuon = ct.machitietmuon
         WHERE ct.masach = s.masach AND tr.machitiettra IS NULL LIMIT 1) AS "NguoiDangMuon",
       (SELECT ct.hantra FROM chitietphieumuon ct
          LEFT JOIN chitietphieutra tr ON tr.machitietmuon = ct.machitietmuon
         WHERE ct.masach = s.masach AND tr.machitiettra IS NULL LIMIT 1) AS "HanTraHienTai"
     FROM sach s JOIN theloai tl ON tl.matheloai = s.matheloai
     ORDER BY s.masach ASC`,
  );

  let result: BookWithStatus[] = rows.map((row) => ({
    MaSach: row.MaSach,
    TenSach: row.TenSach,
    MaTheLoai: row.MaTheLoai,
    TenTheLoai: row.TenTheLoai,
    NamXuatBan: row.NamXuatBan,
    NhaXuatBan: row.NhaXuatBan,
    NgayNhap: row.NgayNhap,
    TriGia: Number(row.TriGia),
    MaNganh: row.MaNganh || "CNTT",
    NgonNgu: row.NgonNgu || "Tiếng Việt",
    NguonTaiLieu: row.NguonTaiLieu || "Giáo trình UIT",
    ChuDe: row.ChuDe || undefined,
    NoiBat: Boolean(row.NoiBat),
    MaKeSach: row.MaKeSach || "T1-CNTT-01",
    AnhBia: row.AnhBia || undefined,
    MoTa: row.MoTa || (row as unknown as { moTa?: string | null }).moTa || undefined,
    TacGiaList: row.TacGiaJoined ? row.TacGiaJoined.split(", ") : [],
    TacGiaIds: row.TacGiaIdsJoined
      ? row.TacGiaIdsJoined.split(",").map(Number)
      : [],
    TinhTrang: row.TinhTrang,
    SoLuong: Number(row.SoLuong || 0),
    SoLuongDangMuon: Number(row.SoLuongDangMuon || 0),
    SoLuongTong: Number(row.SoLuongTong || 0),
    NguoiDangMuon: row.NguoiDangMuon,
    HanTraHienTai: row.HanTraHienTai,
  }));

  if (filters?.q?.trim()) {
    const keyword = filters.q.trim().toLocaleLowerCase();
    result = result.filter((book) =>
      [
        book.MaSach,
        book.TenSach,
        book.NhaXuatBan,
        book.TenTheLoai,
        ...book.TacGiaList,
      ].some((field) => field.toLocaleLowerCase().includes(keyword)),
    );
  }
  if (filters?.maTheLoai && filters.maTheLoai !== "ALL") {
    result = result.filter((book) => book.MaTheLoai === filters.maTheLoai);
  }
  if (filters?.tinhTrang && filters.tinhTrang !== "ALL") {
    result = result.filter((book) => book.TinhTrang === filters.tinhTrang);
  }
  return result;
}

export function sendZodError(res: Response, error: z.ZodError): void {
  res
    .status(400)
    .json({
      error: error.issues[0]?.message || "Dữ liệu đầu vào không hợp lệ.",
    });
}

export { z };
