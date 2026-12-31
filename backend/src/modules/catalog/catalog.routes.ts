import { requirePermission } from "../../middleware/auth";
import bcrypt from "bcryptjs";
import express from "express";
import { randomUUID } from "node:crypto";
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
import { asyncHandler, createAsyncRouter } from "../../database/postgres";

export const router = createAsyncRouter();

router.post(
  "/admin/book-covers",
  requireAuth,
  requirePermission("CATALOG_EDIT"),
  express.raw({
    type: () => true,
    limit: "8mb",
  }),
  asyncHandler(async (req, res) => {
    const configuredSupabaseUrl = process.env.SUPABASE_URL?.trim();
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
    const bucket = process.env.SUPABASE_STORAGE_BUCKET?.trim() || "book-covers";

    let supabaseUrl = "";
    try {
      const parsedUrl = new URL(configuredSupabaseUrl || "");
      if ((parsedUrl.protocol === "https:" || parsedUrl.protocol === "http:") && !parsedUrl.username && !parsedUrl.password) {
        supabaseUrl = parsedUrl.origin;
      }
    } catch {
      // Chú thích: URL Storage không hợp lệ thì yêu cầu cấu hình lại, không gửi request.
    }

    if (!supabaseUrl || !serviceKey) {
      res.status(503).json({
        error: "Book cover storage is not configured correctly. Set SUPABASE_URL to the project HTTPS URL and provide SUPABASE_SERVICE_ROLE_KEY.",
      });
      return;
    }

    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      res.status(400).json({ error: "An image file is required." });
      return;
    }

    const contentType = req.headers["content-type"];
    if (
      contentType !== "image/jpeg" &&
      contentType !== "image/png" &&
      contentType !== "image/webp" &&
      contentType !== "image/gif"
    ) {
      res.status(415).json({ error: "Only JPEG, PNG, WebP, and GIF images are supported." });
      return;
    }

    const extensionByType: Record<string, string> = {
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/webp": "webp",
      "image/gif": "gif",
    };
    const objectPath = `covers/${randomUUID()}.${extensionByType[contentType]}`;
    const bucketPath = encodeURIComponent(bucket);
    const objectPathEncoded = objectPath
      .split("/")
      .map(encodeURIComponent)
      .join("/");
    const uploadUrl = `${supabaseUrl}/storage/v1/object/${bucketPath}/${objectPathEncoded}`;
    const response = await fetch(uploadUrl, {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": contentType,
        "x-upsert": "false",
      },
      body: Uint8Array.from(req.body),
    });

    if (!response.ok) {
      const detail = await response.text();
      console.error("Supabase Storage upload failed:", response.status, detail);
      res.status(502).json({ error: "Supabase Storage could not save the image." });
      return;
    }

    res.status(201).json({
      storageUrl: `${supabaseUrl}/storage/v1/object/public/${bucketPath}/${objectPathEncoded}`,
    });
  }),
);

/* ===========================
 * PUBLIC OPAC CATALOG SEARCH (GUEST)
 * =========================== */

router.get(
  "/public/sach",
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q : "";
    const maTheLoai =
      typeof req.query.maTheLoai === "string" ? req.query.maTheLoai : "ALL";
    const tinhTrang =
      typeof req.query.tinhTrang === "string" ? req.query.tinhTrang : "ALL";
    const books = (await getBooksWithStatus({ q, maTheLoai, tinhTrang })).map(
      (b) => ({
        ...b,
        NguoiDangMuon: null,
      }),
    );
    res.json(books);
  }),
);

router.get(
  "/public/theloai",
  asyncHandler(async (_req, res) => {
    const rows = await db
      .prepare(
        `SELECT tl.MaTheLoai, tl.TenTheLoai, COUNT(s.MaSach) AS SoLuongSach
       FROM THELOAI tl
       LEFT JOIN SACH s ON s.MaTheLoai = tl.MaTheLoai
       GROUP BY tl.MaTheLoai, tl.TenTheLoai
       ORDER BY tl.MaTheLoai ASC`,
      )
      .all();
    res.json(rows);
  }),
);

