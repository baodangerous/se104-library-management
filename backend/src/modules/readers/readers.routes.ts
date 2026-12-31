import { requirePermission } from "../../middleware/auth";
import { issueUnlinkedCard } from "../../shared/issue-unlinked-card";
import { inviteAccount } from "../auth/activation";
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
  requirePermission("READER_MANAGE", "CARD_LOCK", "LOAN_CREATE", "RETURN_PROCESS", "FINANCE_COLLECT"),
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
          (SELECT MAX(tv.NgayHetHan) FROM THETHUVIEN tv
           WHERE tv.MaDocGia = dg.MaDocGia AND tv.TrangThai = 'Đang dùng') AS "usableCardUntil",
          (SELECT COALESCE(json_agg(json_build_object('untilDate', n.HanApDung, 'extraBooks', n.SoLuongThem)), '[]')
           FROM NGOAILEMUON n WHERE n.MaDocGia = dg.MaDocGia AND n.TrangThai = 'Đã duyệt') AS "loanAllowances",
          (
            SELECT COUNT(*)
            FROM CHITIETPHIEUMUON ct
            JOIN PHIEUMUON pm ON pm.MaPhieuMuon = ct.MaPhieuMuon
            LEFT JOIN CHITIETPHIEUTRA tr ON tr.MaChiTietMuon = ct.MaChiTietMuon
            WHERE pm.MaDocGia = dg.MaDocGia AND tr.MaChiTietTra IS NULL
          )::int AS SoSachDangMuon,
          (
            SELECT COUNT(*)
            FROM CHITIETPHIEUMUON ct
            JOIN PHIEUMUON pm ON pm.MaPhieuMuon = ct.MaPhieuMuon
            LEFT JOIN CHITIETPHIEUTRA tr ON tr.MaChiTietMuon = ct.MaChiTietMuon
            WHERE pm.MaDocGia = dg.MaDocGia AND tr.MaChiTietTra IS NULL AND ct.HanTra < ?
          )::int AS SoSachQuaHan
        FROM DOCGIA dg
        JOIN LOAIDOCGIA ldg ON ldg.MaLoaiDocGia = dg.MaLoaiDocGia
        WHERE NOT EXISTS (
          SELECT 1 FROM TAIKHOAN tk
          WHERE tk.MaDocGia = dg.MaDocGia AND tk.TrangThai = 'PENDING'
        )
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
  requirePermission("READER_MANAGE"),
  async (req: AuthenticatedRequest, res) => {
    const parsed = readerBodySchema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);

    const data = parsed.data;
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

    let maDocGia: string;
    let account: { MaTaiKhoan: number; HoTen: string; Email: string };
    let emailSent: boolean | undefined;
    if (data.MaTaiKhoan) {
      const linkedReader = await issueUnlinkedCard(data.MaTaiKhoan, data, ngayLapThe, check.ngayHetHan);
      if (!linkedReader) {
        res.status(409).json({ error: "Tài khoản không còn trong danh sách chờ lập thẻ." });
        return;
      }
      maDocGia = linkedReader.maDocGia;
      account = linkedReader.account;
    } else {
      const passwordHash = await bcrypt.hash("123456789", 12);
      const created = await db.transaction(async () => {
        const exists = await db.prepare("SELECT 1 FROM TAIKHOAN WHERE LOWER(Email) = LOWER(?) OR LOWER(TenDangNhap) = LOWER(?)").get(data.Email, data.Email);
        if (exists) return undefined;
        const readerId = await generateNextId("DOCGIA", "MaDocGia", "DG");
        await db.prepare(
          `INSERT INTO DOCGIA (MaDocGia, HoTen, MaLoaiDocGia, NgaySinh, DiaChi, Email, NgayLapThe, NgayHetHan, TongNo)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`,
        ).run(readerId, data.HoTen, data.MaLoaiDocGia, data.NgaySinh, data.DiaChi, data.Email.toLowerCase(), ngayLapThe, check.ngayHetHan);
        await db.prepare(
          `INSERT INTO THETHUVIEN (MaThe, MaDocGia, NgayLap, NgayHetHan, TrangThai, LyDoKhoa)
           VALUES (?, ?, ?, ?, 'Đã khoá', 'Chờ xác nhận email')`,
        ).run(`TV-${readerId}`, readerId, ngayLapThe, check.ngayHetHan);
        const newAccount = await db.prepare(
          `INSERT INTO TAIKHOAN (TenDangNhap, MatKhauHash, HoTen, Email, VaiTro, MaDocGia, TrangThai, NgayTao)
           VALUES (?, ?, ?, ?, 'READER', ?, 'PENDING', ?) RETURNING MaTaiKhoan`,
        ).get<{ MaTaiKhoan: number }>(data.Email.toLowerCase(), passwordHash, data.HoTen, data.Email.toLowerCase(), readerId, todayIsoDate());
        if (!newAccount) throw new Error("Không thể tạo tài khoản độc giả.");
        return { maDocGia: readerId, account: { MaTaiKhoan: newAccount.MaTaiKhoan, HoTen: data.HoTen, Email: data.Email.toLowerCase() } };
      })();
      if (!created) {
        res.status(409).json({ error: "Email đã thuộc về một tài khoản trong hệ thống." });
        return;
      }
      maDocGia = created.maDocGia;
      account = created.account;
      emailSent = await inviteAccount(account.MaTaiKhoan) === true;
    }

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
    res.status(201).json({ ...created, ...(emailSent === undefined ? {} : { emailSent }) });
  },
);

router.put(
  "/docgia/:id",
  requireAuth,
  requirePermission("READER_MANAGE"),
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
  requirePermission("READER_MANAGE"),
  async (req: AuthenticatedRequest, res) => {
    const id = req.params.id;
    const existing = await db
      .prepare("SELECT * FROM DOCGIA WHERE MaDocGia = ?")
      .get(id) as any;
    if (!existing) {
      res.status(404).json({ error: "Không tìm thấy độc giả." });
      return;
    }

    const activeLoanCnt = (
      await db
        .prepare(
          `SELECT COUNT(*) AS cnt
           FROM CHITIETPHIEUMUON ct
           JOIN PHIEUMUON pm ON pm.MaPhieuMuon = ct.MaPhieuMuon
           WHERE pm.MaDocGia = ?
             AND NOT EXISTS (
               SELECT 1 FROM CHITIETPHIEUTRA tr
               WHERE tr.MaChiTietMuon = ct.MaChiTietMuon
             )`,
        )
        .get(id) as {
        cnt: number;
      }
    ).cnt;
    if (activeLoanCnt > 0) {
      res.status(400).json({
        error: `Không thể xóa độc giả ${existing.HoTen} vì đang mượn ${activeLoanCnt} sách. Vui lòng nhận trả sách trước khi xóa.`,
      });
      return;
    }
    const loanHistoryCnt = (
      await db.prepare("SELECT COUNT(*) AS cnt FROM PHIEUMUON WHERE MaDocGia = ?").get(id) as { cnt: number }
    ).cnt;
    const fineCnt = (
      await db
        .prepare(
          "SELECT COUNT(*) AS cnt FROM PHIEUTHUTIENPHAT WHERE MaDocGia = ?",
        )
        .get(id) as { cnt: number }
    ).cnt;

    if (loanHistoryCnt > 0 || fineCnt > 0 || existing.TongNo > 0) {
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
