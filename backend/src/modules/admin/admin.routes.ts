import { rejectWeakPassword } from "../../shared/route-utils";
import { createAsyncRouter, withPostgresTransaction } from "../../database/postgres";
import bcrypt from "bcryptjs";
import { z } from "zod";
import {
  calculateReturnFine,
  addMonthsIso,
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
  hasPermission,
  requirePermission,
  signToken,
  type AuthenticatedRequest,
} from "../../middleware/auth";
import { db, generateNextId, writeAuditLog } from "../../database/legacy-db";
import { getThamSo, getBooksWithStatus, sendZodError } from "../../shared/route-utils";
import { inviteAccount } from "../auth/activation";
import { createRateLimiter } from "../../middleware/security";

export const router = createAsyncRouter();
/* ===========================
 * BM7.1 & BM7.2: BÁO CÁO THỐNG KÊ
 * =========================== */

async function monthlyLoans(thang: number, nam: number) {
  const ym = `${nam}-${String(thang).padStart(2, "0")}`;
  const rawRows = await db
    .prepare(
      `SELECT
        tl.MaTheLoai,
        tl.TenTheLoai,
        COUNT(m.MaChiTietMuon)::int AS SoLuotMuon
       FROM THELOAI tl
       LEFT JOIN SACH s ON s.MaTheLoai = tl.MaTheLoai
       LEFT JOIN (
         SELECT ct.MaChiTietMuon, ct.MaSach
         FROM CHITIETPHIEUMUON ct
         JOIN PHIEUMUON pm ON pm.MaPhieuMuon = ct.MaPhieuMuon
         WHERE substr(pm.NgayMuon, 1, 7) = ?
       ) m ON m.MaSach = s.MaSach
       GROUP BY tl.MaTheLoai, tl.TenTheLoai
       ORDER BY SoLuotMuon DESC, tl.MaTheLoai ASC`,
    )
    .all(ym) as {
    MaTheLoai: string;
    TenTheLoai: string;
    SoLuotMuon: number;
  }[];

  const computed = computeCategoryReportPercentages(rawRows);
  return {
    thang,
    nam,
    tongSoLuotMuon: computed.tongSoLuotMuon,
    rows: computed.rows,
  };
}

async function lateReturns(ngay: string) {
  const fineRate = (await getThamSo()).TienPhatMoiNgay ?? 1000;
  const unreturnedOverdue = await db
    .prepare(
      `SELECT
        ct.MaChiTietMuon,
        ct.MaSach,
        s.TenSach,
        pm.MaDocGia,
        dg.HoTen AS HoTenDocGia,
        pm.NgayMuon,
        ct.HanTra,
        NULL AS NgayTra
       FROM CHITIETPHIEUMUON ct
       JOIN PHIEUMUON pm ON pm.MaPhieuMuon = ct.MaPhieuMuon
       JOIN SACH s ON s.MaSach = ct.MaSach
       JOIN DOCGIA dg ON dg.MaDocGia = pm.MaDocGia
       LEFT JOIN CHITIETPHIEUTRA tr ON tr.MaChiTietMuon = ct.MaChiTietMuon
       LEFT JOIN PHIEUTRA pt ON pt.MaPhieuTra = tr.MaPhieuTra
       WHERE (pt.NgayTra IS NULL OR pt.NgayTra > ?) AND ct.HanTra < ?`,
    )
    .all(ngay, ngay) as any[];

  const returnedLateOnDate = await db
    .prepare(
      `SELECT
        ct.MaChiTietMuon,
        ct.MaSach,
        s.TenSach,
        pm.MaDocGia,
        dg.HoTen AS HoTenDocGia,
        pm.NgayMuon,
        ct.HanTra,
        pt.NgayTra,
        tr.TienPhat
       FROM CHITIETPHIEUTRA tr
       JOIN PHIEUTRA pt ON pt.MaPhieuTra = tr.MaPhieuTra
       JOIN CHITIETPHIEUMUON ct ON ct.MaChiTietMuon = tr.MaChiTietMuon
       JOIN PHIEUMUON pm ON pm.MaPhieuMuon = ct.MaPhieuMuon
       JOIN SACH s ON s.MaSach = ct.MaSach
       JOIN DOCGIA dg ON dg.MaDocGia = pm.MaDocGia
       WHERE pt.NgayTra <= ? AND pt.NgayTra > ct.HanTra
       ORDER BY pt.NgayTra DESC`,
    )
    .all(ngay) as any[];

  const rows = [
    ...unreturnedOverdue.map((r) => {
      const { soNgayTraTre, tienPhat } = calculateReturnFine(r.HanTra, ngay, fineRate);
      return {
        ...r,
        SoNgayTraTre: soNgayTraTre,
        TienPhatDuKien: tienPhat,
        TrangThai: "Chưa trả (Quá hạn)" as const,
      };
    }),
    ...returnedLateOnDate.map((r) => {
      const { soNgayTraTre } = calculateReturnFine(r.HanTra, r.NgayTra);
      return {
        MaChiTietMuon: r.MaChiTietMuon,
        MaSach: r.MaSach,
        TenSach: r.TenSach,
        MaDocGia: r.MaDocGia,
        HoTenDocGia: r.HoTenDocGia,
        NgayMuon: r.NgayMuon,
        HanTra: r.HanTra,
        NgayTra: r.NgayTra,
        SoNgayTraTre: soNgayTraTre,
        TienPhatDuKien: r.TienPhat,
        TrangThai: "Đã trả trễ" as const,
      };
    }),
  ].sort((a, b) => b.SoNgayTraTre - a.SoNgayTraTre);

  const tongTienPhat = rows.reduce((s, r) => s + r.TienPhatDuKien, 0);
  return {
    ngay,
    tongSoSachTre: rows.length,
    tongTienPhat,
    rows,
  };
}

