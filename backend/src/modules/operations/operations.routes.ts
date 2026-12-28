import { staffPermission } from "../../middleware/auth";
import { mayGrant } from "@se104/library-shared/lib/permissions";
import { createAsyncRouter, postgres, withPostgresTransaction } from "../../database/postgres";
import { z } from "zod";
import {
  addMonthsIso,
  todayIsoDate,
} from "@se104/library-shared/lib/businessRules";
import {
  requireAuth,
  requireRole,
  requirePermission,
  hasPermission,
  type AuthenticatedRequest,
} from "../../middleware/auth";
import { db, writeAuditLog } from "../../database/legacy-db";
import { getThamSo, sendZodError } from "../../shared/route-utils";

export const operationalRouter = createAsyncRouter();

async function nextPrefixedId(
  table: string,
  col: string,
  prefix: string,
  pad = 3,
): Promise<string> {
  const rows = await db.prepare(`SELECT ${col} AS id FROM ${table}`).all() as Array<{
    id: string;
  }>;
  let maxNum = 0;
  const re = new RegExp(`^${prefix}(\\d+)$`);
  for (const r of rows) {
    const m = re.exec(r.id);
    if (m) maxNum = Math.max(maxNum, Number(m[1]));
  }
  return `${prefix}${String(maxNum + 1).padStart(pad, "0")}`;
}

/* ===========================
 * 1. CHI NHÁNH & KỆ SÁCH
 * =========================== */
operationalRouter.get("/ops/branches", async (_req, res) => {
  const branches = await db.prepare("SELECT * FROM CHINHANH ORDER BY MaCN ASC").all();
  const shelves = await db
    .prepare(
      `SELECT k.*, c.TenCN FROM KESACH k JOIN CHINHANH c ON c.MaCN = k.MaCN ORDER BY k.MaCN, k.MaKe`,
    )
    .all();
  res.json({ branches, shelves });
});

operationalRouter.post(
  "/ops/branches",
  requireAuth,
  requirePermission("REGULATION_EDIT"),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      MaCN: z.string().trim().min(2).max(10),
      TenCN: z.string().trim().min(2),
      DiaChi: z.string().trim().min(2),
      SDT: z.string().trim().min(6),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);
    const d = parsed.data;
    const exists = await db
      .prepare("SELECT 1 FROM CHINHANH WHERE MaCN = ?")
      .get(d.MaCN);
    if (exists) {
      res.status(400).json({ error: `Mã chi nhánh ${d.MaCN} đã tồn tại.` });
      return;
    }
    await db.prepare(
      "INSERT INTO CHINHANH (MaCN, TenCN, DiaChi, SDT) VALUES (?, ?, ?, ?)",
    ).run(d.MaCN, d.TenCN, d.DiaChi, d.SDT);
    await writeAuditLog({
      MaTaiKhoan: req.user!.MaTaiKhoan,
      TenDangNhap: req.user!.TenDangNhap,
      VaiTro: req.user!.VaiTro,
      HanhDong: "THEM_CHI_NHANH",
      BangTacDong: "CHINHANH",
      ChiTiet: `Thêm chi nhánh ${d.MaCN} – ${d.TenCN}.`,
    });
    res.status(201).json(d);
  },
);

operationalRouter.post(
  "/ops/shelves",
  requireAuth,
  requirePermission("COPY_MANAGE"),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      MaKe: z.string().trim().min(2).max(15),
      MaCN: z.string().trim().min(2),
      ViTri: z.string().trim().min(2),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);
    const d = parsed.data;
    await db.prepare(
      `INSERT INTO KESACH (MaKe, MaCN, ViTri) VALUES (?, ?, ?)
       ON CONFLICT (MaKe) DO UPDATE SET MaCN = EXCLUDED.MaCN, ViTri = EXCLUDED.ViTri`,
    ).run(d.MaKe, d.MaCN, d.ViTri);
    res.status(201).json(d);
  },
);

/* ===========================
 * 3. VÒNG ĐỜI THẺ THƯ VIỆN
 * =========================== */
operationalRouter.get(
  "/ops/cards/:maDocGia",
  requireAuth,
  staffPermission("READER_MANAGE", "CARD_LOCK"),
  async (req: AuthenticatedRequest, res) => {
    if (
      req.user!.VaiTro === "READER" &&
      req.user!.MaDocGia !== req.params.maDocGia
    ) {
      res
        .status(403)
        .json({ error: "Bạn chỉ được xem lịch sử thẻ của chính mình." });
      return;
    }
    const rows = await db
      .prepare(
        "SELECT * FROM THETHUVIEN WHERE MaDocGia = ? ORDER BY NgayLap DESC, MaThe DESC",
      )
      .all(req.params.maDocGia);
    res.json(rows);
  },
);

async function renewalBlock(readerId: string, debt: number) {
  if (debt > 0) return "Vui lòng thanh toán nợ phạt trước khi gia hạn.";
  const overdue = await postgres.one(
    `SELECT 1 FROM chitietphieumuon ct JOIN phieumuon pm USING (maphieumuon)
     LEFT JOIN chitietphieutra tr USING (machitietmuon)
     WHERE pm.madocgia = $1 AND tr.machitiettra IS NULL AND ct.hantra < $2 LIMIT 1`,
    [readerId, todayIsoDate()]);
  return overdue ? "Vui lòng trả tài liệu quá hạn trước khi gia hạn." : null;
}

function cardAudit(user: NonNullable<AuthenticatedRequest["user"]>, action: string, detail: string) {
  return writeAuditLog({
    MaTaiKhoan: user.MaTaiKhoan, TenDangNhap: user.TenDangNhap, VaiTro: user.VaiTro,
    HanhDong: action, BangTacDong: "THETHUVIEN", ChiTiet: detail,
  });
}

