import { staffPermission } from "../../middleware/auth";
import { mayGrant } from "@se104/library-shared/lib/permissions";
import { lockTitles, syncReservations } from "../../shared/reservation-queue";
import { createAsyncRouter, postgres, withPostgresTransaction } from "../../database/postgres";
import { z } from "zod";
import {
  addMonthsIso,
  todayIsoDate,
} from "@se104/library-shared/lib/businessRules";
import {
  requireAuth,
  requirePermission,
  hasPermission,
  type AuthenticatedRequest,
} from "../../middleware/auth";
import { db, writeAuditLog } from "../../database/legacy-db";
import { sendZodError } from "../../shared/route-utils";

const CARD_RENEWAL_MONTHS = 6;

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
 * 2. BẢN SAO VẬT LÝ & LỊCH SỬ
 * =========================== */
operationalRouter.get("/ops/copies", requireAuth, requirePermission("CATALOG_VIEW", "COPY_MANAGE", "TRANSFER_CREATE", "TRANSFER_WAREHOUSE", "TRANSFER_APPROVE", "INVENTORY_COUNT", "INVENTORY_APPROVE", "DISPOSAL_PROPOSE", "DISPOSAL_APPROVE", "RETURN_PROCESS", "LOAN_CREATE"), async (req, res) => {
  const maSach =
    typeof req.query.maSach === "string" ? req.query.maSach.trim() : "";
  const maCN = typeof req.query.maCN === "string" ? req.query.maCN.trim() : "";
  const q =
    typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";

  let sql = `
    SELECT b.*, s.TenSach, c.TenCN, k.ViTri AS ViTriKe
    FROM BANSAO b
    JOIN SACH s ON s.MaSach = b.MaSach
    JOIN CHINHANH c ON c.MaCN = b.MaCN
    LEFT JOIN KESACH k ON k.MaKe = b.MaKe
    WHERE 1=1
  `;
  const params: unknown[] = [];
  if (maSach) {
    sql += " AND b.MaSach = ?";
    params.push(maSach);
  }
  if (maCN && maCN !== "ALL") {
    sql += " AND b.MaCN = ?";
    params.push(maCN);
  }
  sql += " ORDER BY b.MaBanSao ASC LIMIT 300";
  let rows = await db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
  if (q) {
    rows = rows.filter(
      (r) =>
        String(r.MaBanSao).toLowerCase().includes(q) ||
        String(r.MaSach).toLowerCase().includes(q) ||
        String(r.TenSach).toLowerCase().includes(q),
    );
  }
  res.json(rows);
});

operationalRouter.post(
  "/ops/copies",
  requireAuth,
  requirePermission("COPY_MANAGE"),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      MaSach: z.string().trim().min(1),
      MaCN: z.string().trim().min(1),
      MaKe: z.string().trim().nullable().optional(),
      SoLuong: z.coerce.number().int().min(1).max(20).default(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);
    const d = parsed.data;

    const today = todayIsoDate();
    const created: string[] = [];

    const tx = db.transaction(async () => {
      await lockTitles([d.MaSach]);
      const copies = await postgres.query<{ MaBanSao: string }>(
        "SELECT mabansao FROM bansao WHERE masach = $1", [d.MaSach]);
      const prefix = `BS-${d.MaSach}-`;
      const existing = copies.reduce((max, row) => {
        const suffix = row.MaBanSao.startsWith(prefix) ? row.MaBanSao.slice(prefix.length) : "";
        return /^\d+$/.test(suffix) ? Math.max(max, Number(suffix)) : max;
      }, 0);
      const ins = db.prepare(
        `INSERT INTO BANSAO (MaBanSao, MaSach, MaCN, MaKe, TinhTrang, NgayNhap)
         VALUES (?, ?, ?, ?, 'Sẵn sàng', ?)`,
      );
      const insHist = db.prepare(
        `INSERT INTO LICHSUTRANGTHAIBANSAO (MaBanSao, TrangThaiCu, TrangThaiMoi, ChiNhanhCu, ChiNhanhMoi, ThoiGian, NguoiThucHien, LyDo)
         VALUES (?, NULL, 'Sẵn sàng', NULL, ?, ?, ?, 'Nhập thêm bản sao mới')`,
      );
      for (let i = 1; i <= d.SoLuong; i++) {
        const code = `BS-${d.MaSach}-${String(existing + i).padStart(2, "0")}`;
        await ins.run(code, d.MaSach, d.MaCN, d.MaKe || null, today);
        await insHist.run(
          code,
          d.MaCN,
          new Date().toISOString(),
          req.user!.TenDangNhap,
        );
        created.push(code);
      }
      await syncReservations(d.MaSach);
    });
    await tx.immediate();

    await writeAuditLog({
      MaTaiKhoan: req.user!.MaTaiKhoan,
      TenDangNhap: req.user!.TenDangNhap,
      VaiTro: req.user!.VaiTro,
      HanhDong: "THEM_BAN_SAO",
      BangTacDong: "BANSAO",
      ChiTiet: `Tạo ${created.length} bản sao (${created.join(", ")}) cho sách ${d.MaSach} tại ${d.MaCN}.`,
    });

    res.status(201).json({ created });
  },
);

