import { SEED_CAUHINHCONG } from "@se104/library-shared/database/seedPortalData";
import { slotKey, slotUnavailable } from "@se104/library-shared/services/rules/roomSlots";
import { staffPermission } from "../../middleware/auth";
import { requirePermission } from "../../middleware/auth";
import { lockTitles, syncReservations } from "../../shared/reservation-queue";
import { createAsyncRouter, withPostgresTransaction } from "../../database/postgres";
import {
  computeCategoryReportPercentages,
  diffDaysIso,
  isValidIsoDate,
  todayIsoDate,
} from "@se104/library-shared/lib/businessRules";
import { validateLoanRenewal } from "@se104/library-shared/services/rules/circulationRules";
import { requireActiveCard, requireAuth, requireRole, type AuthenticatedRequest } from "../../middleware/auth";
import { db, writeAuditLog } from "../../database/legacy-db";
import { z } from "zod";

export const portalRouter = createAsyncRouter();

async function nextCode(
  table: string,
  col: string,
  prefix: string,
): Promise<string> {
  const rows = await db.prepare(`SELECT ${col} as id FROM ${table}`).all() as Array<{
    id: string;
  }>;
  const re = new RegExp(`^${prefix}(\\d+)$`);
  let max = 0;
  for (const r of rows) {
    const m = re.exec(r.id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${prefix}${String(max + 1).padStart(3, "0")}`;
}

portalRouter.get("/public/stats", async (_req, res) => {
  const rooms = (
    await db.prepare("SELECT COUNT(*) as c FROM PHONGHOP").get() as { c: number }
  ).c;
  const readers = (
    await db.prepare("SELECT COUNT(*) as c FROM DOCGIA").get() as { c: number }
  ).c;
  res.json({ roomCount: rooms, readerCount: readers });
});

portalRouter.get("/public/thamso", async (_req, res) => {
  res.json(await db.prepare("SELECT * FROM THAMSO WHERE MaThamSo = 1").get());
});

portalRouter.get("/public/rooms", async (_req, res) => {
  res.json(await db.prepare("SELECT * FROM PHONGHOP ORDER BY MaPhong ASC").all());
});

portalRouter.get("/public/datphong", async (req, res) => {
  const ngayDat =
    typeof req.query.ngayDat === "string" ? req.query.ngayDat : "";
  const rows = ngayDat
    ? await db
        .prepare(
          `SELECT dp.MaDatPhong, dp.MaPhong, ph.TenPhong, dp.NgayDat, dp.KhungGio, dp.TrangThai
           FROM DATPHONG dp JOIN PHONGHOP ph ON ph.MaPhong = dp.MaPhong
           WHERE dp.NgayDat = ? AND dp.TrangThai IN ('Chờ duyệt', 'Đã xác nhận')
           ORDER BY dp.NgayDat DESC`,
        )
        .all(ngayDat)
    : await db
        .prepare(
          `SELECT dp.MaDatPhong, dp.MaPhong, ph.TenPhong, dp.NgayDat, dp.KhungGio, dp.TrangThai
           FROM DATPHONG dp JOIN PHONGHOP ph ON ph.MaPhong = dp.MaPhong
           WHERE dp.TrangThai IN ('Chờ duyệt', 'Đã xác nhận')
           ORDER BY dp.NgayDat DESC`,
        )
        .all();
  res.json(rows);
});

portalRouter.get(
  "/datphong",
  requireAuth,
  requireRole("ADMIN", "LIBRARIAN", "READER"),
  async (req: AuthenticatedRequest, res) => {
    const rows = (await db
      .prepare(
        `SELECT dp.*, ph.TenPhong FROM DATPHONG dp
         JOIN PHONGHOP ph ON ph.MaPhong = dp.MaPhong
         WHERE dp.TrangThai IN ('Chờ duyệt', 'Đã xác nhận')
         ORDER BY dp.NgayDat DESC, dp.MaDatPhong DESC`,
      )
      .all()) as Array<Record<string, any>>;
    if (req.user!.VaiTro === "READER") {
      const readerRows = rows.map((row) => {
        const LaChuSoHuu =
          String(row.Email || "").toLowerCase() === req.user!.TenDangNhap.toLowerCase() ||
          Boolean(req.user!.MaDocGia && row.MaSoSV === req.user!.MaDocGia);
        return {
          MaDatPhong: row.MaDatPhong,
          MaPhong: row.MaPhong,
          TenPhong: row.TenPhong,
          NgayDat: row.NgayDat,
          KhungGio: row.KhungGio,
          TrangThai: row.TrangThai,
          LaChuSoHuu,
          NguoiDat: LaChuSoHuu ? row.NguoiDat : "",
          MaSoSV: LaChuSoHuu ? row.MaSoSV : "",
          Email: LaChuSoHuu ? row.Email : "",
          MucDich: LaChuSoHuu ? row.MucDich : "",
        };
      });
      res.json(readerRows);
      return;
    }
    res.json(rows);
  },
);

portalRouter.post("/public/datphong", requireAuth, requireActiveCard, async (req: AuthenticatedRequest, res) => {
  if (req.user!.VaiTro === "READER") {
    req.body = { ...req.body, MaSoSV: req.user!.MaDocGia, NguoiDat: req.user!.HoTen, Email: req.user!.TenDangNhap };
  }
  const { MaPhong, NguoiDat, MaSoSV, Email, NgayDat, KhungGio: requested, MucDich } =
    req.body ?? {};
  if (typeof requested !== "string" || !requested.trim())
    return res.status(400).json({ code: "TIME_REQUIRED", message: "Vui lòng chọn khung giờ đặt phòng." });
  if (!isValidIsoDate(NgayDat))
    return res.status(400).json({ error: "Ngày đặt phòng không hợp lệ." });
  const config = await db.prepare("SELECT valueJson FROM PORTAL_META WHERE key = 'config'").get() as { valueJson: string } | undefined;
  const slots: string[] | undefined = config && JSON.parse(config.valueJson).khungGioDatPhong;
  const KhungGio = (slots?.length ? slots : SEED_CAUHINHCONG.khungGioDatPhong)
    .find(slot => slotKey(slot) === slotKey(requested));
  if (!KhungGio) return res.status(400).json({ code: 'INVALID_SLOT', message: 'Khung giờ không có trong lịch thư viện.' });
  const reason = slotUnavailable(NgayDat, KhungGio);
  if (reason) return res.status(400).json({ code: 'CLOSED_SLOT', message: reason });
  const room = await db
    .prepare("SELECT * FROM PHONGHOP WHERE MaPhong = ?")
    .get(MaPhong) as
    | { MaPhong: string; TenPhong: string; TrangThai: string }
    | undefined;
  if (!room)
    return res.status(404).json({ error: "Không tìm thấy phòng họp nhóm." });
  if (room.TrangThai !== "Sẵn sàng")
    return res.status(400).json({ error: "Phòng họp này hiện đang bảo trì." });
  const tx = db.transaction(async () => {
    // Serialize both the availability check and nextCode across rooms.
    await db.prepare("SELECT pg_advisory_xact_lock(hashtext('room-booking-id'))").get();
    const occupied = await db.prepare(
      "SELECT KhungGio FROM DATPHONG WHERE TrangThai IN ('Chờ duyệt', 'Đã xác nhận') AND MaPhong = ? AND NgayDat = ?",
    ).all(MaPhong, NgayDat) as { KhungGio: string }[];
    if (occupied.some(row => slotKey(row.KhungGio) === slotKey(KhungGio))) return null;
    const maDatPhong = await nextCode("DATPHONG", "MaDatPhong", "DP");
    await db.prepare(
      `INSERT INTO DATPHONG (MaDatPhong, MaPhong, NguoiDat, MaSoSV, Email, NgayDat, KhungGio, MucDich, TrangThai)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Chờ duyệt')`,
    ).run(
      maDatPhong,
      room.MaPhong,
      String(NguoiDat || "").trim(),
      String(MaSoSV || "").trim(),
      String(Email || "").trim(),
      NgayDat,
      KhungGio,
      String(MucDich || "").trim() || "Thảo luận nhóm học tập",
    );
    return maDatPhong;
  });

  const maDatPhong = await tx.immediate();
  if (!maDatPhong) {
    return res.status(409).json({
      code: "SLOT_TAKEN", message: `${room.TenPhong} đã có nhóm đặt trong khung giờ ${KhungGio} ngày ${NgayDat}.`,
    });
  }
  res.status(201).json({
    MaDatPhong: maDatPhong,
    MaPhong: room.MaPhong,
    TenPhong: room.TenPhong,
    NguoiDat: String(NguoiDat || "").trim(),
    MaSoSV: String(MaSoSV || "").trim(),
    Email: String(Email || "").trim(),
    NgayDat,
    KhungGio,
    MucDich: String(MucDich || "").trim() || "Thảo luận nhóm học tập",
    TrangThai: "Chờ duyệt",
  });
});

