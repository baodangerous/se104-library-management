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
  requireRole,
  signToken,
  type AuthenticatedRequest,
} from "../../middleware/auth";
import { db, generateNextId, writeAuditLog } from "../../database/legacy-db";
import { getThamSo, getBooksWithStatus, sendZodError } from "../../shared/route-utils";

export const router = createAsyncRouter();
/* ===========================
 * BM1: LOAIDOCGIA & DOCGIA
 * =========================== */

router.get("/loaidocgia", requireAuth, async (_req, res) => {
  const rows = await db
    .prepare("SELECT * FROM LOAIDOCGIA ORDER BY MaLoaiDocGia ASC")
    .all();
  res.json(rows);
});

router.get(
  "/docgia",
  requireAuth,
  requireRole("ADMIN", "LIBRARIAN"),
  async (req, res) => {
    const today = todayIsoDate();
    const q =
      typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";
    const loai = typeof req.query.loai === "string" ? req.query.loai : "ALL";

    let rows = await db
      .prepare(
        `SELECT
          dg.*,
          ldg.TenLoaiDocGia,
          (
            SELECT COUNT(*)
            FROM CHITIETPHIEUMUON ct
            JOIN PHIEUMUON pm ON pm.MaPhieuMuon = ct.MaPhieuMuon
            LEFT JOIN CHITIETPHIEUTRA tr ON tr.MaChiTietMuon = ct.MaChiTietMuon
            WHERE pm.MaDocGia = dg.MaDocGia AND tr.MaChiTietTra IS NULL
          ) AS SoSachDangMuon,
          (
            SELECT COUNT(*)
            FROM CHITIETPHIEUMUON ct
            JOIN PHIEUMUON pm ON pm.MaPhieuMuon = ct.MaPhieuMuon
            LEFT JOIN CHITIETPHIEUTRA tr ON tr.MaChiTietMuon = ct.MaChiTietMuon
            WHERE pm.MaDocGia = dg.MaDocGia AND tr.MaChiTietTra IS NULL AND ct.HanTra < ?
          ) AS SoSachQuaHan
        FROM DOCGIA dg
        JOIN LOAIDOCGIA ldg ON ldg.MaLoaiDocGia = dg.MaLoaiDocGia
        ORDER BY dg.MaDocGia ASC`,
      )
      .all(today) as any[];

    if (q) {
      rows = rows.filter(
        (r) =>
          r.MaDocGia.toLowerCase().includes(q) ||
          r.HoTen.toLowerCase().includes(q) ||
          r.Email.toLowerCase().includes(q) ||
          r.DiaChi.toLowerCase().includes(q),
      );
    }
    if (loai && loai !== "ALL") {
      rows = rows.filter((r) => r.MaLoaiDocGia === loai);
    }
    res.json(rows);
  },
);

const readerBodySchema = z.object({
  MaTaiKhoan: z.number().int().positive().optional(),
  HoTen: z.string().trim().min(2, "Họ tên độc giả phải có ít nhất 2 ký tự."),
  MaLoaiDocGia: z.string().trim().min(1, "Vui lòng chọn loại độc giả."),
  NgaySinh: z.string().trim(),
  DiaChi: z.string().trim().min(2, "Vui lòng nhập địa chỉ."),
  Email: z.string().trim().email("Email không đúng định dạng."),
  NgayLapThe: z.string().trim().optional(),
});

router.post(
  "/docgia",
  requireAuth,
  requireRole("ADMIN", "LIBRARIAN"),
  async (req: AuthenticatedRequest, res) => {
    const parsed = readerBodySchema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);

    const data = parsed.data;
    if (!data.MaTaiKhoan) {
      res.status(400).json({ error: "Vui lòng chọn tài khoản đã đăng ký để lập thẻ độc giả." });
      return;
    }
    const ngayLapThe = data.NgayLapThe || todayIsoDate();
    const loaiExists = await db
      .prepare("SELECT 1 FROM LOAIDOCGIA WHERE MaLoaiDocGia = ?")
      .get(data.MaLoaiDocGia);
    if (!loaiExists) {
      res.status(400).json({ error: "Loại độc giả không tồn tại." });
      return;
    }

    const thamSo = await getThamSo();
    const check = validateReaderCard(data.NgaySinh, ngayLapThe, thamSo);
    if (!check.valid || !check.ngayHetHan) {
      res.status(400).json({ error: check.error });
      return;
    }

    const linkedReader = await db.transaction(async () => {
      await db.prepare("SELECT pg_advisory_xact_lock(hashtext(?))").get("reader-card-id-generation");
      const account = await db.prepare(
        `SELECT MaTaiKhoan, HoTen, Email, MaDocGia FROM TAIKHOAN
         WHERE MaTaiKhoan = ? AND VaiTro = 'READER' FOR UPDATE`,
      ).get(data.MaTaiKhoan) as { MaTaiKhoan: number; HoTen: string; Email: string; MaDocGia: string | null } | undefined;
      if (!account || account.MaDocGia || !account.Email) {
        return undefined;
      }
      const maDocGia = await generateNextId("DOCGIA", "MaDocGia", "DG");
      await db.prepare(
        `INSERT INTO DOCGIA (MaDocGia, HoTen, MaLoaiDocGia, NgaySinh, DiaChi, Email, NgayLapThe, NgayHetHan, TongNo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`,
      ).run(maDocGia, account.HoTen, data.MaLoaiDocGia, data.NgaySinh, data.DiaChi, account.Email, ngayLapThe, check.ngayHetHan);
      await db.prepare(
        `INSERT INTO THETHUVIEN (MaThe, MaDocGia, NgayLap, NgayHetHan, TrangThai, LyDoKhoa)
         VALUES (?, ?, ?, ?, 'Đang dùng', NULL)`,
      ).run(`TV-${maDocGia}`, maDocGia, ngayLapThe, check.ngayHetHan);
      const linked = await db.prepare(
        "UPDATE TAIKHOAN SET MaDocGia = ? WHERE MaTaiKhoan = ? AND VaiTro = 'READER' AND MaDocGia IS NULL",
      ).run(maDocGia, account.MaTaiKhoan);
      if (linked.changes !== 1) throw new Error("Không thể liên kết thẻ với tài khoản đã chọn.");
      return { maDocGia, account };
    })();
    if (!linkedReader) {
      res.status(409).json({ error: "Tài khoản không còn trong danh sách chờ lập thẻ." });
      return;
    }
    const { maDocGia, account } = linkedReader;

    await writeAuditLog({
      MaTaiKhoan: req.user!.MaTaiKhoan,
      TenDangNhap: req.user!.TenDangNhap,
      VaiTro: req.user!.VaiTro,
      HanhDong: "LAP_THE_DOC_GIA",
      BangTacDong: "DOCGIA",
      ChiTiet: `Lập thẻ độc giả ${maDocGia} – ${account.HoTen}; liên kết tài khoản ${account.Email} (Hết hạn: ${check.ngayHetHan}).`,
    });

    const created = await db
      .prepare(
        `SELECT dg.*, ldg.TenLoaiDocGia FROM DOCGIA dg
         JOIN LOAIDOCGIA ldg ON ldg.MaLoaiDocGia = dg.MaLoaiDocGia
         WHERE dg.MaDocGia = ?`,
      )
      .get(maDocGia);
    res.status(201).json(created);
  },
);