router.get(
  "/baocao/bm71",
  requireAuth,
  requirePermission("LOAN_CREATE", "RETURN_PROCESS"),
  async (req, res) => {
    const today = todayIsoDate();
    const thang = Number(req.query.thang) || Number(today.slice(5, 7));
    const nam = Number(req.query.nam) || Number(today.slice(0, 4));
    if (!Number.isInteger(thang) || thang < 1 || thang > 12) {
      res.status(400).json({ error: "Tháng báo cáo không hợp lệ (1–12)." });
      return;
    }
    if (!Number.isInteger(nam) || nam < 2000 || nam > 2100) {
      res.status(400).json({ error: "Năm báo cáo không hợp lệ." });
      return;
    }

    res.json(await monthlyLoans(thang, nam));
  },
);

router.get(
  "/baocao/bm72",
  requireAuth,
  requirePermission("LOAN_CREATE", "RETURN_PROCESS"),
  async (req, res) => {
    const ngay =
      typeof req.query.ngay === "string" && isValidIsoDate(req.query.ngay)
        ? req.query.ngay
        : todayIsoDate();

    res.json(await lateReturns(ngay));
  },
);

/* ===========================
 * BẢNG 2.2 #10: LƯU THÔNG TIN BÁO CÁO ĐÃ LẬP (BM7.1 / BM7.2)
 * =========================== */

router.get(
  "/baocao/saved",
  requireAuth,
  requirePermission("LOAN_CREATE", "RETURN_PROCESS"),
  async (_req, res) => {
    const rows = await db
      .prepare(
        `SELECT MaBaoCao, LoaiBaoCao, KyBaoCao, DuLieuJson, ThoiDiemLap, NguoiLap
         FROM BAOCAODALAP
         ORDER BY MaBaoCao DESC
         LIMIT 50`,
      )
      .all();
    res.json(rows);
  },
);

const saveReportSchema = z.object({
  LoaiBaoCao: z.enum(["BM7.1", "BM7.2"]),
  KyBaoCao: z.string().trim().min(1, "Vui lòng cung cấp kỳ báo cáo.").max(64),
});

router.post(
  "/baocao/saved",
  requireAuth,
  requirePermission("LOAN_CREATE", "RETURN_PROCESS"),
  async (req: AuthenticatedRequest, res) => {
    const parsed = saveReportSchema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);

    const { LoaiBaoCao, KyBaoCao } = parsed.data;
    const [month, year] = KyBaoCao.split("/").map(Number);
    if (LoaiBaoCao === "BM7.1"
      ? !/^(0[1-9]|1[0-2])\/(20[0-9]{2}|2100)$/.test(KyBaoCao)
      : !isValidIsoDate(KyBaoCao)) {
      return res.status(400).json({ code: "INVALID_PERIOD", message: "Kỳ báo cáo không hợp lệ." });
    }
    // Save a version of the report computed from the ledger at save time.
    const DuLieuJson = JSON.stringify(LoaiBaoCao === "BM7.1"
      ? await monthlyLoans(month, year) : await lateReturns(KyBaoCao));
    const thoiDiemLap = new Date().toISOString();
    const nguoiLap = req.user!.HoTen || req.user!.TenDangNhap;
    const inserted = (await db
      .prepare(
        `INSERT INTO BAOCAODALAP (LoaiBaoCao, KyBaoCao, DuLieuJson, ThoiDiemLap, NguoiLap)
         VALUES (?, ?, ?, ?, ?) RETURNING MaBaoCao`,
      )
      .get(LoaiBaoCao, KyBaoCao, DuLieuJson, thoiDiemLap, nguoiLap)) as
      | { MaBaoCao: number }
      | undefined;

    await writeAuditLog({
      MaTaiKhoan: req.user!.MaTaiKhoan,
      TenDangNhap: req.user!.TenDangNhap,
      VaiTro: req.user!.VaiTro,
      HanhDong: "LUU_BAO_CAO",
      BangTacDong: "BAOCAODALAP",
      ChiTiet: `Lưu báo cáo ${LoaiBaoCao} kỳ ${KyBaoCao}.`,
    });

    res.status(201).json({
      MaBaoCao: Number(inserted?.MaBaoCao ?? 0),
      LoaiBaoCao,
      KyBaoCao,
      DuLieuJson,
      ThoiDiemLap: thoiDiemLap,
      NguoiLap: nguoiLap,
    });
  },
);

/* ===========================
 * QĐ8: THAMSO & THELOAI (ADMIN)
 * =========================== */

router.get("/thamso", requireAuth, async (_req, res) => {
  res.json(await getThamSo());
});

const thamSoSchema = z.object({
  TuoiToiThieu: z.coerce.number().int(),
  TuoiToiDa: z.coerce.number().int(),
  ThoiHanThe: z.coerce.number().int(),
  KhoangCachNamXuatBan: z.coerce.number().int(),
  SoSachMuonToiDa: z.coerce.number().int(),
  SoNgayMuonToiDa: z.coerce.number().int(),
  TienPhatMoiNgay: z.coerce.number().min(0).optional(),
  ApDungTheCu: z.boolean().optional().default(false),
});