/* ===========================
 * DASHBOARD SUMMARY (ADMIN & LIBRARIAN)
 * =========================== */

router.get(
  "/dashboard/summary",
  requireAuth,
  requirePermission("CATALOG_VIEW"),
  asyncHandler(async (_req, res) => {
    const today = todayIsoDate();
    const books = await getBooksWithStatus();
    const tongSach = books.length;
    const sachDangMuon = books.filter(
      (b) => b.TinhTrang === "Đang mượn",
    ).length;
    const sachCoSan = tongSach - sachDangMuon;

    const readerStats = await db
      .prepare(
        `SELECT
          COUNT(*) AS tongDocGia,
          SUM(CASE WHEN NgayHetHan >= ? THEN 1 ELSE 0 END) AS docGiaConHan,
          COALESCE(SUM(TongNo), 0) AS tongNoHienHanh
         FROM DOCGIA`,
      )
      .get(today) as {
      tongDocGia: number;
      docGiaConHan: number;
      tongNoHienHanh: number;
    };

    const overdueCount = (
      await db
        .prepare(
          `SELECT COUNT(*) AS cnt
           FROM CHITIETPHIEUMUON ct
           LEFT JOIN CHITIETPHIEUTRA tr ON tr.MaChiTietMuon = ct.MaChiTietMuon
           WHERE tr.MaChiTietTra IS NULL AND ct.HanTra < ?`,
        )
        .get(today) as { cnt: number }
    ).cnt;

    const currentYearMonth = today.slice(0, 7);
    const luotMuonThangNay = (
      await db
        .prepare(
          `SELECT COUNT(*) AS cnt
           FROM CHITIETPHIEUMUON ct
           JOIN PHIEUMUON pm ON pm.MaPhieuMuon = ct.MaPhieuMuon
           WHERE substr(pm.NgayMuon, 1, 7) = ?`,
        )
        .get(currentYearMonth) as { cnt: number }
    ).cnt;

    // Category loan counts (all-time or current month; let's show all-time breakdown for richer overview)
    const rawCat = await db
      .prepare(
        `SELECT tl.MaTheLoai, tl.TenTheLoai, COUNT(ct.MaChiTietMuon) AS SoLuotMuon
         FROM THELOAI tl
         LEFT JOIN SACH s ON s.MaTheLoai = tl.MaTheLoai
         LEFT JOIN CHITIETPHIEUMUON ct ON ct.MaSach = s.MaSach
         GROUP BY tl.MaTheLoai, tl.TenTheLoai
         ORDER BY SoLuotMuon DESC, tl.MaTheLoai ASC`,
      )
      .all() as { MaTheLoai: string; TenTheLoai: string; SoLuotMuon: number }[];
    const muonTheoTheLoai = computeCategoryReportPercentages(rawCat).rows;

    // Last 6 months borrow vs return trend
    const xuHuongMuon6Thang: {
      thang: string;
      soLuotMuon: number;
      soLuotTra: number;
    }[] = [];
    const curY = Number(today.slice(0, 4));
    const curM = Number(today.slice(5, 7));
    for (let i = 5; i >= 0; i--) {
      const totalM = curY * 12 + (curM - 1) - i;
      const y = Math.floor(totalM / 12);
      const m = (totalM % 12) + 1;
      const ym = `${y}-${String(m).padStart(2, "0")}`;
      const mCnt = (
        await db
          .prepare(
            `SELECT COUNT(*) AS cnt FROM CHITIETPHIEUMUON ct
             JOIN PHIEUMUON pm ON pm.MaPhieuMuon = ct.MaPhieuMuon
             WHERE substr(pm.NgayMuon, 1, 7) = ?`,
          )
          .get(ym) as { cnt: number }
      ).cnt;
      const rCnt = (
        await db
          .prepare(
            `SELECT COUNT(*) AS cnt FROM CHITIETPHIEUTRA ct
             JOIN PHIEUTRA pt ON pt.MaPhieuTra = ct.MaPhieuTra
             WHERE substr(pt.NgayTra, 1, 7) = ?`,
          )
          .get(ym) as { cnt: number }
      ).cnt;
      xuHuongMuon6Thang.push({
        thang: `T${m}/${String(y).slice(2)}`,
        soLuotMuon: mCnt,
        soLuotTra: rCnt,
      });
    }

    // Recent transactions across PM, PT, PTH
    const recentLoans = await db
      .prepare(
        `SELECT 'MUON' AS loai, pm.MaPhieuMuon AS maPhieu, dg.HoTen AS tenDocGia, pm.NgayMuon AS ngay,
                'Mượn ' || COUNT(ct.MaChiTietMuon) || ' quyển sách' AS moTa
         FROM PHIEUMUON pm
         JOIN DOCGIA dg ON dg.MaDocGia = pm.MaDocGia
         LEFT JOIN CHITIETPHIEUMUON ct ON ct.MaPhieuMuon = pm.MaPhieuMuon
         GROUP BY pm.MaPhieuMuon
         ORDER BY pm.NgayMuon DESC, pm.MaPhieuMuon DESC LIMIT 5`,
      )
      .all() as any[];

    const recentReturns = await db
      .prepare(
        `SELECT 'TRA' AS loai, pt.MaPhieuTra AS maPhieu, dg.HoTen AS tenDocGia, pt.NgayTra AS ngay,
                CASE WHEN pt.TongTienPhat > 0
                     THEN 'Trả sách (phạt ' || CAST(pt.TongTienPhat AS INTEGER) || ' ₫)'
                     ELSE 'Trả sách đúng hạn' END AS moTa
         FROM PHIEUTRA pt
         JOIN DOCGIA dg ON dg.MaDocGia = pt.MaDocGia
         ORDER BY pt.NgayTra DESC, pt.MaPhieuTra DESC LIMIT 5`,
      )
      .all() as any[];

    const recentFines = await db
      .prepare(
        `SELECT 'THU_PHAT' AS loai, p.MaPhieuThu AS maPhieu, dg.HoTen AS tenDocGia, p.NgayThu AS ngay,
                'Thu ' || CAST(p.SoTienThu AS INTEGER) || ' ₫ (còn nợ ' || CAST(p.ConLai AS INTEGER) || ' ₫)' AS moTa
         FROM PHIEUTHUTIENPHAT p
         JOIN DOCGIA dg ON dg.MaDocGia = p.MaDocGia
         ORDER BY p.NgayThu DESC, p.MaPhieuThu DESC LIMIT 5`,
      )
      .all() as any[];

    const giaoDichGanDay = [...recentLoans, ...recentReturns, ...recentFines]
      .sort((a, b) => (b.ngay > a.ngay ? 1 : b.ngay < a.ngay ? -1 : 0))
      .slice(0, 8);

    res.json({
      tongSach,
      sachCoSan,
      sachDangMuon,
      tongDocGia: readerStats.tongDocGia,
      docGiaConHan: readerStats.docGiaConHan || 0,
      sachQuaHan: overdueCount,
      tongNoHienHanh: readerStats.tongNoHienHanh || 0,
      luotMuonThangNay,
      muonTheoTheLoai,
      xuHuongMuon6Thang,
      giaoDichGanDay,
    });
  }),
);