operationalRouter.patch(
  "/ops/copies/:maBanSao",
  requireAuth,
  requirePermission("COPY_MANAGE", "RETURN_PROCESS"),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      TinhTrang: z.enum([
        "Sẵn sàng",
        "Đang mượn",
        "Đang sửa",
        "Chờ thanh lý",
        "Đã thanh lý",
        "Thất lạc",
      ]),
      MaKe: z.string().trim().nullable().optional(),
      LyDo: z.string().trim().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);

    const existing = await db
      .prepare("SELECT * FROM BANSAO WHERE MaBanSao = ?")
      .get(req.params.maBanSao) as
      | {
          MaBanSao: string;
          MaSach: string;
          MaCN: string;
          TinhTrang: string;
          MaKe: string | null;
        }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: "Không tìm thấy bản sao." });
      return;
    }

    const d = parsed.data;
    const changed = await withPostgresTransaction(async tx => {
      const { MaSach } = existing;
      await lockTitles([MaSach]);
      const row = await tx.one<{ TinhTrang: string; MaKe: string | null }>(
        "SELECT tinhtrang, make FROM bansao WHERE mabansao = $1 FOR UPDATE", [existing.MaBanSao]);
      if (!row || (row.TinhTrang !== d.TinhTrang && [row.TinhTrang, d.TinhTrang].includes("Đang mượn"))) return false;
      await tx.execute("UPDATE bansao SET tinhtrang = $1, make = $2 WHERE mabansao = $3",
        [d.TinhTrang, d.MaKe !== undefined ? d.MaKe : row.MaKe, existing.MaBanSao]);
      await tx.execute(
        `INSERT INTO lichsutrangthaibansao (mabansao, trangthaicu, trangthaimoi, chinhanhcu, chinhanhmoi, thoigian, nguoithuchien, lydo)
         VALUES ($1,$2,$3,$4,$4,$5,$6,$7)`,
        [existing.MaBanSao, row.TinhTrang, d.TinhTrang, existing.MaCN, new Date().toISOString(),
          req.user!.TenDangNhap, d.LyDo || "Cập nhật trạng thái bản sao"]);
      await syncReservations(MaSach);
      return true;
    });
    if (!changed) return res.status(409).json({ code: "COPY_ON_LOAN", message: "Vui lòng dùng phiếu mượn hoặc phiếu trả để đổi trạng thái đang mượn." });

    res.json({ ok: true });
  },
);

