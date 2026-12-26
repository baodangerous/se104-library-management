import { db, generateNextId } from "../database/legacy-db";

// Both staff forms must issue at most one card and respect pending applications.
export async function issueUnlinkedCard(
  accountId: number,
  data: { MaLoaiDocGia: string; NgaySinh: string; DiaChi: string },
  ngayLapThe: string,
  expires: string,
) {
  return db.transaction(async () => {
    await db.prepare("SELECT pg_advisory_xact_lock(hashtext(?))").get("reader-card-id-generation");
    const account = await db.prepare(
      `SELECT MaTaiKhoan, HoTen, Email, MaDocGia FROM TAIKHOAN
       WHERE MaTaiKhoan = ? AND VaiTro = 'READER' AND TrangThai = 'ACTIVE' FOR UPDATE`,
    ).get(accountId) as { MaTaiKhoan: number; HoTen: string; Email: string; MaDocGia: string | null } | undefined;
    if (!account || account.MaDocGia || !account.Email?.trim()) {
      return undefined;
    }
    const pending = await db.prepare(
      "SELECT 1 FROM reader_card_applications WHERE account_id = ? AND rejection_reason IS NULL",
    ).get(accountId);
    if (pending) return undefined;
    const maDocGia = await generateNextId("DOCGIA", "MaDocGia", "DG");
    await db.prepare(
      `INSERT INTO DOCGIA (MaDocGia, HoTen, MaLoaiDocGia, NgaySinh, DiaChi, Email, NgayLapThe, NgayHetHan, TongNo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`,
    ).run(maDocGia, account.HoTen, data.MaLoaiDocGia, data.NgaySinh, data.DiaChi, account.Email, ngayLapThe, expires);
    await db.prepare(
      `INSERT INTO THETHUVIEN (MaThe, MaDocGia, NgayLap, NgayHetHan, TrangThai, LyDoKhoa)
       VALUES (?, ?, ?, ?, 'Đang dùng', NULL)`,
    ).run(`TV-${maDocGia}`, maDocGia, ngayLapThe, expires);
    const linked = await db.prepare(
      "UPDATE TAIKHOAN SET MaDocGia = ? WHERE MaTaiKhoan = ? AND VaiTro = 'READER' AND MaDocGia IS NULL",
    ).run(maDocGia, account.MaTaiKhoan);
    if (linked.changes !== 1) throw new Error("Không thể liên kết thẻ với tài khoản đã chọn.");
    await db.prepare("DELETE FROM reader_card_applications WHERE account_id = ?").run(accountId);
    return { maDocGia, account };
  })();
}
