import type { Sach, ThamSo } from '../../../shared/types/library';
import type { ChatRepository } from '../../../backend/src/modules/chatbot/repository';

export const params: ThamSo = {
  MaThamSo: 1, TuoiToiThieu: 18, TuoiToiDa: 55, ThoiHanThe: 6,
  KhoangCachNamXuatBan: 8, SoSachMuonToiDa: 5, SoNgayMuonToiDa: 4,
};
export const books: Sach[] = Array.from({ length: 7 }, (_, i) => ({
  MaSach: `S00${i + 1}`, TenSach: `Security Handbook ${i + 1}`, MaTheLoai: 'B', TenTheLoai: 'Tham khảo',
  NamXuatBan: 2025, NhaXuatBan: 'Demo Press', NgayNhap: '2026-01-01', TriGia: 100000,
  TacGiaList: [i === 0 ? 'Nguyễn Văn An' : 'Mike Chapple'],
  MaNganh: i === 6 ? 'KTPM' : 'ATTT', TenNganh: i === 6 ? 'Kỹ thuật phần mềm' : 'An toàn thông tin',
  NgonNgu: i === 0 ? 'Tiếng Việt' : 'Tiếng Anh', TinhTrang: i === 5 ? 'Đang mượn' : 'Có sẵn', MaKeSach: `K${i + 1}`,
}));
export function fixtureRepository(): ChatRepository {
  return { async listBooks() { return structuredClone(books); }, async getParams() { return { ...params }; }, async getConfig() { return null; } };
}
