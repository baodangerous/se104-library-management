import { createInitialDatabase } from '../../../../shared/database/seedData';
import type { Sach } from '../../../../shared/types/library';
import type { ChatRepository } from './repository';

// Explicit demo entry point only. Production never falls back to seed data.
export function createDemoRepository(): ChatRepository {
  const db = createInitialDatabase();
  const books: Sach[] = db.SACH.map((book) => ({
    ...book,
    TenTheLoai: db.THELOAI.find((category) => category.MaTheLoai === book.MaTheLoai)?.TenTheLoai ?? '',
    TenNganh: db.NGANHHOC.find((major) => major.MaNganh === book.MaNganh)?.TenNganh,
    TacGiaList: db.SACH_TACGIA.filter((item) => item.MaSach === book.MaSach)
      .map((item) => db.TACGIA.find((author) => author.MaTacGia === item.MaTacGia)?.TenTacGia ?? '').filter(Boolean),
    TinhTrang: db.CHITIETPHIEUMUON.some((loan) => loan.MaSach === book.MaSach &&
      !db.CHITIETPHIEUTRA.some((returned) => returned.MaChiTietMuon === loan.MaChiTietMuon)) ? 'Đang mượn' : 'Có sẵn',
  }));
  return {
    async listBooks() { return structuredClone(books); },
    async getParams() { return { ...db.THAMSO[0] }; },
    async getConfig() { return structuredClone(db.CAUHINHCONG); },
  };
}
