import { requirePermission } from "../../middleware/auth";
import { lockTitles, syncReservations } from "../../shared/reservation-queue";
import { createAsyncRouter } from "../../database/postgres";
import bcrypt from "bcryptjs";
import { z } from "zod";
import {
  calculateReturnFine,
  computeCategoryReportPercentages,
  diffDaysIso,
  isValidIsoDate,
  todayIsoDate,
  validateBookIntake,
  validateBorrowEligibility,
  validateFinePayment,
  validateReaderCard,
  validateRegulationParams,
} from "@se104/library-shared/lib/businessRules";
import type { AuthUser, UserRole } from "@se104/library-shared/types/library";
import {
  requireAuth,
  signToken,
  type AuthenticatedRequest,
} from "../../middleware/auth";
import { db, generateNextId, writeAuditLog } from "../../database/legacy-db";
import { getThamSo, getBooksWithStatus, sendZodError } from "../../shared/route-utils";

export const router = createAsyncRouter();
/* ===========================
 * BM4: PHIEUMUON (CHO MƯỢN SÁCH)
 * =========================== */

router.get(
  "/phieumuon",
  requireAuth,
  requirePermission("LOAN_CREATE", "RETURN_PROCESS"),
  async (_req, res) => {
    const loans = await db
      .prepare(
        `SELECT pm.MaPhieuMuon, pm.MaDocGia, dg.HoTen AS HoTenDocGia, pm.NgayMuon
         FROM PHIEUMUON pm
         JOIN DOCGIA dg ON dg.MaDocGia = pm.MaDocGia
         ORDER BY pm.NgayMuon DESC, pm.MaPhieuMuon DESC`,
      )
      .all() as any[];

    const detailStmt = db.prepare(
      `SELECT
        ct.MaChiTietMuon,
        ct.MaPhieuMuon,
        ct.MaSach,
        s.TenSach,
        tl.TenTheLoai,
        pm.NgayMuon,
        ct.HanTra,
        pt.NgayTra,
        tr.TienPhat,
        COALESCE(ct.SoLanGiaHan, 0) AS SoLanGiaHan,
        CASE WHEN tr.MaChiTietTra IS NOT NULL THEN 1 ELSE 0 END AS DaTra
       FROM CHITIETPHIEUMUON ct
       JOIN PHIEUMUON pm ON pm.MaPhieuMuon = ct.MaPhieuMuon
       JOIN SACH s ON s.MaSach = ct.MaSach
       JOIN THELOAI tl ON tl.MaTheLoai = s.MaTheLoai
       LEFT JOIN CHITIETPHIEUTRA tr ON tr.MaChiTietMuon = ct.MaChiTietMuon
       LEFT JOIN PHIEUTRA pt ON pt.MaPhieuTra = tr.MaPhieuTra
       WHERE ct.MaPhieuMuon = ?
       ORDER BY ct.MaChiTietMuon ASC`,
    );

    const enriched = await Promise.all(loans.map(async (pm) => ({
      ...pm,
      ChiTiet: ((await detailStmt.all(pm.MaPhieuMuon)) as any[]).map((d) => ({
        ...d,
        DaTra: Boolean(d.DaTra),
      })),
    })));
    res.json(enriched);
  },
);

const createLoanSchema = z.object({
  MaDocGia: z.string().trim().min(1, "Vui lòng chọn độc giả."),
  NgayMuon: z.string().trim().optional(),
  MaSachList: z
    .array(z.string().trim().min(1))
    .min(1, "Vui lòng chọn ít nhất 1 sách."),
});