router.put(
  "/thamso",
  requireAuth,
  requirePermission("REGULATION_EDIT"),
  async (req: AuthenticatedRequest, res) => {
    const parsed = thamSoSchema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);

    const check = validateRegulationParams(parsed.data);
    if (!check.valid) {
      res.status(400).json({ error: check.error });
      return;
    }

    const prev = await getThamSo();
    const { ApDungTheCu, ...d } = parsed.data;
    const nextFinePerDay =
      d.TienPhatMoiNgay ??
      Number((prev as { TienPhatMoiNgay?: number }).TienPhatMoiNgay ?? 1000);
    const today = todayIsoDate();
    // Chỉ cập nhật thời hạn các thẻ đang dùng khi người quản lý chủ động chọn áp dụng thẻ cũ.
    await db.transaction(async () => {
      await db.prepare(
        `UPDATE THAMSO
         SET TuoiToiThieu = ?, TuoiToiDa = ?, ThoiHanThe = ?,
             KhoangCachNamXuatBan = ?, SoSachMuonToiDa = ?, SoNgayMuonToiDa = ?,
             TienPhatMoiNgay = ?
         WHERE MaThamSo = 1`,
      ).run(
        d.TuoiToiThieu,
        d.TuoiToiDa,
        d.ThoiHanThe,
        d.KhoangCachNamXuatBan,
        d.SoSachMuonToiDa,
        d.SoNgayMuonToiDa,
        nextFinePerDay,
      );

      if (ApDungTheCu && d.ThoiHanThe !== prev.ThoiHanThe) {
        const activeCards = await db.prepare(
          `SELECT MaThe, MaDocGia, NgayLap
           FROM THETHUVIEN
           WHERE TrangThai = 'Đang dùng'`,
        ).all() as Array<{ MaThe: string; MaDocGia: string; NgayLap: string }>;

        for (const card of activeCards) {
          const newExpiry = addMonthsIso(card.NgayLap, d.ThoiHanThe);
          const oldExpiry = await db.prepare("SELECT NgayHetHan FROM THETHUVIEN WHERE MaThe = ?").get(card.MaThe) as { NgayHetHan: string } | undefined;
          if (oldExpiry && oldExpiry.NgayHetHan !== newExpiry) {
            await db.prepare(
              `INSERT INTO LICHSUGIAHANTHE (MaDocGia, MaThe, NgayHetHanCu, NgayHetHanMoi, Nguon, MaTaiKhoan)
               VALUES (?, ?, ?, ?, 'AP_DUNG_QUY_DINH', ?)`,
            ).run(card.MaDocGia, card.MaThe, oldExpiry.NgayHetHan, newExpiry, req.user!.MaTaiKhoan);
          }
          await db.prepare("UPDATE THETHUVIEN SET NgayHetHan = ? WHERE MaThe = ?")
            .run(newExpiry, card.MaThe);
          await db.prepare("UPDATE DOCGIA SET NgayHetHan = ? WHERE MaDocGia = ?")
            .run(newExpiry, card.MaDocGia);
        }
      }
    })();

    const trackConfigChange = async (
      key: string,
      oldVal: number,
      newVal: number,
      reason: string,
    ) => {
      if (oldVal === newVal) return;
      await db.prepare(
        `UPDATE LICHSUCAUHINH SET NgayHetHieuLuc = ? WHERE MaCauHinh = ? AND NgayHetHieuLuc IS NULL`,
      ).run(today, key);
      await db.prepare(
        `INSERT INTO LICHSUCAUHINH (MaCauHinh, GiaTri, NgayHieuLuc, NgayHetHieuLuc, NguoiThayDoi, LyDoThayDoi)
         VALUES (?, ?, ?, NULL, ?, ?)`,
      ).run(key, String(newVal), today, req.user!.TenDangNhap, reason);
    };
    await trackConfigChange(
      "SO_SACH_MUON_TOI_DA",
      prev.SoSachMuonToiDa,
      d.SoSachMuonToiDa,
      "Cập nhật định mức mượn tối đa",
    );
    await trackConfigChange(
      "SO_NGAY_MUON_TOI_DA",
      prev.SoNgayMuonToiDa,
      d.SoNgayMuonToiDa,
      "Cập nhật số ngày mượn tối đa",
    );
    await trackConfigChange(
      "TIEN_PHAT_MOI_NGAY",
      Number((prev as { TienPhatMoiNgay?: number }).TienPhatMoiNgay ?? 1000),
      nextFinePerDay,
      "Cập nhật mức phạt quá hạn mỗi ngày",
    );
    await trackConfigChange(
      "THOI_HAN_THE_THANG",
      prev.ThoiHanThe,
      d.ThoiHanThe,
      "Cập nhật thời hạn thẻ thư viện",
    );

    await writeAuditLog({
      MaTaiKhoan: req.user!.MaTaiKhoan,
      TenDangNhap: req.user!.TenDangNhap,
      VaiTro: req.user!.VaiTro,
      HanhDong: "THAY_DOI_QUY_DINH",
      BangTacDong: "THAMSO",
      ChiTiet: `Cập nhật QĐ8: Tuổi [${d.TuoiToiThieu}-${d.TuoiToiDa}], Hạn thẻ ${d.ThoiHanThe} tháng, NXB <= ${d.KhoangCachNamXuatBan} năm, Mượn tối đa ${d.SoSachMuonToiDa} sách / ${d.SoNgayMuonToiDa} ngày.`,
    });

    res.json(await getThamSo());
  },
);

const categoryPermission = "CATALOG_EDIT";

router.get("/theloai/access", requireAuth, async (req: AuthenticatedRequest, res) => {
  res.json({ canEdit: await hasPermission(req.user!.VaiTro, categoryPermission) });
});

const categorySchema = z.object({
  MaTheLoai: z
    .string()
    .trim()
    .min(1, "Mã thể loại không được để trống.")
    .max(10, "Mã thể loại tối đa 10 ký tự.")
    .regex(/^[A-Za-z0-9_-]+$/, "Mã thể loại chỉ gồm chữ cái không dấu và số."),
  TenTheLoai: z.string().trim().min(2, "Tên thể loại phải có ít nhất 2 ký tự."),
});

router.post(
  "/theloai",
  requireAuth,
  requirePermission(categoryPermission),
  async (req: AuthenticatedRequest, res) => {
    const parsed = categorySchema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);

    const code = parsed.data.MaTheLoai.toUpperCase();
    const exists = await db
      .prepare("SELECT 1 FROM THELOAI WHERE MaTheLoai = ?")
      .get(code);
    if (exists) {
      res.status(400).json({ error: "Category code already exists." });
      return;
    }
    const duplicateName = await db
      .prepare("SELECT 1 FROM THELOAI WHERE LOWER(TRIM(TenTheLoai)) = LOWER(?)")
      .get(parsed.data.TenTheLoai);
    if (duplicateName) {
      res.status(400).json({ error: "Category name already exists." });
      return;
    }

    await db.prepare("INSERT INTO THELOAI (MaTheLoai, TenTheLoai) VALUES (?, ?)").run(
      code,
      parsed.data.TenTheLoai,
    );

    await writeAuditLog({
      MaTaiKhoan: req.user!.MaTaiKhoan,
      TenDangNhap: req.user!.TenDangNhap,
      VaiTro: req.user!.VaiTro,
      HanhDong: "THEM_THE_LOAI",
      BangTacDong: "THELOAI",
      ChiTiet: `Thêm thể loại sách ${code} – ${parsed.data.TenTheLoai}.`,
    });

    res
      .status(201)
      .json({
        MaTheLoai: code,
        TenTheLoai: parsed.data.TenTheLoai,
        SoLuongSach: 0,
      });
  },
);