// Chú thích: Nhân viên có thể tạo lịch trực tiếp tại quầy; lịch được xác nhận ngay.
portalRouter.post(
  "/datphong",
  requireAuth,
  requireRole("ADMIN", "LIBRARIAN"),
  async (req: AuthenticatedRequest, res) => {
    const { MaPhong, NguoiDat, MaSoSV, Email, NgayDat, KhungGio: requested, MucDich } = req.body ?? {};
    if (![NguoiDat, MaSoSV, Email].every((value) => typeof value === "string" && value.trim())) {
      return res.status(400).json({ message: "Vui lòng nhập họ tên, mã sinh viên/cán bộ và email." });
    }
    if (typeof requested !== "string" || !requested.trim()) {
      return res.status(400).json({ code: "TIME_REQUIRED", message: "Vui lòng chọn khung giờ đặt phòng." });
    }
    if (!isValidIsoDate(NgayDat)) {
      return res.status(400).json({ message: "Ngày đặt phòng không hợp lệ." });
    }
    const config = await db.prepare("SELECT valueJson FROM PORTAL_META WHERE key = 'config'").get() as { valueJson: string } | undefined;
    const configuredSlots: string[] | undefined = config && JSON.parse(config.valueJson).khungGioDatPhong;
    const KhungGio = (configuredSlots?.length ? configuredSlots : SEED_CAUHINHCONG.khungGioDatPhong)
      .find((slot) => slotKey(slot) === slotKey(requested));
    if (!KhungGio) return res.status(400).json({ code: "INVALID_SLOT", message: "Khung giờ không có trong lịch thư viện." });
    const reason = slotUnavailable(NgayDat, KhungGio);
    if (reason) return res.status(400).json({ code: "CLOSED_SLOT", message: reason });
    const room = await db.prepare("SELECT * FROM PHONGHOP WHERE MaPhong = ?").get(MaPhong) as
      | { MaPhong: string; TenPhong: string; TrangThai: string }
      | undefined;
    if (!room) return res.status(404).json({ message: "Không tìm thấy phòng họp nhóm." });
    if (room.TrangThai !== "Sẵn sàng") return res.status(400).json({ message: "Phòng họp này hiện đang bảo trì." });

    const maDatPhong = await withPostgresTransaction(async () => {
      await db.prepare("SELECT pg_advisory_xact_lock(hashtext('room-booking-id'))").get();
      const occupied = await db.prepare(
        "SELECT KhungGio FROM DATPHONG WHERE TrangThai IN ('Chờ duyệt', 'Đã xác nhận') AND MaPhong = ? AND NgayDat = ?",
      ).all(room.MaPhong, NgayDat) as { KhungGio: string }[];
      if (occupied.some((row) => slotKey(row.KhungGio) === slotKey(KhungGio))) return null;
      const code = await nextCode("DATPHONG", "MaDatPhong", "DP");
      await db.prepare(
        `INSERT INTO DATPHONG (MaDatPhong, MaPhong, NguoiDat, MaSoSV, Email, NgayDat, KhungGio, MucDich, TrangThai)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Đã xác nhận')`,
      ).run(code, room.MaPhong, NguoiDat.trim(), MaSoSV.trim(), Email.trim(), NgayDat, KhungGio,
        String(MucDich || "").trim() || "Đặt phòng tại quầy");
      return code;
    });
    if (!maDatPhong) {
      return res.status(409).json({ code: "SLOT_TAKEN", message: `${room.TenPhong} đã có lịch đặt trong khung giờ ${KhungGio} ngày ${NgayDat}.` });
    }
    await writeAuditLog({
      MaTaiKhoan: req.user?.MaTaiKhoan ?? null,
      TenDangNhap: req.user?.TenDangNhap ?? "system",
      VaiTro: req.user?.VaiTro ?? "LIBRARIAN",
      HanhDong: "TAO_DAT_PHONG",
      BangTacDong: "DATPHONG",
      ChiTiet: `Tạo lịch đặt phòng ${maDatPhong} tại quầy cho ${NguoiDat.trim()}.`,
    });
    res.status(201).json({
      MaDatPhong: maDatPhong, MaPhong: room.MaPhong, TenPhong: room.TenPhong,
      NguoiDat: NguoiDat.trim(), MaSoSV: MaSoSV.trim(), Email: Email.trim(), NgayDat,
      KhungGio, MucDich: String(MucDich || "").trim() || "Đặt phòng tại quầy", TrangThai: "Đã xác nhận",
    });
  },
);

portalRouter.patch(
  "/datphong/:id/cancel",
  requireAuth,
  requireRole("ADMIN", "LIBRARIAN", "READER"),
  async (req: AuthenticatedRequest, res) => {
  const booking = await db
    .prepare("SELECT MaSoSV, Email, TrangThai FROM DATPHONG WHERE MaDatPhong = ?")
    .get(req.params.id) as { MaSoSV: string; Email: string; TrangThai: string } | undefined;
  if (!booking) return res.status(404).json({ error: "Không tìm thấy lịch đặt phòng." });
  if (req.user!.VaiTro === "READER") {
    const ownsBooking =
      booking.Email.toLowerCase() === req.user!.TenDangNhap.toLowerCase() ||
      Boolean(req.user!.MaDocGia && booking.MaSoSV === req.user!.MaDocGia);
    if (!ownsBooking) return res.status(403).json({ error: "Bạn chỉ có thể hủy lịch đặt phòng của mình." });
  }
  if (!["Chờ duyệt", "Đã xác nhận"].includes(booking.TrangThai)) {
    return res.status(400).json({ error: "Lịch đặt phòng này đã được xử lý." });
  }
  const info = await db
    .prepare(`UPDATE DATPHONG SET TrangThai = 'Đã hủy' WHERE MaDatPhong = ?`)
    .run(req.params.id);
  if (info.changes === 0)
    return res.status(404).json({ error: "Không tìm thấy lịch đặt phòng." });
  res.json({ success: true });
  },
);