router.post(
  "/phieumuon",
  requireAuth,
  requirePermission("LOAN_CREATE"),
  async (req: AuthenticatedRequest, res) => {
    const parsed = createLoanSchema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);

    const { MaDocGia, MaSachList } = parsed.data;
    const ngayMuon = parsed.data.NgayMuon || todayIsoDate();

    try {
      const result = await db
        .transaction(async () => {
          const reader = await db
            .prepare("SELECT * FROM DOCGIA WHERE MaDocGia = ? FOR UPDATE")
            .get(MaDocGia) as any;
          if (!reader) {
            throw new Error("Không tìm thấy độc giả.");
          }

          const totalCards = (
            await db
              .prepare(
                "SELECT COUNT(*)::int AS cnt FROM THETHUVIEN WHERE MaDocGia = ?",
              )
              .get(MaDocGia) as { cnt: number }
          ).cnt;
          if (totalCards === 0) {
            throw new Error("Độc giả chưa được lập thẻ thư viện.");
          }
          const activeCard = await db
            .prepare(
              "SELECT 1 FROM THETHUVIEN WHERE MaDocGia = ? AND TrangThai = 'Đang dùng' AND NgayHetHan >= ? LIMIT 1",
            )
            .get(MaDocGia, ngayMuon);
          if (!activeCard) {
            throw new Error(
              "Thẻ thư viện của độc giả đã hết hạn, bị khóa hoặc đã báo mất.",
            );
          }

          const activeLoans = await db
            .prepare(
              `SELECT ct.MaSach, s.TenSach, ct.HanTra
             FROM CHITIETPHIEUMUON ct
             JOIN PHIEUMUON pm ON pm.MaPhieuMuon = ct.MaPhieuMuon
             JOIN SACH s ON s.MaSach = ct.MaSach
             LEFT JOIN CHITIETPHIEUTRA tr ON tr.MaChiTietMuon = ct.MaChiTietMuon
             WHERE pm.MaDocGia = ? AND tr.MaChiTietTra IS NULL`,
            )
            .all(MaDocGia) as {
            MaSach: string;
            TenSach: string;
            HanTra: string;
          }[];

          await lockTitles(MaSachList);
          const allBooks = await getBooksWithStatus();
          const bookMap = new Map(allBooks.map((b) => [b.MaSach, b]));
          const requestedBooks: {
            MaSach: string;
            MaBanSao: string;
            MaCN: string;
            TenSach: string;
            TinhTrang: "Có sẵn";
          }[] = [];
          const findReadyCopy = db.prepare(
            "SELECT MaBanSao, MaCN FROM BANSAO WHERE MaSach = ? AND TinhTrang = 'Sẵn sàng' ORDER BY MaBanSao LIMIT ? FOR UPDATE SKIP LOCKED",
          );

          const quantities = new Map<string, number>();
          for (const id of MaSachList) quantities.set(id, (quantities.get(id) ?? 0) + 1);
          for (const [maSach, quantity] of quantities) {
            const found = bookMap.get(maSach);
            if (!found) {
              throw new Error(`Không tìm thấy sách có mã ${maSach}.`);
            }
            const { available, held } = await syncReservations(maSach);
            const ownHold = held.find(r => r.MaDocGia === MaDocGia);
            if (quantity > available - held.length + (ownHold ? 1 : 0)) {
              throw Object.assign(new Error("Không đủ bản sẵn sàng sau khi trừ sách đang giữ cho độc giả khác."), { code: "NOT_AVAILABLE" });
            }
            if (ownHold) {
              await db.prepare("UPDATE DATTRUOC SET TrangThai = 'Hoàn tất' WHERE MaDatTruoc = ?").run(ownHold.MaDatTruoc);
            }
            const copies = await findReadyCopy.all<{ MaBanSao: string; MaCN: string }>(maSach, quantity);
            if (copies.length < quantity) {
              throw new Error(`Sách "${found.TenSach}" chỉ còn ${copies.length} bản sao sẵn sàng.`);
            }
            for (const copy of copies) {
              requestedBooks.push({
                MaSach: found.MaSach,
                MaBanSao: copy.MaBanSao,
                MaCN: copy.MaCN,
                TenSach: found.TenSach,
                TinhTrang: "Có sẵn",
              });
            }
          }

          const thamSo = await getThamSo();
          const extraQuota = (
            await db
              .prepare(
                "SELECT COALESCE(SUM(SoLuongThem), 0)::int AS extra FROM NGOAILEMUON WHERE MaDocGia = ? AND TrangThai = 'Đã duyệt' AND HanApDung >= ?",
              )
              .get(MaDocGia, ngayMuon) as { extra: number }
          ).extra;
          const effectiveThamSo = {
            ...thamSo,
            SoSachMuonToiDa: thamSo.SoSachMuonToiDa + extraQuota,
          };

          const check = validateBorrowEligibility({
            ngayMuon,
            ngayLapThe: reader.NgayLapThe,
            ngayHetHan: reader.NgayHetHan,
            activeLoans,
            requestedBooks,
            thamSo: effectiveThamSo,
          });

          if (!check.valid || !check.hanTra) {
            throw new Error(check.error || "Không đủ điều kiện cho mượn sách.");
          }

          const maPhieuMuon = await generateNextId("PHIEUMUON", "MaPhieuMuon", "PM");
          await db.prepare(
            "INSERT INTO PHIEUMUON (MaPhieuMuon, MaDocGia, NgayMuon) VALUES (?, ?, ?)",
          ).run(maPhieuMuon, MaDocGia, ngayMuon);

          const insertDetail = db.prepare(
            "INSERT INTO CHITIETPHIEUMUON (MaPhieuMuon, MaSach, MaBanSao, HanTra) VALUES (?, ?, ?, ?)",
          );
          const markCopyBorrowed = db.prepare(
            "UPDATE BANSAO SET TinhTrang = 'Đang mượn' WHERE MaBanSao = ?",
          );
          const logCopyHist = db.prepare(
            `INSERT INTO LICHSUTRANGTHAIBANSAO (MaBanSao, TrangThaiCu, TrangThaiMoi, ChiNhanhCu, ChiNhanhMoi, ThoiGian, NguoiThucHien, LyDo)
           VALUES (?, 'Sẵn sàng', 'Đang mượn', ?, ?, ?, ?, ?)`,
          );
          for (const book of requestedBooks) {
            await insertDetail.run(maPhieuMuon, book.MaSach, book.MaBanSao, check.hanTra);
            await markCopyBorrowed.run(book.MaBanSao);
            await logCopyHist.run(
              book.MaBanSao,
              book.MaCN,
              book.MaCN,
              new Date().toISOString(),
              req.user!.TenDangNhap,
              `Cho mượn theo phiếu ${maPhieuMuon}`,
            );
          }

          await writeAuditLog({
            MaTaiKhoan: req.user!.MaTaiKhoan,
            TenDangNhap: req.user!.TenDangNhap,
            VaiTro: req.user!.VaiTro,
            HanhDong: "LAP_PHIEU_MUON",
            BangTacDong: "PHIEUMUON",
            ChiTiet: `Lập phiếu mượn ${maPhieuMuon} cho ${reader.HoTen} (${MaDocGia}): ${requestedBooks.length} sách, hạn trả ${check.hanTra}.`,
          });

          return {
            MaPhieuMuon: maPhieuMuon,
            MaDocGia,
            HoTenDocGia: reader.HoTen,
            NgayMuon: ngayMuon,
            HanTra: check.hanTra,
            SoLuongSach: requestedBooks.length,
          };
        })
        .immediate();

      res.status(201).json(result);
    } catch (err: any) {
      if (err.code === "NOT_AVAILABLE") return res.status(409).json({ code: err.code, message: err.message });
      res
        .status(400)
        .json({ error: err?.message || "Không thể lập phiếu mượn." });
    }
  },
);