router.put(
  "/theloai/:id",
  requireAuth,
  requirePermission(categoryPermission),
  async (req: AuthenticatedRequest, res) => {
    const id = req.params.id;
    const schema = categorySchema;
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);

    const existing = await db
      .prepare("SELECT 1 FROM THELOAI WHERE MaTheLoai = ?")
      .get(id);
    if (!existing) {
      res.status(404).json({ error: "Không tìm thấy thể loại." });
      return;
    }

    const newCode = parsed.data.MaTheLoai.toUpperCase();
    const duplicateCode = await db
      .prepare("SELECT 1 FROM THELOAI WHERE MaTheLoai = ? AND MaTheLoai <> ?")
      .get(newCode, id);
    if (duplicateCode) {
      res.status(400).json({ error: "Category code already exists." });
      return;
    }
    const duplicateName = await db
      .prepare("SELECT 1 FROM THELOAI WHERE LOWER(TRIM(TenTheLoai)) = LOWER(?) AND MaTheLoai <> ?")
      .get(parsed.data.TenTheLoai, id);
    if (duplicateName) {
      res.status(400).json({ error: "Category name already exists." });
      return;
    }

    const bookCount = Number((await db
      .prepare("SELECT COUNT(*) AS count FROM SACH WHERE MaTheLoai = ?")
      .get(id) as { count: number }).count);
    await db.transaction(async () => {
      if (newCode !== id) {
        await db.prepare("INSERT INTO THELOAI (MaTheLoai, TenTheLoai) VALUES (?, ?)")
          .run(newCode, parsed.data.TenTheLoai);
        await db.prepare("UPDATE SACH SET MaTheLoai = ? WHERE MaTheLoai = ?")
          .run(newCode, id);
        await db.prepare("DELETE FROM THELOAI WHERE MaTheLoai = ?").run(id);
      } else {
        await db.prepare("UPDATE THELOAI SET TenTheLoai = ? WHERE MaTheLoai = ?")
          .run(parsed.data.TenTheLoai, id);
      }
    })();
    await writeAuditLog({
      MaTaiKhoan: req.user!.MaTaiKhoan,
      TenDangNhap: req.user!.TenDangNhap,
      VaiTro: req.user!.VaiTro,
      HanhDong: "CAP_NHAT_THE_LOAI",
      BangTacDong: "THELOAI",
      ChiTiet: `Cập nhật thể loại ${id} → ${newCode}, tên "${parsed.data.TenTheLoai}".`,
    });
    res.json({ MaTheLoai: newCode, TenTheLoai: parsed.data.TenTheLoai, SoLuongSach: bookCount });
  },
);

router.delete(
  "/theloai/:id",
  requireAuth,
  requirePermission(categoryPermission),
  async (req: AuthenticatedRequest, res) => {
    const id = req.params.id;
    const existing = await db
      .prepare("SELECT * FROM THELOAI WHERE MaTheLoai = ?")
      .get(id) as any;
    if (!existing) {
      res.status(404).json({ error: "Không tìm thấy thể loại." });
      return;
    }

    const replacementValue = req.body?.MaTheLoaiThayThe ?? req.body?.replacementCategoryId ?? req.body?.maTheLoaiThayThe;
    const replacementId = typeof replacementValue === "string"
      ? replacementValue.trim()
      : "";
    const bookCnt = (
      await db
        .prepare("SELECT COUNT(*) AS cnt FROM SACH WHERE MaTheLoai = ?")
        .get(id) as {
        cnt: number;
      }
    ).cnt;
    if (bookCnt > 0 && !replacementId) {
      res.status(400).json({
        code: "CATEGORY_IN_USE",
        message: `Thể loại đang có ${bookCnt} đầu sách. Hãy chọn thể loại nhận các đầu sách trước khi xóa.`,
      });
      return;
    }

    if (replacementId && replacementId === id) {
      res.status(400).json({ message: "Thể loại nhận sách phải khác thể loại cần xóa." });
      return;
    }

    if (bookCnt > 0) {
      const replacement = await db
        .prepare("SELECT MaTheLoai FROM THELOAI WHERE MaTheLoai = ?")
        .get(replacementId);
      if (!replacement) {
        res.status(400).json({ message: "Không tìm thấy thể loại nhận sách." });
        return;
      }
    }

    await db.transaction(async () => {
      if (bookCnt > 0) {
        await db.prepare("UPDATE SACH SET MaTheLoai = ? WHERE MaTheLoai = ?").run(replacementId, id);
      }
      await db.prepare("DELETE FROM THELOAI WHERE MaTheLoai = ?").run(id);
    })();
    await writeAuditLog({
      MaTaiKhoan: req.user!.MaTaiKhoan,
      TenDangNhap: req.user!.TenDangNhap,
      VaiTro: req.user!.VaiTro,
      HanhDong: "XOA_THE_LOAI",
      BangTacDong: "THELOAI",
      ChiTiet: `Xóa thể loại sách ${id} – ${existing.TenTheLoai}; chuyển ${bookCnt} đầu sách${bookCnt > 0 ? ` sang ${replacementId}` : ""}.`,
    });
    res.json({ success: true, booksMoved: bookCnt });
  },
);

/* ===========================
 * ADMIN: TAIKHOAN, NHATKY, BACKUP/RESTORE
 * =========================== */

router.get(
  "/taikhoan",
  requireAuth,
  requirePermission("ACCOUNT_MANAGE"),
  async (_req: AuthenticatedRequest, res) => {
    const rows = await db
      .prepare(
        `SELECT MaTaiKhoan, TenDangNhap, HoTen, Email, VaiTro, MaDocGia, TrangThai, NgayTao
         FROM TAIKHOAN ORDER BY MaTaiKhoan ASC`,
      )
      .all();
    res.json(rows);
  },
);