/* ===========================
 * BM2 & BM3: THELOAI, TACGIA, SACH
 * =========================== */

router.get("/theloai", requireAuth, async (_req, res) => {
  const rows = await db
    .prepare(
      `SELECT tl.MaTheLoai, tl.TenTheLoai, COUNT(s.MaSach) AS SoLuongSach
       FROM THELOAI tl
       LEFT JOIN SACH s ON s.MaTheLoai = tl.MaTheLoai
       GROUP BY tl.MaTheLoai, tl.TenTheLoai
       ORDER BY tl.MaTheLoai ASC`,
    )
    .all();
  res.json(rows);
});

router.get("/tacgia", requireAuth, async (_req, res) => {
  const rows = await db
    .prepare(
      `SELECT tg.*, COUNT(st.MaSach) AS SoLuongSach
       FROM TACGIA tg
       LEFT JOIN SACH_TACGIA st ON st.MaTacGia = tg.MaTacGia
       GROUP BY tg.MaTacGia, tg.TenTacGia
       ORDER BY tg.TenTacGia ASC`,
    )
    .all();
  res.json(rows);
});

const authorBodySchema = z.object({
  TenTacGia: z.string().trim().min(2, "Tên tác giả tối thiểu 2 ký tự."),
});

router.post(
  "/tacgia",
  requireAuth,
  requirePermission("CATALOG_EDIT"),
  async (req: AuthenticatedRequest, res) => {
    const parsed = authorBodySchema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);
    const name = parsed.data.TenTacGia;
    const dup = await db
      .prepare("SELECT MaTacGia FROM TACGIA WHERE LOWER(TenTacGia) = LOWER(?)")
      .get(name);
    if (dup) {
      res.status(400).json({ error: "Tác giả này đã tồn tại trong hệ thống." });
      return;
    }
    const info = await db
      .prepare("INSERT INTO TACGIA (TenTacGia) VALUES (?)")
      .run(name);
    await writeAuditLog({
      MaTaiKhoan: req.user!.MaTaiKhoan,
      TenDangNhap: req.user!.TenDangNhap,
      VaiTro: req.user!.VaiTro,
      HanhDong: "THEM_TAC_GIA",
      BangTacDong: "TACGIA",
      ChiTiet: `Thêm tác giả "${name}" (#${info.lastInsertRowid}).`,
    });
    res
      .status(201)
      .json({
        MaTacGia: Number(info.lastInsertRowid),
        TenTacGia: name,
        SoLuongSach: 0,
      });
  },
);