portalRouter.patch(
  "/datphong/:id/status",
  requireAuth,
  requireRole("ADMIN", "LIBRARIAN"),
  async (req: AuthenticatedRequest, res) => {
    const allowed = ["Chờ duyệt", "Đã xác nhận", "Đã hủy"];
    const trangThai = String(req.body?.TrangThai || "");
    if (!allowed.includes(trangThai)) {
      return res
        .status(400)
        .json({ error: "Trạng thái đặt phòng không hợp lệ." });
    }
    const current = await db.prepare("SELECT NgayDat, KhungGio, TrangThai FROM DATPHONG WHERE MaDatPhong = ?")
      .get(req.params.id) as { NgayDat: string; KhungGio: string; TrangThai: string } | undefined;
    if (!current) return res.status(404).json({ message: "Không tìm thấy lịch đặt phòng." });
    if (current.TrangThai === "Đã hủy" || current.TrangThai === trangThai) {
      return res.status(409).json({ message: "Lịch đặt phòng đã được xử lý. Hãy tải lại danh sách." });
    }
    if (trangThai !== "Đã hủy") {
      const reason = slotUnavailable(current.NgayDat, current.KhungGio);
      if (reason) return res.status(409).json({ message: reason });
    }
    const info = await db
      .prepare("UPDATE DATPHONG SET TrangThai = ? WHERE MaDatPhong = ? AND TrangThai = ?")
      .run(trangThai, req.params.id, current.TrangThai);
    if (info.changes === 0)
      return res.status(404).json({ error: "Không tìm thấy lịch đặt phòng." });
    const booking = await db
      .prepare("SELECT * FROM DATPHONG WHERE MaDatPhong = ?")
      .get(req.params.id) as
      | { MaPhong: string; NgayDat: string; KhungGio: string; Email: string }
      | undefined;
    if (booking?.Email) {
      const dg = await db
        .prepare(
          "SELECT MaDocGia FROM DOCGIA WHERE LOWER(Email) = LOWER(?) LIMIT 1",
        )
        .get(booking.Email) as { MaDocGia: string } | undefined;
      if (dg) {
        await db.prepare(
          `INSERT INTO THONGBAO (MaDocGia, LoaiTB, TieuDe, NoiDung, KenhGui, ThoiGianGui, DaDoc)
           VALUES (?, 'Đặt phòng', ?, ?, 'App', ?, 0)`,
        ).run(
          dg.MaDocGia,
          `Lịch đặt phòng ${booking.MaPhong}: ${trangThai}`,
          `Yêu cầu đặt phòng ${booking.MaPhong} ngày ${booking.NgayDat} (${booking.KhungGio}) đã chuyển sang trạng thái "${trangThai}".`,
          new Date().toISOString(),
        );
      }
    }
    await writeAuditLog({
      MaTaiKhoan: req.user?.MaTaiKhoan ?? null,
      TenDangNhap: req.user?.TenDangNhap ?? "system",
      VaiTro: req.user?.VaiTro ?? "LIBRARIAN",
      HanhDong: "DUYET_DAT_PHONG",
      BangTacDong: "DATPHONG",
      ChiTiet: `Cập nhật lịch đặt phòng ${req.params.id} → "${trangThai}".`,
    });
    res.json({ success: true, TrangThai: trangThai });
  },
);

portalRouter.get(
  "/yeucausach",
  requireAuth,
  requireRole("ADMIN", "LIBRARIAN"),
  async (_req, res) => {
    res.json(
      await db
        .prepare(
          "SELECT * FROM YEUCAUTAILIEU ORDER BY NgayGui DESC, MaYeuCau DESC",
        )
        .all(),
    );
  },
);

portalRouter.post("/public/yeucausach", requireAuth, requirePermission("ACQ_REQUEST"), saveRequest);
portalRouter.post("/public/feedback", async (req, res) => {
  const { topic, NguoiGui, Email, LyDo } = req.body ?? {};
  if (!String(LyDo || "").trim()) return res.status(400).json({ message: "Vui lòng nhập nội dung góp ý." });
  req.body = { TenTaiLieu: "[Góp ý / Liên hệ] " + String(topic || "UIT").slice(0, 80),
    TacGia: "Bạn đọc UIT", MaNganh: "CNTT", NguoiGui, Email, LyDo };
  return saveRequest(req, res);
});

async function saveRequest(req: import("express").Request, res: import("express").Response) {
  const { TenTaiLieu, TacGia, MaNganh, NguoiGui, Email, LyDo } = req.body ?? {};
  if (!String(TenTaiLieu || "").trim() || !String(NguoiGui || "").trim()) {
    return res
      .status(400)
      .json({ error: "Vui lòng nhập tên tài liệu và họ tên người yêu cầu." });
  }
    const maYeuCau = await nextCode("YEUCAUTAILIEU", "MaYeuCau", "YC");
  const ngayGui = todayIsoDate();
  await db.prepare(
    `INSERT INTO YEUCAUTAILIEU (MaYeuCau, TenTaiLieu, TacGia, MaNganh, NguoiGui, Email, LyDo, NgayGui, TrangThai)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Đang tiếp nhận')`,
  ).run(
    maYeuCau,
    String(TenTaiLieu).trim(),
    String(TacGia || "").trim() || "Chưa rõ tác giả",
    MaNganh || "CNTT",
    String(NguoiGui).trim(),
    String(Email || "").trim(),
    String(LyDo || "").trim() || "Phục vụ học tập và nghiên cứu tại UIT",
    ngayGui,
  );
  res.status(201).json({
    MaYeuCau: maYeuCau,
    TenTaiLieu: String(TenTaiLieu).trim(),
    TacGia: String(TacGia || "").trim() || "Chưa rõ tác giả",
    MaNganh: MaNganh || "CNTT",
    NguoiGui: String(NguoiGui).trim(),
    Email: String(Email || "").trim(),
    LyDo: String(LyDo || "").trim() || "Phục vụ học tập và nghiên cứu tại UIT",
    NgayGui: ngayGui,
    TrangThai: "Đang tiếp nhận",
  });
}

portalRouter.patch(
  "/yeucausach/:id/status",
  requireAuth,
  requireRole("ADMIN", "LIBRARIAN"),
  async (req: AuthenticatedRequest, res) => {
    const allowed = ["Đang tiếp nhận", "Đã duyệt mua", "Đã bổ sung"];
    const trangThai = String(req.body?.TrangThai || "");
    if (!allowed.includes(trangThai)) {
      return res.status(400).json({ error: "Trạng thái không hợp lệ." });
    }
    const info = await db
      .prepare("UPDATE YEUCAUTAILIEU SET TrangThai = ? WHERE MaYeuCau = ?")
      .run(trangThai, req.params.id);
    if (info.changes === 0)
      return res.status(404).json({ error: "Không tìm thấy yêu cầu." });
    await writeAuditLog({
      MaTaiKhoan: req.user?.MaTaiKhoan ?? null,
      TenDangNhap: req.user?.TenDangNhap ?? "system",
      VaiTro: req.user?.VaiTro ?? "LIBRARIAN",
      HanhDong: "DUYET_YEU_CAU_SACH",
      BangTacDong: "YEUCAUTAILIEU",
      ChiTiet: `Cập nhật trạng thái yêu cầu ${req.params.id} → "${trangThai}".`,
    });
    res.json({ success: true, TrangThai: trangThai });
  },
);

portalRouter.get("/dattruoc", requireAuth, staffPermission("LOAN_CREATE", "RETURN_PROCESS"), async (req: AuthenticatedRequest, res) => {
  if (req.user!.VaiTro === "READER" && !req.user!.MaDocGia) return res.status(403).json({ code: "CARD_REQUIRED", message: "Bạn chưa có thẻ độc giả." });
  const rows = await db
    .prepare(
      `SELECT dt.*, s.TenSach, dg.HoTen as HoTenDocGia
     FROM DATTRUOC dt JOIN SACH s ON s.MaSach = dt.MaSach JOIN DOCGIA dg ON dg.MaDocGia = dt.MaDocGia
     ${req.user?.VaiTro === "READER" && req.user.MaDocGia ? "WHERE dt.MaDocGia = ?" : ""}
     ORDER BY dt.NgayDat DESC, dt.MaDatTruoc DESC`,
    )
    .all(
      ...(req.user?.VaiTro === "READER" && req.user.MaDocGia
        ? [req.user.MaDocGia]
        : []),
    );
  res.json(rows);
});