const createAccountSchema = z.object({
  TenDangNhap: z.string().trim().min(3, "Tên đăng nhập tối thiểu 3 ký tự."),
  HoTen: z.string().trim().min(2, "Họ tên tối thiểu 2 ký tự."),
  Email: z.string().trim().email("Email không hợp lệ."),
  VaiTro: z.string().trim().min(2).max(64),
  MaDocGia: z.string().trim().nullable().optional(),
});

router.post(
  "/taikhoan",
  requireAuth,
  requirePermission("ACCOUNT_MANAGE"),
  async (req: AuthenticatedRequest, res) => {
    const parsed = createAccountSchema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);


    const d = parsed.data;
    if (!await db.prepare("SELECT 1 FROM NHOMQUYEN WHERE MaVaiTro = ?").get(d.VaiTro)) {
      return res.status(400).json({ code: "UNKNOWN_ROLE", message: "Nhóm phân quyền đã chọn không tồn tại." });
    }
    const exists = await db
      .prepare("SELECT 1 FROM TAIKHOAN WHERE LOWER(TenDangNhap) = LOWER(?)")
      .get(d.TenDangNhap);
    if (exists) {
      res
        .status(400)
        .json({ error: "Tên đăng nhập đã tồn tại trong hệ thống." });
      return;
    }
    const emailExists = await db
      .prepare("SELECT 1 FROM TAIKHOAN WHERE LOWER(COALESCE(Email, '')) = LOWER(?)")
      .get(d.Email.trim());
    if (emailExists) {
      res.status(400).json({ error: "Email đã được dùng cho tài khoản khác." });
      return;
    }

    const maDocGia = d.VaiTro === "READER" && d.MaDocGia ? d.MaDocGia : null;
    if (maDocGia) {
      const dgExists = await db
        .prepare("SELECT 1 FROM DOCGIA WHERE MaDocGia = ?")
        .get(maDocGia);
      if (!dgExists) {
        res.status(400).json({ error: "Mã độc giả liên kết không tồn tại." });
        return;
      }
    }

    const initialPasswordHash = await bcrypt.hash("123456789", 12);

    const created = await withPostgresTransaction(async (tx) => {
      const account = await tx.one<{ MaTaiKhoan: number }>(
        `INSERT INTO taikhoan (tendangnhap, matkhauhash, hoten, email, vaitro, madocgia, trangthai, ngaytao)
         VALUES ($1, $2, $3, $4, $5, $6, 'PENDING', $7)
         ON CONFLICT (madocgia) WHERE madocgia IS NOT NULL DO NOTHING
         RETURNING mataikhoan AS "MaTaiKhoan", tendangnhap, hoten, email, vaitro, madocgia, trangthai, ngaytao`,
        [d.TenDangNhap, initialPasswordHash, d.HoTen, d.Email.toLowerCase(), d.VaiTro, maDocGia, todayIsoDate()],
      );
      if (!account) return null;
      await writeAuditLog({
        MaTaiKhoan: req.user!.MaTaiKhoan, TenDangNhap: req.user!.TenDangNhap,
        VaiTro: req.user!.VaiTro, HanhDong: "TAO_TAI_KHOAN", BangTacDong: "TAIKHOAN",
        ChiTiet: "Tạo tài khoản chờ xác nhận email " + d.TenDangNhap,
      });
      return account;
    });
    if (!created) return res.status(409).json({ code: "CARD_LINKED", message: "Thẻ này đã liên kết với tài khoản khác." });
    const emailSent = await inviteAccount(created.MaTaiKhoan);
    res.status(201).json({ ...created, emailSent: emailSent === true });
  },
);

router.post("/taikhoan/:id/resend-activation", requireAuth, requirePermission("ACCOUNT_MANAGE"), createRateLimiter({ windowMs: 60000, max: 10, message: "Too many invitations." }),
  async (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return res.sendStatus(400);
    const sent = await inviteAccount(id);
    if (sent === null) return res.status(409).json({ error: "Account is not pending activation." });
    res.json({ emailSent: sent });
  },
);

const updateAccountSchema = z.object({
  HoTen: z.string().trim().min(2).optional(),
  Email: z.string().trim().email("Email không hợp lệ.").nullable().optional(),
  VaiTro: z.string().trim().min(2).max(64).optional(),
  MaDocGia: z.string().trim().nullable().optional(),
  TrangThai: z.enum(["ACTIVE", "LOCKED"]).optional(),
  MatKhauMoi: z.string().optional(),
});

// Serialize removals so two admins cannot disable each other concurrently.
async function withAdminGuard(id: number, change: () => Promise<void>) {
  return withPostgresTransaction(async tx => {
    const admins = await tx.query<{ MaTaiKhoan: number }>(
      "SELECT mataikhoan FROM taikhoan WHERE vaitro='ADMIN' AND trangthai='ACTIVE' ORDER BY mataikhoan FOR UPDATE");
    if (admins.length === 1 && Number(admins[0].MaTaiKhoan) === id) return false;
    await change();
    return true;
  });
}