router.put(
  "/tacgia/:id",
  requireAuth,
  requirePermission("CATALOG_EDIT"),
  async (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = await db
      .prepare("SELECT * FROM TACGIA WHERE MaTacGia = ?")
      .get(id) as { MaTacGia: number; TenTacGia: string } | undefined;
    if (!existing) {
      res.status(404).json({ error: "Không tìm thấy tác giả." });
      return;
    }
    const parsed = authorBodySchema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);
    const name = parsed.data.TenTacGia;
    const dup = await db
      .prepare(
        "SELECT MaTacGia FROM TACGIA WHERE LOWER(TenTacGia) = LOWER(?) AND MaTacGia != ?",
      )
      .get(name, id);
    if (dup) {
      res.status(400).json({ error: "Tên tác giả đã trùng với tác giả khác." });
      return;
    }
    await db.prepare("UPDATE TACGIA SET TenTacGia = ? WHERE MaTacGia = ?").run(
      name,
      id,
    );
    await writeAuditLog({
      MaTaiKhoan: req.user!.MaTaiKhoan,
      TenDangNhap: req.user!.TenDangNhap,
      VaiTro: req.user!.VaiTro,
      HanhDong: "CAP_NHAT_TAC_GIA",
      BangTacDong: "TACGIA",
      ChiTiet: `Đổi tên tác giả #${id}: "${existing.TenTacGia}" → "${name}".`,
    });
    const count = (
      await db
        .prepare("SELECT COUNT(*) AS cnt FROM SACH_TACGIA WHERE MaTacGia = ?")
        .get(id) as { cnt: number }
    ).cnt;
    res.json({ MaTacGia: id, TenTacGia: name, SoLuongSach: count });
  },
);