portalRouter.post(
  "/dattruoc",
  requireAuth,
  staffPermission("LOAN_CREATE"),
  requireActiveCard,
  async (req: AuthenticatedRequest, res) => {
    const maSach = String(req.body?.MaSach || "");
    const maDocGia =
      req.user?.VaiTro === "READER" && req.user.MaDocGia
        ? req.user.MaDocGia
        : String(req.body?.MaDocGia || "");
    const book = await db
      .prepare("SELECT MaSach, TenSach FROM SACH WHERE MaSach = ?")
      .get(maSach) as { MaSach: string; TenSach: string } | undefined;
    if (!book)
      return res.status(404).json({ error: "Không tìm thấy đầu sách." });
    const reader = await db
      .prepare("SELECT MaDocGia, HoTen FROM DOCGIA WHERE MaDocGia = ?")
      .get(maDocGia) as { MaDocGia: string; HoTen: string } | undefined;
    if (!reader)
      return res.status(404).json({ error: "Không tìm thấy thẻ độc giả." });
    const result = await withPostgresTransaction(async tx => {
      // nextCode reads the current maximum across all titles.
      await tx.query("SELECT pg_advisory_xact_lock(hashtext('reservation-id'))");
      await lockTitles([maSach]);
      const duplicate = await tx.one(
        `SELECT 1 FROM dattruoc WHERE masach = $1 AND madocgia = $2 AND trangthai IN ('Đang chờ','Đã giữ chỗ')`,
        [maSach, maDocGia]);
      if (duplicate) return null;
      const maDatTruoc = await nextCode("DATTRUOC", "MaDatTruoc", "DT");
      const ngayDat = todayIsoDate();
      await tx.execute(
        `INSERT INTO dattruoc (madattruoc,masach,madocgia,ngaydat,trangthai) VALUES ($1,$2,$3,$4,'Đang chờ')`,
        [maDatTruoc, maSach, maDocGia, ngayDat]);
      const { held } = await syncReservations(maSach, maDatTruoc);
      const trangThai = held.some(row => row.MaDatTruoc === maDatTruoc) ? "Đã giữ chỗ" : "Đang chờ";
      await writeAuditLog({
        MaTaiKhoan: req.user!.MaTaiKhoan,
        TenDangNhap: req.user!.TenDangNhap,
        VaiTro: req.user!.VaiTro,
        HanhDong: "DAT_TRUOC", BangTacDong: "DATTRUOC",
        ChiTiet: `${reader.HoTen} (${maDocGia}) đặt trước sách ${maSach} (${trangThai}).`,
      });
      return { MaDatTruoc: maDatTruoc, MaSach: maSach, TenSach: book.TenSach, MaDocGia: maDocGia,
        HoTenDocGia: reader.HoTen, NgayDat: ngayDat, TrangThai: trangThai };
    });
    if (!result) return res.status(409).json({ code: "ALREADY_RESERVED", message: "Bạn đã đặt trước sách này. Xem yêu cầu trong Thẻ & Lịch sử mượn." });
    res.status(201).json(result);
  },
);

portalRouter.patch(
  "/dattruoc/:id/cancel",
  requireAuth,
  staffPermission("LOAN_CREATE"),
  async (req: AuthenticatedRequest, res) => {
    const reservation = await db.prepare("SELECT MaDocGia, MaSach FROM DATTRUOC WHERE MaDatTruoc = ?")
      .get(req.params.id) as { MaDocGia: string; MaSach: string } | undefined;
    if (!reservation) return res.status(404).json({ error: "Không tìm thấy phiếu đặt trước." });
    if (req.user!.VaiTro === "READER" && reservation.MaDocGia !== req.user!.MaDocGia) {
      return res.status(403).json({ code: "NOT_OWNER", message: "Bạn chỉ có thể hủy phiếu đặt trước của mình." });
    }
    const cancelled = await withPostgresTransaction(async tx => {
      await lockTitles([reservation.MaSach]);
      const row = await tx.one(
        `UPDATE dattruoc SET trangthai = 'Đã hủy' WHERE madattruoc = $1 AND trangthai IN ('Đang chờ','Đã giữ chỗ') RETURNING madattruoc`,
        [req.params.id]);
      if (!row) return false;
      await syncReservations(reservation.MaSach);
      await writeAuditLog({
        MaTaiKhoan: req.user!.MaTaiKhoan, TenDangNhap: req.user!.TenDangNhap, VaiTro: req.user!.VaiTro,
        HanhDong: "HUY_DAT_TRUOC", BangTacDong: "DATTRUOC", ChiTiet: `Hủy đặt trước ${req.params.id}.`,
      });
      return true;
    });
    if (!cancelled) return res.status(409).json({ code: "ALREADY_HANDLED", message: "Phiếu đặt trước đã được xử lý." });
    res.json({ success: true });
  },
);