operationalRouter.get("/ops/card-requests", requireAuth, staffPermission("READER_MANAGE", "CARD_LOCK"), async (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  res.set("Cache-Control", "no-store");
  if (user.VaiTro === "READER") {
    const state = await postgres.one(
      `SELECT c.mathe AS "currentCard", r.kind AS "cardAction", r.rejection AS "denialNote"
       FROM docgia d LEFT JOIN thethuvien c ON c.madocgia = d.madocgia AND c.trangthai = 'Đang dùng'
       LEFT JOIN card_requests r ON r.reader_id = d.madocgia WHERE d.madocgia = $1`, [user.MaDocGia]);
    return res.json(state || {});
  }
  res.json(await postgres.query(
    `SELECT r.id AS "queueId", r.kind AS "cardAction", d.madocgia AS "readerCode",
            d.hoten AS "applicantName", d.ngayhethan AS "currentExpiry", r.card_id AS "physicalCard",
            to_char(r.submitted_at AT TIME ZONE 'Asia/Ho_Chi_Minh','DD/MM/YYYY HH24:MI') AS "sentTime"
     FROM card_requests r JOIN docgia d ON d.madocgia = r.reader_id
     WHERE r.rejection IS NULL AND (r.kind = 'LOST' OR $1 IN ('ADMIN', 'LIBRARIAN')) ORDER BY r.submitted_at`, [user.VaiTro]));
});

for (const action of ["renew", "report-lost"] as const) {
  operationalRouter.post("/ops/cards/:maDocGia/" + action, requireAuth, staffPermission(action === "report-lost" ? "CARD_LOCK" : "READER_MANAGE"), async (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const readerId = req.params.maDocGia;
    if (user.VaiTro === "READER" && user.MaDocGia !== readerId) return res.sendStatus(403);
    const lost = action === "report-lost";
    let renewedUntil: string | undefined;
    const error = await withPostgresTransaction(async tx => {
      const card = await tx.one<{ physicalCard: string; debt: number; currentExpiry: string }>(
        `SELECT c.mathe AS "physicalCard", d.tongno AS debt, d.ngayhethan AS "currentExpiry" FROM docgia d JOIN thethuvien c USING (madocgia)
         WHERE d.madocgia = $1 AND c.trangthai = 'Đang dùng' FOR UPDATE OF d,c`, [readerId]);
      if (!card) return "Không có thẻ đang dùng. Vui lòng liên hệ quầy thư viện.";
      if (lost && req.body?.physicalCard !== card.physicalCard) return "Mã thẻ đã thay đổi. Vui lòng tải lại trang.";
      if (!lost) {
        if (user.VaiTro === "READER" && card.currentExpiry >= todayIsoDate()) {
          return "Bạn chỉ có thể yêu cầu gia hạn khi thẻ đã hết hạn.";
        }
        const block = await renewalBlock(readerId, card.debt);
        if (block) return block;
        if (user.VaiTro !== "READER") {
          const months = (await getThamSo()).ThoiHanThe;
          const expiry = addMonthsIso(card.currentExpiry > todayIsoDate() ? card.currentExpiry : todayIsoDate(), months);
          renewedUntil = expiry;
          await tx.execute("UPDATE docgia SET ngayhethan = $1 WHERE madocgia = $2", [expiry, readerId]);
          await tx.execute("UPDATE thethuvien SET ngayhethan = $1 WHERE mathe = $2", [expiry, card.physicalCard]);
          await tx.execute("DELETE FROM card_requests WHERE reader_id = $1 AND kind = 'RENEW'", [readerId]);
          await cardAudit(user, "GIA_HAN_THE_THU_CONG", `${card.physicalCard} đến ${expiry}`);
          return null;
        }
      }
      // A loss report supersedes any renewal of that physical card.
      const inserted = await tx.one(
        `INSERT INTO card_requests (reader_id, card_id, kind) VALUES ($1,$2,$3)
         ON CONFLICT (reader_id) DO UPDATE SET id = EXCLUDED.id, card_id = EXCLUDED.card_id,
           kind = EXCLUDED.kind, submitted_at = NOW(), rejection = NULL
         WHERE card_requests.rejection IS NOT NULL OR EXCLUDED.kind = 'LOST' RETURNING id`,
        [readerId, card.physicalCard, lost ? "LOST" : "RENEW"]);
      if (!inserted) return "Bạn đã có yêu cầu chờ xử lý.";
      if (lost) await tx.execute(
        "UPDATE thethuvien SET trangthai = 'Đã báo mất', lydokhoa = 'Báo mất thẻ vật lý' WHERE mathe = $1",
        [card.physicalCard]);
      await cardAudit(user, lost ? "BAO_MAT_THE" : "YEU_CAU_GIA_HAN_THE", card.physicalCard);
      return null;
    });
    if (error) return res.status(409).json({ code: "CARD_UNAVAILABLE", message: error });
    res.status(renewedUntil ? 200 : 202).json({ success: true, ...(renewedUntil ? { expiresAt: renewedUntil } : {}) });
  });
}