operationalRouter.get(
  "/ops/copies/:maBanSao/history",
  requireAuth,
  requirePermission("COPY_MANAGE", "INVENTORY_COUNT", "INVENTORY_APPROVE"),
  async (req, res) => {
    const rows = await db
      .prepare(
        `SELECT * FROM LICHSUTRANGTHAIBANSAO WHERE MaBanSao = ? ORDER BY MaLichSu DESC`,
      )
      .all(req.params.maBanSao);
    res.json(rows);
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
     WHERE r.rejection IS NULL AND (r.kind = 'LOST' OR $1 = 'ADMIN') ORDER BY r.submitted_at`, [user.VaiTro]));
});

for (const action of ["renew", "report-lost"] as const) {
  operationalRouter.post("/ops/cards/:maDocGia/" + action, requireAuth, staffPermission(action === "report-lost" ? "CARD_LOCK" : "READER_MANAGE"), async (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const readerId = req.params.maDocGia;
    if (user.VaiTro === "READER" && user.MaDocGia !== readerId) return res.sendStatus(403);
    const lost = action === "report-lost";
    const error = await withPostgresTransaction(async tx => {
      const card = await tx.one<{ physicalCard: string; debt: number }>(
        `SELECT c.mathe AS "physicalCard", d.tongno AS debt FROM docgia d JOIN thethuvien c USING (madocgia)
         WHERE d.madocgia = $1 AND c.trangthai = 'Đang dùng' FOR UPDATE OF d,c`, [readerId]);
      if (!card) return "Không có thẻ đang dùng. Vui lòng liên hệ quầy thư viện.";
      if (lost && req.body?.physicalCard !== card.physicalCard) return "Mã thẻ đã thay đổi. Vui lòng tải lại trang.";
      if (!lost) {
        const block = await renewalBlock(readerId, card.debt);
        if (block) return block;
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
    res.status(202).json({ success: true });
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
        if (user.VaiTro !== "ADMIN") return "Chỉ quản trị viên được duyệt gia hạn.";
        if (!approveCard) {
          await tx.execute("UPDATE card_requests SET rejection = $2 WHERE id = $1", [id, denialNote]);
          await cardAudit(user, "TU_CHOI_GIA_HAN", row.physicalCard);
          return null;
        }
        if (row.stateLabel !== "Đang dùng") return "Thẻ đã bị khóa.";
        const block = await renewalBlock(row.readerCode, row.debt);
        if (block) return block;
        const today = todayIsoDate();
        const expiry = addMonthsIso(row.currentExpiry > today ? row.currentExpiry : today, CARD_RENEWAL_MONTHS);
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
 * 7. ĐIỀU CHUYỂN TÀI LIỆU (7 BƯỚC - QĐ29)
 * =========================== */
operationalRouter.get("/ops/transfers", requireAuth, requirePermission("TRANSFER_CREATE", "TRANSFER_APPROVE", "TRANSFER_WAREHOUSE"), async (_req, res) => {
  const rows = await db
    .prepare(
      `SELECT p.*, s.TenSach, g.TenCN AS TenChiNhanhGui, n.TenCN AS TenChiNhanhNhan
       FROM PHIEUDIEUCHUYEN p
       JOIN BANSAO b ON b.MaBanSao = p.MaBanSao
       JOIN SACH s ON s.MaSach = b.MaSach
       JOIN CHINHANH g ON g.MaCN = p.ChiNhanhGui
       JOIN CHINHANH n ON n.MaCN = p.ChiNhanhNhan
       ORDER BY p.NgayLap DESC, p.SoPhieuDC DESC`,
    )
    .all() as Array<Record<string, unknown>>;

  const withHistory = rows.map(async (r) => ({
    ...r,
    LichSu: await db
      .prepare(
        "SELECT * FROM LICHSUDIEUCHUYEN WHERE SoPhieuDC = ? ORDER BY MaLichSu ASC",
      )
      .all(r.SoPhieuDC),
  }));
  res.json(withHistory);
});

operationalRouter.post(
  "/ops/transfers",
  requireAuth,
  requirePermission("TRANSFER_CREATE"),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      MaBanSao: z.string().trim().min(1),
      ChiNhanhNhan: z.string().trim().min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);
    const d = parsed.data;

    const copy = await db
      .prepare("SELECT * FROM BANSAO WHERE MaBanSao = ?")
      .get(d.MaBanSao) as
      | { MaBanSao: string; MaCN: string; TinhTrang: string }
      | undefined;
    if (!copy) {
      res.status(404).json({ error: "Không tìm thấy bản sao." });
      return;
    }
    if (copy.MaCN === d.ChiNhanhNhan) {
      res
        .status(400)
        .json({
          error: "Chi nhánh nhận phải khác chi nhánh hiện tại của bản sao.",
        });
      return;
    }
    if (copy.TinhTrang !== "Sẵn sàng") {
      res
        .status(400)
        .json({
          error: `Bản sao đang ở trạng thái "${copy.TinhTrang}", không thể điều chuyển.`,
        });
      return;
    }

    const id = await nextPrefixedId("PHIEUDIEUCHUYEN", "SoPhieuDC", "DC2026-");
    const today = todayIsoDate();

    const tx = db.transaction(async () => {
      await db.prepare(
        `INSERT INTO PHIEUDIEUCHUYEN (SoPhieuDC, MaBanSao, ChiNhanhGui, ChiNhanhNhan, TrangThai, NgayLap, NguoiLap)
         VALUES (?, ?, ?, ?, 'Chờ duyệt', ?, ?)`,
      ).run(
        id,
        copy.MaBanSao,
        copy.MaCN,
        d.ChiNhanhNhan,
        today,
        req.user!.TenDangNhap,
      );
      await db.prepare(
        `INSERT INTO LICHSUDIEUCHUYEN (SoPhieuDC, TrangThaiCu, TrangThaiMoi, ThoiGian, NguoiThucHien)
         VALUES (?, NULL, 'Chờ duyệt', ?, ?)`,
      ).run(id, new Date().toISOString(), req.user!.TenDangNhap);
    });
    await tx.immediate();

    res.status(201).json({ SoPhieuDC: id });
  },
);

operationalRouter.post(
  "/ops/transfers/:soPhieu/transition",
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      nextStatus: z.enum([
        "Đã duyệt",
        "Từ chối",
        "Đang vận chuyển",
        "Đã xuất kho",
        "Đã nhập kho",
        "Hoàn tất",
        "Thất lạc",
      ]),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);

    const approval = ["Đã duyệt", "Từ chối"].includes(parsed.data.nextStatus);
    if (!await hasPermission(req.user!.VaiTro, approval ? "TRANSFER_APPROVE" : "TRANSFER_WAREHOUSE")) {
      return res.status(403).json({ code: "PERMISSION_DENIED", message: "Bạn chưa được cấp quyền thực hiện bước điều chuyển này." });
    }

    const transfer = await db
      .prepare("SELECT * FROM PHIEUDIEUCHUYEN WHERE SoPhieuDC = ?")
      .get(req.params.soPhieu) as
      | {
          SoPhieuDC: string;
          MaBanSao: string;
          ChiNhanhGui: string;
          ChiNhanhNhan: string;
          TrangThai: string;
        }
      | undefined;
    if (!transfer) {
      res.status(404).json({ error: "Không tìm thấy phiếu điều chuyển." });
      return;
    }

    const { nextStatus } = parsed.data;
    const VALID_TRANSITIONS: Record<string, string[]> = {
      Nháp: ["Chờ duyệt"],
      "Chờ duyệt": ["Đã duyệt", "Từ chối"],
      "Đã duyệt": ["Đang vận chuyển", "Đã xuất kho"],
      "Đang vận chuyển": ["Đã xuất kho"],
      "Đã xuất kho": ["Đã nhập kho", "Thất lạc"],
      "Đã nhập kho": ["Hoàn tất"],
    };
    const allowedNext = VALID_TRANSITIONS[transfer.TrangThai] || [];
    if (!allowedNext.includes(nextStatus)) {
      res.status(400).json({
        error: `Không thể chuyển trạng thái điều chuyển từ "${transfer.TrangThai}" sang "${nextStatus}".`,
      });
      return;
    }


    const today = todayIsoDate();
    const tx = db.transaction(async () => {
      if (nextStatus === "Đã duyệt") {
        await db.prepare(
          "UPDATE PHIEUDIEUCHUYEN SET TrangThai = ?, NgayDuyet = ?, NguoiDuyet = ? WHERE SoPhieuDC = ?",
        ).run(nextStatus, today, req.user!.TenDangNhap, transfer.SoPhieuDC);
      } else if (nextStatus === "Đã xuất kho") {
        await db.prepare(
          "UPDATE PHIEUDIEUCHUYEN SET TrangThai = ?, NgayXuatKho = ? WHERE SoPhieuDC = ?",
        ).run(nextStatus, today, transfer.SoPhieuDC);
      } else if (nextStatus === "Đã nhập kho" || nextStatus === "Hoàn tất") {
        // QĐ29: ONLY update BANSAO.MaCN when received at destination branch!
        await db.prepare(
          "UPDATE PHIEUDIEUCHUYEN SET TrangThai = ?, NgayNhapKho = ? WHERE SoPhieuDC = ?",
        ).run(nextStatus, today, transfer.SoPhieuDC);
        await db.prepare("UPDATE BANSAO SET MaCN = ? WHERE MaBanSao = ?").run(
          transfer.ChiNhanhNhan,
          transfer.MaBanSao,
        );
        await db.prepare(
          `INSERT INTO LICHSUTRANGTHAIBANSAO (MaBanSao, TrangThaiCu, TrangThaiMoi, ChiNhanhCu, ChiNhanhMoi, ThoiGian, NguoiThucHien, LyDo)
           VALUES (?, 'Sẵn sàng', 'Sẵn sàng', ?, ?, ?, ?, ?)`,
        ).run(
          transfer.MaBanSao,
          transfer.ChiNhanhGui,
          transfer.ChiNhanhNhan,
          new Date().toISOString(),
          req.user!.TenDangNhap,
          `Hoàn tất nhập kho điều chuyển ${transfer.SoPhieuDC}`,
        );
      } else if (nextStatus === "Thất lạc") {
        await db.prepare(
          "UPDATE PHIEUDIEUCHUYEN SET TrangThai = ? WHERE SoPhieuDC = ?",
        ).run(nextStatus, transfer.SoPhieuDC);
        await db.prepare(
          "UPDATE BANSAO SET TinhTrang = 'Thất lạc' WHERE MaBanSao = ?",
        ).run(transfer.MaBanSao);
      } else {
        await db.prepare(
          "UPDATE PHIEUDIEUCHUYEN SET TrangThai = ? WHERE SoPhieuDC = ?",
        ).run(nextStatus, transfer.SoPhieuDC);
      }

      await db.prepare(
        `INSERT INTO LICHSUDIEUCHUYEN (SoPhieuDC, TrangThaiCu, TrangThaiMoi, ThoiGian, NguoiThucHien)
         VALUES (?, ?, ?, ?, ?)`,
      ).run(
        transfer.SoPhieuDC,
        transfer.TrangThai,
        nextStatus,
        new Date().toISOString(),
        req.user!.TenDangNhap,
      );
    });
    await tx.immediate();

    res.json({ SoPhieuDC: transfer.SoPhieuDC, TrangThai: nextStatus });
  },
);

/* ===========================
 * 8. KIỂM KÊ, THANH LÝ & BỒI THƯỜNG
 * =========================== */
operationalRouter.get("/ops/inventory", requireAuth, requirePermission("INVENTORY_COUNT", "INVENTORY_APPROVE", "DISPOSAL_PROPOSE", "DISPOSAL_APPROVE"), async (_req, res) => {
  const sessions = await db
    .prepare(
      `SELECT b.*, c.TenCN FROM BIENBANKIEMKE b JOIN CHINHANH c ON c.MaCN = b.MaCN ORDER BY b.NgayKiemKe DESC`,
    )
    .all() as Array<Record<string, unknown>>;
  const withItems = sessions.map(async (s) => ({
    ...s,
    ChiTiet: await db
      .prepare(
        `SELECT ct.*, sa.TenSach, (ct.SoLuongThucTe - ct.SoLuongHeThong) AS ChenhLech
         FROM CHITIETKIEMKE ct JOIN SACH sa ON sa.MaSach = ct.MaSach WHERE ct.MaBBKK = ?`,
      )
      .all(s.MaBBKK),
  }));
  const disposals = await db
    .prepare(
      `SELECT p.*, s.TenSach FROM PHIEUTHANHLY p
       JOIN BANSAO b ON b.MaBanSao = p.MaBanSao
       JOIN SACH s ON s.MaSach = b.MaSach
       ORDER BY p.NgayLap DESC`,
    )
    .all();
  const compensations = await db
    .prepare(
      `SELECT bt.*, dg.HoTen AS HoTenDocGia, s.TenSach FROM PHIEUBOITHUONG bt
       JOIN DOCGIA dg ON dg.MaDocGia = bt.MaDocGia
       JOIN BANSAO b ON b.MaBanSao = bt.MaBanSao
       JOIN SACH s ON s.MaSach = b.MaSach
       ORDER BY bt.NgayLap DESC`,
    )
    .all();
  res.json({ sessions: withItems, disposals, compensations });
});

operationalRouter.post(
  "/ops/inventory",
  requireAuth,
  requirePermission("INVENTORY_COUNT"),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      MaCN: z.string().trim().min(1),
      ChiTiet: z
        .array(
          z.object({
            MaSach: z.string().trim().min(1),
            SoLuongThucTe: z.coerce.number().int().min(0),
          }),
        )
        .min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);
    const d = parsed.data;

    const id = await nextPrefixedId("BIENBANKIEMKE", "MaBBKK", "KK2026-");
    const tx = db.transaction(async () => {
      await db.prepare(
        `INSERT INTO BIENBANKIEMKE (MaBBKK, MaCN, NgayKiemKe, NguoiThucHien, TrangThai)
         VALUES (?, ?, ?, ?, 'Chờ duyệt')`,
      ).run(id, d.MaCN, todayIsoDate(), req.user!.TenDangNhap);

      const countStmt = db.prepare(
        "SELECT COUNT(*) AS cnt FROM BANSAO WHERE MaSach = ? AND MaCN = ? AND TinhTrang != 'Đã thanh lý'",
      );
      const insLine = db.prepare(
        "INSERT INTO CHITIETKIEMKE (MaBBKK, MaSach, SoLuongHeThong, SoLuongThucTe) VALUES (?, ?, ?, ?)",
      );
      for (const item of d.ChiTiet) {
        const sysCount = ((await countStmt.get(item.MaSach, d.MaCN)) as { cnt: number })
          .cnt;
        await insLine.run(id, item.MaSach, sysCount, item.SoLuongThucTe);
      }
    });
    await tx.immediate();
    res.status(201).json({ MaBBKK: id });
  },
);

operationalRouter.post(
  "/ops/inventory/:maBBKK/approve",
  requireAuth,
  requirePermission("INVENTORY_APPROVE"),
  async (req: AuthenticatedRequest, res) => {
    await db.prepare(
      "UPDATE BIENBANKIEMKE SET TrangThai = 'Đã duyệt điều chỉnh' WHERE MaBBKK = ?",
    ).run(req.params.maBBKK);
    await writeAuditLog({
      MaTaiKhoan: req.user!.MaTaiKhoan,
      TenDangNhap: req.user!.TenDangNhap,
      VaiTro: req.user!.VaiTro,
      HanhDong: "DUYET_KIEM_KE",
      BangTacDong: "BIENBANKIEMKE",
      ChiTiet: `Phê duyệt điều chỉnh tồn kho biên bản ${req.params.maBBKK}.`,
    });
    res.json({ ok: true });
  },
);

operationalRouter.post(
  "/ops/disposals",
  requireAuth,
  requirePermission("DISPOSAL_PROPOSE"),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      MaBanSao: z.string().trim().min(1),
      LyDo: z.string().trim().min(3),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);
    const d = parsed.data;
    const id = await nextPrefixedId("PHIEUTHANHLY", "SoPhieuTL", "TL2026-");
    await db.prepare(
      `INSERT INTO PHIEUTHANHLY (SoPhieuTL, MaBanSao, LyDo, NgayLap, TrangThai, NguoiDeXuat)
       VALUES (?, ?, ?, ?, 'Chờ duyệt', ?)`,
    ).run(id, d.MaBanSao, d.LyDo, todayIsoDate(), req.user!.TenDangNhap);
    res.status(201).json({ SoPhieuTL: id });
  },
);

operationalRouter.post(
  "/ops/disposals/:soPhieu/decision",
  requireAuth,
  requirePermission("DISPOSAL_APPROVE"),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({ QuyetDinh: z.enum(["Đã duyệt", "Từ chối"]) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);

    const row = await db
      .prepare("SELECT * FROM PHIEUTHANHLY WHERE SoPhieuTL = ?")
      .get(req.params.soPhieu) as
      | { SoPhieuTL: string; MaBanSao: string }
      | undefined;
    if (!row) {
      res.status(404).json({ error: "Không tìm thấy phiếu thanh lý." });
      return;
    }

    const today = todayIsoDate();
    const tx = db.transaction(async () => {
      await db.prepare(
        "UPDATE PHIEUTHANHLY SET TrangThai = ?, NgayThanhLy = ?, NguoiDuyet = ? WHERE SoPhieuTL = ?",
      ).run(parsed.data.QuyetDinh, today, req.user!.TenDangNhap, row.SoPhieuTL);
      if (parsed.data.QuyetDinh === "Đã duyệt") {
        await db.prepare(
          "UPDATE BANSAO SET TinhTrang = 'Đã thanh lý' WHERE MaBanSao = ?",
        ).run(row.MaBanSao);
      }
    });
    await tx.immediate();
    res.json({ ok: true });
  },
);

operationalRouter.post(
  "/ops/compensations",
  requireAuth,
  requirePermission("FINANCE_COLLECT"),
  async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      MaDocGia: z.string().trim().min(1),
      MaBanSao: z.string().trim().min(1),
      LoaiSuCo: z.enum(["Mất", "Hư hỏng"]),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);
    const d = parsed.data;

    const copy = await db
      .prepare(
        `SELECT b.MaBanSao, b.TinhTrang, s.TriGia FROM BANSAO b JOIN SACH s ON s.MaSach = b.MaSach WHERE b.MaBanSao = ?`,
      )
      .get(d.MaBanSao) as
      | { MaBanSao: string; TinhTrang: string; TriGia: number }
      | undefined;
    if (!copy) {
      res.status(404).json({ error: "Không tìm thấy bản sao." });
      return;
    }
    if (["Chờ thanh lý", "Đã thanh lý", "Thất lạc"].includes(copy.TinhTrang)) {
      res
        .status(400)
        .json({
          error: `Bản sao ${copy.MaBanSao} đang ở trạng thái "${copy.TinhTrang}", không thể lập bồi thường lặp lại.`,
        });
      return;
    }

    const feeRate = 0.2;
    const phiXuLy = Math.round(copy.TriGia * feeRate);
    const tongBoiThuong = copy.TriGia + phiXuLy;
    const id = await nextPrefixedId("PHIEUBOITHUONG", "SoPhieuBT", "BT2026-");

    const tx = db.transaction(async () => {
      await db.prepare(
        `INSERT INTO PHIEUBOITHUONG (SoPhieuBT, MaDocGia, MaBanSao, LoaiSuCo, TriGiaTaiLieu, PhiXuLy, TongBoiThuong, NgayLap, TrangThai)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Chưa thu')`,
      ).run(
        id,
        d.MaDocGia,
        d.MaBanSao,
        d.LoaiSuCo,
        copy.TriGia,
        phiXuLy,
        tongBoiThuong,
        todayIsoDate(),
      );
      await db.prepare(
        "UPDATE DOCGIA SET TongNo = TongNo + ? WHERE MaDocGia = ?",
      ).run(tongBoiThuong, d.MaDocGia);
      await db.prepare(
        "UPDATE BANSAO SET TinhTrang = 'Chờ thanh lý' WHERE MaBanSao = ?",
      ).run(d.MaBanSao);
    });
    await tx.immediate();

    res.status(201).json({ SoPhieuBT: id, TongBoiThuong: tongBoiThuong });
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
      LoaiChungTu: z.enum(["PhieuPhat", "PhieuBoiThuong", "GiaoDichThanhToan"]),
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
  const copies = await db
    .prepare(
      `SELECT b.*, c.TenCN, k.ViTri AS ViTriKe FROM BANSAO b
       JOIN CHINHANH c ON c.MaCN = b.MaCN
       LEFT JOIN KESACH k ON k.MaKe = b.MaKe
       WHERE b.MaSach = ? ORDER BY b.MaBanSao`,
    )
    .all(req.params.maSach);
  const courses = await db
    .prepare(
      `SELECT m.MaMon, m.TenMon, m.MaNganh, m.HocKy, sm.BatBuoc
       FROM SACH_MONHOC sm JOIN MONHOC m ON m.MaMon = sm.MaMon
       WHERE sm.MaSach = ? ORDER BY sm.BatBuoc DESC, m.MaMon ASC`,
    )
    .all(req.params.maSach);
  res.json({ reviews, digital, copies, courses });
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