router.delete(
  "/tacgia/:id",
  requireAuth,
  requirePermission("CATALOG_EDIT"),
  async (req: AuthenticatedRequest, res) => {
    const id = Number(req.params.id);
    const existing = await db
      .prepare("SELECT * FROM TACGIA WHERE MaTacGia = ?")
      .get(id) as { MaTacGia: number; TenTacGia: string } | undefined;
    if (!existing) {
      res.status(404).json({ error: "Không tìm thấy tác giả." });
      return;
    }
    const used = (
      await db
        .prepare("SELECT COUNT(*) AS cnt FROM SACH_TACGIA WHERE MaTacGia = ?")
        .get(id) as { cnt: number }
    ).cnt;
    if (used > 0) {
      res.status(400).json({
        error: `Không thể xóa tác giả đang gắn với ${used} đầu sách. Hãy cập nhật lại sách trước.`,
      });
      return;
    }
    await db.prepare("DELETE FROM TACGIA WHERE MaTacGia = ?").run(id);
    await writeAuditLog({
      MaTaiKhoan: req.user!.MaTaiKhoan,
      TenDangNhap: req.user!.TenDangNhap,
      VaiTro: req.user!.VaiTro,
      HanhDong: "XOA_TAC_GIA",
      BangTacDong: "TACGIA",
      ChiTiet: `Xóa tác giả #${id} – "${existing.TenTacGia}".`,
    });
    res.json({ success: true });
  },
);

const bookOptionKind = z.enum(["publisher", "language", "source", "subject"]);
router.get("/bookEntryOptions/:kind", requireAuth, requirePermission("CATALOG_VIEW", "CATALOG_EDIT"), asyncHandler(async (req, res) => {
  const kind = bookOptionKind.safeParse(req.params.kind);
  if (!kind.success) return res.status(400).json({ error: "Unsupported book option kind." });
  const rows = await db.prepare("SELECT value FROM book_entry_options WHERE kind = ? ORDER BY LOWER(value), value").all(kind.data);
  res.json(rows);
}));

router.post("/bookEntryOptions/:kind", requireAuth, requirePermission("CATALOG_EDIT"), asyncHandler(async (req: AuthenticatedRequest, res) => {
  const kind = bookOptionKind.safeParse(req.params.kind);
  const value = z.string().trim().min(1).max(160).safeParse(req.body?.value);
  if (!kind.success || !value.success) return res.status(400).json({ error: "A valid option kind and value are required." });
  await db.prepare("INSERT INTO book_entry_options (kind, value) VALUES (?, ?) ON CONFLICT (kind, value) DO NOTHING").run(kind.data, value.data);
  await writeAuditLog({ MaTaiKhoan: req.user!.MaTaiKhoan, TenDangNhap: req.user!.TenDangNhap, VaiTro: req.user!.VaiTro, HanhDong: "ADD_BOOK_OPTION", BangTacDong: "BOOK_ENTRY_OPTIONS", ChiTiet: `Added ${kind.data} option: ${value.data}.` });
  res.status(201).json({ kind: kind.data, value: value.data });
}));

router.delete("/bookEntryOptions/:kind/:value", requireAuth, requirePermission("CATALOG_EDIT"), asyncHandler(async (req: AuthenticatedRequest, res) => {
  const kind = bookOptionKind.safeParse(req.params.kind);
  if (!kind.success) return res.status(400).json({ error: "Unsupported book option kind." });
  const value = decodeURIComponent(req.params.value);
  const deleted = await db.prepare("DELETE FROM book_entry_options WHERE kind = ? AND value = ?").run(kind.data, value);
  if (!deleted.changes) return res.status(404).json({ error: "Book option was not found." });
  await writeAuditLog({ MaTaiKhoan: req.user!.MaTaiKhoan, TenDangNhap: req.user!.TenDangNhap, VaiTro: req.user!.VaiTro, HanhDong: "DELETE_BOOK_OPTION", BangTacDong: "BOOK_ENTRY_OPTIONS", ChiTiet: `Removed ${kind.data} option: ${value}.` });
  res.json({ success: true });
}));