operationalRouter.post("/ops/card-requests/:id/decision", requireAuth, requirePermission("READER_MANAGE"), async (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const id = Number(req.params.id);
    const parsed = z.object({ approveCard: z.boolean(), denialNote: z.string().trim().max(500).optional() }).safeParse(req.body);
    if (!Number.isSafeInteger(id) || id <= 0 || !parsed.success || (!parsed.data.approveCard && !parsed.data.denialNote)) {
      return res.status(400).json({ code: "INVALID_DECISION", message: "Vui lòng kiểm tra quyết định và lý do từ chối." });
    }
    const { approveCard, denialNote } = parsed.data;
    const error = await withPostgresTransaction(async tx => {
      const row = await tx.one<{ readerCode: string; currentExpiry: string; debt: number; physicalCard: string; cardAction: string; stateLabel: string }>(
        `SELECT d.madocgia AS "readerCode", d.ngayhethan AS "currentExpiry", d.tongno AS debt,
                c.mathe AS "physicalCard", r.kind AS "cardAction", c.trangthai AS "stateLabel"
         FROM docgia d JOIN card_requests r ON d.madocgia = r.reader_id
         JOIN thethuvien c ON c.mathe = r.card_id AND c.madocgia = d.madocgia
         WHERE r.id = $1 AND r.rejection IS NULL FOR UPDATE OF d,c,r`, [id]);
      if (!row) return "Yêu cầu đã được xử lý hoặc không còn tồn tại.";
      if (row.cardAction === "RENEW") {
        if (!approveCard) {
          await tx.execute("UPDATE card_requests SET rejection = $2 WHERE id = $1", [id, denialNote]);
          await cardAudit(user, "TU_CHOI_GIA_HAN", row.physicalCard);
          return null;
        }
        if (row.stateLabel !== "Đang dùng") return "Thẻ đã bị khóa.";
        const block = await renewalBlock(row.readerCode, row.debt);
        if (block) return block;
        const today = todayIsoDate();
        const expiry = addMonthsIso(row.currentExpiry > today ? row.currentExpiry : today, (await getThamSo()).ThoiHanThe);
        await tx.execute("UPDATE docgia SET ngayhethan = $1 WHERE madocgia = $2", [expiry, row.readerCode]);
        await tx.execute("UPDATE thethuvien SET ngayhethan = $1 WHERE mathe = $2", [expiry, row.physicalCard]);
        await cardAudit(user, "GIA_HAN_THE", `${row.physicalCard} đến ${expiry}`);
      } else {
        if (!approveCard || row.stateLabel !== "Đã báo mất") return "Vui lòng xác minh thẻ báo mất trước khi cấp lại.";
        const replacement = `TV-${row.readerCode}-R${id}`;
        await tx.execute(
          `INSERT INTO thethuvien (mathe,madocgia,ngaylap,ngayhethan,trangthai)
           VALUES ($1,$2,$3,$4,'Đang dùng')`, [replacement, row.readerCode, todayIsoDate(), row.currentExpiry]);
        await cardAudit(user, "CAP_LAI_THE", `${row.physicalCard} → ${replacement}`);
      }
      await tx.execute("DELETE FROM card_requests WHERE id = $1", [id]);
      return null;
    });
    if (error) return res.status(error.startsWith("Chỉ ") ? 403 : 409).json({ code: "CARD_DECISION", message: error });
    res.json({ success: true });
  });

operationalRouter.post(
  "/ops/cards/:maDocGia/lock",
  requireAuth,
  requirePermission("CARD_LOCK"),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      LyDoKhoa: z.string().trim().min(3, "Vui lòng nhập lý do khoá thẻ."),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);

    const maDocGia = req.params.maDocGia;
    await db.prepare(
      `UPDATE THETHUVIEN SET TrangThai = 'Đã khoá', LyDoKhoa = ? WHERE MaDocGia = ? AND TrangThai = 'Đang dùng'`,
    ).run(parsed.data.LyDoKhoa, maDocGia);

    await writeAuditLog({
      MaTaiKhoan: req.user!.MaTaiKhoan,
      TenDangNhap: req.user!.TenDangNhap,
      VaiTro: req.user!.VaiTro,
      HanhDong: "KHOA_THE",
      BangTacDong: "THETHUVIEN",
      ChiTiet: `Khoá thẻ độc giả ${maDocGia}. Lý do: ${parsed.data.LyDoKhoa}.`,
    });
    res.json({ ok: true });
  },
);

/* ===========================
 * 4. MA TRẬN PHÂN QUYỀN & PHẠM VI CHI NHÁNH
 * =========================== */
operationalRouter.get("/ops/permissions/me", requireAuth, async (req: AuthenticatedRequest, res) => {
  const role = req.user!.VaiTro;
  const rows = await postgres.query<{ MaQuyen: string }>(
    `SELECT q.maquyen AS "MaQuyen" FROM quyen q
     WHERE $1 = 'ADMIN' OR EXISTS (SELECT 1 FROM vaitroquyen v
       WHERE v.mavaitro = $1 AND v.maquyen = q.maquyen) ORDER BY q.maquyen`, [role]);
  res.set("Cache-Control", "no-store").json({ grants: rows.map(row => row.MaQuyen).filter(code => mayGrant(role, code)) });
});

operationalRouter.get(
  "/ops/permissions/matrix",
  requireAuth,
  requirePermission("ACCOUNT_MANAGE"),
  async (_req, res) => {
    const permissions = await db
      .prepare("SELECT * FROM QUYEN ORDER BY NhomChucNang, MaQuyen")
      .all();
    const rolePermissions = await db.prepare(`
      SELECT 'ADMIN' AS MaVaiTro, MaQuyen FROM QUYEN
      UNION ALL
      SELECT MaVaiTro, MaQuyen FROM VAITROQUYEN WHERE MaVaiTro <> 'ADMIN'
    `).all();
    const branchScopes = await db.prepare("SELECT * FROM PHAMVICHINHANH").all();
    const branches = await db.prepare("SELECT * FROM CHINHANH ORDER BY MaCN").all();
    res.json({ permissions, rolePermissions: rolePermissions.filter((row: any) => mayGrant(row.MaVaiTro, row.MaQuyen)), branchScopes, branches });
  },
);

const createPermissionSchema = z.object({
  MaQuyen: z.string().trim().toUpperCase().regex(/^CUSTOM_[A-Z0-9_]{1,56}$/, "Mã quyền mới phải bắt đầu bằng CUSTOM_ và chỉ gồm chữ in hoa, số, dấu gạch dưới."),
  TenQuyen: z.string().trim().min(2).max(120),
  NhomChucNang: z.string().trim().min(2).max(80),
});

const updatePermissionSchema = z.object({
  TenQuyen: z.string().trim().min(2).max(120),
  NhomChucNang: z.string().trim().min(2).max(80),
});

operationalRouter.post(
  "/ops/permissions",
  requireAuth,
  requireRole("ADMIN"),
  async (req: AuthenticatedRequest, res) => {
    const parsed = createPermissionSchema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);
    const data = parsed.data;
    if (await postgres.one("SELECT 1 FROM quyen WHERE maquyen = $1", [data.MaQuyen])) {
      return res.status(409).json({ code: "PERMISSION_EXISTS", message: "Mã quyền này đã tồn tại." });
    }
    await db.prepare("INSERT INTO QUYEN (MaQuyen, TenQuyen, NhomChucNang) VALUES (?, ?, ?)")
      .run(data.MaQuyen, data.TenQuyen, data.NhomChucNang);
    await writeAuditLog({
      MaTaiKhoan: req.user!.MaTaiKhoan,
      TenDangNhap: req.user!.TenDangNhap,
      VaiTro: req.user!.VaiTro,
      HanhDong: "TAO_DANH_MUC_QUYEN",
      BangTacDong: "QUYEN",
      ChiTiet: `Tạo quyền ${data.MaQuyen} (${data.TenQuyen}) thuộc nhóm ${data.NhomChucNang}.`,
    });
    res.status(201).json(data);
  },
);