router.put(
  "/taikhoan/:id",
  requireAuth,
  requirePermission("ACCOUNT_MANAGE"),
  async (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = await db
      .prepare("SELECT * FROM TAIKHOAN WHERE MaTaiKhoan = ?")
      .get(id) as any;
    if (!existing) {
      res.status(404).json({ error: "Không tìm thấy tài khoản." });
      return;
    }

    if (existing.TrangThai === "PENDING" || existing.TrangThai === "PENDING_APPROVAL") {
      return res.status(409).json({ error: "Tài khoản đang chờ xác nhận hoặc duyệt; hãy xử lý trạng thái trước khi sửa." });
    }
    const parsed = updateAccountSchema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);
    const d = parsed.data;

    if (d.VaiTro && !await db.prepare("SELECT 1 FROM NHOMQUYEN WHERE MaVaiTro = ?").get(d.VaiTro)) {
      return res.status(400).json({ code: "UNKNOWN_ROLE", message: "Nhóm phân quyền đã chọn không tồn tại." });
    }

    if (id === req.user!.MaTaiKhoan && d.TrangThai === "LOCKED") {
      res
        .status(400)
        .json({
          error: "Không thể tự khóa tài khoản Quản trị viên đang đăng nhập.",
        });
      return;
    }
    if (id === req.user!.MaTaiKhoan && d.VaiTro && d.VaiTro !== "ADMIN") {
      res
        .status(400)
        .json({
          error:
            "Không thể tự hạ quyền tài khoản Quản trị viên đang đăng nhập.",
        });
      return;
    }

    const nextHoTen = d.HoTen ?? existing.HoTen;
    const nextVaiTro: UserRole = d.VaiTro ?? existing.VaiTro;
    const nextTrangThai = d.TrangThai ?? existing.TrangThai;
    const nextMaDocGia =
      nextVaiTro === "READER"
        ? d.MaDocGia !== undefined
          ? d.MaDocGia
          : existing.MaDocGia
        : null;
    if (d.MatKhauMoi !== undefined && rejectWeakPassword(res, d.MatKhauMoi)) return;
    const nextHash = d.MatKhauMoi
      ? bcrypt.hashSync(d.MatKhauMoi, 10)
      : existing.MatKhauHash;

    if (nextMaDocGia && !(await db.prepare("SELECT 1 FROM DOCGIA WHERE MaDocGia = ?").get(nextMaDocGia))) {
      return res.status(400).json({ code: "INVALID_READER", message: "Thẻ độc giả không tồn tại." });
    }
    try {
      const update = async () => {
        await db.prepare(
          `UPDATE TAIKHOAN
           SET HoTen = ?, Email = ?, VaiTro = ?, MaDocGia = ?, TrangThai = ?, MatKhauHash = ?
           WHERE MaTaiKhoan = ?`,
        ).run(nextHoTen, d.Email !== undefined ? d.Email?.trim().toLowerCase() || null : existing.Email ?? null, nextVaiTro, nextMaDocGia, nextTrangThai, nextHash, id);
      };
      if (nextTrangThai !== "ACTIVE" || nextVaiTro !== "ADMIN") {
        if (!await withAdminGuard(id, update)) return res.status(409).json({ code: "LAST_ADMIN", message: "Cần giữ ít nhất một quản trị viên hoạt động." });
      } else {
        await update();
      }
    } catch (error) {
      if ((error as { constraint?: string }).constraint !== "uq_taikhoan_reader") throw error;
      return res.status(409).json({ code: "CARD_LINKED", message: "Thẻ này đã liên kết với tài khoản khác." });
    }

    await writeAuditLog({
      MaTaiKhoan: req.user!.MaTaiKhoan,
      TenDangNhap: req.user!.TenDangNhap,
      VaiTro: req.user!.VaiTro,
      HanhDong: "CAP_NHAT_TAI_KHOAN",
      BangTacDong: "TAIKHOAN",
      ChiTiet: `Cập nhật tài khoản ${existing.TenDangNhap} (Vai trò: ${nextVaiTro}, Trạng thái: ${nextTrangThai}).`,
    });

    const updated = await db
      .prepare(
        `SELECT MaTaiKhoan, TenDangNhap, HoTen, Email, VaiTro, MaDocGia, TrangThai, NgayTao
         FROM TAIKHOAN WHERE MaTaiKhoan = ?`,
      )
      .get(id);
    res.json(updated);
  },
);

router.delete(
  "/taikhoan/:id",
  requireAuth,
  requirePermission("ACCOUNT_MANAGE"),
  async (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    if (id === req.user!.MaTaiKhoan) {
      res
        .status(400)
        .json({ error: "Không thể tự xóa tài khoản đang đăng nhập." });
      return;
    }
    const existing = await db
      .prepare("SELECT * FROM TAIKHOAN WHERE MaTaiKhoan = ?")
      .get(id) as any;
    if (!existing) {
      res.status(404).json({ error: "Không tìm thấy tài khoản." });
      return;
    }
    const removed = await withAdminGuard(id, async () => {
      await db.prepare("DELETE FROM TAIKHOAN WHERE MaTaiKhoan = ?").run(id);
    });
    if (!removed) return res.status(409).json({ code: "LAST_ADMIN", message: "Cần giữ ít nhất một quản trị viên hoạt động." });
    await writeAuditLog({
      MaTaiKhoan: req.user!.MaTaiKhoan,
      TenDangNhap: req.user!.TenDangNhap,
      VaiTro: req.user!.VaiTro,
      HanhDong: "XOA_TAI_KHOAN",
      BangTacDong: "TAIKHOAN",
      ChiTiet: `Xóa tài khoản ${existing.TenDangNhap} (${existing.VaiTro}).`,
    });
    res.json({ success: true });
  },
);

router.get(
  "/nhatky",
  requireAuth,
  requirePermission("AUDIT_VIEW"),
  async (req, res) => {
    const limit = Math.min(200, Math.max(10, Number(req.query.limit) || 100));
    const rows = await db
      .prepare("SELECT * FROM NHATKYTHAOTAC ORDER BY MaNhatKy DESC LIMIT ?")
      .all(limit);
    res.json(rows);
  },
);

router.get(
  "/hethong/backup",
  requireAuth,
  requirePermission("BACKUP_MANAGE"),
  async (req: AuthenticatedRequest, res) => {
    const snapshot = {
      version: "1.0",
      exportedAt: new Date().toISOString(),
      exportedBy: req.user!.TenDangNhap,
      tables: {
        THAMSO: await db.prepare("SELECT * FROM THAMSO").all(),
        LOAIDOCGIA: await db.prepare("SELECT * FROM LOAIDOCGIA").all(),
        DOCGIA: await db.prepare("SELECT * FROM DOCGIA").all(),
        THELOAI: await db.prepare("SELECT * FROM THELOAI").all(),
        TACGIA: await db.prepare("SELECT * FROM TACGIA").all(),
        SACH: await db.prepare("SELECT * FROM SACH").all(),
        SACH_TACGIA: await db.prepare("SELECT * FROM SACH_TACGIA").all(),
        PHIEUMUON: await db.prepare("SELECT * FROM PHIEUMUON").all(),
        CHITIETPHIEUMUON: await db.prepare("SELECT * FROM CHITIETPHIEUMUON").all(),
        PHIEUTRA: await db.prepare("SELECT * FROM PHIEUTRA").all(),
        CHITIETPHIEUTRA: await db.prepare("SELECT * FROM CHITIETPHIEUTRA").all(),
        PHIEUTHUTIENPHAT: await db.prepare("SELECT * FROM PHIEUTHUTIENPHAT").all(),
      },
    };

    await writeAuditLog({
      MaTaiKhoan: req.user!.MaTaiKhoan,
      TenDangNhap: req.user!.TenDangNhap,
      VaiTro: req.user!.VaiTro,
      HanhDong: "SAO_LUU_DU_LIEU",
      BangTacDong: "HE_THONG",
      ChiTiet: "Xuất bản sao lưu toàn bộ 12 bảng nghiệp vụ thư viện (JSON).",
    });

    res.json(snapshot);
  },
);