router.put(
  "/docgia/:id",
  requireAuth,
  requireRole("ADMIN", "LIBRARIAN"),
  async (req: AuthenticatedRequest, res) => {
    const id = req.params.id;
    const existing = await db
      .prepare("SELECT * FROM DOCGIA WHERE MaDocGia = ?")
      .get(id) as any;
    if (!existing) {
      res.status(404).json({ error: "Không tìm thấy độc giả." });
      return;
    }

    const parsed = readerBodySchema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);
    const data = parsed.data;
    const thamSo = await getThamSo();

    // Validate age at original NgayLapThe; preserve existing NgayHetHan unless NgayLapThe changed
    const ngayLapThe = data.NgayLapThe || existing.NgayLapThe;
    const check = validateReaderCard(data.NgaySinh, ngayLapThe, thamSo);
    if (!check.valid || !check.ngayHetHan) {
      res.status(400).json({ error: check.error });
      return;
    }
    const ngayHetHan =
      ngayLapThe === existing.NgayLapThe
        ? existing.NgayHetHan
        : check.ngayHetHan;

    await db.prepare(
      `UPDATE DOCGIA
       SET HoTen = ?, MaLoaiDocGia = ?, NgaySinh = ?, DiaChi = ?, Email = ?, NgayLapThe = ?, NgayHetHan = ?
       WHERE MaDocGia = ?`,
    ).run(
      data.HoTen,
      data.MaLoaiDocGia,
      data.NgaySinh,
      data.DiaChi,
      data.Email,
      ngayLapThe,
      ngayHetHan,
      id,
    );

    await writeAuditLog({
      MaTaiKhoan: req.user!.MaTaiKhoan,
      TenDangNhap: req.user!.TenDangNhap,
      VaiTro: req.user!.VaiTro,
      HanhDong: "CAP_NHAT_DOC_GIA",
      BangTacDong: "DOCGIA",
      ChiTiet: `Cập nhật thông tin độc giả ${id} – ${data.HoTen}.`,
    });

    const updated = await db
      .prepare(
        `SELECT dg.*, ldg.TenLoaiDocGia FROM DOCGIA dg
         JOIN LOAIDOCGIA ldg ON ldg.MaLoaiDocGia = dg.MaLoaiDocGia
         WHERE dg.MaDocGia = ?`,
      )
      .get(id);
    res.json(updated);
  },
);

router.delete(
  "/docgia/:id",
  requireAuth,
  requireRole("ADMIN", "LIBRARIAN"),
  async (req: AuthenticatedRequest, res) => {
    const id = req.params.id;
    const existing = await db
      .prepare("SELECT * FROM DOCGIA WHERE MaDocGia = ?")
      .get(id) as any;
    if (!existing) {
      res.status(404).json({ error: "Không tìm thấy độc giả." });
      return;
    }

    const loanCnt = (
      await db
        .prepare("SELECT COUNT(*) AS cnt FROM PHIEUMUON WHERE MaDocGia = ?")
        .get(id) as {
        cnt: number;
      }
    ).cnt;
    const fineCnt = (
      await db
        .prepare(
          "SELECT COUNT(*) AS cnt FROM PHIEUTHUTIENPHAT WHERE MaDocGia = ?",
        )
        .get(id) as { cnt: number }
    ).cnt;

    if (loanCnt > 0 || fineCnt > 0 || existing.TongNo > 0) {
      res.status(400).json({
        error:
          "Không thể xóa độc giả đã có lịch sử mượn/trả hoặc còn công nợ tiền phạt trong hệ thống.",
      });
      return;
    }

    await db.prepare("DELETE FROM DOCGIA WHERE MaDocGia = ?").run(id);
    await writeAuditLog({
      MaTaiKhoan: req.user!.MaTaiKhoan,
      TenDangNhap: req.user!.TenDangNhap,
      VaiTro: req.user!.VaiTro,
      HanhDong: "XOA_DOC_GIA",
      BangTacDong: "DOCGIA",
      ChiTiet: `Xóa thẻ độc giả ${id} – ${existing.HoTen}.`,
    });
    res.json({ success: true });
  },
);