operationalRouter.put(
  "/ops/permissions/:id",
  requireAuth,
  requireRole("ADMIN"),
  async (req: AuthenticatedRequest, res) => {
    const parsed = updatePermissionSchema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);
    const id = String(req.params.id).trim().toUpperCase();
    const current = await db.prepare("SELECT * FROM QUYEN WHERE MaQuyen = ?").get(id) as { MaQuyen: string; TenQuyen: string; NhomChucNang: string } | undefined;
    if (!current) return res.status(404).json({ message: "Không tìm thấy quyền." });
    await db.prepare("UPDATE QUYEN SET TenQuyen = ?, NhomChucNang = ? WHERE MaQuyen = ?")
      .run(parsed.data.TenQuyen, parsed.data.NhomChucNang, id);
    await writeAuditLog({
      MaTaiKhoan: req.user!.MaTaiKhoan,
      TenDangNhap: req.user!.TenDangNhap,
      VaiTro: req.user!.VaiTro,
      HanhDong: "CAP_NHAT_DANH_MUC_QUYEN",
      BangTacDong: "QUYEN",
      ChiTiet: `Cập nhật quyền ${id}: ${current.TenQuyen} / ${current.NhomChucNang} thành ${parsed.data.TenQuyen} / ${parsed.data.NhomChucNang}.`,
    });
    res.json({ MaQuyen: id, ...parsed.data });
  },
);

operationalRouter.delete(
  "/ops/permissions/:id",
  requireAuth,
  requireRole("ADMIN"),
  async (req: AuthenticatedRequest, res) => {
    const id = String(req.params.id).trim().toUpperCase();
    if (!id.startsWith("CUSTOM_")) {
      return res.status(409).json({ code: "SYSTEM_PERMISSION_PROTECTED", message: "Không thể xóa quyền hệ thống đang được backend sử dụng." });
    }
    const current = await db.prepare("SELECT TenQuyen FROM QUYEN WHERE MaQuyen = ?").get(id) as { TenQuyen: string } | undefined;
    if (!current) return res.status(404).json({ message: "Không tìm thấy quyền." });
    await withPostgresTransaction(async (tx) => {
      await tx.query("DELETE FROM vaitroquyen WHERE mavaitro <> 'ADMIN' AND maquyen = $1", [id]);
      await tx.query("DELETE FROM quyen WHERE maquyen = $1", [id]);
    });
    await writeAuditLog({
      MaTaiKhoan: req.user!.MaTaiKhoan,
      TenDangNhap: req.user!.TenDangNhap,
      VaiTro: req.user!.VaiTro,
      HanhDong: "XOA_DANH_MUC_QUYEN",
      BangTacDong: "QUYEN",
      ChiTiet: `Xóa quyền ${id} (${current.TenQuyen}) và các phân quyền vai trò liên quan.`,
    });
    res.json({ ok: true });
  },
);

operationalRouter.put(
  "/ops/permissions/role",
  requireAuth,
  requirePermission("ACCOUNT_MANAGE"),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      MaVaiTro: z.enum([
        "ADMIN",
        "LIBRARIAN",
        "READER",
      ]),
      MaQuyen: z.string().trim().min(1),
      enabled: z.boolean(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);
    const d = parsed.data;

    if (d.MaVaiTro === "ADMIN") {
      res.status(403).json({
        code: "ADMIN_PERMISSIONS_READ_ONLY",
        message: "Quản trị viên luôn có toàn quyền. Bạn không thể thay đổi quyền của vai trò này.",
      });
      return;
    }

    if (d.enabled && !mayGrant(d.MaVaiTro, d.MaQuyen)) {
      return res.status(403).json({ code: "ROLE_LIMIT", message: "Quyền này không áp dụng cho vai trò đã chọn." });
    }
    if (!await postgres.one("SELECT 1 FROM quyen WHERE maquyen=$1", [d.MaQuyen])) {
      return res.status(400).json({ code: "UNKNOWN_PERMISSION", message: "Mã quyền không tồn tại." });
    }
    if (d.enabled) {
      await db.prepare(
        "INSERT OR IGNORE INTO VAITROQUYEN (MaVaiTro, MaQuyen) VALUES (?, ?)",
      ).run(d.MaVaiTro, d.MaQuyen);
    } else {
      await db.prepare(
        "DELETE FROM VAITROQUYEN WHERE MaVaiTro = ? AND MaQuyen = ?",
      ).run(d.MaVaiTro, d.MaQuyen);
    }

    await writeAuditLog({
      MaTaiKhoan: req.user!.MaTaiKhoan,
      TenDangNhap: req.user!.TenDangNhap,
      VaiTro: req.user!.VaiTro,
      HanhDong: "CAP_NHAT_PHAN_QUYEN",
      BangTacDong: "VAITROQUYEN",
      ChiTiet: `${d.enabled ? "Cấp" : "Thu hồi"} quyền ${d.MaQuyen} cho vai trò ${d.MaVaiTro}.`,
    });
    res.json({ ok: true });
  },
);

operationalRouter.put(
  "/ops/permissions/branch-scope",
  requireAuth,
  requirePermission("ACCOUNT_MANAGE"),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      MaTaiKhoan: z.number().int().positive(),
      MaCN: z.string().trim().min(1),
      enabled: z.boolean(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);
    const d = parsed.data;

    if (d.enabled) {
      await db.prepare(
        "INSERT OR IGNORE INTO PHAMVICHINHANH (MaTaiKhoan, MaCN) VALUES (?, ?)",
      ).run(d.MaTaiKhoan, d.MaCN);
    } else {
      await db.prepare(
        "DELETE FROM PHAMVICHINHANH WHERE MaTaiKhoan = ? AND MaCN = ?",
      ).run(d.MaTaiKhoan, d.MaCN);
    }
    res.json({ ok: true });
  },
);

/* ===========================
 * 5. LỊCH SỬ CẤU HÌNH (QĐ31)
 * =========================== */
