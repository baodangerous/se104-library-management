import { requirePermission } from "../../middleware/auth";
import { lockTitles, syncReservations } from "../../shared/reservation-queue";
import { createAsyncRouter } from "../../database/postgres";
import bcrypt from "bcryptjs";
import { z } from "zod";
import {
  addDaysIso,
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
        COALESCE((
          SELECT json_agg(json_build_object(
            'MaLichSuGiaHan', gh.MaLichSuGiaHan,
            'NgayGiaHan', gh.NgayGiaHan,
            'HanTraCu', gh.HanTraCu,
            'HanTraMoi', gh.HanTraMoi,
            'SoLanGiaHan', gh.SoLanGiaHan
          ) ORDER BY gh.NgayGiaHan ASC, gh.MaLichSuGiaHan ASC)
          FROM LICHSUGIAHAN gh WHERE gh.MaChiTietMuon = ct.MaChiTietMuon
        ), '[]'::json) AS LichSuGiaHan,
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
            TenSach: string;
            TinhTrang: "Có sẵn";
          }[] = [];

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
            for (let index = 0; index < quantity; index += 1) {
              requestedBooks.push({
                MaSach: found.MaSach,
                TenSach: found.TenSach,
                TinhTrang: "Có sẵn",
              });
            }
            const stockUpdate = await db.prepare(
              "UPDATE SOLUONGSACH SET SoLuong = SoLuong - ? WHERE MaSach = ? AND SoLuong >= ?",
            ).run(quantity, maSach, quantity);
            if (stockUpdate.changes === 0) {
              throw Object.assign(new Error(`Sách "${found.TenSach}" không còn đủ số lượng.`), { code: "NOT_AVAILABLE" });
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
          for (const book of requestedBooks) {
            await insertDetail.run(maPhieuMuon, book.MaSach, null, check.hanTra);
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

const updateLoanSchema = z.object({
  MaDocGia: z.string().trim().min(1),
  NgayMuon: z.string().trim(),
  MaSachList: z.array(z.string().trim().min(1)).min(1),
});

router.put("/phieumuon/:maPhieuMuon", requireAuth, requirePermission("LOAN_CREATE"), async (req: AuthenticatedRequest, res) => {
  const parsed = updateLoanSchema.safeParse(req.body);
  if (!parsed.success) return sendZodError(res, parsed.error);
  const { MaDocGia, NgayMuon, MaSachList } = parsed.data;
  if (!isValidIsoDate(NgayMuon)) return res.status(400).json({ message: "Ngày mượn không hợp lệ." });
  const counts = new Map<string, number>();
  for (const id of MaSachList) counts.set(id, (counts.get(id) ?? 0) + 1);
  try {
    const result = await db.transaction(async () => {
      const loan = await db.prepare("SELECT * FROM PHIEUMUON WHERE MaPhieuMuon = ? FOR UPDATE").get(req.params.maPhieuMuon) as { MaPhieuMuon: string; MaDocGia: string; NgayMuon: string } | undefined;
      if (!loan) return { error: "Không tìm thấy phiếu mượn.", status: 404 };
      const reader = await db.prepare("SELECT * FROM DOCGIA WHERE MaDocGia = ? FOR UPDATE").get(MaDocGia) as { MaDocGia: string; HoTen: string } | undefined;
      if (!reader) return { error: "Không tìm thấy độc giả.", status: 404 };
      const card = await db.prepare("SELECT 1 FROM THETHUVIEN WHERE MaDocGia = ? AND TrangThai = 'Đang dùng' AND NgayHetHan >= ? LIMIT 1").get(MaDocGia, NgayMuon);
      if (!card) return { error: "Độc giả cần có thẻ còn hiệu lực tại ngày mượn.", status: 409 };
      const params = await getThamSo();
      const HanTra = addDaysIso(NgayMuon, params.SoNgayMuonToiDa);
      const existing = await db.prepare(
        `SELECT ct.MaChiTietMuon, ct.MaSach, ct.HanTra, tr.MaChiTietTra, tr.MaPhieuTra, tr.TienPhat, pt.NgayTra, pt.MaDocGia AS MaDocGiaTra
         FROM CHITIETPHIEUMUON ct LEFT JOIN CHITIETPHIEUTRA tr ON tr.MaChiTietMuon = ct.MaChiTietMuon
         LEFT JOIN PHIEUTRA pt ON pt.MaPhieuTra = tr.MaPhieuTra WHERE ct.MaPhieuMuon = ? FOR UPDATE OF ct`,
      ).all(loan.MaPhieuMuon) as Array<{ MaChiTietMuon: number; MaSach: string; HanTra: string; MaChiTietTra: number | null; MaPhieuTra: string | null; TienPhat: number | null; NgayTra: string | null; MaDocGiaTra: string | null }>;
      const affectedTitles = [...new Set([...existing.map((item) => item.MaSach), ...counts.keys()])];
      await lockTitles(affectedTitles);
      for (const item of existing.filter((entry) => entry.MaChiTietTra && entry.MaPhieuTra)) {
        if ((item.NgayTra ?? "") < NgayMuon) throw new Error("Ngày mượn mới không thể sau ngày trả của sách.");
        if (item.MaPhieuTra && await db.prepare("SELECT 1 FROM PHIEUTHUTIENPHAT WHERE MaPhieuTra = ? LIMIT 1").get(item.MaPhieuTra)) {
          throw new Error("Phiếu trả liên quan đã có phiếu thu tiền phạt. Không thể sửa ngày mượn của phiếu này.");
        }
      }
      if (MaDocGia !== loan.MaDocGia) {
        const returnIds = [...new Set(existing.flatMap((item) => item.MaPhieuTra ? [item.MaPhieuTra] : []))];
        if (returnIds.length) {
          const oldReader = await db.prepare("SELECT MaDocGia FROM DOCGIA WHERE MaDocGia = ? FOR UPDATE").get(loan.MaDocGia);
          if (!oldReader) throw new Error("Không tìm thấy độc giả hiện tại của phiếu.");
          for (const returnId of returnIds) {
            const otherLoans = await db.prepare(
              `SELECT COUNT(*)::int AS count FROM CHITIETPHIEUTRA tr
               JOIN CHITIETPHIEUMUON ct ON ct.MaChiTietMuon = tr.MaChiTietMuon
               WHERE tr.MaPhieuTra = ? AND ct.MaPhieuMuon <> ?`,
            ).get(returnId, loan.MaPhieuMuon) as { count: number };
            if (otherLoans.count > 0) throw new Error("Không thể đổi độc giả vì phiếu trả liên quan còn chứa sách của phiếu mượn khác.");
            const relatedReturn = await db.prepare("SELECT TongTienPhat FROM PHIEUTRA WHERE MaPhieuTra = ? FOR UPDATE").get(returnId) as { TongTienPhat: number } | undefined;
            if (!relatedReturn) continue;
            await db.prepare("UPDATE DOCGIA SET TongNo = GREATEST(0, TongNo - ?) WHERE MaDocGia = ?").run(relatedReturn.TongTienPhat, loan.MaDocGia);
            await db.prepare("UPDATE DOCGIA SET TongNo = TongNo + ? WHERE MaDocGia = ?").run(relatedReturn.TongTienPhat, MaDocGia);
            await db.prepare("UPDATE PHIEUTRA SET MaDocGia = ? WHERE MaPhieuTra = ?").run(MaDocGia, returnId);
          }
        }
      }
      const remaining = new Map(counts);
      const returnedTotals = new Map<string, number>();
      for (const item of existing) {
        const wanted = remaining.get(item.MaSach) ?? 0;
        if (wanted > 0) {
          remaining.set(item.MaSach, wanted - 1);
          await db.prepare("UPDATE CHITIETPHIEUMUON SET HanTra = ? WHERE MaChiTietMuon = ?").run(HanTra, item.MaChiTietMuon);
          if (item.MaChiTietTra) {
            const fine = calculateReturnFine(HanTra, item.NgayTra!, Number((params as { TienPhatMoiNgay?: number }).TienPhatMoiNgay ?? 1000)).tienPhat;
            await db.prepare("UPDATE CHITIETPHIEUTRA SET TienPhat = ? WHERE MaChiTietTra = ?").run(fine, item.MaChiTietTra);
            returnedTotals.set(item.MaPhieuTra!, (returnedTotals.get(item.MaPhieuTra!) ?? 0) + fine - Number(item.TienPhat ?? 0));
          }
          continue;
        }
        if (item.MaChiTietTra) {
          if (await db.prepare("SELECT 1 FROM PHIEUTHUTIENPHAT WHERE MaPhieuTra = ? LIMIT 1").get(item.MaPhieuTra)) {
            throw new Error("Phiếu trả liên quan đã có phiếu thu tiền phạt. Không thể bỏ sách này khỏi phiếu mượn.");
          }
          const stock = await db.prepare("UPDATE SOLUONGSACH SET SoLuong = SoLuong - 1 WHERE MaSach = ? AND SoLuong > 0").run(item.MaSach);
          if (!stock.changes) throw new Error(`Không thể thu hồi sách ${item.MaSach} vì không còn bản sẵn có.`);
          await db.prepare("DELETE FROM CHITIETPHIEUTRA WHERE MaChiTietTra = ?").run(item.MaChiTietTra);
          const priorFine = Number(item.TienPhat ?? 0);
          returnedTotals.set(item.MaPhieuTra!, (returnedTotals.get(item.MaPhieuTra!) ?? 0) - priorFine);
        } else {
          await db.prepare("UPDATE SOLUONGSACH SET SoLuong = SoLuong + 1 WHERE MaSach = ?").run(item.MaSach);
        }
        await db.prepare("DELETE FROM CHITIETPHIEUMUON WHERE MaChiTietMuon = ?").run(item.MaChiTietMuon);
      }
      for (const [maPhieuTra, delta] of returnedTotals) {
        const receipt = await db.prepare("SELECT MaDocGia FROM PHIEUTRA WHERE MaPhieuTra = ? FOR UPDATE").get(maPhieuTra) as { MaDocGia: string } | undefined;
        if (!receipt) continue;
        await db.prepare("UPDATE DOCGIA SET TongNo = GREATEST(0, TongNo + ?) WHERE MaDocGia = ?").run(delta, receipt.MaDocGia);
        const total = await db.prepare("SELECT COALESCE(SUM(TienPhat),0)::int AS total, COUNT(*)::int AS count FROM CHITIETPHIEUTRA WHERE MaPhieuTra = ?").get(maPhieuTra) as { total: number; count: number };
        if (total.count === 0) await db.prepare("DELETE FROM PHIEUTRA WHERE MaPhieuTra = ?").run(maPhieuTra);
        else await db.prepare("UPDATE PHIEUTRA SET TongTienPhat = ? WHERE MaPhieuTra = ?").run(total.total, maPhieuTra);
      }
      for (const [maSach, quantity] of remaining) {
        if (quantity <= 0) continue;
        const stock = await db.prepare("UPDATE SOLUONGSACH SET SoLuong = SoLuong - ? WHERE MaSach = ? AND SoLuong >= ?").run(quantity, maSach, quantity);
        if (!stock.changes) throw new Error(`Không đủ số lượng sách ${maSach} để cập nhật phiếu.`);
        for (let i = 0; i < quantity; i += 1) await db.prepare("INSERT INTO CHITIETPHIEUMUON (MaPhieuMuon, MaSach, HanTra) VALUES (?, ?, ?)").run(loan.MaPhieuMuon, maSach, HanTra);
      }
      await db.prepare("UPDATE PHIEUMUON SET MaDocGia = ?, NgayMuon = ? WHERE MaPhieuMuon = ?").run(MaDocGia, NgayMuon, loan.MaPhieuMuon);
      await writeAuditLog({ MaTaiKhoan: req.user!.MaTaiKhoan, TenDangNhap: req.user!.TenDangNhap, VaiTro: req.user!.VaiTro, HanhDong: "SUA_PHIEU_MUON", BangTacDong: "PHIEUMUON", ChiTiet: `Cập nhật phiếu ${loan.MaPhieuMuon}: độc giả ${MaDocGia}, ngày ${NgayMuon}, ${MaSachList.length} quyển.` });
      return { success: true };
    }).immediate();
    if ("error" in result) return res.status(result.status ?? 409).json({ message: result.error });
    res.json(result);
  } catch (err) {
    res.status(409).json({ message: err instanceof Error ? err.message : "Không thể cập nhật phiếu mượn." });
  }
});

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
                `SELECT ct.MaChiTietMuon, ct.MaSach, s.TenSach, pm.MaDocGia, pm.NgayMuon, ct.HanTra,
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
          await lockTitles(itemsToReturn.map(item => item.MaSach));
          for (const item of itemsToReturn) {
            await insertCTPT.run(maPhieuTra, item.MaChiTietMuon, item.TienPhat);
            await db.prepare(
              "UPDATE SOLUONGSACH SET SoLuong = SoLuong + 1 WHERE MaSach = ?",
            ).run(item.MaSach);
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

const updateReturnSchema = z.object({
  MaDocGia: z.string().trim().min(1),
  NgayTra: z.string().trim(),
  MaChiTietMuonList: z.array(z.coerce.number().int().positive()).min(1),
});

router.put("/phieutra/:maPhieuTra", requireAuth, requirePermission("RETURN_PROCESS"), async (req: AuthenticatedRequest, res) => {
  const parsed = updateReturnSchema.safeParse(req.body);
  if (!parsed.success) return sendZodError(res, parsed.error);
  const { MaDocGia, NgayTra, MaChiTietMuonList } = parsed.data;
  if (!isValidIsoDate(NgayTra)) return res.status(400).json({ message: "Ngày trả không hợp lệ." });
  const selected = [...new Set(MaChiTietMuonList)];
  try {
    const result = await db.transaction(async () => {
      const slip = await db.prepare("SELECT * FROM PHIEUTRA WHERE MaPhieuTra = ? FOR UPDATE").get(req.params.maPhieuTra) as { MaPhieuTra: string; MaDocGia: string; TongTienPhat: number } | undefined;
      if (!slip) return { error: "Không tìm thấy phiếu trả.", status: 404 };
      if (await db.prepare("SELECT 1 FROM PHIEUTHUTIENPHAT WHERE MaPhieuTra = ? LIMIT 1").get(slip.MaPhieuTra)) {
        return { error: "Phiếu trả đã liên kết với phiếu thu tiền phạt nên không thể chỉnh sửa.", status: 409 };
      }
      const oldReader = await db.prepare("SELECT * FROM DOCGIA WHERE MaDocGia = ? FOR UPDATE").get(slip.MaDocGia) as { MaDocGia: string } | undefined;
      const nextReader = MaDocGia === slip.MaDocGia ? oldReader : await db.prepare("SELECT * FROM DOCGIA WHERE MaDocGia = ? FOR UPDATE").get(MaDocGia) as { MaDocGia: string } | undefined;
      if (!oldReader || !nextReader) return { error: "Không tìm thấy độc giả.", status: 404 };
      const oldItems = await db.prepare(
        `SELECT tr.MaChiTietTra, tr.MaChiTietMuon, tr.TienPhat, ct.MaSach, pm.MaDocGia
         FROM CHITIETPHIEUTRA tr JOIN CHITIETPHIEUMUON ct ON ct.MaChiTietMuon = tr.MaChiTietMuon
         JOIN PHIEUMUON pm ON pm.MaPhieuMuon = ct.MaPhieuMuon WHERE tr.MaPhieuTra = ? FOR UPDATE OF tr`,
      ).all(slip.MaPhieuTra) as Array<{ MaChiTietTra: number; MaChiTietMuon: number; TienPhat: number; MaSach: string; MaDocGia: string }>;
      const oldById = new Map(oldItems.map((item) => [item.MaChiTietMuon, item]));
      const rows = await db.prepare(
        `SELECT ct.MaChiTietMuon, ct.MaSach, ct.HanTra, pm.NgayMuon, pm.MaDocGia,
                tr.MaChiTietTra, tr.MaPhieuTra
         FROM CHITIETPHIEUMUON ct JOIN PHIEUMUON pm ON pm.MaPhieuMuon = ct.MaPhieuMuon
         LEFT JOIN CHITIETPHIEUTRA tr ON tr.MaChiTietMuon = ct.MaChiTietMuon
         WHERE ct.MaChiTietMuon = ANY(?) FOR UPDATE OF ct`,
      ).all(selected) as Array<{ MaChiTietMuon: number; MaSach: string; HanTra: string; NgayMuon: string; MaDocGia: string; MaChiTietTra: number | null; MaPhieuTra: string | null }>;
      if (rows.length !== selected.length) return { error: "Một số sách không còn tồn tại. Hãy tải lại phiếu.", status: 409 };
      for (const item of rows) {
        if (item.MaDocGia !== MaDocGia) return { error: "Sách được chọn không thuộc độc giả trên phiếu trả.", status: 400 };
        if (item.MaChiTietTra && item.MaPhieuTra !== slip.MaPhieuTra) return { error: "Một sách đã được ghi nhận ở phiếu trả khác.", status: 409 };
        if (diffDaysIso(NgayTra, item.NgayMuon) < 0) return { error: `Ngày trả không thể trước ngày mượn sách ${item.MaSach}.`, status: 400 };
      }
      const titles = [...new Set([...oldItems.map((item) => item.MaSach), ...rows.map((item) => item.MaSach)])];
      await lockTitles(titles);
      const selectedSet = new Set(selected);
      const removed = oldItems.filter((item) => !selectedSet.has(item.MaChiTietMuon));
      for (const item of removed) {
        const stock = await db.prepare("UPDATE SOLUONGSACH SET SoLuong = SoLuong - 1 WHERE MaSach = ? AND SoLuong > 0").run(item.MaSach);
        if (!stock.changes) throw new Error(`Không thể bỏ ${item.MaSach} khỏi phiếu: không còn bản sẵn có để thu hồi.`);
        await db.prepare("DELETE FROM CHITIETPHIEUTRA WHERE MaChiTietTra = ?").run(item.MaChiTietTra);
      }
      const finePerDay = Number(((await getThamSo()) as { TienPhatMoiNgay?: number }).TienPhatMoiNgay ?? 1000);
      let totalFine = 0;
      for (const item of rows) {
        const fine = calculateReturnFine(item.HanTra, NgayTra, finePerDay).tienPhat;
        totalFine += fine;
        if (oldById.has(item.MaChiTietMuon)) {
          await db.prepare("UPDATE CHITIETPHIEUTRA SET TienPhat = ? WHERE MaChiTietTra = ?").run(fine, oldById.get(item.MaChiTietMuon)!.MaChiTietTra);
        } else {
          await db.prepare("INSERT INTO CHITIETPHIEUTRA (MaPhieuTra, MaChiTietMuon, TienPhat) VALUES (?, ?, ?)").run(slip.MaPhieuTra, item.MaChiTietMuon, fine);
          await db.prepare("UPDATE SOLUONGSACH SET SoLuong = SoLuong + 1 WHERE MaSach = ?").run(item.MaSach);
        }
      }
      await db.prepare("UPDATE PHIEUTRA SET MaDocGia = ?, NgayTra = ?, TongTienPhat = ? WHERE MaPhieuTra = ?").run(MaDocGia, NgayTra, totalFine, slip.MaPhieuTra);
      if (MaDocGia === slip.MaDocGia) {
        await db.prepare("UPDATE DOCGIA SET TongNo = GREATEST(0, TongNo - ? + ?) WHERE MaDocGia = ?").run(slip.TongTienPhat, totalFine, MaDocGia);
      } else {
        await db.prepare("UPDATE DOCGIA SET TongNo = GREATEST(0, TongNo - ?) WHERE MaDocGia = ?").run(slip.TongTienPhat, slip.MaDocGia);
        await db.prepare("UPDATE DOCGIA SET TongNo = TongNo + ? WHERE MaDocGia = ?").run(totalFine, MaDocGia);
      }
      for (const MaSach of new Set(rows.map((item) => item.MaSach))) await syncReservations(MaSach);
      await writeAuditLog({ MaTaiKhoan: req.user!.MaTaiKhoan, TenDangNhap: req.user!.TenDangNhap, VaiTro: req.user!.VaiTro, HanhDong: "SUA_PHIEU_TRA", BangTacDong: "PHIEUTRA", ChiTiet: `Cập nhật phiếu ${slip.MaPhieuTra}: độc giả ${MaDocGia}, ngày ${NgayTra}, ${selected.length} quyển, phạt ${totalFine}.` });
      return { success: true, MaPhieuTra: slip.MaPhieuTra, TongTienPhat: totalFine };
    }).immediate();
    if ("error" in result) return res.status(result.status ?? 409).json({ message: result.error });
    res.json(result);
  } catch (err) {
    res.status(409).json({ message: err instanceof Error ? err.message : "Không thể cập nhật phiếu trả." });
  }
});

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