router.get(
  "/sach",
  requireAuth,
  requirePermission("CATALOG_VIEW", "CATALOG_EDIT", "LOAN_CREATE", "RETURN_PROCESS", "ACQ_RECEIVE"),
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q : undefined;
    const maTheLoai =
      typeof req.query.maTheLoai === "string" ? req.query.maTheLoai : undefined;
    const tinhTrang =
      typeof req.query.tinhTrang === "string" ? req.query.tinhTrang : undefined;
    res.json(await getBooksWithStatus({ q, maTheLoai, tinhTrang }));
  }),
);

const bookBodySchema = z.object({
  TenSach: z.string().trim().min(2, "Tên sách phải có ít nhất 2 ký tự."),
  MaTheLoai: z.string().trim().min(1, "Vui lòng chọn thể loại sách."),
  NamXuatBan: z.coerce.number().int("Năm xuất bản phải là số nguyên."),
  NhaXuatBan: z.string().trim().min(2, "Vui lòng nhập nhà xuất bản."),
  NgayNhap: z.string().trim().optional(),
  TriGia: z.coerce.number().min(0, "Trị giá sách phải lớn hơn hoặc bằng 0."),
  TacGiaList: z
    .array(z.string().trim().min(1))
    .min(1, "Vui lòng nhập ít nhất 1 tác giả."),
  // Chú thích: Ảnh bìa có thể là URL Storage HTTPS hoặc đường dẫn nội bộ như /resources/books/....
  AnhBia: z.string().trim().refine((value) => {
    if (value.startsWith("/") && !value.startsWith("//")) return true;
    try {
      const url = new URL(value);
      return url.protocol === "https:" || url.protocol === "http:";
    } catch {
      return false;
    }
  }, "Ảnh bìa phải là URL HTTP(S) hoặc đường dẫn nội bộ hợp lệ.").nullable().optional(),
  SoLuong: z.coerce.number().int().min(1).max(500).optional(),
});

async function rememberBookOptions(book: Record<string, unknown>): Promise<void> {
  const insert = db.prepare("INSERT INTO book_entry_options (kind, value) VALUES (?, ?) ON CONFLICT (kind, value) DO NOTHING");
  const values: Array<[string, unknown]> = [
    ["publisher", book.NhaXuatBan],
    ["language", book.NgonNgu],
    ["source", book.NguonTaiLieu],
    ["subject", book.ChuDe],
  ];
  for (const [kind, raw] of values) {
    const value = typeof raw === "string" ? raw.trim() : "";
    if (value) await insert.run(kind, value);
  }
}

async function upsertBookAuthors(
  maSach: string,
  tacGiaNames: string[],
): Promise<void> {
  await db.prepare("DELETE FROM SACH_TACGIA WHERE MaSach = ?").run(maSach);
  const findAuthor = db.prepare(
    "SELECT MaTacGia FROM TACGIA WHERE LOWER(TenTacGia) = LOWER(?)",
  );
  const createAuthor = db.prepare("INSERT INTO TACGIA (TenTacGia) VALUES (?)");
  const linkAuthor = db.prepare(
    "INSERT OR IGNORE INTO SACH_TACGIA (MaSach, MaTacGia) VALUES (?, ?)",
  );

  for (const rawName of tacGiaNames) {
    const name = rawName.trim();
    if (!name) continue;
    let row = (await findAuthor.get(name)) as
      | { MaTacGia: number }
      | undefined;
    if (!row) {
      const info = await createAuthor.run(name);
      row = { MaTacGia: Number(info.lastInsertRowid) };
    }
    await linkAuthor.run(maSach, row.MaTacGia);
  }
}