/* ===========================
 * BM5: PHIEUTRA (NHẬN TRẢ SÁCH)
 * =========================== */

router.get(
  "/docgia/:id/dang-muon",
  requireAuth,
  requirePermission("LOAN_CREATE", "RETURN_PROCESS"),
  async (req, res) => {
    const rows = await db
      .prepare(
        `SELECT
          ct.MaChiTietMuon,
          ct.MaPhieuMuon,
          ct.MaSach,
          ct.MaBanSao,
          s.TenSach,
          tl.TenTheLoai,
          pm.NgayMuon,
          ct.HanTra
         FROM CHITIETPHIEUMUON ct
         JOIN PHIEUMUON pm ON pm.MaPhieuMuon = ct.MaPhieuMuon
         JOIN SACH s ON s.MaSach = ct.MaSach
         JOIN THELOAI tl ON tl.MaTheLoai = s.MaTheLoai
         LEFT JOIN CHITIETPHIEUTRA tr ON tr.MaChiTietMuon = ct.MaChiTietMuon
         WHERE pm.MaDocGia = ? AND tr.MaChiTietTra IS NULL
         ORDER BY ct.HanTra ASC, ct.MaChiTietMuon ASC`,
      )
      .all(req.params.id);
    res.json(rows);
  },
);

router.get(
  "/phieutra",
  requireAuth,
  requirePermission("RETURN_PROCESS", "FINANCE_COLLECT"),
  async (_req, res) => {
    const returns = await db
      .prepare(
        `SELECT pt.MaPhieuTra, pt.MaDocGia, dg.HoTen AS HoTenDocGia, pt.NgayTra, pt.TongTienPhat
         FROM PHIEUTRA pt
         JOIN DOCGIA dg ON dg.MaDocGia = pt.MaDocGia
         ORDER BY pt.NgayTra DESC, pt.MaPhieuTra DESC`,
      )
      .all() as any[];

    const detailStmt = db.prepare(
      `SELECT
        tr.MaChiTietTra,
        tr.MaPhieuTra,
        tr.MaChiTietMuon,
        ct.MaSach,
        s.TenSach,
        pm.NgayMuon,
        ct.HanTra,
        tr.TienPhat
       FROM CHITIETPHIEUTRA tr
       JOIN CHITIETPHIEUMUON ct ON ct.MaChiTietMuon = tr.MaChiTietMuon
       JOIN PHIEUMUON pm ON pm.MaPhieuMuon = ct.MaPhieuMuon
       JOIN SACH s ON s.MaSach = ct.MaSach
       WHERE tr.MaPhieuTra = ?`,
    );

    const enriched = await Promise.all(returns.map(async (pt) => ({
      ...pt,
      ChiTiet: ((await detailStmt.all(pt.MaPhieuTra)) as any[]).map((d) => ({
        ...d,
        SoNgayTraTre: Math.max(0, diffDaysIso(pt.NgayTra, d.HanTra)),
      })),
    })));
    res.json(enriched);
  },
);