portalRouter.post(
  "/phieumuon/renew",
  requireAuth,
  staffPermission("LOAN_CREATE"),
  requireActiveCard,
  async (req: AuthenticatedRequest, res) => {
    const maChiTietMuon = Number(req.body?.MaChiTietMuon);
    if (!Number.isSafeInteger(maChiTietMuon) || maChiTietMuon < 1 || maChiTietMuon > 2147483647) {
      return res.status(400).json({ code: "INVALID_LOAN_DETAIL", message: "Mã chi tiết mượn không hợp lệ." });
    }
    const ngayGiaHan = todayIsoDate();
    const row = await db
      .prepare(
        `SELECT ct.MaChiTietMuon, ct.MaSach, ct.HanTra, COALESCE(ct.SoLanGiaHan, 0) as SoLanGiaHan,
            pm.MaDocGia, dg.NgayHetHan, tr.MaChiTietTra
     FROM CHITIETPHIEUMUON ct
     JOIN PHIEUMUON pm ON pm.MaPhieuMuon = ct.MaPhieuMuon
     JOIN DOCGIA dg ON dg.MaDocGia = pm.MaDocGia
     LEFT JOIN CHITIETPHIEUTRA tr ON tr.MaChiTietMuon = ct.MaChiTietMuon
     WHERE ct.MaChiTietMuon = ?`,
      )
      .get(maChiTietMuon) as
      | {
          MaChiTietMuon: number;
          MaSach: string;
          HanTra: string;
          SoLanGiaHan: number;
          MaDocGia: string;
          NgayHetHan: string;
          MaChiTietTra: number | null;
        }
      | undefined;
    if (!row)
      return res
        .status(404)
        .json({ error: "Không tìm thấy chi tiết phiếu mượn." });
    if (req.user?.VaiTro === "READER" && req.user.MaDocGia !== row.MaDocGia) {
      return res
        .status(403)
        .json({ error: "Bạn chỉ có thể gia hạn sách của chính mình." });
    }
    const thamSo = await db
      .prepare("SELECT * FROM THAMSO WHERE MaThamSo = 1")
      .get() as any;
    const check = validateLoanRenewal({
      today: ngayGiaHan,
      hanTra: row.HanTra,
      ngayHetHanThe: row.NgayHetHan,
      daTra: Boolean(row.MaChiTietTra),
      soLanGiaHan: row.SoLanGiaHan,
      soNgayMuonToiDa: thamSo.SoNgayMuonToiDa,
    });
    if (!check.valid || !check.newHanTra)
      return res.status(400).json({ code: "RENEWAL_BLOCKED", message: check.error });
    const pending = await db.prepare(
      "SELECT 1 FROM DATTRUOC WHERE MaSach = ? AND MaDocGia <> ? AND TrangThai = 'Đang chờ' LIMIT 1"
    ).get(row.MaSach, row.MaDocGia);
    if (pending) return res.status(409).json({ code: "RESERVED", message: "Đang có độc giả khác chờ mượn sách này." });
    const activeCard = await db.prepare(
      "SELECT 1 FROM THETHUVIEN WHERE MaDocGia = ? AND TrangThai = 'Đang dùng' AND NgayHetHan >= ?"
    ).get(row.MaDocGia, ngayGiaHan);
    if (!activeCard) return res.status(409).json({ code: "CARD_REQUIRED", message: "Thẻ độc giả không còn hiệu lực." });
    const soLanMoi = row.SoLanGiaHan + 1;
    const renewed = await db.transaction(async () => {
      const update = await db.prepare(
        `UPDATE CHITIETPHIEUMUON SET HanTra = ?, SoLanGiaHan = ?
         WHERE MaChiTietMuon = ? AND COALESCE(SoLanGiaHan, 0) = ?
         AND NOT EXISTS (SELECT 1 FROM CHITIETPHIEUTRA WHERE MaChiTietMuon = ?)`,
      ).run(check.newHanTra, soLanMoi, maChiTietMuon, row.SoLanGiaHan, maChiTietMuon);
      if (!update.changes) return false;
      await db.prepare(
        `INSERT INTO LICHSUGIAHAN (MaChiTietMuon, NgayGiaHan, HanTraCu, HanTraMoi, SoLanGiaHan, MaTaiKhoan)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(maChiTietMuon, ngayGiaHan, row.HanTra, check.newHanTra, soLanMoi, req.user?.MaTaiKhoan ?? null);
      return true;
    }).immediate();
    if (!renewed) return res.status(409).json({ code: "LOAN_CHANGED", message: "Phiếu mượn đã thay đổi. Vui lòng tải lại." });
    res.json({
      MaChiTietMuon: maChiTietMuon,
      HanTraMoi: check.newHanTra,
      SoLanGiaHan: soLanMoi,
    });
  },
);

portalRouter.get(
  "/reader/profile",
  requireAuth,
  requireRole("READER"),
  async (req: AuthenticatedRequest, res) => {
    const maDocGia = req.user!.MaDocGia;
    if (!maDocGia) {
      return res.json({
        docGia: null,
        lichSuMuon: [],
        phieuThuPhat: [],
        thamSo: await db.prepare("SELECT * FROM THAMSO WHERE MaThamSo = 1").get(),
      });
    }
    const docGia = maDocGia
      ? await db
          .prepare(
            "SELECT d.*, l.TenLoaiDocGia FROM DOCGIA d JOIN LOAIDOCGIA l ON l.MaLoaiDocGia = d.MaLoaiDocGia WHERE d.MaDocGia = ?",
          )
          .get(maDocGia)
      : null;
    const lichSuMuon = maDocGia
      ? (
          await db
          .prepare(
            `SELECT ct.MaChiTietMuon, ct.MaPhieuMuon, ct.MaSach, s.TenSach, pm.NgayMuon, ct.HanTra,
            pt.NgayTra, tr.TienPhat, CASE WHEN tr.MaChiTietTra IS NOT NULL THEN 1 ELSE 0 END as DaTra,
            COALESCE(ct.SoLanGiaHan, 0) as SoLanGiaHan
     FROM CHITIETPHIEUMUON ct
     JOIN PHIEUMUON pm ON pm.MaPhieuMuon = ct.MaPhieuMuon
     JOIN SACH s ON s.MaSach = ct.MaSach
     LEFT JOIN CHITIETPHIEUTRA tr ON tr.MaChiTietMuon = ct.MaChiTietMuon
     LEFT JOIN PHIEUTRA pt ON pt.MaPhieuTra = tr.MaPhieuTra
     WHERE pm.MaDocGia = ? ORDER BY pm.NgayMuon DESC`,
          )
            .all(maDocGia)
        ).map((r: any) => ({ ...r, DaTra: Boolean(r.DaTra) }))
      : [];
    const phieuThuPhat = maDocGia
      ? await db
          .prepare(
            "SELECT * FROM PHIEUTHUTIENPHAT WHERE MaDocGia = ? ORDER BY NgayThu DESC",
          )
          .all(maDocGia)
      : [];
    const thamSo = await db.prepare("SELECT * FROM THAMSO WHERE MaThamSo = 1").get();
    res.json({ docGia, lichSuMuon, phieuThuPhat, thamSo });
  },
);

portalRouter.get(
  "/dashboard/summary",
  requireAuth,
  requireRole("ADMIN", "LIBRARIAN"),
  async (_req, res) => {
    const today = todayIsoDate();
    const tongSach = (
      await db.prepare("SELECT COUNT(*) as c FROM SACH").get() as { c: number }
    ).c;
    const sachDangMuon = (
      await db
        .prepare(
          "SELECT COUNT(DISTINCT ct.MaSach) as c FROM CHITIETPHIEUMUON ct LEFT JOIN CHITIETPHIEUTRA tr ON tr.MaChiTietMuon = ct.MaChiTietMuon WHERE tr.MaChiTietTra IS NULL",
        )
        .get() as { c: number }
    ).c;
    const readers = await db
      .prepare("SELECT MaDocGia, NgayHetHan, TongNo FROM DOCGIA")
      .all() as Array<{ MaDocGia: string; NgayHetHan: string; TongNo: number }>;
    const sachQuaHan = (
      await db
        .prepare(
          "SELECT COUNT(*) as c FROM CHITIETPHIEUMUON ct LEFT JOIN CHITIETPHIEUTRA tr ON tr.MaChiTietMuon = ct.MaChiTietMuon WHERE tr.MaChiTietTra IS NULL AND ct.HanTra < ?",
        )
        .get(today) as { c: number }
    ).c;
    const luotMuonThangNay = (
      await db
        .prepare(
          "SELECT COUNT(*) as c FROM CHITIETPHIEUMUON ct JOIN PHIEUMUON pm ON pm.MaPhieuMuon = ct.MaPhieuMuon WHERE pm.NgayMuon LIKE ?",
        )
        .get(`${today.slice(0, 7)}%`) as { c: number }
    ).c;
    const catRaw = await db
      .prepare(
        "SELECT tl.MaTheLoai, tl.TenTheLoai, COUNT(ct.MaChiTietMuon) as SoLuotMuon FROM THELOAI tl LEFT JOIN SACH s ON s.MaTheLoai = tl.MaTheLoai LEFT JOIN CHITIETPHIEUMUON ct ON ct.MaSach = s.MaSach GROUP BY tl.MaTheLoai",
      )
      .all() as Array<{
      MaTheLoai: string;
      TenTheLoai: string;
      SoLuotMuon: number;
    }>;
    const nowDt = new Date();
    const xuHuongMuon6Thang = Array.from({ length: 6 }, async (_, i) => {
      const d = new Date(nowDt.getFullYear(), nowDt.getMonth() - (5 - i), 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      return {
        thang: `T${d.getMonth() + 1}/${String(d.getFullYear()).slice(-2)}`,
        soLuotMuon: (
          await db
            .prepare(
              "SELECT COUNT(*) as c FROM CHITIETPHIEUMUON ct JOIN PHIEUMUON pm ON pm.MaPhieuMuon = ct.MaPhieuMuon WHERE pm.NgayMuon LIKE ?",
            )
            .get(`${ym}%`) as { c: number }
        ).c,
        soLuotTra: (
          await db
            .prepare(
              "SELECT COUNT(*) as c FROM CHITIETPHIEUTRA tr JOIN PHIEUTRA pt ON pt.MaPhieuTra = tr.MaPhieuTra WHERE pt.NgayTra LIKE ?",
            )
            .get(`${ym}%`) as { c: number }
        ).c,
      };
    });
    const recentLoans = await db
      .prepare(
        `SELECT 'MUON' as loai, pm.MaPhieuMuon as maPhieu, dg.HoTen as tenDocGia, pm.NgayMuon as ngay,
            ('Mượn ' || (SELECT COUNT(*) FROM CHITIETPHIEUMUON c WHERE c.MaPhieuMuon = pm.MaPhieuMuon) || ' quyển sách') as moTa
     FROM PHIEUMUON pm JOIN DOCGIA dg ON dg.MaDocGia = pm.MaDocGia
     ORDER BY pm.NgayMuon DESC, pm.MaPhieuMuon DESC LIMIT 5`,
      )
      .all() as Array<{
      loai: "MUON";
      maPhieu: string;
      tenDocGia: string;
      ngay: string;
      moTa: string;
    }>;
    const recentReturns = await db
      .prepare(
        `SELECT 'TRA' as loai, pt.MaPhieuTra as maPhieu, dg.HoTen as tenDocGia, pt.NgayTra as ngay,
            ('Trả sách · Phạt ' || CAST(ROUND(pt.TongTienPhat) AS INTEGER) || ' đ') as moTa
     FROM PHIEUTRA pt JOIN DOCGIA dg ON dg.MaDocGia = pt.MaDocGia
     ORDER BY pt.NgayTra DESC, pt.MaPhieuTra DESC LIMIT 5`,
      )
      .all() as Array<{
      loai: "TRA";
      maPhieu: string;
      tenDocGia: string;
      ngay: string;
      moTa: string;
    }>;
    const recentFines = await db
      .prepare(
        `SELECT 'THU_PHAT' as loai, p.MaPhieuThu as maPhieu, dg.HoTen as tenDocGia, p.NgayThu as ngay,
            ('Thu ' || CAST(ROUND(p.SoTienThu) AS INTEGER) || ' đ · Còn nợ ' || CAST(ROUND(p.ConLai) AS INTEGER) || ' đ') as moTa
     FROM PHIEUTHUTIENPHAT p JOIN DOCGIA dg ON dg.MaDocGia = p.MaDocGia
     ORDER BY p.NgayThu DESC, p.MaPhieuThu DESC LIMIT 5`,
      )
      .all() as Array<{
      loai: "THU_PHAT";
      maPhieu: string;
      tenDocGia: string;
      ngay: string;
      moTa: string;
    }>;
    const giaoDichGanDay = [...recentLoans, ...recentReturns, ...recentFines]
      .sort((a, b) => b.ngay.localeCompare(a.ngay))
      .slice(0, 8);

    res.json({
      tongSach,
      sachCoSan: tongSach - sachDangMuon,
      sachDangMuon,
      tongDocGia: readers.length,
      docGiaConHan: readers.filter((r) => diffDaysIso(r.NgayHetHan, today) >= 0)
        .length,
      sachQuaHan,
      tongNoHienHanh: readers.reduce((s, r) => s + r.TongNo, 0),
      luotMuonThangNay,
      muonTheoTheLoai: computeCategoryReportPercentages(catRaw).rows,
      xuHuongMuon6Thang,
      giaoDichGanDay,
    });
  },
);

/* ===========================
 * PORTAL NEWS & EVENTS CRUD (ADMIN)
 * =========================== */

portalRouter.get("/public/tintuc", async (_req, res) => {
  const rows = await db
    .prepare("SELECT * FROM PORTAL_TINTUC ORDER BY id DESC")
    .all();
  res.json(rows);
});

portalRouter.get("/public/nganhhoc", async (_req, res) => {
  const rows = await db
    .prepare("SELECT * FROM NGANHHOC ORDER BY MaNganh ASC")
    .all() as Array<any>;
  res.json(
    rows.map((r) => ({
      MaNganh: r.MaNganh,
      TenNganh: r.TenNganh,
      Khoa: r.Khoa,
      BacDaoTao: r.BacDaoTao ?? undefined,
      MauSac: r.MauSac ?? undefined,
      Icon: r.Icon ?? undefined,
      HinhAnh: r.HinhAnh ?? r.hinhAnh ?? undefined,
      ChuongTrinh: JSON.parse(r.ChuongTrinhJson || "[]"),
      MoTaNgan: r.MoTaNgan,
    })),
  );
});

portalRouter.get("/nganhhoc", requireAuth, requireRole("ADMIN"), async (_req, res) => {
  const rows = await db.prepare("SELECT * FROM NGANHHOC ORDER BY MaNganh ASC").all() as Array<Record<string, any>>;
  res.json(rows.map((r) => ({
    MaNganh: r.MaNganh, TenNganh: r.TenNganh, Khoa: r.Khoa,
    BacDaoTao: r.BacDaoTao ?? undefined, MauSac: r.MauSac ?? undefined,
    Icon: r.Icon ?? undefined, HinhAnh: r.HinhAnh ?? undefined,
    ChuongTrinh: JSON.parse(r.ChuongTrinhJson || "[]"), MoTaNgan: r.MoTaNgan,
  })));
});

portalRouter.post("/nganhhoc", requireAuth, requireRole("ADMIN"), async (req: AuthenticatedRequest, res) => {
  const { MaNganh, TenNganh, Khoa, BacDaoTao, MauSac, Icon, HinhAnh, ChuongTrinh, MoTaNgan } = req.body ?? {};
  const code = String(MaNganh ?? "").trim().toUpperCase();
  const name = String(TenNganh ?? "").trim();
  const faculty = String(Khoa ?? "").trim();
  if (!code || !name || !faculty) return res.status(400).json({ error: "Mã ngành, tên ngành và khoa là bắt buộc." });
  if (code.length > 30 || name.length > 150) return res.status(400).json({ error: "Mã ngành hoặc tên ngành vượt quá độ dài cho phép." });
  await db.prepare(`INSERT INTO NGANHHOC (MaNganh, TenNganh, Khoa, BacDaoTao, MauSac, Icon, HinhAnh, ChuongTrinhJson, MoTaNgan)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(code, name, faculty, BacDaoTao || null, MauSac || null, Icon || null, HinhAnh || null, JSON.stringify(Array.isArray(ChuongTrinh) ? ChuongTrinh : []), String(MoTaNgan ?? "").trim());
  await writeAuditLog({ MaTaiKhoan: req.user!.MaTaiKhoan, TenDangNhap: req.user!.TenDangNhap, VaiTro: req.user!.VaiTro, HanhDong: "THEM_NGANH_HOC", BangTacDong: "NGANHHOC", ChiTiet: `Thêm ngành ${code} - ${name}.` });
  res.status(201).json({ MaNganh: code, TenNganh: name, Khoa: faculty, BacDaoTao, MauSac, Icon, HinhAnh, ChuongTrinh: ChuongTrinh ?? [], MoTaNgan });
});

portalRouter.put("/nganhhoc/:id", requireAuth, requireRole("ADMIN"), async (req: AuthenticatedRequest, res) => {
  const code = String(req.params.id);
  const { TenNganh, Khoa, BacDaoTao, MauSac, Icon, HinhAnh, ChuongTrinh, MoTaNgan } = req.body ?? {};
  const name = String(TenNganh ?? "").trim();
  const faculty = String(Khoa ?? "").trim();
  if (!name || !faculty) return res.status(400).json({ error: "Tên ngành và khoa là bắt buộc." });
  const result = await db.prepare(`UPDATE NGANHHOC SET TenNganh = ?, Khoa = ?, BacDaoTao = ?, MauSac = ?, Icon = ?, HinhAnh = ?, ChuongTrinhJson = ?, MoTaNgan = ? WHERE MaNganh = ?`)
    .run(name, faculty, BacDaoTao || null, MauSac || null, Icon || null, HinhAnh || null, JSON.stringify(Array.isArray(ChuongTrinh) ? ChuongTrinh : []), String(MoTaNgan ?? "").trim(), code);
  if (!result.changes) return res.status(404).json({ error: "Không tìm thấy ngành học." });
  await writeAuditLog({ MaTaiKhoan: req.user!.MaTaiKhoan, TenDangNhap: req.user!.TenDangNhap, VaiTro: req.user!.VaiTro, HanhDong: "SUA_NGANH_HOC", BangTacDong: "NGANHHOC", ChiTiet: `Cập nhật ngành ${code}.` });
  res.json({ MaNganh: code, TenNganh: name, Khoa: faculty, BacDaoTao, MauSac, Icon, HinhAnh, ChuongTrinh: ChuongTrinh ?? [], MoTaNgan });
});

portalRouter.delete("/nganhhoc/:id", requireAuth, requireRole("ADMIN"), async (req: AuthenticatedRequest, res) => {
  const code = String(req.params.id);
  const used = await db.prepare("SELECT 1 AS present FROM SACH WHERE MaNganh = ? LIMIT 1").get(code);
  if (used) return res.status(409).json({ error: "Ngành đang được sách sử dụng, không thể xóa." });
  const result = await db.prepare("DELETE FROM NGANHHOC WHERE MaNganh = ?").run(code);
  if (!result.changes) return res.status(404).json({ error: "Không tìm thấy ngành học." });
  await writeAuditLog({ MaTaiKhoan: req.user!.MaTaiKhoan, TenDangNhap: req.user!.TenDangNhap, VaiTro: req.user!.VaiTro, HanhDong: "XOA_NGANH_HOC", BangTacDong: "NGANHHOC", ChiTiet: `Xóa ngành ${code}.` });
  res.json({ success: true });
});

portalRouter.get("/public/tusach", async (_req, res) => {
  const rows = await db
    .prepare("SELECT * FROM TUSACH_CHUYENDE ORDER BY id ASC")
    .all();
  res.json(rows);
});

portalRouter.get("/public/portal-bundle", async (_req, res) => {
  const majorRows = await db
    .prepare("SELECT * FROM NGANHHOC ORDER BY MaNganh ASC")
    .all() as Array<any>;
  const majors = majorRows.map((r) => ({
    MaNganh: r.MaNganh,
    TenNganh: r.TenNganh,
    Khoa: r.Khoa,
    BacDaoTao: r.BacDaoTao ?? undefined,
    MauSac: r.MauSac ?? undefined,
    Icon: r.Icon ?? undefined,
    HinhAnh: r.HinhAnh ?? r.hinhAnh ?? undefined,
    ChuongTrinh: JSON.parse(r.ChuongTrinhJson || "[]"),
    MoTaNgan: r.MoTaNgan,
  }));
  const news = await db
    .prepare("SELECT * FROM PORTAL_TINTUC ORDER BY id DESC")
    .all();
  const shelves = await db
    .prepare("SELECT * FROM TUSACH_CHUYENDE ORDER BY id ASC")
    .all();
  const cfgRow = await db
    .prepare("SELECT valueJson FROM PORTAL_META WHERE key = 'config'")
    .get() as { valueJson: string } | undefined;
  const guideRow = await db
    .prepare("SELECT valueJson FROM PORTAL_META WHERE key = 'guide'")
    .get() as { valueJson: string } | undefined;
  res.json({
    majors,
    news,
    shelves,
    config: cfgRow ? JSON.parse(cfgRow.valueJson) : null,
    guide: guideRow ? JSON.parse(guideRow.valueJson) : null,
  });
});

function contactInfoFromConfig(config: typeof SEED_CAUHINHCONG) {
  return {
    hotline: config.hotline,
    emailAddress: config.email,
    physicalAddress: config.diaChi,
    weeklySchedule: config.gioMoCuaTuan ?? defaultWeeklySchedule(),
    aboutPage: { ...SEED_CAUHINHCONG.aboutPage!, ...config.aboutPage },
  };
}

function defaultWeeklySchedule() {
  return [
    ...[1, 2, 3, 4, 5].map((dayOfWeek) => ({ dayOfWeek, isOpen: true, startTime: "07:30", endTime: "18:00" })),
    { dayOfWeek: 6, isOpen: true, startTime: "08:00", endTime: "16:00" },
    { dayOfWeek: 0, isOpen: false, startTime: "", endTime: "" },
  ];
}

function weeklyScheduleSummary(schedule: ReturnType<typeof defaultWeeklySchedule>): string {
  const order = [1, 2, 3, 4, 5, 6, 0];
  const labels = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
  const byDay = new Map(schedule.map((item) => [item.dayOfWeek, item]));
  const describe = (item: (typeof schedule)[number]) => item.isOpen ? `${item.startTime}–${item.endTime}` : "Nghỉ";
  const groups: string[] = [];
  for (let index = 0; index < order.length;) {
    const start = index;
    const current = byDay.get(order[index])!;
    const value = describe(current);
    while (index + 1 < order.length && describe(byDay.get(order[index + 1])!) === value) index += 1;
    const from = labels[order[start]];
    const to = labels[order[index]];
    groups.push(`${from}${start === index ? "" : `–${to}`}: ${value}`);
    index += 1;
  }
  return groups.join(" | ");
}

async function readPortalConfig(): Promise<typeof SEED_CAUHINHCONG> {
  const row = await db.prepare("SELECT valueJson FROM PORTAL_META WHERE key = 'config'").get() as { valueJson: string } | undefined;
  if (!row) return SEED_CAUHINHCONG;
  try {
    return { ...SEED_CAUHINHCONG, ...JSON.parse(row.valueJson) };
  } catch {
    return SEED_CAUHINHCONG;
  }
}

const portalContactSchema = z.object({
  hotline: z.string().trim().min(3).max(80),
  emailAddress: z.string().trim().email().max(254),
  physicalAddress: z.string().trim().min(5).max(300),
  weeklySchedule: z.array(z.object({
    dayOfWeek: z.number().int().min(0).max(6),
    isOpen: z.boolean(),
    startTime: z.string().max(5),
    endTime: z.string().max(5),
  })).length(7),
  aboutPage: z.object({
    eyebrow: z.string().trim().max(80),
    title: z.string().trim().min(1).max(120),
    description: z.string().trim().min(1).max(1200),
    quote: z.string().trim().max(500),
    bannerImageUrl: z.string().trim().max(1000),
  }).optional(),
});

portalRouter.get("/portal-contact", requireAuth, requireRole("ADMIN"), async (_req, res) => {
  res.json(contactInfoFromConfig(await readPortalConfig()));
});

portalRouter.put("/portal-contact", requireAuth, requireRole("ADMIN"), async (req: AuthenticatedRequest, res) => {
  const parsed = portalContactSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.issues[0]?.message || "Contact information is invalid." });
  const schedule = parsed.data.weeklySchedule;
  if (new Set(schedule.map((item) => item.dayOfWeek)).size !== 7 || schedule.some((item) => item.isOpen && (!/^([01]\d|2[0-3]):[0-5]\d$/.test(item.startTime) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(item.endTime) || item.startTime >= item.endTime))) {
    return res.status(400).json({ error: "Giờ bắt đầu/kết thúc không hợp lệ; giờ bắt đầu phải trước giờ kết thúc." });
  }
  const current = await readPortalConfig();
  const next = {
    ...current,
    hotline: parsed.data.hotline,
    email: parsed.data.emailAddress,
    diaChi: parsed.data.physicalAddress,
    gioMoCuaTuan: schedule,
    gioMoCuaNgan: weeklyScheduleSummary(schedule),
    gioMoCuaChiTiet: schedule.map((item) => ({
      thu: ["Chủ nhật", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"][item.dayOfWeek],
      gio: item.isOpen ? `${item.startTime} – ${item.endTime}` : "Nghỉ phục vụ",
      ghiChu: "",
    })),
    aboutPage: { ...SEED_CAUHINHCONG.aboutPage!, ...current.aboutPage, ...parsed.data.aboutPage },
  };
  await db.prepare(
    "INSERT INTO PORTAL_META (key, valueJson) VALUES ('config', ?) ON CONFLICT (key) DO UPDATE SET valueJson = excluded.valueJson",
  ).run(JSON.stringify(next));
  await writeAuditLog({
    MaTaiKhoan: req.user!.MaTaiKhoan,
    TenDangNhap: req.user!.TenDangNhap,
    VaiTro: req.user!.VaiTro,
    HanhDong: "CAP_NHAT_THONG_TIN_WEBSITE",
    BangTacDong: "PORTAL_META",
    ChiTiet: "Cập nhật thông tin và nội dung trang Giới thiệu trên website thư viện.",
  });
  res.json(contactInfoFromConfig(next));
});

portalRouter.post(
  "/tintuc",
  requireAuth,
  requireRole("ADMIN"),
  async (req: AuthenticatedRequest, res) => {
    const { tieuDe, ngayDang, chuyenMuc, hinhAnh, duongDan, tomTat } =
      req.body ?? {};
    if (!tieuDe || String(tieuDe).trim().length < 4) {
      return res
        .status(400)
        .json({ error: "Tiêu đề bài viết phải có ít nhất 4 ký tự." });
    }
    if (!tomTat || String(tomTat).trim().length < 6) {
      return res
        .status(400)
        .json({ error: "Tóm tắt bài viết phải có ít nhất 6 ký tự." });
    }
    const id = `news-${Date.now()}`;
    const todayParts = todayIsoDate().split("-");
    const defaultDate = `${todayParts[2]}/${todayParts[1]}/${todayParts[0]}`;
    const finalDate = String(ngayDang || "").trim() || defaultDate;
    const cat = String(chuyenMuc || "").trim() || "Tin hoạt động";
    const img = hinhAnh ? String(hinhAnh).trim() : null;
    const link = duongDan ? String(duongDan).trim() : null;

    await db.prepare(
      `INSERT INTO PORTAL_TINTUC (id, tieuDe, ngayDang, chuyenMuc, hinhAnh, duongDan, tomTat)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      id,
      String(tieuDe).trim(),
      finalDate,
      cat,
      img,
      link,
      String(tomTat).trim(),
    );

    await writeAuditLog({
      MaTaiKhoan: req.user!.MaTaiKhoan,
      TenDangNhap: req.user!.TenDangNhap,
      VaiTro: req.user!.VaiTro,
      HanhDong: "DANG_TIN_TUC",
      BangTacDong: "PORTAL_TINTUC",
      ChiTiet: `Đăng bài "${String(tieuDe).trim()}" (${cat}).`,
    });

    res
      .status(201)
      .json(await db.prepare("SELECT * FROM PORTAL_TINTUC WHERE id = ?").get(id));
  },
);

portalRouter.post(
  "/admin/import-news",
  requireAuth,
  requireRole("ADMIN"),
  async (req: AuthenticatedRequest, res) => {
    const items = req.body?.items;
    if (!Array.isArray(items) || items.length < 1 || items.length > 500) {
      return res.status(400).json({ error: "Danh sách nhập phải có từ 1 đến 500 bài." });
    }
    const invalidItem = items.find((item: Record<string, unknown>) => {
      const sourceId = String(item.SourceId || "").trim();
      const title = String(item.TieuDe || "").trim();
      const summary = String(item.TomTat || "").trim();
      return !/^[a-zA-Z0-9_-]{1,100}$/.test(sourceId) || title.length < 4 || summary.length < 6;
    });
    if (invalidItem) {
      return res.status(400).json({ error: "Một bài nhập thiếu mã nguồn, tiêu đề hoặc nội dung hợp lệ." });
    }
    const normalized = items.map((item: Record<string, unknown>) => {
      const sourceId = String(item.SourceId).trim();
      const title = String(item.TieuDe).trim();
      const summary = String(item.TomTat).trim();
      return {
        id: `crawl-${sourceId}`,
        title: title.slice(0, 500),
        date: String(item.NgayDang || "").trim(),
        category: String(item.ChuyenMuc || "Học liệu mới").trim().slice(0, 100),
        image: String(item.HinhAnh || "").trim() || null,
        url: String(item.DuongDan || "").trim() || null,
        summary,
      };
    });

    const uniqueIds = new Set(normalized.map((item) => item.id));
    if (uniqueIds.size !== normalized.length) {
      return res.status(400).json({ error: "Tệp nhập có mã bài viết bị trùng." });
    }
    const importNews = db.transaction(async () => {
      for (const item of normalized) {
        await db.prepare(
          `INSERT INTO PORTAL_TINTUC (id, tieuDe, ngayDang, chuyenMuc, hinhAnh, duongDan, tomTat)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (id) DO UPDATE SET
             tieuDe = EXCLUDED.tieuDe,
             ngayDang = EXCLUDED.ngayDang,
             chuyenMuc = EXCLUDED.chuyenMuc,
             hinhAnh = EXCLUDED.hinhAnh,
             duongDan = EXCLUDED.duongDan,
             tomTat = EXCLUDED.tomTat`,
        ).run(item.id, item.title, item.date, item.category, item.image, item.url, item.summary);
      }
    });
    await importNews();
    await writeAuditLog({
      MaTaiKhoan: req.user!.MaTaiKhoan,
      TenDangNhap: req.user!.TenDangNhap,
      VaiTro: req.user!.VaiTro,
      HanhDong: "IMPORT_PORTAL_NEWS",
      BangTacDong: "PORTAL_TINTUC",
      ChiTiet: `Nhập/cập nhật ${normalized.length} bài crawl từ LibUIT.`,
    });
    res.json({ imported: normalized.length, updatedExisting: normalized.length });
  },
);

portalRouter.put(
  "/tintuc/:id",
  requireAuth,
  requireRole("ADMIN"),
  async (req: AuthenticatedRequest, res) => {
    const existing = await db
      .prepare("SELECT * FROM PORTAL_TINTUC WHERE id = ?")
      .get(req.params.id) as any;
    if (!existing)
      return res.status(404).json({ error: "Không tìm thấy bài đăng." });

    const { tieuDe, ngayDang, chuyenMuc, hinhAnh, duongDan, tomTat } =
      req.body ?? {};
    const nextTitle =
      tieuDe !== undefined ? String(tieuDe).trim() : existing.tieuDe;
    const nextSummary =
      tomTat !== undefined ? String(tomTat).trim() : existing.tomTat;
    if (nextTitle.length < 4 || nextSummary.length < 6) {
      return res
        .status(400)
        .json({ error: "Tiêu đề hoặc tóm tắt bài viết quá ngắn." });
    }

    await db.prepare(
      `UPDATE PORTAL_TINTUC
       SET tieuDe = ?, ngayDang = ?, chuyenMuc = ?, hinhAnh = ?, duongDan = ?, tomTat = ?
       WHERE id = ?`,
    ).run(
      nextTitle,
      ngayDang !== undefined ? String(ngayDang).trim() : existing.ngayDang,
      chuyenMuc !== undefined ? String(chuyenMuc).trim() : existing.chuyenMuc,
      hinhAnh !== undefined ? String(hinhAnh).trim() || null : existing.hinhAnh,
      duongDan !== undefined
        ? String(duongDan).trim() || null
        : existing.duongDan,
      nextSummary,
      req.params.id,
    );

    await writeAuditLog({
      MaTaiKhoan: req.user!.MaTaiKhoan,
      TenDangNhap: req.user!.TenDangNhap,
      VaiTro: req.user!.VaiTro,
      HanhDong: "CAP_NHAT_TIN_TUC",
      BangTacDong: "PORTAL_TINTUC",
      ChiTiet: `Cập nhật bài viết ${req.params.id}: "${nextTitle}".`,
    });

    res.json(
      await db.prepare("SELECT * FROM PORTAL_TINTUC WHERE id = ?").get(req.params.id),
    );
  },
);

portalRouter.delete(
  "/tintuc/:id",
  requireAuth,
  requireRole("ADMIN"),
  async (req: AuthenticatedRequest, res) => {
    const existing = await db
      .prepare("SELECT * FROM PORTAL_TINTUC WHERE id = ?")
      .get(req.params.id) as any;
    if (!existing)
      return res.status(404).json({ error: "Không tìm thấy bài đăng." });

    await db.prepare("DELETE FROM PORTAL_TINTUC WHERE id = ?").run(req.params.id);
    await writeAuditLog({
      MaTaiKhoan: req.user!.MaTaiKhoan,
      TenDangNhap: req.user!.TenDangNhap,
      VaiTro: req.user!.VaiTro,
      HanhDong: "XOA_TIN_TUC",
      BangTacDong: "PORTAL_TINTUC",
      ChiTiet: `Xóa bài viết "${existing.tieuDe}".`,
    });
    res.json({ success: true });
  },
);