const restoreSchema = z.object({
  version: z.string(),
  tables: z.object({
    THAMSO: z.array(z.record(z.string(), z.any())).length(1),
    LOAIDOCGIA: z.array(z.record(z.string(), z.any())),
    DOCGIA: z.array(z.record(z.string(), z.any())),
    THELOAI: z.array(z.record(z.string(), z.any())),
    TACGIA: z.array(z.record(z.string(), z.any())),
    SACH: z.array(z.record(z.string(), z.any())),
    SACH_TACGIA: z.array(z.record(z.string(), z.any())),
    PHIEUMUON: z.array(z.record(z.string(), z.any())),
    CHITIETPHIEUMUON: z.array(z.record(z.string(), z.any())),
    PHIEUTRA: z.array(z.record(z.string(), z.any())),
    CHITIETPHIEUTRA: z.array(z.record(z.string(), z.any())),
    PHIEUTHUTIENPHAT: z.array(z.record(z.string(), z.any())),
  }),
});

router.post(
  "/hethong/restore",
  requireAuth,
  requirePermission("BACKUP_MANAGE"),
  async (req: AuthenticatedRequest, res) => {
    const parsed = restoreSchema.safeParse(req.body);
    if (!parsed.success) {
      res
        .status(400)
        .json({
          error: "Tập tin sao lưu không đúng định dạng cấu trúc 12 bảng SE104.",
        });
      return;
    }

    const t = parsed.data.tables;
    try {
      await db.transaction(async () => {
        // Clear dependent tables in reverse FK order (preserve TAIKHOAN & NHATKYTHAOTAC)
        await db.prepare("DELETE FROM CHITIETPHIEUTRA").run();
        await db.prepare("DELETE FROM PHIEUTRA").run();
        await db.prepare("DELETE FROM CHITIETPHIEUMUON").run();
        await db.prepare("DELETE FROM PHIEUMUON").run();
        await db.prepare("DELETE FROM PHIEUTHUTIENPHAT").run();
        await db.prepare("DELETE FROM SACH_TACGIA").run();
        await db.prepare("DELETE FROM SACH").run();
        await db.prepare("DELETE FROM TACGIA").run();
        await db.prepare("DELETE FROM THELOAI").run();
        await db.prepare("UPDATE TAIKHOAN SET MaDocGia = NULL").run();
        await db.prepare("DELETE FROM DOCGIA").run();
        await db.prepare("DELETE FROM LOAIDOCGIA").run();
        await db.prepare("DELETE FROM THAMSO").run();

        const ts = t.THAMSO[0];
        await db.prepare(
          `INSERT INTO THAMSO (MaThamSo, TuoiToiThieu, TuoiToiDa, ThoiHanThe, KhoangCachNamXuatBan, SoSachMuonToiDa, SoNgayMuonToiDa)
           VALUES (1, ?, ?, ?, ?, ?, ?)`,
        ).run(
          Number(ts.TuoiToiThieu),
          Number(ts.TuoiToiDa),
          Number(ts.ThoiHanThe),
          Number(ts.KhoangCachNamXuatBan),
          Number(ts.SoSachMuonToiDa),
          Number(ts.SoNgayMuonToiDa),
        );

        const insLDG = db.prepare(
          "INSERT INTO LOAIDOCGIA (MaLoaiDocGia, TenLoaiDocGia) VALUES (?, ?)",
        );
        for (const r of t.LOAIDOCGIA)
          await insLDG.run(String(r.MaLoaiDocGia), String(r.TenLoaiDocGia));

        const insDG = db.prepare(
          `INSERT INTO DOCGIA (MaDocGia, HoTen, MaLoaiDocGia, NgaySinh, DiaChi, Email, NgayLapThe, NgayHetHan, TongNo)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        );
        for (const r of t.DOCGIA) {
          await insDG.run(
            String(r.MaDocGia),
            String(r.HoTen),
            String(r.MaLoaiDocGia),
            String(r.NgaySinh),
            String(r.DiaChi),
            String(r.Email),
            String(r.NgayLapThe),
            String(r.NgayHetHan),
            Number(r.TongNo),
          );
        }

        const insTL = db.prepare(
          "INSERT INTO THELOAI (MaTheLoai, TenTheLoai) VALUES (?, ?)",
        );
        for (const r of t.THELOAI)
          await insTL.run(String(r.MaTheLoai), String(r.TenTheLoai));

        const insTG = db.prepare(
          "INSERT INTO TACGIA (MaTacGia, TenTacGia) VALUES (?, ?)",
        );
        for (const r of t.TACGIA)
          await insTG.run(Number(r.MaTacGia), String(r.TenTacGia));

        const insSach = db.prepare(
          `INSERT INTO SACH (MaSach, TenSach, MaTheLoai, NamXuatBan, NhaXuatBan, NgayNhap, TriGia)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        );
        for (const r of t.SACH) {
          await insSach.run(
            String(r.MaSach),
            String(r.TenSach),
            String(r.MaTheLoai),
            Number(r.NamXuatBan),
            String(r.NhaXuatBan),
            String(r.NgayNhap),
            Number(r.TriGia),
          );
        }

        const insSTG = db.prepare(
          "INSERT INTO SACH_TACGIA (MaSachTacGia, MaSach, MaTacGia) VALUES (?, ?, ?)",
        );
        for (const r of t.SACH_TACGIA) {
          await insSTG.run(
            Number(r.MaSachTacGia),
            String(r.MaSach),
            Number(r.MaTacGia),
          );
        }

        const insPM = db.prepare(
          "INSERT INTO PHIEUMUON (MaPhieuMuon, MaDocGia, NgayMuon) VALUES (?, ?, ?)",
        );
        for (const r of t.PHIEUMUON) {
          await insPM.run(
            String(r.MaPhieuMuon),
            String(r.MaDocGia),
            String(r.NgayMuon),
          );
        }

        const insCTPM = db.prepare(
          "INSERT INTO CHITIETPHIEUMUON (MaChiTietMuon, MaPhieuMuon, MaSach, HanTra) VALUES (?, ?, ?, ?)",
        );
        for (const r of t.CHITIETPHIEUMUON) {
          await insCTPM.run(
            Number(r.MaChiTietMuon),
            String(r.MaPhieuMuon),
            String(r.MaSach),
            String(r.HanTra),
          );
        }

        const insPT = db.prepare(
          "INSERT INTO PHIEUTRA (MaPhieuTra, MaDocGia, NgayTra, TongTienPhat) VALUES (?, ?, ?, ?)",
        );
        for (const r of t.PHIEUTRA) {
          await insPT.run(
            String(r.MaPhieuTra),
            String(r.MaDocGia),
            String(r.NgayTra),
            Number(r.TongTienPhat),
          );
        }

        const insCTPT = db.prepare(
          "INSERT INTO CHITIETPHIEUTRA (MaChiTietTra, MaPhieuTra, MaChiTietMuon, TienPhat) VALUES (?, ?, ?, ?)",
        );
        for (const r of t.CHITIETPHIEUTRA) {
          await insCTPT.run(
            Number(r.MaChiTietTra),
            String(r.MaPhieuTra),
            Number(r.MaChiTietMuon),
            Number(r.TienPhat),
          );
        }

        const insPThu = db.prepare(
          `INSERT INTO PHIEUTHUTIENPHAT (MaPhieuThu, MaDocGia, NgayThu, TongNoTruocThu, SoTienThu, ConLai, MaPhieuTra, LyDoPhat, NguoiLapPhieu)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        );
        for (const r of t.PHIEUTHUTIENPHAT) {
          await insPThu.run(
            String(r.MaPhieuThu),
            String(r.MaDocGia),
            String(r.NgayThu),
            Number(r.TongNoTruocThu),
            Number(r.SoTienThu),
            Number(r.ConLai), r.MaPhieuTra ?? null, r.LyDoPhat ?? "Chưa ghi nhận", r.NguoiLapPhieu ?? null,
          );
        }

        // Re-link demo reader account to DG001 if present
        const dg001 = await db
          .prepare("SELECT 1 FROM DOCGIA WHERE MaDocGia = ?")
          .get("DG001");
        if (dg001) {
          await db.prepare(
            "UPDATE TAIKHOAN SET MaDocGia = 'DG001' WHERE TenDangNhap = '22520101@gm.uit.edu.vn'",
          ).run();
        }
      })();

      await writeAuditLog({
        MaTaiKhoan: req.user!.MaTaiKhoan,
        TenDangNhap: req.user!.TenDangNhap,
        VaiTro: req.user!.VaiTro,
        HanhDong: "KHOI_PHUC_DU_LIEU",
        BangTacDong: "HE_THONG",
        ChiTiet: `Khôi phục dữ liệu từ bản sao lưu (${t.SACH.length} đầu sách, ${t.DOCGIA.length} độc giả).`,
      });

      res.json({ success: true });
    } catch (err: any) {
      res.status(400).json({
        error: `Khôi phục dữ liệu thất bại: ${err?.message || "Dữ liệu vi phạm ràng buộc khóa ngoại."}`,
      });
    }
  },
);

/* ===========================
 * READER PORTAL (STRICTLY SCOPED TO LOGGED-IN READER)
 * =========================== */

router.get(
  "/reader/profile",
  requireAuth,
  requireRole("READER"),
  async (req: AuthenticatedRequest, res) => {
    const maDocGia = req.user!.MaDocGia;
    if (!maDocGia) {
      res.json({
        docGia: null,
        lichSuMuon: [],
        phieuThuPhat: [],
        thamSo: await getThamSo(),
      });
      return;
    }

    const docGia = await db
      .prepare(
        `SELECT dg.*, ldg.TenLoaiDocGia
         FROM DOCGIA dg
         JOIN LOAIDOCGIA ldg ON ldg.MaLoaiDocGia = dg.MaLoaiDocGia
         WHERE dg.MaDocGia = ?`,
      )
      .get(maDocGia);

    const lichSuMuon = (
      await db
      .prepare(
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
          CASE WHEN tr.MaChiTietTra IS NOT NULL THEN 1 ELSE 0 END AS DaTra
         FROM CHITIETPHIEUMUON ct
         JOIN PHIEUMUON pm ON pm.MaPhieuMuon = ct.MaPhieuMuon
         JOIN SACH s ON s.MaSach = ct.MaSach
         JOIN THELOAI tl ON tl.MaTheLoai = s.MaTheLoai
         LEFT JOIN CHITIETPHIEUTRA tr ON tr.MaChiTietMuon = ct.MaChiTietMuon
         LEFT JOIN PHIEUTRA pt ON pt.MaPhieuTra = tr.MaPhieuTra
         WHERE pm.MaDocGia = ?
         ORDER BY pm.NgayMuon DESC, ct.MaChiTietMuon DESC`,
      )
      .all(maDocGia)
    ).map((r: any) => ({ ...r, DaTra: Boolean(r.DaTra) }));

    const phieuThuPhat = await db
      .prepare(
        `SELECT * FROM PHIEUTHUTIENPHAT
         WHERE MaDocGia = ?
         ORDER BY NgayThu DESC, MaPhieuThu DESC`,
      )
      .all(maDocGia);

    res.json({
      docGia,
      lichSuMuon,
      phieuThuPhat,
      thamSo: await getThamSo(),
    });
  },
);

// Export password helper check only in non-prod if needed by internal tests