const createReturnSchema = z.object({
  MaDocGia: z.string().trim().min(1, "Vui lòng chọn độc giả."),
  NgayTra: z.string().trim().optional(),
  MaChiTietMuonList: z
    .array(z.coerce.number().int().positive())
    .min(1, "Vui lòng chọn ít nhất 1 sách cần trả."),
});

router.post(
  "/phieutra",
  requireAuth,
  requirePermission("RETURN_PROCESS"),
  async (req: AuthenticatedRequest, res) => {
    const parsed = createReturnSchema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);

    const { MaDocGia, MaChiTietMuonList } = parsed.data;
    const ngayTra = parsed.data.NgayTra || todayIsoDate();
    if (!isValidIsoDate(ngayTra)) {
      res.status(400).json({ error: "Ngày trả không hợp lệ." });
      return;
    }

    try {
      const result = await db
        .transaction(async () => {
          const reader = await db
            .prepare("SELECT * FROM DOCGIA WHERE MaDocGia = ? FOR UPDATE")
            .get(MaDocGia) as any;
          if (!reader) throw new Error("Không tìm thấy độc giả.");

          const thamSo = await getThamSo();
          const finePerDay = Number(
            (thamSo as { TienPhatMoiNgay?: number }).TienPhatMoiNgay ?? 1000,
          );

          const uniqueIds = Array.from(new Set(MaChiTietMuonList));
          const itemsToReturn: {
            MaChiTietMuon: number;
            MaSach: string;
            MaBanSao: string | null;
            TenSach: string;
            NgayMuon: string;
            HanTra: string;
            SoNgayTraTre: number;
            TienPhat: number;
          }[] = [];

          let tongTienPhat = 0;

          for (const maCTM of uniqueIds) {
            const row = await db
              .prepare(
                `SELECT ct.MaChiTietMuon, ct.MaSach, ct.MaBanSao, s.TenSach, pm.MaDocGia, pm.NgayMuon, ct.HanTra,
                      tr.MaChiTietTra
               FROM CHITIETPHIEUMUON ct
               JOIN PHIEUMUON pm ON pm.MaPhieuMuon = ct.MaPhieuMuon
               JOIN SACH s ON s.MaSach = ct.MaSach
               LEFT JOIN CHITIETPHIEUTRA tr ON tr.MaChiTietMuon = ct.MaChiTietMuon
               WHERE ct.MaChiTietMuon = ?`,
              )
              .get(maCTM) as any;

            if (!row)
              throw new Error(`Không tìm thấy chi tiết mượn #${maCTM}.`);
            if (row.MaDocGia !== MaDocGia) {
              throw new Error(
                `Sách "${row.TenSach}" không thuộc phiếu mượn của độc giả này.`,
              );
            }
            if (row.MaChiTietTra !== null) {
              throw new Error(`Sách "${row.TenSach}" đã được trả trước đó.`);
            }
            if (diffDaysIso(ngayTra, row.NgayMuon) < 0) {
              throw new Error(
                `Ngày trả (${ngayTra}) không được nhỏ hơn ngày mượn (${row.NgayMuon}) của sách "${row.TenSach}".`,
              );
            }

            const { soNgayTraTre, tienPhat } = calculateReturnFine(
              row.HanTra,
              ngayTra,
              finePerDay,
            );
            tongTienPhat += tienPhat;
            itemsToReturn.push({
              MaChiTietMuon: row.MaChiTietMuon,
              MaSach: row.MaSach,
              MaBanSao: row.MaBanSao ?? null,
              TenSach: row.TenSach,
              NgayMuon: row.NgayMuon,
              HanTra: row.HanTra,
              SoNgayTraTre: soNgayTraTre,
              TienPhat: tienPhat,
            });
          }

          const maPhieuTra = await generateNextId("PHIEUTRA", "MaPhieuTra", "PT");
          await db.prepare(
            "INSERT INTO PHIEUTRA (MaPhieuTra, MaDocGia, NgayTra, TongTienPhat) VALUES (?, ?, ?, ?)",
          ).run(maPhieuTra, MaDocGia, ngayTra, tongTienPhat);

          const insertCTPT = db.prepare(
            "INSERT INTO CHITIETPHIEUTRA (MaPhieuTra, MaChiTietMuon, TienPhat) VALUES (?, ?, ?)",
          );
          const findBorrowedCopy = db.prepare(
            "SELECT MaBanSao, MaCN FROM BANSAO WHERE MaSach = ? AND TinhTrang = 'Đang mượn' LIMIT 1",
          );
          const findBorrowedCopyById = db.prepare(
            "SELECT MaBanSao, MaCN FROM BANSAO WHERE MaBanSao = ? AND TinhTrang = 'Đang mượn'",
          );
          const markCopyReady = db.prepare(
            "UPDATE BANSAO SET TinhTrang = 'Sẵn sàng' WHERE MaBanSao = ?",
          );
          const logReturnCopyHist = db.prepare(
            `INSERT INTO LICHSUTRANGTHAIBANSAO (MaBanSao, TrangThaiCu, TrangThaiMoi, ChiNhanhCu, ChiNhanhMoi, ThoiGian, NguoiThucHien, LyDo)
           VALUES (?, 'Đang mượn', 'Sẵn sàng', ?, ?, ?, ?, ?)`,
          );
          await lockTitles(itemsToReturn.map(item => item.MaSach));
          for (const item of itemsToReturn) {
            await insertCTPT.run(maPhieuTra, item.MaChiTietMuon, item.TienPhat);
            const borrowedCopy = (item.MaBanSao
              ? await findBorrowedCopyById.get(item.MaBanSao)
              : await findBorrowedCopy.get(item.MaSach)) as
              | { MaBanSao: string; MaCN: string }
              | undefined;
            if (borrowedCopy) {
              await markCopyReady.run(borrowedCopy.MaBanSao);
              await logReturnCopyHist.run(
                borrowedCopy.MaBanSao,
                borrowedCopy.MaCN,
                borrowedCopy.MaCN,
                new Date().toISOString(),
                req.user!.TenDangNhap,
                `Nhận trả theo phiếu ${maPhieuTra}`,
              );
            }
          }

          const heldReservations: Array<{ MaSach: string; HoTenDocGia: string }> = [];
          for (const MaSach of new Set(itemsToReturn.map(item => item.MaSach))) {
            const { promoted } = await syncReservations(MaSach);
            for (const row of promoted) heldReservations.push({ MaSach, HoTenDocGia: row.HoTenDocGia });
          }

          // Accumulate fine into DOCGIA.TongNo in the same ACID transaction
          const newTongNo = reader.TongNo + tongTienPhat;
          await db.prepare("UPDATE DOCGIA SET TongNo = ? WHERE MaDocGia = ?").run(
            newTongNo,
            MaDocGia,
          );

          await writeAuditLog({
            MaTaiKhoan: req.user!.MaTaiKhoan,
            TenDangNhap: req.user!.TenDangNhap,
            VaiTro: req.user!.VaiTro,
            HanhDong: "LAP_PHIEU_TRA",
            BangTacDong: "PHIEUTRA",
            ChiTiet: `Nhận trả ${itemsToReturn.length} sách (${maPhieuTra}) từ ${reader.HoTen} (${MaDocGia}). Tiền phạt kỳ này: ${tongTienPhat.toLocaleString("vi-VN")} ₫; Tổng nợ mới: ${newTongNo.toLocaleString("vi-VN")} ₫.`,
          });

          return {
            MaPhieuTra: maPhieuTra,
            MaDocGia,
            HoTenDocGia: reader.HoTen,
            NgayTra: ngayTra,
            TongTienPhat: tongTienPhat,
            TongNoMoi: newTongNo,
            ChiTiet: itemsToReturn,
            HeldReservations: heldReservations,
          };
        })
        .immediate();

      res.status(201).json(result);
    } catch (err: any) {
      res
        .status(400)
        .json({ error: err?.message || "Không thể lập phiếu trả sách." });
    }
  },
);

