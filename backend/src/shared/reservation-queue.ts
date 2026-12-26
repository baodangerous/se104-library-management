import { postgres } from "../database/postgres";

type Reservation = {
  MaDatTruoc: string;
  MaDocGia: string;
  HoTenDocGia: string;
  TrangThai: string;
};

// Call inside the transaction that changes stock or reservations. Lock titles
// in the same order for multi-book loans and returns.
export async function lockTitles(ids: string[]) {
  await postgres.query("SELECT masach FROM sach WHERE masach = ANY($1::text[]) ORDER BY masach FOR UPDATE", [ids]);
}

export async function syncReservations(bookId: string, newId?: string) {
  const stock = await postgres.one<{ available: number }>(
    `SELECT COUNT(*)::int AS available FROM bansao WHERE masach = $1 AND tinhtrang = 'Sẵn sàng'`, [bookId]);
  const available = stock?.available ?? 0;
  const queue = await postgres.query<Reservation>(
    `SELECT r.madattruoc, r.madocgia, d.hoten AS hotendocgia, r.trangthai
     FROM dattruoc r JOIN docgia d USING (madocgia)
     WHERE r.masach = $1 AND r.trangthai IN ('Đang chờ','Đã giữ chỗ')
     ORDER BY r.ngaydat, length(r.madattruoc), r.madattruoc FOR UPDATE OF r`, [bookId]);
  const promoted: Reservation[] = [];
  for (const [index, row] of queue.entries()) {
    const status = index < available ? "Đã giữ chỗ" : "Đang chờ";
    if (row.TrangThai === status) continue;
    await postgres.execute("UPDATE dattruoc SET trangthai = $1 WHERE madattruoc = $2", [status, row.MaDatTruoc]);
    row.TrangThai = status;
    if (status === "Đã giữ chỗ" && row.MaDatTruoc !== newId) {
      promoted.push(row);
      await postgres.execute(
        `INSERT INTO thongbao (madocgia,loaitb,tieude,noidung,kenhgui,thoigiangui,dadoc)
         SELECT $1,'Sách sẵn sàng','Tài liệu đặt trước đã sẵn sàng',
           'Thư viện đang giữ sách “' || tensach || '” cho bạn. Vui lòng đến quầy để nhận sách.', 'App',$2,0
         FROM sach WHERE masach=$3`, [row.MaDocGia, new Date().toISOString(), bookId]);
    }
  }
  return { available, held: queue.slice(0, available), promoted };
}