router.post(
  "/sach",
  requireAuth,
  requirePermission("CATALOG_EDIT"),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const parsed = bookBodySchema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);

    const data = parsed.data;
    const ngayNhap = data.NgayNhap || todayIsoDate();
    const catExists = await db
      .prepare("SELECT 1 FROM THELOAI WHERE MaTheLoai = ?")
      .get(data.MaTheLoai);
    if (!catExists) {
      res.status(400).json({ error: "Thể loại sách không tồn tại." });
      return;
    }

    const thamSo = await getThamSo();
    const check = validateBookIntake(
      data.NamXuatBan,
      ngayNhap,
      data.TriGia,
      thamSo,
    );
    if (!check.valid) {
      res.status(400).json({ error: check.error });
      return;
    }

    const maSach = await generateNextId("SACH", "MaSach", "S");
    const meta = req.body ?? {};
    const tx = db.transaction(async () => {
      await db.prepare(
        `INSERT INTO SACH (MaSach, TenSach, MaTheLoai, NamXuatBan, NhaXuatBan, NgayNhap, TriGia, MaNganh, NgonNgu, NguonTaiLieu, ChuDe, NoiBat, MaKeSach, AnhBia, MoTa)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        maSach,
        data.TenSach,
        data.MaTheLoai,
        data.NamXuatBan,
        data.NhaXuatBan,
        ngayNhap,
        data.TriGia,
        meta.MaNganh || "CNTT",
        meta.NgonNgu || "Tiếng Việt",
        meta.NguonTaiLieu || "Giáo trình UIT",
        meta.ChuDe ?? null,
        meta.NoiBat ? 1 : 0,
        meta.MaKeSach || "T1-MOI-01",
        meta.AnhBia ?? null,
        meta.MoTa ?? null,
      );
      await upsertBookAuthors(maSach, data.TacGiaList);
      await rememberBookOptions({ ...meta, NhaXuatBan: data.NhaXuatBan });
      const quantity = Math.min(500, Math.max(0, Number(meta.SoLuong) || 0));
      await db.prepare("INSERT INTO SOLUONGSACH (MaSach, SoLuong) VALUES (?, ?)").run(maSach, quantity);
    });
    await tx();

    await writeAuditLog({
      MaTaiKhoan: req.user!.MaTaiKhoan,
      TenDangNhap: req.user!.TenDangNhap,
      VaiTro: req.user!.VaiTro,
      HanhDong: "TIEP_NHAN_SACH",
      BangTacDong: "SACH",
      ChiTiet: `Tiếp nhận sách mới ${maSach} – "${data.TenSach}" (NXB ${data.NamXuatBan}).`,
    });

    const created = (await getBooksWithStatus()).find(
      (b) => b.MaSach === maSach,
    );
    res.status(201).json(created);
  }),
);

router.put(
  "/sach/:id",
  requireAuth,
  requirePermission("CATALOG_EDIT"),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const id = req.params.id;
    const existing = await db
      .prepare("SELECT * FROM SACH WHERE MaSach = ?")
      .get(id) as any;
    if (!existing) {
      res.status(404).json({ error: "Không tìm thấy đầu sách." });
      return;
    }

    const parsed = bookBodySchema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);
    const data = parsed.data;
    const ngayNhap = data.NgayNhap || existing.NgayNhap;
    const thamSo = await getThamSo();

    const check = validateBookIntake(
      data.NamXuatBan,
      ngayNhap,
      data.TriGia,
      thamSo,
    );
    if (!check.valid) {
      res.status(400).json({ error: check.error });
      return;
    }

    const meta = req.body ?? {};
    const tx = db.transaction(async () => {
      await db.prepare(
        `UPDATE SACH
         SET TenSach = ?, MaTheLoai = ?, NamXuatBan = ?, NhaXuatBan = ?, NgayNhap = ?, TriGia = ?,
             MaNganh = COALESCE(?, MaNganh), NgonNgu = COALESCE(?, NgonNgu),
             NguonTaiLieu = COALESCE(?, NguonTaiLieu), ChuDe = COALESCE(?, ChuDe),
             MaKeSach = COALESCE(?, MaKeSach), MoTa = COALESCE(?, MoTa), AnhBia = COALESCE(?, AnhBia)
         WHERE MaSach = ?`,
      ).run(
        data.TenSach,
        data.MaTheLoai,
        data.NamXuatBan,
        data.NhaXuatBan,
        ngayNhap,
        data.TriGia,
        meta.MaNganh ?? null,
        meta.NgonNgu ?? null,
        meta.NguonTaiLieu ?? null,
        meta.ChuDe ?? null,
        meta.MaKeSach ?? null,
        meta.MoTa ?? null,
        meta.AnhBia ?? null,
        id,
      );
      if (meta.SoLuong !== undefined) {
        const quantity = Math.min(500, Math.max(0, Number(meta.SoLuong) || 0));
        await db.prepare(
          "INSERT INTO SOLUONGSACH (MaSach, SoLuong) VALUES (?, ?) ON CONFLICT (MaSach) DO UPDATE SET SoLuong = excluded.SoLuong",
        ).run(id, quantity);
      }
      upsertBookAuthors(id, data.TacGiaList);
      await rememberBookOptions({ ...meta, NhaXuatBan: data.NhaXuatBan });
    });
    await tx();

    await writeAuditLog({
      MaTaiKhoan: req.user!.MaTaiKhoan,
      TenDangNhap: req.user!.TenDangNhap,
      VaiTro: req.user!.VaiTro,
      HanhDong: "CAP_NHAT_SACH",
      BangTacDong: "SACH",
      ChiTiet: `Cập nhật thông tin sách ${id} – "${data.TenSach}".`,
    });

    const updated = (await getBooksWithStatus()).find((b) => b.MaSach === id);
    res.json(updated);
  }),
);

router.delete(
  "/sach/:id",
  requireAuth,
  requirePermission("CATALOG_EDIT"),
  async (req: AuthenticatedRequest, res) => {
    const id = req.params.id;
    const existing = await db
      .prepare("SELECT * FROM SACH WHERE MaSach = ?")
      .get(id) as any;
    if (!existing) {
      res.status(404).json({ error: "Không tìm thấy đầu sách." });
      return;
    }
    const activeLoanCnt = (
      await db
        .prepare(
          `SELECT COUNT(*) AS cnt
           FROM CHITIETPHIEUMUON ct
           WHERE ct.MaSach = ?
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
        error: `Không thể xóa sách "${existing.TenSach}" vì đang có ${activeLoanCnt} lượt mượn chưa trả. Vui lòng nhận trả sách trước khi xóa.`,
      });
      return;
    }

    const loanHistoryCnt = (
      await db.prepare("SELECT COUNT(*) AS cnt FROM CHITIETPHIEUMUON WHERE MaSach = ?").get(id) as { cnt: number }
    ).cnt;
    if (loanHistoryCnt > 0) {
      res.status(400).json({
        error: "Không thể xóa sách đã có lịch sử mượn/trả để bảo toàn lịch sử lưu thông.",
      });
      return;
    }

    if (await db.prepare("SELECT 1 FROM DATTRUOC WHERE MaSach = ? LIMIT 1").get(id)) {
      return res.status(409).json({ code: "BOOK_RESERVED", message: "Không thể xóa sách có lịch sử đặt trước." });
    }
    await db.prepare("DELETE FROM SACH WHERE MaSach = ?").run(id);
    await writeAuditLog({
      MaTaiKhoan: req.user!.MaTaiKhoan,
      TenDangNhap: req.user!.TenDangNhap,
      VaiTro: req.user!.VaiTro,
      HanhDong: "XOA_SACH",
      BangTacDong: "SACH",
      ChiTiet: `Xóa sách ${id} – "${existing.TenSach}".`,
    });
    res.json({ success: true });
  },
);