/* ===========================
 * BM6: PHIEUTHUTIENPHAT (THU TIỀN PHẠT)
 * =========================== */

router.get(
  "/phieuthu",
  requireAuth,
  requirePermission("FINANCE_COLLECT", "FINANCE_RECONCILE"),
  async (_req, res) => {
    const rows = await db
      .prepare(
        `SELECT p.*, dg.HoTen AS HoTenDocGia
         FROM PHIEUTHUTIENPHAT p
         JOIN DOCGIA dg ON dg.MaDocGia = p.MaDocGia
         ORDER BY p.NgayThu DESC, p.MaPhieuThu DESC`,
      )
      .all();
    res.json(rows);
  },
);

const createFineReceiptSchema = z.object({
  MaDocGia: z.string().trim().min(1, "Vui lòng chọn độc giả."),
  NgayThu: z.string().trim().optional(),
  SoTienThu: z.coerce.number().positive("Số tiền thu phải lớn hơn 0."),
  MaPhieuTra: z.string().trim().optional().nullable(),
  LyDoPhat: z.string().trim().min(1).max(255),
});

router.post(
  "/phieuthu",
  requireAuth,
  requirePermission("FINANCE_COLLECT"),
  async (req: AuthenticatedRequest, res) => {
    const parsed = createFineReceiptSchema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);

    const { MaDocGia, SoTienThu } = parsed.data;
    const maPhieuTra = parsed.data.MaPhieuTra?.trim() || null;
    const lyDoPhat = parsed.data.LyDoPhat;
    const nguoiLapPhieu = req.user!.HoTen || req.user!.TenDangNhap;
    const ngayThu = parsed.data.NgayThu || todayIsoDate();
    if (!isValidIsoDate(ngayThu)) {
      res.status(400).json({ error: "Ngày thu không hợp lệ." });
      return;
    }

    try {
      const result = await db
        .transaction(async () => {
          const reader = await db
            .prepare("SELECT * FROM DOCGIA WHERE MaDocGia = ? FOR UPDATE")
            .get(MaDocGia) as any;
          if (!reader) throw new Error("Không tìm thấy độc giả.");

          if (maPhieuTra && !await db.prepare(
            "SELECT 1 FROM PHIEUTRA WHERE MaPhieuTra = ? AND MaDocGia = ? FOR KEY SHARE",
          ).get(maPhieuTra, MaDocGia)) throw new Error("Phiếu trả không thuộc độc giả này.");

          const check = validateFinePayment(reader.TongNo, SoTienThu);
          if (!check.valid || check.conLai === undefined) {
            throw new Error(check.error);
          }

          const maPhieuThu = await generateNextId(
            "PHIEUTHUTIENPHAT",
            "MaPhieuThu",
            "PTH",
          );
          await db.prepare(
            `INSERT INTO PHIEUTHUTIENPHAT (MaPhieuThu, MaDocGia, NgayThu, TongNoTruocThu, SoTienThu, ConLai, MaPhieuTra, LyDoPhat, NguoiLapPhieu)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          ).run(
            maPhieuThu,
            MaDocGia,
            ngayThu,
            reader.TongNo,
            SoTienThu,
            check.conLai,
            maPhieuTra,
            lyDoPhat,
            nguoiLapPhieu,
          );

          await db.prepare("UPDATE DOCGIA SET TongNo = ? WHERE MaDocGia = ?").run(
            check.conLai,
            MaDocGia,
          );

          await writeAuditLog({
            MaTaiKhoan: req.user!.MaTaiKhoan,
            TenDangNhap: req.user!.TenDangNhap,
            VaiTro: req.user!.VaiTro,
            HanhDong: "THU_TIEN_PHAT",
            BangTacDong: "PHIEUTHUTIENPHAT",
            ChiTiet: `Lập phiếu thu ${maPhieuThu} cho ${reader.HoTen} (${MaDocGia}): thu ${SoTienThu.toLocaleString("vi-VN")} ₫, còn lại ${check.conLai.toLocaleString("vi-VN")} ₫.`,
          });

          return {
            MaPhieuThu: maPhieuThu,
            MaDocGia,
            HoTenDocGia: reader.HoTen,
            MaPhieuTra: maPhieuTra,
            LyDoPhat: lyDoPhat,
            NguoiLapPhieu: nguoiLapPhieu,
            NgayThu: ngayThu,
            TongNoTruocThu: reader.TongNo,
            SoTienThu,
            ConLai: check.conLai,
          };
        })
        .immediate();

      res.status(201).json(result);
    } catch (err: any) {
      res
        .status(400)
        .json({ error: err?.message || "Không thể lập phiếu thu tiền phạt." });
    }
  },
);