operationalRouter.get(
  "/ops/regulations/history",
  requireAuth,
  requirePermission("REGULATION_EDIT"),
  async (_req, res) => {
    const rows = await db
      .prepare(
        "SELECT * FROM LICHSUCAUHINH ORDER BY MaLichSuCauHinh DESC LIMIT 100",
      )
      .all();
    res.json(rows);
  },
);

/* ===========================
 * 6. BỔ SUNG & MUA SẮM TÀI LIỆU
 * =========================== */
operationalRouter.get(
  "/ops/acquisitions",
  requireAuth,
  requirePermission("ACQ_PLAN_APPROVE", "ACQ_RECEIVE"),
  async (_req, res) => {
    const plans = await db
      .prepare("SELECT * FROM KEHOACHMUASAM ORDER BY NgayBatDau DESC")
      .all();
    const suppliers = await db
      .prepare("SELECT * FROM NHACUNGCAP ORDER BY MaNCC ASC")
      .all();
    const rawOrders = await db
      .prepare(
        `SELECT d.*, k.TenKeHoach, n.TenNCC
         FROM DONDATMUA d
         JOIN KEHOACHMUASAM k ON k.MaKeHoach = d.MaKeHoach
         JOIN NHACUNGCAP n ON n.MaNCC = d.MaNCC
         ORDER BY d.NgayDat DESC, d.MaDonDatMua DESC`,
      )
      .all() as Array<Record<string, unknown>>;

    const orders = rawOrders.map(async (o) => {
      const items = await db
        .prepare(
          "SELECT *, (SoLuongDat * DonGia) AS ThanhTien FROM CHITIETDONDATMUA WHERE MaDonDatMua = ?",
        )
        .all(o.MaDonDatMua) as Array<{ ThanhTien: number }>;
      const TongTien = items.reduce(
        (sum, it) => sum + Number(it.ThanhTien || 0),
        0,
      );
      return { ...o, ChiTiet: items, TongTien };
    });

    const receipts = await db
      .prepare(
        "SELECT * FROM PHIEUTIEPNHAN ORDER BY NgayNhan DESC, MaPhieuTiepNhan DESC",
      )
      .all();
    const suggestions = await db
      .prepare("SELECT * FROM YEUCAUTAILIEU ORDER BY NgayGui DESC")
      .all();

    res.json({ plans, suppliers, orders, receipts, suggestions });
  },
);

operationalRouter.post(
  "/ops/acquisitions/plans",
  requireAuth,
  requirePermission("ACQ_PLAN_APPROVE"),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      TenKeHoach: z.string().trim().min(3),
      NganSach: z.coerce.number().positive(),
      NgayBatDau: z.string().trim().min(8),
      NgayKetThuc: z.string().trim().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);
    const d = parsed.data;
    const id = await nextPrefixedId("KEHOACHMUASAM", "MaKeHoach", "KH2026-");
    await db.prepare(
      `INSERT INTO KEHOACHMUASAM (MaKeHoach, TenKeHoach, NganSach, NganSachDaDung, NgayBatDau, NgayKetThuc, NguoiDuyet)
       VALUES (?, ?, ?, 0, ?, ?, ?)`,
    ).run(
      id,
      d.TenKeHoach,
      d.NganSach,
      d.NgayBatDau,
      d.NgayKetThuc || null,
      req.user!.TenDangNhap,
    );
    res.status(201).json({ MaKeHoach: id });
  },
);

operationalRouter.post(
  "/ops/acquisitions/suppliers",
  requireAuth,
  requirePermission("ACQ_PLAN_APPROVE"),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      TenNCC: z.string().trim().min(2),
      DiaChi: z.string().trim().optional(),
      SDT: z.string().trim().optional(),
      Email: z.string().trim().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);
    const d = parsed.data;
    const id = await nextPrefixedId("NHACUNGCAP", "MaNCC", "NCC", 2);
    await db.prepare(
      "INSERT INTO NHACUNGCAP (MaNCC, TenNCC, DiaChi, SDT, Email) VALUES (?, ?, ?, ?, ?)",
    ).run(id, d.TenNCC, d.DiaChi || null, d.SDT || null, d.Email || null);
    res.status(201).json({ MaNCC: id });
  },
);

operationalRouter.post(
  "/ops/acquisitions/orders",
  requireAuth,
  requirePermission("ACQ_PLAN_APPROVE"),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      MaKeHoach: z.string().trim().min(1),
      MaNCC: z.string().trim().min(1),
      ChiTiet: z
        .array(
          z.object({
            TenTaiLieuDat: z.string().trim().min(2),
            SoLuongDat: z.coerce.number().int().positive(),
            DonGia: z.coerce.number().nonnegative(),
          }),
        )
        .min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);
    const d = parsed.data;

    const plan = await db
      .prepare("SELECT * FROM KEHOACHMUASAM WHERE MaKeHoach = ?")
      .get(d.MaKeHoach) as
      | { MaKeHoach: string; NganSach: number; NganSachDaDung: number }
      | undefined;
    if (!plan) {
      res.status(404).json({ error: "Không tìm thấy kế hoạch mua sắm." });
      return;
    }

    const totalCost = d.ChiTiet.reduce(
      (sum, it) => sum + it.SoLuongDat * it.DonGia,
      0,
    );
    const remainingBudget = plan.NganSach - plan.NganSachDaDung;
    if (totalCost > remainingBudget) {
      res.status(400).json({
        error: `Tổng giá trị đơn (${totalCost.toLocaleString("vi-VN")} ₫) vượt ngân sách còn lại (${remainingBudget.toLocaleString("vi-VN")} ₫) (QĐ37).`,
      });
      return;
    }

    const orderId = await nextPrefixedId("DONDATMUA", "MaDonDatMua", "DM2026-");
    const today = todayIsoDate();

    const tx = db.transaction(async () => {
      await db.prepare(
        `INSERT INTO DONDATMUA (MaDonDatMua, MaKeHoach, MaNCC, NgayDat, TrangThai, NguoiLap)
         VALUES (?, ?, ?, ?, 'Đã gửi', ?)`,
      ).run(orderId, d.MaKeHoach, d.MaNCC, today, req.user!.TenDangNhap);
      const insLine = db.prepare(
        `INSERT INTO CHITIETDONDATMUA (MaDonDatMua, TenTaiLieuDat, SoLuongDat, DonGia) VALUES (?, ?, ?, ?)`,
      );
      for (const line of d.ChiTiet) {
        await insLine.run(orderId, line.TenTaiLieuDat, line.SoLuongDat, line.DonGia);
      }
      await db.prepare(
        "UPDATE KEHOACHMUASAM SET NganSachDaDung = NganSachDaDung + ? WHERE MaKeHoach = ?",
      ).run(totalCost, d.MaKeHoach);
    });
    await tx.immediate();

    await writeAuditLog({
      MaTaiKhoan: req.user!.MaTaiKhoan,
      TenDangNhap: req.user!.TenDangNhap,
      VaiTro: req.user!.VaiTro,
      HanhDong: "LAP_DON_DAT_MUA",
      BangTacDong: "DONDATMUA",
      ChiTiet: `Tạo đơn đặt mua ${orderId} (${totalCost.toLocaleString("vi-VN")} ₫) thuộc kế hoạch ${d.MaKeHoach}.`,
    });
    res.status(201).json({ MaDonDatMua: orderId, TongTien: totalCost });
  },
);

