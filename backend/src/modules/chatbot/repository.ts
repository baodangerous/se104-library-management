import type { Sach, ThamSo } from '../../../../shared/types/library';
import type { LibraryPortalConfig } from '../../../../shared/types/portal';
import { z } from 'zod';
interface PublicQueryExecutor {
  query<Row extends Record<string, any>>(sql: string, values?: unknown[]): Promise<Row[]>;
  one<Row extends Record<string, any>>(sql: string, values?: unknown[]): Promise<Row | undefined>;
}

export interface ChatRepository {
  listBooks(): Promise<Sach[]>;
  getParams(): Promise<ThamSo>;
  getConfig(): Promise<Pick<LibraryPortalConfig, 'diaChi' | 'hotline' | 'email' | 'gioMoCuaChiTiet'> | null>;
}

// Public projection only: no borrower names, reader IDs or due dates are queried.
export function createChatRepository(db: PublicQueryExecutor): ChatRepository {
  return {
    async listBooks() {
      const rows = await db.query<Sach>(`SELECT s.masach AS "MaSach", s.tensach AS "TenSach",
        s.matheloai AS "MaTheLoai", tl.tentheloai AS "TenTheLoai", s.namxuatban AS "NamXuatBan",
        s.nhaxuatban AS "NhaXuatBan", s.ngaynhap AS "NgayNhap", s.trigia AS "TriGia",
        s.manganh AS "MaNganh", n.tennganh AS "TenNganh", s.ngonngu AS "NgonNgu",
        s.nguontailieu AS "NguonTaiLieu", s.chude AS "ChuDe", s.noibat AS "NoiBat",
        s.makesach AS "MaKeSach", s.anhbia AS "AnhBia", s.mota AS "MoTa",
        COALESCE((SELECT JSON_AGG(tg.tentacgia ORDER BY tg.matacgia)
          FROM sach_tacgia st JOIN tacgia tg ON tg.matacgia = st.matacgia
          WHERE st.masach = s.masach), '[]'::json) AS "TacGiaList",
        CASE WHEN EXISTS (SELECT 1 FROM chitietphieumuon ct
          LEFT JOIN chitietphieutra tr ON tr.machitietmuon = ct.machitietmuon
          WHERE ct.masach = s.masach AND tr.machitiettra IS NULL)
          THEN 'Đang mượn' ELSE 'Có sẵn' END AS "TinhTrang"
        FROM sach s JOIN theloai tl ON tl.matheloai = s.matheloai
        LEFT JOIN nganhhoc n ON n.manganh = s.manganh ORDER BY s.masach`);
      return rows.map((row) => ({ ...row, TriGia: Number(row.TriGia), TacGiaList: row.TacGiaList ?? [] }));
    },
    async getParams() {
      const row = await db.one<ThamSo>('SELECT * FROM thamso WHERE mathamso = 1');
      if (!row) throw new Error('Missing library parameters');
      return row;
    },
    async getConfig() {
      const row = await db.one<{ valueJson: string }>("SELECT valuejson AS \"valueJson\" FROM portal_meta WHERE key = 'config'");
      if (!row) return null;
      const schema = z.object({
        diaChi: z.string(), hotline: z.string(), email: z.string(),
        gioMoCuaChiTiet: z.array(z.object({ thu: z.string(), gio: z.string(), ghiChu: z.string() })),
      });
      try {
        const parsed = schema.safeParse(JSON.parse(row.valueJson));
        return parsed.success ? parsed.data : null;
      } catch { return null; }
    },
  };
}