operationalRouter.post(
  "/ops/acquisitions/receive",
  requireAuth,
  requirePermission("ACQ_RECEIVE"),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      MaDonDatMua: z.string().trim().min(1),
      SoLuongThucNhan: z.coerce.number().int().min(0),
      TinhTrangHang: z.enum(["Đạt", "Thiếu", "Thừa", "Lỗi chất lượng"]),
      GhiChuChenhLech: z.string().trim().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);
    const d = parsed.data;

    const order = await db
      .prepare("SELECT * FROM DONDATMUA WHERE MaDonDatMua = ?")
      .get(d.MaDonDatMua);
    if (!order) {
      res.status(404).json({ error: "Không tìm thấy đơn đặt mua." });
      return;
    }

    const totalOrdered = (
      await db
        .prepare(
          "SELECT COALESCE(SUM(SoLuongDat), 0) AS total FROM CHITIETDONDATMUA WHERE MaDonDatMua = ?",
        )
        .get(d.MaDonDatMua) as { total: number }
    ).total;

    const receiptId = await nextPrefixedId(
      "PHIEUTIEPNHAN",
      "MaPhieuTiepNhan",
      "PTN2026-",
    );
    const newOrderStatus =
      d.SoLuongThucNhan >= totalOrdered && d.TinhTrangHang === "Đạt"
        ? "Đã nhận đủ"
        : "Đã nhận một phần";

    const tx = db.transaction(async () => {
      await db.prepare(
        `INSERT INTO PHIEUTIEPNHAN (MaPhieuTiepNhan, MaDonDatMua, NgayNhan, SoLuongThucNhan, TinhTrangHang, GhiChuChenhLech, NguoiTiepNhan)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        receiptId,
        d.MaDonDatMua,
        todayIsoDate(),
        d.SoLuongThucNhan,
        d.TinhTrangHang,
        d.GhiChuChenhLech || null,
        req.user!.TenDangNhap,
      );
      await db.prepare(
        "UPDATE DONDATMUA SET TrangThai = ? WHERE MaDonDatMua = ?",
      ).run(newOrderStatus, d.MaDonDatMua);
    });
    await tx.immediate();

    res
      .status(201)
      .json({ MaPhieuTiepNhan: receiptId, TrangThaiDon: newOrderStatus });
  },
);

/* ===========================
 * 9. ĐỐI SOÁT TÀI CHÍNH, ĐIỀU CHỈNH & THANH TOÁN TRỰC TUYẾN
 * =========================== */
operationalRouter.get(
  "/ops/finance/reconcile",
  requireAuth,
  requirePermission("FINANCE_RECONCILE", "FINANCE_ADJUST_APPROVE"),
  async (_req, res) => {
    const totalSystemCash = (
      await db
        .prepare(
          "SELECT COALESCE(SUM(SoTienThu), 0) AS total FROM PHIEUTHUTIENPHAT",
        )
        .get() as {
        total: number;
      }
    ).total;
    const totalOnline = (
      await db
        .prepare(
          "SELECT COALESCE(SUM(SoTien), 0) AS total FROM GIAODICHTHANHTOAN WHERE TrangThai = 'Thành công'",
        )
        .get() as { total: number }
    ).total;
    const totalApprovedAdjustments = (
      await db
        .prepare(
          "SELECT COALESCE(SUM(SoTienDieuChinh), 0) AS total FROM PHIEUDIEUCHINH WHERE TrangThai = 'Đã duyệt'",
        )
        .get() as { total: number }
    ).total;

    const onlineTransactions = await db
      .prepare(
        `SELECT g.*, dg.HoTen AS HoTenDocGia FROM GIAODICHTHANHTOAN g
         JOIN DOCGIA dg ON dg.MaDocGia = g.MaDocGia ORDER BY g.ThoiGianGD DESC`,
      )
      .all();
    const adjustments = await db
      .prepare(
        "SELECT * FROM PHIEUDIEUCHINH ORDER BY NgayLap DESC, MaPhieuDieuChinh DESC",
      )
      .all();

    res.json({
      totalSystemCash,
      totalOnline,
      totalApprovedAdjustments,
      netReconciled: totalSystemCash + totalOnline + totalApprovedAdjustments,
      onlineTransactions,
      adjustments,
    });
  },
);

operationalRouter.post(
  "/ops/finance/adjustments",
  requireAuth,
  requirePermission("FINANCE_RECONCILE"),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      LoaiChungTu: z.enum(["PhieuPhat", "GiaoDichThanhToan"]),
      MaChungTuGoc: z.string().trim().min(2),
      SoTienDieuChinh: z.coerce.number(),
      LyDo: z.string().trim().min(4),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);
    const d = parsed.data;
    const id = await nextPrefixedId("PHIEUDIEUCHINH", "MaPhieuDieuChinh", "PDC2026-");
    await db.prepare(
      `INSERT INTO PHIEUDIEUCHINH (MaPhieuDieuChinh, LoaiChungTu, MaChungTuGoc, SoTienDieuChinh, LyDo, NguoiLap, NgayLap, TrangThai)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'Chờ duyệt')`,
    ).run(
      id,
      d.LoaiChungTu,
      d.MaChungTuGoc,
      d.SoTienDieuChinh,
      d.LyDo,
      req.user!.TenDangNhap,
      todayIsoDate(),
    );
    res.status(201).json({ MaPhieuDieuChinh: id });
  },
);

operationalRouter.post(
  "/ops/finance/adjustments/:maPhieu/decision",
  requireAuth,
  requirePermission("FINANCE_ADJUST_APPROVE"),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({ QuyetDinh: z.enum(["Đã duyệt", "Từ chối"]) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);
    await db.prepare(
      "UPDATE PHIEUDIEUCHINH SET TrangThai = ?, NguoiDuyet = ? WHERE MaPhieuDieuChinh = ?",
    ).run(parsed.data.QuyetDinh, req.user!.TenDangNhap, req.params.maPhieu);
    res.json({ ok: true });
  },
);

operationalRouter.post(
  "/ops/finance/online-pay",
  requireAuth,
  staffPermission("FINANCE_COLLECT"),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      MaDocGia: z.string().trim().min(1),
      KenhThanhToan: z.enum(["VNPay", "Momo", "ZaloPay"]),
      SoTien: z.coerce.number().positive(),
      MaGD_CongThanhToan: z.string().trim().min(4),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);
    const d = parsed.data;

    if (req.user!.VaiTro === "READER" && req.user!.MaDocGia !== d.MaDocGia) {
      res
        .status(403)
        .json({ error: "Bạn chỉ có thể thanh toán công nợ của chính mình." });
      return;
    }

    // Idempotency guard (TC36-02)
    const dup = await db
      .prepare(
        "SELECT MaGD FROM GIAODICHTHANHTOAN WHERE MaGD_CongThanhToan = ?",
      )
      .get(d.MaGD_CongThanhToan) as { MaGD: string } | undefined;
    if (dup) {
      res
        .status(409)
        .json({
          code: "DUPLICATE_PAYMENT", message: "Giao dịch đã được ghi nhận trước đó.",
        });
      return;
    }

    const reader = await db
      .prepare("SELECT MaDocGia, TongNo FROM DOCGIA WHERE MaDocGia = ?")
      .get(d.MaDocGia) as { MaDocGia: string; TongNo: number } | undefined;
    if (!reader) {
      res.status(404).json({ error: "Không tìm thấy độc giả." });
      return;
    }
    if (d.SoTien > reader.TongNo) {
      res
        .status(400)
        .json({ code: "EXCESS_PAYMENT", message: "Số tiền thanh toán vượt quá tổng nợ hiện tại." });
      return;
    }

    const maGD = `GD${Date.now()}`;
    try {
      const tx = db.transaction(async () => {
        const dupInTx = await db
          .prepare(
            "SELECT MaGD FROM GIAODICHTHANHTOAN WHERE MaGD_CongThanhToan = ?",
          )
          .get(d.MaGD_CongThanhToan);
        if (dupInTx) {
          throw Object.assign(
            new Error(
              `Giao dịch cổng thanh toán ${d.MaGD_CongThanhToan} đã được ghi nhận trước đó.`,
            ),
            { status: 409 },
          );
        }
        const liveReader = await db
          .prepare("SELECT TongNo FROM DOCGIA WHERE MaDocGia = ? FOR UPDATE")
          .get(d.MaDocGia) as { TongNo: number } | undefined;
        if (!liveReader) {
          throw Object.assign(new Error("Không tìm thấy độc giả."), {
            status: 404,
          });
        }
        if (d.SoTien > liveReader.TongNo) {
          throw Object.assign(
            new Error("Số tiền thanh toán vượt quá tổng nợ hiện tại."),
            { status: 400 },
          );
        }
        await db.prepare(
          `INSERT INTO GIAODICHTHANHTOAN (MaGD, MaDocGia, KenhThanhToan, MaGD_CongThanhToan, SoTien, TrangThai, ThoiGianGD)
           VALUES (?, ?, ?, ?, ?, 'Thành công', ?)`,
        ).run(
          maGD,
          d.MaDocGia,
          d.KenhThanhToan,
          d.MaGD_CongThanhToan,
          d.SoTien,
          new Date().toISOString(),
        );
        await db.prepare(
          "UPDATE DOCGIA SET TongNo = GREATEST(0, TongNo - ?) WHERE MaDocGia = ?",
        ).run(d.SoTien, d.MaDocGia);
        const conLaiMoi = Math.max(0, liveReader.TongNo - d.SoTien);
        await db.prepare(
          `INSERT INTO THONGBAO (MaDocGia, LoaiTB, TieuDe, NoiDung, KenhGui, ThoiGianGui, DaDoc)
           VALUES (?, 'Thanh toán phạt', 'Thanh toán tiền phạt thành công', ?, 'App', ?, 0)`,
        ).run(
          d.MaDocGia,
          `Đã thanh toán ${d.SoTien.toLocaleString("vi-VN")} ₫ qua ${d.KenhThanhToan} (mã ${maGD}). Công nợ còn lại: ${conLaiMoi.toLocaleString("vi-VN")} ₫.`,
          new Date().toISOString(),
        );
        await writeAuditLog({
          MaTaiKhoan: req.user!.MaTaiKhoan,
          TenDangNhap: req.user!.TenDangNhap,
          VaiTro: req.user!.VaiTro,
          HanhDong: "THANH_TOAN_ONLINE",
          BangTacDong: "GIAODICHTHANHTOAN",
          ChiTiet: `Thanh toán trực tuyến ${maGD} (${d.KenhThanhToan}) cho ${d.MaDocGia}: ${d.SoTien.toLocaleString("vi-VN")} ₫, còn nợ ${conLaiMoi.toLocaleString("vi-VN")} ₫.`,
        });
        return conLaiMoi;
      });
      const conLai = await tx.immediate();
      res.status(201).json({ MaGD: maGD, ConLai: conLai });
    } catch (err: any) {
      if (err.code === "23505" || err.status === 409)
        return res.status(409).json({ code: "DUPLICATE_PAYMENT", message: "Giao dịch đã được ghi nhận." });
      if (err.status === 400 || err.status === 404)
        return res.status(err.status).json({ code: "PAYMENT_REJECTED", message: err.message });
      throw err;
    }
  },
);

/* ===========================
 * 10. NGOẠI LỆ MƯỢN VƯỢT ĐỊNH MỨC
 * =========================== */
operationalRouter.get(
  "/ops/overrides",
  requireAuth,
  staffPermission("LOAN_CREATE", "LOAN_OVERRIDE_APPROVE"),
  async (req: AuthenticatedRequest, res) => {
    const rows =
      req.user!.VaiTro === "READER"
        ? await db
            .prepare(
              `SELECT n.*, dg.HoTen AS HoTenDocGia FROM NGOAILEMUON n
             JOIN DOCGIA dg ON dg.MaDocGia = n.MaDocGia WHERE n.MaDocGia = ? ORDER BY n.NgayTao DESC`,
            )
            .all(req.user!.MaDocGia)
        : await db
            .prepare(
              `SELECT n.*, dg.HoTen AS HoTenDocGia FROM NGOAILEMUON n
             JOIN DOCGIA dg ON dg.MaDocGia = n.MaDocGia ORDER BY n.NgayTao DESC`,
            )
            .all();
    res.json(rows);
  },
);

operationalRouter.post(
  "/ops/overrides",
  requireAuth,
  staffPermission("LOAN_CREATE"),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      MaDocGia: z.string().trim().min(1),
      SoLuongThem: z.coerce.number().int().min(1).max(10),
      LyDo: z.string().trim().min(4),
      HanApDung: z.string().trim().min(8),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);
    const d = parsed.data;
    if (req.user!.VaiTro === "READER" && req.user!.MaDocGia !== d.MaDocGia) {
      res
        .status(403)
        .json({
          error: "Bạn chỉ có thể gửi yêu cầu ngoại lệ mượn cho chính mình.",
        });
      return;
    }
    const id = await nextPrefixedId("NGOAILEMUON", "MaNgoaiLe", "NL2026-");
    await db.prepare(
      `INSERT INTO NGOAILEMUON (MaNgoaiLe, MaDocGia, SoLuongThem, LyDo, HanApDung, TrangThai, NgayTao)
     VALUES (?, ?, ?, ?, ?, 'Chờ duyệt', ?)`,
    ).run(id, d.MaDocGia, d.SoLuongThem, d.LyDo, d.HanApDung, todayIsoDate());
    res.status(201).json({ MaNgoaiLe: id });
  },
);

operationalRouter.post(
  "/ops/overrides/:maNgoaiLe/decision",
  requireAuth,
  requirePermission("LOAN_OVERRIDE_APPROVE"),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({ QuyetDinh: z.enum(["Đã duyệt", "Từ chối"]) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);
    await db.prepare(
      "UPDATE NGOAILEMUON SET TrangThai = ?, NguoiDuyet = ? WHERE MaNgoaiLe = ?",
    ).run(parsed.data.QuyetDinh, req.user!.TenDangNhap, req.params.maNgoaiLe);
    const ov = await db
      .prepare(
        "SELECT MaDocGia, SoLuongThem, HanApDung FROM NGOAILEMUON WHERE MaNgoaiLe = ?",
      )
      .get(req.params.maNgoaiLe) as
      | { MaDocGia: string; SoLuongThem: number; HanApDung: string }
      | undefined;
    if (ov) {
      await db.prepare(
        `INSERT INTO THONGBAO (MaDocGia, LoaiTB, TieuDe, NoiDung, KenhGui, ThoiGianGui, DaDoc)
         VALUES (?, 'Ngoại lệ mượn', ?, ?, 'App', ?, 0)`,
      ).run(
        ov.MaDocGia,
        `Yêu cầu mượn vượt định mức: ${parsed.data.QuyetDinh}`,
        `Yêu cầu mượn thêm ${ov.SoLuongThem} tài liệu (hạn ${ov.HanApDung}) đã được ${parsed.data.QuyetDinh.toLowerCase()}.`,
        new Date().toISOString(),
      );
    }
    res.json({ ok: true });
  },
);

/* ===========================
 * 11. ĐÁNH GIÁ & TÀI NGUYÊN SỐ
 * =========================== */
operationalRouter.get("/ops/books/:maSach/extras", async (req, res) => {
  const reviews = await db
    .prepare(
      `SELECT d.*, dg.HoTen AS HoTenDocGia FROM DANHGIA d
       JOIN DOCGIA dg ON dg.MaDocGia = d.MaDocGia WHERE d.MaSach = ? ORDER BY d.MaDanhGia DESC`,
    )
    .all(req.params.maSach);
  const digital =
    await db
      .prepare("SELECT * FROM TAINGUYENSO WHERE MaSach = ?")
      .get(req.params.maSach) ?? null;
  const courses = await db
    .prepare(
      `SELECT m.MaMon, m.TenMon, m.MaNganh, m.HocKy, sm.BatBuoc
       FROM SACH_MONHOC sm JOIN MONHOC m ON m.MaMon = sm.MaMon
       WHERE sm.MaSach = ? ORDER BY sm.BatBuoc DESC, m.MaMon ASC`,
    )
    .all(req.params.maSach);
  res.json({ reviews, digital, courses });
});

operationalRouter.post(
  "/ops/books/:maSach/reviews",
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    const maDocGia = req.user!.MaDocGia;
    if (!maDocGia) {
      res
        .status(403)
        .json({
          error: "Chỉ tài khoản độc giả mới có thể gửi đánh giá tài liệu.",
        });
      return;
    }
    const schema = z.object({
      SoSao: z.coerce.number().int().min(1).max(5),
      NoiDung: z.string().trim().min(3),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);

    await db.prepare(
      `INSERT INTO DANHGIA (MaDocGia, MaSach, SoSao, NoiDung, NgayDanhGia) VALUES (?, ?, ?, ?, ?)`,
    ).run(
      maDocGia,
      req.params.maSach,
      parsed.data.SoSao,
      parsed.data.NoiDung,
      todayIsoDate(),
    );

    res.status(201).json({ ok: true });
  },
);
