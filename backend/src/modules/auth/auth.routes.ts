import { requirePermission } from "../../middleware/auth";
import { issueUnlinkedCard } from "../../shared/issue-unlinked-card";
import { rejectWeakPassword } from "../../shared/route-utils";
import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import type { AuthUser } from "@se104/library-shared/types/library";
import { todayIsoDate, validateReaderCard } from "@se104/library-shared/lib/businessRules";
import {
  requireAuth,
  requireRole,
  signToken,
  loadCardStatus,
  type AuthenticatedRequest,
} from "../../middleware/auth";
import { postgres, withPostgresTransaction, asyncHandler, createAsyncRouter } from "../../database/postgres";
import { db, generateNextId, writeAuditLog } from "../../database/legacy-db";
import { sendAuthEmail, isAuthEmailConfigured } from "../../shared/auth-email";
import { activationHash, inviteAccount } from "./activation";
import { getThamSo } from "../../shared/route-utils";
import { createRateLimiter } from "../../middleware/security";

function sendZodError(
  res: import("express").Response,
  error: z.ZodError,
): void {
  res
    .status(400)
    .json({
      error: error.issues[0]?.message || "Dữ liệu đầu vào không hợp lệ.",
    });
}

const loginLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 15,
  message: "Quá nhiều lần thử đăng nhập. Vui lòng đợi 1 phút.",
});
const recoveryLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 5,
  message: "Too many account recovery requests. Please try again later.",
});

export const router = createAsyncRouter();

const loginSchema = z.object({
  Email: z.string().trim().email("Vui lòng nhập email hợp lệ.").max(254),
  MatKhau: z.string().min(1, "Vui lòng nhập mật khẩu."),
});

async function auditLogin(user: AuthUser): Promise<void> {
  await postgres.execute(
    `INSERT INTO nhatkythaotac
      (thoigian, mataikhoan, tendangnhap, vaitro, hanhdong, bangtacdong, chitiet)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      new Date().toISOString(),
      user.MaTaiKhoan,
      user.TenDangNhap,
      user.VaiTro,
      "DANG_NHAP",
      "TAIKHOAN",
      `Đăng nhập thành công với vai trò ${user.VaiTro}.`,
    ],
  );
}

router.post(
  "/auth/login",
  loginLimiter,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);

    const { Email, MatKhau } = parsed.data;
    const row = await postgres.one<Omit<AuthUser, "TrangThai"> & { MatKhauHash: string; TrangThai: string }>(
      `SELECT mataikhoan AS "MaTaiKhoan", tendangnhap AS "TenDangNhap", matkhauhash AS "MatKhauHash",
            hoten AS "HoTen", vaitro AS "VaiTro", madocgia AS "MaDocGia", trangthai AS "TrangThai"
     FROM taikhoan WHERE LOWER(email) = LOWER($1)`,
      [Email.toLowerCase()],
    );

    if (!row || !(await bcrypt.compare(MatKhau, row.MatKhauHash))) {
      res
        .status(401)
        .json({ error: "Email hoặc mật khẩu không chính xác." });
      return;
    }
    if (row.TrangThai === "PENDING_APPROVAL") {
      res.status(403).json({ code: "ACCOUNT_PENDING_APPROVAL", error: "Email đã được xác nhận. Tài khoản đang chờ thủ thư hoặc quản trị viên duyệt." });
      return;
    }
    if (row.TrangThai === "PENDING") {
      res.status(403).json({ code: "ACCOUNT_PENDING_EMAIL", error: "Vui lòng mở email và xác nhận tài khoản trước khi đăng nhập." });
      return;
    }
    if (row.TrangThai !== "ACTIVE") {
      res.status(403).json({ error: "Tài khoản này đang bị khóa." });
      return;
    }

    const user: AuthUser = {
      MaTaiKhoan: row.MaTaiKhoan,
      TenDangNhap: row.TenDangNhap,
      HoTen: row.HoTen,
      VaiTro: row.VaiTro,
      MaDocGia: row.MaDocGia,
      TrangThai: "ACTIVE",
    };
    await loadCardStatus(user);
    await auditLogin(user);
    res.json({ token: signToken(user), user });
  }),
);

const registerSchema = z.object({
  HoTen: z.string().trim().min(2).max(120),
  Email: z.string().trim().email().max(254),
  MatKhau: z.string(),
});

router.post("/auth/register", loginLimiter, asyncHandler(async (req: AuthenticatedRequest, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) return sendZodError(res, parsed.error);
  if (rejectWeakPassword(res, parsed.data.MatKhau)) return;
  if (!isAuthEmailConfigured()) {
    res.status(503).json({ error: "Email verification is not configured." });
    return;
  }
  const email = parsed.data.Email.toLowerCase();
  const existing = await postgres.one<{ MaTaiKhoan: number }>(
    `SELECT mataikhoan AS "MaTaiKhoan" FROM taikhoan
     WHERE LOWER(tendangnhap) = LOWER($1) OR LOWER(COALESCE(email, '')) = LOWER($1) LIMIT 1`,
    [email],
  );
  if (existing) {
    res.status(409).json({ error: "An account already uses this email address." });
    return;
  }
  const passwordHash = await bcrypt.hash(parsed.data.MatKhau, 12);
  const token = randomBytes(32).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  await postgres.execute(
    `INSERT INTO pending_reader_registrations
       (email, full_name, password_hash, token_hash, expires_at, birth_date, address, email_verified_at)
     VALUES ($1, $2, $3, $4, NOW() + INTERVAL '30 minutes', NULL, NULL, NULL)
     ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name, password_hash = EXCLUDED.password_hash,
       token_hash = EXCLUDED.token_hash, expires_at = EXCLUDED.expires_at, birth_date = EXCLUDED.birth_date,
       address = EXCLUDED.address, email_verified_at = NULL, created_at = NOW()`,
    [email, parsed.data.HoTen.trim(), passwordHash, tokenHash],
  );
  const frontendUrl = (process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/$/, "");
  const verifyUrl = `${frontendUrl}/#/login?verifyToken=${encodeURIComponent(token)}`;
  try {
    await sendAuthEmail(
      email,
      "Xác nhận đăng ký Thư viện UIT",
      `<p>Xin chào ${escapeHtml(parsed.data.HoTen.trim())},</p><p>Vui lòng xác nhận email để gửi tài khoản đến thủ thư/quản trị viên duyệt.</p><p>Sau khi được duyệt, bạn có thể đăng nhập và gửi yêu cầu làm thẻ độc giả.</p><p><a href="${verifyUrl}" style="display:inline-block;padding:12px 18px;background:#0054a6;color:white;text-decoration:none;border-radius:8px">Xác nhận email</a></p><p>Liên kết hết hạn sau 30 phút.</p>`,
    );
  } catch {
    await postgres.execute("DELETE FROM pending_reader_registrations WHERE token_hash = $1", [tokenHash]);
    return res.status(503).json({ code: "EMAIL_UNAVAILABLE", message: "Không gửi được email xác nhận. Vui lòng thử lại sau." });
  }
  res.status(202).json({ success: true, message: "Đã gửi email xác nhận. Hãy xác nhận email để đăng nhập." });
}));

router.post("/auth/verify-registration", recoveryLimiter, asyncHandler(async (req: AuthenticatedRequest, res) => {
  const token = z.string().min(32).max(128).safeParse((req.body as { token?: unknown })?.token);
  if (!token.success) return res.status(400).json({ error: "Verification link is invalid or expired." });
  const tokenHash = createHash("sha256").update(token.data).digest("hex");
  const account = await withPostgresTransaction(async (tx) => {
    const pending = await tx.one<{ Email: string; HoTen: string; MatKhauHash: string; NgaySinh: string; DiaChi: string }>(
      `SELECT email AS "Email", full_name AS "HoTen", password_hash AS "MatKhauHash",
              birth_date AS "NgaySinh", address AS "DiaChi"
       FROM pending_reader_registrations WHERE token_hash = $1 AND expires_at > NOW() FOR UPDATE`, [tokenHash],
    );
    if (!pending) return null;
    const user = await tx.one<{ MaTaiKhoan: number }>(
      `INSERT INTO taikhoan (tendangnhap, email, hoten, matkhauhash, vaitro, trangthai, ngaytao)
       SELECT $1, $1, $2, $3, 'READER', 'PENDING_APPROVAL', $4
       WHERE NOT EXISTS (SELECT 1 FROM taikhoan WHERE LOWER(email) = $1 OR LOWER(tendangnhap) = $1)
       ON CONFLICT DO NOTHING RETURNING mataikhoan AS "MaTaiKhoan"`,
      [pending.Email, pending.HoTen, pending.MatKhauHash, todayIsoDate()],
    );
    if (!user) return null;
    await tx.execute("DELETE FROM pending_reader_registrations WHERE token_hash = $1", [tokenHash]);
    return user;
  });
  if (!account) return res.status(400).json({ code: "INVALID_TOKEN", message: "Liên kết đã dùng, hết hạn hoặc không hợp lệ." });
  res.json({ success: true, message: "Đã xác nhận email. Tài khoản đang chờ thủ thư hoặc quản trị viên duyệt trước khi đăng nhập." });
}));

const pendingAccountApprovals = `
  SELECT mataikhoan AS "MaTaiKhoan", email AS "Email", hoten AS "HoTen",
         to_char(ngaytao::date, 'YYYY-MM-DD') AS "NgayTao", trangthai AS "TrangThai"
  FROM taikhoan WHERE vaitro = 'READER' AND trangthai IN ('PENDING', 'PENDING_APPROVAL')`;

const staffReaderAccountSchema = z.object({
  HoTen: z.string().trim().min(2).max(120),
  Email: z.string().trim().email().max(254),
});

router.post("/auth/reader-accounts", requireAuth, requirePermission("READER_MANAGE"), asyncHandler(async (req: AuthenticatedRequest, res) => {
  const parsed = staffReaderAccountSchema.safeParse(req.body);
  if (!parsed.success) return sendZodError(res, parsed.error);
  const HoTen = parsed.data.HoTen;
  const Email = parsed.data.Email.toLowerCase();
  const MatKhauHash = await bcrypt.hash("123456789", 12);
  const account = await postgres.one<{ MaTaiKhoan: number }>(
    `INSERT INTO taikhoan (tendangnhap, email, hoten, matkhauhash, vaitro, trangthai, ngaytao)
     VALUES ($1, $1, $2, $3, 'READER', 'PENDING', $4)
     ON CONFLICT DO NOTHING RETURNING mataikhoan AS "MaTaiKhoan"`,
    [Email, HoTen, MatKhauHash, todayIsoDate()],
  );
  if (!account) return res.status(409).json({ error: "Email đã được dùng cho tài khoản khác." });
  await writeAuditLog({
    MaTaiKhoan: req.user!.MaTaiKhoan, TenDangNhap: req.user!.TenDangNhap, VaiTro: req.user!.VaiTro,
    HanhDong: "TAO_TAI_KHOAN_DOC_GIA", BangTacDong: "TAIKHOAN",
    ChiTiet: `Tạo tài khoản độc giả ${Email} đang chờ xác nhận email.`,
  });
  const emailSent = await inviteAccount(account.MaTaiKhoan);
  res.status(201).json({ success: true, emailSent: emailSent === true });
}));

router.post("/auth/reader-accounts/:id/resend-activation", requireAuth, requirePermission("READER_MANAGE"), asyncHandler(async (req: AuthenticatedRequest, res) => {
  const accountId = Number(req.params.id);
  if (!Number.isSafeInteger(accountId) || accountId < 1) return res.status(400).json({ error: "Mã tài khoản không hợp lệ." });
  const sent = await inviteAccount(accountId);
  if (sent === null) return res.status(409).json({ error: "Tài khoản không còn chờ xác nhận email." });
  res.json({ emailSent: sent });
}));

router.get("/auth/account-approvals", requireAuth, requirePermission("READER_MANAGE"), asyncHandler(async (_req, res) => {
  res.set("Cache-Control", "no-store").json(await postgres.query(pendingAccountApprovals + " ORDER BY mataikhoan ASC"));
}));

router.post("/auth/account-approvals/:id/approve", requireAuth, requirePermission("READER_MANAGE"), asyncHandler(async (req: AuthenticatedRequest, res) => {
  const accountId = Number(req.params.id);
  if (!Number.isSafeInteger(accountId) || accountId <= 0) return res.status(400).json({ error: "Mã tài khoản không hợp lệ." });
  const forceEmailConfirmation = req.body?.forceEmailConfirmation === true;
  if (forceEmailConfirmation && req.user!.VaiTro !== "ADMIN") {
    return res.status(403).json({ error: "Chỉ quản trị viên được kích hoạt tài khoản chưa xác nhận email." });
  }
  const approved = await withPostgresTransaction(async (tx) => {
    const account = await tx.one<{ Email: string; HoTen: string; TrangThai: string; MaDocGia: string | null }>(
      "SELECT email AS \"Email\", hoten AS \"HoTen\", trangthai AS \"TrangThai\", madocgia AS \"MaDocGia\" FROM taikhoan WHERE mataikhoan = $1 AND vaitro = 'READER' AND trangthai IN ('PENDING_APPROVAL', 'PENDING') FOR UPDATE", [accountId]);
    if (!account) return null;
    if (account.TrangThai === "PENDING" && !forceEmailConfirmation) return null;
    await tx.execute(
      `UPDATE taikhoan SET trangthai = 'ACTIVE', activation_hash = NULL, activation_expires_at = NULL
       WHERE mataikhoan = $1 AND trangthai = $2`, [accountId, account.TrangThai]);
    if (account.TrangThai === "PENDING" && account.MaDocGia) {
      await tx.execute(
        `UPDATE thethuvien SET trangthai = 'Đang dùng', lydokhoa = NULL
         WHERE madocgia = $1 AND trangthai = 'Đã khoá' AND lydokhoa = 'Chờ xác nhận email'`,
        [account.MaDocGia],
      );
    }
    await writeAuditLog({
      MaTaiKhoan: req.user!.MaTaiKhoan,
      TenDangNhap: req.user!.TenDangNhap,
      VaiTro: req.user!.VaiTro,
      HanhDong: "DUYET_TAI_KHOAN_DOC_GIA",
      BangTacDong: "TAIKHOAN",
      ChiTiet: account.TrangThai === "PENDING"
        ? `Quản trị viên kích hoạt tài khoản độc giả ${account.Email} (${account.HoTen}), bỏ qua xác nhận email.`
        : `Duyệt tài khoản độc giả ${account.Email} (${account.HoTen}) để cho phép đăng nhập.`,
    });
    return account;
  });
  if (!approved) return res.status(409).json({ error: "Tài khoản không còn ở trạng thái chờ duyệt." });
  let emailSent = true;
  try {
    await sendAuthEmail(approved.Email, "Tài khoản Thư viện UIT đã được duyệt", `<p>Xin chào ${escapeHtml(approved.HoTen)},</p><p>Tài khoản thư viện của bạn đã được thủ thư/quản trị viên duyệt. Bạn có thể đăng nhập bằng email và mật khẩu đã tạo.</p><p>Sau khi đăng nhập, hãy gửi yêu cầu lập thẻ độc giả trong trang cá nhân.</p>`);
  } catch {
    emailSent = false;
  }
  res.json({ success: true, emailSent, message: "Đã duyệt tài khoản và cho phép đăng nhập." });
}));

router.get("/auth/card-application", requireAuth, requireRole("READER"), asyncHandler(async (req: AuthenticatedRequest, res) => {
  res.set("Cache-Control", "no-store");
  if (req.user!.MaDocGia) return res.json({ applicationStatus: "APPROVED", readerId: req.user!.MaDocGia, hasActiveCard: req.user!.hasActiveCard });
  const application = await postgres.one<{ rejectionReason: string | null }>(
    `SELECT birth_date AS "birthDate", address AS "address", rejection_reason AS "rejectionReason"
     FROM reader_card_applications WHERE account_id = $1`, [req.user!.MaTaiKhoan]);
  res.json({ ...application, applicationStatus: !application ? "NONE" : application.rejectionReason ? "REJECTED" : "PENDING" });
}));

const cardSchema = z.object({
  NgaySinh: z.string().date(),
  DiaChi: z.string().trim().min(2).max(300),
});

router.post("/auth/card-application", requireAuth, requireRole("READER"), asyncHandler(async (req: AuthenticatedRequest, res) => {
  const parsed = cardSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ code: "INVALID_DETAILS", message: "Kiểm tra lại ngày sinh và địa chỉ." });
  const { NgaySinh, DiaChi } = parsed.data;
  const check = validateReaderCard(NgaySinh, todayIsoDate(), await getThamSo());
  if (!check.valid) return res.status(400).json({ code: "INVALID_BIRTH_DATE", message: check.error });
  const saved = await postgres.one(
    `INSERT INTO reader_card_applications (account_id, birth_date, address)
     SELECT mataikhoan, $2, $3 FROM taikhoan WHERE mataikhoan = $1 AND madocgia IS NULL FOR UPDATE
     ON CONFLICT (account_id) DO UPDATE SET birth_date = EXCLUDED.birth_date, address = EXCLUDED.address,
       rejection_reason = NULL, submitted_at = NOW()
     WHERE reader_card_applications.rejection_reason IS NOT NULL RETURNING account_id`,
    [req.user!.MaTaiKhoan, NgaySinh, DiaChi]);
  if (!saved) return res.status(409).json({ code: "ALREADY_APPLIED", message: "Bạn đã có thẻ hoặc hồ sơ đang chờ duyệt." });
  res.status(201).json({ applicationStatus: "PENDING" });
}));

const pendingApplications = `
  SELECT t.email AS "email", t.hoten AS "fullName", a.birth_date AS "birthDate", a.address AS "address",
         to_char(a.submitted_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') AS "submittedAt", t.mataikhoan AS "accountId"
  FROM reader_card_applications a JOIN taikhoan t ON a.account_id = t.mataikhoan
  WHERE a.rejection_reason IS NULL AND t.madocgia IS NULL AND t.vaitro = 'READER' AND t.trangthai = 'ACTIVE'`;

router.get("/auth/reader-registrations/count", requireAuth, requirePermission("READER_MANAGE"), asyncHandler(async (req: AuthenticatedRequest, res) => {
    const result = await postgres.one(`SELECT ((SELECT COUNT(*) FROM (${pendingApplications}) pending)
    + (SELECT COUNT(*) FROM taikhoan WHERE vaitro = 'READER' AND trangthai IN ('PENDING', 'PENDING_APPROVAL'))
    + (SELECT COUNT(*) FROM card_requests WHERE rejection IS NULL AND (kind = 'LOST' OR $1 = 'ADMIN')))::int AS "pendingCards"`, [req.user!.VaiTro]);
  res.set("Cache-Control", "no-store").json(result);
}));

router.get("/auth/reader-registrations", requireAuth, requirePermission("READER_MANAGE"), asyncHandler(async (_req, res) => {
  res.json(await postgres.query(pendingApplications + " ORDER BY a.submitted_at"));
}));

router.get(
  "/auth/unlinked-reader-accounts",
  requireAuth,
  requirePermission("READER_MANAGE"),
  asyncHandler(async (_req, res) => {
    const rows = await postgres.query(
      `SELECT mataikhoan AS "MaTaiKhoan", email AS "Email", hoten AS "HoTen", ngaytao AS "NgayTao"
       FROM taikhoan
       WHERE vaitro = 'READER' AND trangthai = 'ACTIVE' AND madocgia IS NULL
          AND NOT EXISTS (SELECT 1 FROM reader_card_applications WHERE account_id = taikhoan.mataikhoan AND rejection_reason IS NULL)
          AND email IS NOT NULL AND BTRIM(email) <> ''
       ORDER BY ngaytao ASC, mataikhoan ASC`,
    );
    res.json(rows);
  }),
);

const linkReaderAccountSchema = z.object({
  MaLoaiDocGia: z.string().trim().min(1, "Vui lòng chọn loại độc giả."),
  NgaySinh: z.string().date(),
  DiaChi: z.string().trim().min(2, "Vui lòng nhập địa chỉ.").max(300),
});

router.post(
  "/auth/unlinked-reader-accounts/:accountId/approve",
  requireAuth,
  requirePermission("READER_MANAGE"),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const parsed = linkReaderAccountSchema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);
    const accountId = Number(req.params.accountId);
    if (!Number.isInteger(accountId) || accountId <= 0) {
      return res.status(400).json({ error: "Mã tài khoản không hợp lệ." });
    }
    const readerType = await postgres.one<{ code: string }>(
      "SELECT maloaidocgia AS code FROM loaidocgia WHERE maloaidocgia = $1",
      [parsed.data.MaLoaiDocGia],
    );
    if (!readerType) return res.status(400).json({ error: "Loại độc giả đã chọn không tồn tại." });

    const issueDate = todayIsoDate();
    const regulations = await getThamSo();
    const readerCheck = validateReaderCard(parsed.data.NgaySinh, issueDate, regulations);
    if (!readerCheck.valid || !readerCheck.ngayHetHan) {
      return res.status(400).json({ error: readerCheck.error || "Thông tin thẻ độc giả không hợp lệ." });
    }
    const created = await issueUnlinkedCard(accountId, parsed.data, issueDate, readerCheck.ngayHetHan);
    if (!created) return res.status(409).json({ error: "Tài khoản không còn trong danh sách chờ lập thẻ." });
    const { account } = created;
    await writeAuditLog({
      MaTaiKhoan: req.user!.MaTaiKhoan,
      TenDangNhap: req.user!.TenDangNhap,
      VaiTro: req.user!.VaiTro,
      HanhDong: "DUYET_LIEN_KET_THE_DOC_GIA",
      BangTacDong: "TAIKHOAN",
      ChiTiet: `Duyệt tài khoản ${account.Email}; tạo và liên kết thẻ độc giả ${created.maDocGia}.`,
    });
    let emailSent = true;
    try {
      await sendAuthEmail(
        account.Email,
        "Thẻ độc giả Thư viện UIT đã được cấp",
        `<p>Xin chào ${escapeHtml(account.HoTen)},</p><p>Tài khoản của bạn đã được duyệt và liên kết với thẻ độc giả <strong>${created.maDocGia}</strong>.</p>`,
      );
    } catch {
      emailSent = false;
    }
    res.json({ success: true, readerId: created.maDocGia, emailSent, message: "Đã duyệt tài khoản và liên kết thẻ độc giả." });
  }),
);

const approveReaderRegistrationSchema = z.object({
  MaLoaiDocGia: z.string().trim().min(1, "Vui lòng chọn loại độc giả."),
});

router.post(
  "/auth/reader-registrations/:email/approve",
  requireAuth,
  requirePermission("READER_MANAGE"),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const parsed = approveReaderRegistrationSchema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);
    const email = req.params.email.trim().toLowerCase();
    const pending = await postgres.one<{ fullName: string; birthDate: string; contact: string; accountId: number }>(
      `SELECT "fullName", "birthDate", address AS contact, "accountId" FROM (${pendingApplications}) p WHERE LOWER(email) = $1`, [email]);
    if (!pending) return res.status(404).json({ error: "Reader registration was not found." });

    const readerType = await postgres.one<{ code: string }>(
      "SELECT maloaidocgia AS code FROM loaidocgia WHERE maloaidocgia = $1",
      [parsed.data.MaLoaiDocGia],
    );
    if (!readerType) return res.status(400).json({ error: "The selected reader type does not exist." });
    const issueDate = todayIsoDate();
    const regulations = await getThamSo();
    const readerCheck = validateReaderCard(pending.birthDate, issueDate, regulations);
    if (!readerCheck.valid || !readerCheck.ngayHetHan) {
      return res.status(400).json({ error: readerCheck.error || "Reader card details are invalid." });
    }

    const created = await withPostgresTransaction(async (tx) => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["reader-card-id-generation"]);
      const locked = await tx.one(
        pendingApplications + " AND LOWER(t.email) = $1 AND t.mataikhoan = $2 AND a.birth_date = $3 AND a.address = $4 AND t.hoten = $5 FOR UPDATE",
        [email, pending.accountId, pending.birthDate, pending.contact, pending.fullName]);
      if (!locked) return undefined;

      const maDocGia = await generateNextId("DOCGIA", "MaDocGia", "DG");
      await tx.execute(
        `INSERT INTO docgia (madocgia, hoten, maloaidocgia, ngaysinh, diachi, email, ngaylapthe, ngayhethan, tongno)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 0)`,
        [maDocGia, pending.fullName, parsed.data.MaLoaiDocGia, pending.birthDate, pending.contact, email, issueDate, readerCheck.ngayHetHan],
      );
      await tx.execute(
        `INSERT INTO thethuvien (mathe, madocgia, ngaylap, ngayhethan, trangthai, lydokhoa)
         VALUES ($1, $2, $3, $4, 'Đang dùng', NULL)`,
        [`TV-${maDocGia}`, maDocGia, issueDate, readerCheck.ngayHetHan],
      );
      await tx.execute("UPDATE taikhoan SET madocgia = $1 WHERE mataikhoan = $2", [maDocGia, pending.accountId]);
      await tx.execute("DELETE FROM reader_card_applications WHERE account_id = $1", [pending.accountId]);
      await writeAuditLog({
        MaTaiKhoan: req.user!.MaTaiKhoan,
        TenDangNhap: req.user!.TenDangNhap,
        VaiTro: req.user!.VaiTro,
        HanhDong: "DUYET_DANG_KY_DOC_GIA",
        BangTacDong: "DOCGIA",
        ChiTiet: `Duyệt hồ sơ ${email}; tạo thẻ độc giả ${maDocGia}.`,
      });
      return { maDocGia };
    });
    if (!created) return res.status(404).json({ error: "Reader registration was not found." });

    let emailSent = true;
    try {
      await sendAuthEmail(
        email,
        "Hồ sơ Thư viện UIT đã được duyệt",
        `<p>Xin chào ${escapeHtml(pending.fullName)},</p><p>Hồ sơ của bạn đã được duyệt và thẻ độc giả <strong>${created.maDocGia}</strong> đã được tạo.</p><p>Bạn có thể đăng nhập bằng email và mật khẩu đã đăng ký.</p>`,
      );
    } catch {
      emailSent = false;
    }
    res.json({
      success: true,
      readerId: created.maDocGia,
      emailSent,
      message: emailSent
        ? "Registration approved; the reader card was created and an email was sent."
        : "Registration approved and the reader card was created, but the email could not be sent.",
    });
  }),
);

router.post(
  "/auth/reader-registrations/:email/reject",
  requireAuth,
  requirePermission("READER_MANAGE"),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const email = req.params.email.trim().toLowerCase();
    const reason = z.string().trim().min(1).max(500).safeParse(req.body?.LyDo);
    if (!reason.success) return res.status(400).json({ code: "INVALID_REASON", message: "Vui lòng nhập lý do từ chối (tối đa 500 ký tự)." });
    const pending = await withPostgresTransaction(async (tx) => {
      const applicant = await tx.one<{ HoTen: string }>(
        `UPDATE reader_card_applications a SET rejection_reason = $2 FROM taikhoan t
         WHERE a.account_id = t.mataikhoan AND LOWER(t.email) = $1 AND t.madocgia IS NULL
           AND t.vaitro = 'READER' AND t.trangthai = 'ACTIVE' AND a.rejection_reason IS NULL RETURNING t.hoten AS "HoTen"`,
        [email, reason.data]);
      if (!applicant) return null;
      await writeAuditLog({
        MaTaiKhoan: req.user!.MaTaiKhoan,
        TenDangNhap: req.user!.TenDangNhap,
        VaiTro: req.user!.VaiTro,
        HanhDong: "TU_CHOI_DANG_KY_DOC_GIA",
        BangTacDong: "READER_CARD_APPLICATIONS",
        ChiTiet: `Từ chối hồ sơ đăng ký độc giả ${email}.`,
      });
      return applicant;
    });
    if (!pending) return res.status(404).json({ error: "Reader registration was not found." });

    let emailSent = true;
    try {
      await sendAuthEmail(
        email,
        "Cập nhật hồ sơ đăng ký Thư viện UIT",
        `<p>Xin chào ${escapeHtml(pending.HoTen)},</p><p>Hồ sơ đăng ký thẻ độc giả của bạn chưa được duyệt. Lý do từ chối là ${escapeHtml(reason.data)}. Bạn có thể đăng nhập để sửa và gửi lại hồ sơ.</p>`,
      );
    } catch {
      emailSent = false;
    }
    res.json({ success: true, emailSent, message: "Registration rejected." });
  }),
);

const forgotPasswordSchema = z.object({ Email: z.string().trim().email().max(254) });
router.post("/auth/forgot-password", recoveryLimiter, asyncHandler(async (req: AuthenticatedRequest, res) => {
  const parsed = forgotPasswordSchema.safeParse(req.body);
  if (!parsed.success) return sendZodError(res, parsed.error);
  if (!isAuthEmailConfigured()) {
    res.status(503).json({ error: "Password recovery email is not configured." });
    return;
  }
  const email = parsed.data.Email.toLowerCase();
  const account = await postgres.one<{ MaTaiKhoan: number; HoTen: string }>(
    `SELECT mataikhoan AS "MaTaiKhoan", hoten AS "HoTen" FROM taikhoan
     WHERE LOWER(email) = LOWER($1) AND trangthai = 'ACTIVE'`, [email],
  );
  // Chú thích: Luôn trả một thông báo để không tiết lộ email có đăng ký hay không.
  if (account) {
    const token = randomBytes(32).toString("base64url");
    const tokenHash = createHash("sha256").update(token).digest("hex");
    await postgres.execute(
      `UPDATE password_reset_tokens SET used_at = NOW()
       WHERE account_id = $1 AND used_at IS NULL`, [account.MaTaiKhoan],
    );
    await postgres.execute(
      `INSERT INTO password_reset_tokens (account_id, token_hash, expires_at)
       VALUES ($1, $2, NOW() + INTERVAL '30 minutes')`, [account.MaTaiKhoan, tokenHash],
    );
    const frontendUrl = (process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/$/, "");
    const resetUrl = `${frontendUrl}/#/login?resetToken=${encodeURIComponent(token)}`;
    try {
      await sendAuthEmail(email, "Đặt lại mật khẩu Thư viện UIT", `<p>Xin chào ${escapeHtml(account.HoTen)},</p><p>Bấm nút dưới đây để đặt lại mật khẩu. Liên kết hết hạn sau 30 phút.</p><p><a href="${resetUrl}" style="display:inline-block;padding:12px 18px;background:#0054a6;color:white;text-decoration:none;border-radius:8px">Đặt lại mật khẩu</a></p><p>Nếu bạn không yêu cầu, hãy bỏ qua email này.</p>`);
    } catch {
      await postgres.execute("UPDATE password_reset_tokens SET used_at = NOW() WHERE token_hash = $1", [tokenHash]);
      console.warn("Password recovery email could not be delivered.");
    }
  }
  res.json({ success: true, message: "Nếu email thuộc một tài khoản đang hoạt động, hướng dẫn đặt lại mật khẩu sẽ được gửi đến hộp thư." });
}));

const resetPasswordSchema = z.object({
  token: z.string().min(32).max(128),
  MatKhauMoi: z.string(),
  XacNhanMatKhau: z.string().min(1),
}).refine((data) => data.MatKhauMoi === data.XacNhanMatKhau, {
  message: "Password confirmation does not match.", path: ["XacNhanMatKhau"],
});
router.post("/auth/activate", recoveryLimiter, asyncHandler(async (req: AuthenticatedRequest, res) => {
  const parsed = z.object({ token: z.string().min(32).max(128) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid activation link." });
  const digest = activationHash(parsed.data.token);
  const invalid = () => res.status(400).json({ error: "Invalid or expired activation link." });
  const activated = await withPostgresTransaction(async (tx) => {
    const account = await tx.one<{ MaDocGia: string | null }>(
      `SELECT madocgia AS "MaDocGia" FROM taikhoan
       WHERE activation_hash = $1 AND trangthai = 'PENDING' AND activation_expires_at > NOW()
       FOR UPDATE`, [digest],
    );
    if (!account) return false;
    await tx.execute(
      `UPDATE taikhoan SET trangthai = 'ACTIVE', activation_hash = NULL, activation_expires_at = NULL
       WHERE activation_hash = $1 AND trangthai = 'PENDING'`, [digest],
    );
    if (account.MaDocGia) {
      await tx.execute(
        `UPDATE thethuvien SET trangthai = 'Đang dùng', lydokhoa = NULL
         WHERE madocgia = $1 AND trangthai = 'Đã khoá' AND lydokhoa = 'Chờ xác nhận email'`,
        [account.MaDocGia],
      );
    }
    return true;
  });
  if (!activated) return invalid();
  res.json({ success: true });
}));

router.post("/auth/reset-password", recoveryLimiter, asyncHandler(async (req: AuthenticatedRequest, res) => {
  const parsed = resetPasswordSchema.safeParse(req.body);
  if (!parsed.success) return sendZodError(res, parsed.error);
  if (rejectWeakPassword(res, parsed.data.MatKhauMoi)) return;
  const tokenHash = createHash("sha256").update(parsed.data.token).digest("hex");
  const row = await postgres.one<{ MaTaiKhoan: number }>(
    `SELECT account_id AS "MaTaiKhoan" FROM password_reset_tokens
     WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW()`, [tokenHash],
  );
  if (!row) {
    res.status(400).json({ error: "This password reset link is invalid or expired." });
    return;
  }
  const hash = await bcrypt.hash(parsed.data.MatKhauMoi, 12);
  await withPostgresTransaction(async (tx) => {
    await tx.execute("UPDATE taikhoan SET matkhauhash = $1 WHERE mataikhoan = $2", [hash, row.MaTaiKhoan]);
    await tx.execute("UPDATE password_reset_tokens SET used_at = NOW() WHERE token_hash = $1", [tokenHash]);
  });
  res.json({ success: true, message: "Đặt lại mật khẩu thành công. Hãy đăng nhập bằng mật khẩu mới." });
}));

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);
}

const googleLoginSchema = z.object({ credential: z.string().min(1) });

router.post(
  "/auth/google",
  loginLimiter,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const parsed = googleLoginSchema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
    if (!clientId) {
      res.status(503).json({ error: "Google sign-in is not configured." });
      return;
    }

    // Chú thích: Google xác minh chữ ký token và trả metadata qua endpoint HTTPS chính thức.
    const response = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(parsed.data.credential)}`,
    );
    if (!response.ok) {
      res.status(401).json({ error: "Google credential is invalid or expired." });
      return;
    }
    const google = (await response.json()) as {
      aud?: string; iss?: string; exp?: string; email?: string;
      email_verified?: string; name?: string;
    };
    const expiresAt = Number(google.exp);
    if (
      google.aud !== clientId ||
      !["accounts.google.com", "https://accounts.google.com"].includes(google.iss ?? "") ||
      !google.email || google.email_verified !== "true" ||
      !Number.isFinite(expiresAt) || expiresAt * 1000 <= Date.now()
    ) {
      res.status(401).json({ error: "Google account could not be verified." });
      return;
    }

    const row = await postgres.one<Omit<AuthUser, "TrangThai"> & { TrangThai: string }>(
      `SELECT mataikhoan AS "MaTaiKhoan", tendangnhap AS "TenDangNhap", hoten AS "HoTen",
              vaitro AS "VaiTro", madocgia AS "MaDocGia", trangthai AS "TrangThai"
       FROM taikhoan WHERE LOWER(email) = LOWER($1)`,
      [google.email],
    );
    if (!row) {
      res.status(403).json({ error: "Google email is not linked to a library account." });
      return;
    }
    if (row.TrangThai === "PENDING_APPROVAL") {
      res.status(403).json({ code: "ACCOUNT_PENDING_APPROVAL", error: "Email đã được xác nhận. Tài khoản đang chờ thủ thư hoặc quản trị viên duyệt." });
      return;
    }
    if (row.TrangThai !== "ACTIVE") {
      res.status(403).json({ error: row.TrangThai === "PENDING" ? "Vui lòng xác nhận tài khoản qua email trước khi đăng nhập." : "Tài khoản này đang bị khóa." });
      return;
    }
    const user: AuthUser = { ...row, TrangThai: "ACTIVE" };
    await loadCardStatus(user);
    await auditLogin(user);
    res.json({ token: signToken(user), user });
  }),
);

router.post(
  "/auth/demo-login",
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    if (
      process.env.NODE_ENV === "production" ||
      process.env.ENABLE_DEMO_LOGIN !== "true"
    ) {
      res.status(404).json({ error: "Không tìm thấy API." });
      return;
    }
    const roleSchema = z.object({
      role: z.enum([
        "ADMIN",
        "LIBRARIAN",
        "READER",
      ]),
    });
    const parsed = roleSchema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);

    const row = await postgres.one<AuthUser>(
      `SELECT mataikhoan AS "MaTaiKhoan", tendangnhap AS "TenDangNhap", hoten AS "HoTen",
            vaitro AS "VaiTro", madocgia AS "MaDocGia", trangthai AS "TrangThai", macn AS "MaCN"
     FROM taikhoan WHERE vaitro = $1 AND trangthai = 'ACTIVE' ORDER BY mataikhoan ASC LIMIT 1`,
      [parsed.data.role],
    );
    if (!row) {
      res
        .status(404)
        .json({
          error: "Không tìm thấy tài khoản thử nghiệm cho vai trò này.",
        });
      return;
    }

    await loadCardStatus(row);
    await auditLogin(row);
    res.json({ token: signToken(row), user: row });
  }),
);

router.get("/auth/me", requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.user });
});

router.get("/auth/profile", requireAuth, asyncHandler(async (req: AuthenticatedRequest, res) => {
  const profile = await postgres.one<{ HoTen: string; Email: string; DiaChi: string | null; MaDocGia: string | null }>(
    `SELECT t.hoten AS "HoTen", t.email AS "Email", d.diachi AS "DiaChi", t.madocgia AS "MaDocGia"
     FROM taikhoan t LEFT JOIN docgia d ON d.madocgia = t.madocgia WHERE t.mataikhoan = $1`,
    [req.user!.MaTaiKhoan],
  );
  if (!profile) return res.status(404).json({ error: "Không tìm thấy tài khoản." });
  res.set("Cache-Control", "no-store").json(profile);
}));

router.put("/auth/profile", requireAuth, asyncHandler(async (req: AuthenticatedRequest, res) => {
  const parsed = z.object({
    HoTen: z.string().trim().min(2, "Họ tên phải có ít nhất 2 ký tự.").max(120),
    DiaChi: z.string().trim().min(2, "Địa chỉ phải có ít nhất 2 ký tự.").max(300).optional(),
  }).safeParse(req.body);
  if (!parsed.success) return sendZodError(res, parsed.error);
  await withPostgresTransaction(async tx => {
    await tx.execute("UPDATE taikhoan SET hoten = $1 WHERE mataikhoan = $2", [parsed.data.HoTen, req.user!.MaTaiKhoan]);
    if (req.user!.MaDocGia && parsed.data.DiaChi !== undefined) {
      await tx.execute("UPDATE docgia SET hoten = $1, diachi = $2 WHERE madocgia = $3", [parsed.data.HoTen, parsed.data.DiaChi, req.user!.MaDocGia]);
    }
    await tx.execute(
      `INSERT INTO nhatkythaotac (thoigian,mataikhoan,tendangnhap,vaitro,hanhdong,bangtacdong,chitiet)
       VALUES ($1,$2,$3,$4,'CAP_NHAT_HO_SO','TAIKHOAN',$5)`,
      [new Date().toISOString(), req.user!.MaTaiKhoan, req.user!.TenDangNhap, req.user!.VaiTro, "Người dùng tự cập nhật hồ sơ cá nhân."],
    );
  });
  res.json({ success: true, HoTen: parsed.data.HoTen });
}));

const changePasswordSchema = z
  .object({
    MatKhauHienTai: z.string().min(1, "Vui lòng nhập mật khẩu hiện tại."),
    MatKhauMoi: z.string(),
    XacNhanMatKhau: z.string().min(1, "Vui lòng xác nhận mật khẩu mới."),
  })
  .refine((d) => d.MatKhauMoi === d.XacNhanMatKhau, {
    message: "Xác nhận mật khẩu mới không khớp.",
    path: ["XacNhanMatKhau"],
  })
  .refine((d) => d.MatKhauMoi !== d.MatKhauHienTai, {
    message: "Mật khẩu mới phải khác mật khẩu hiện tại.",
    path: ["MatKhauMoi"],
  });

router.post(
  "/auth/change-password",
  requireAuth,
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);
    if (rejectWeakPassword(res, parsed.data.MatKhauMoi)) return;

    const row = await postgres.one<{
      MaTaiKhoan: number;
      TenDangNhap: string;
      VaiTro: string;
      MatKhauHash: string;
      TrangThai: string;
    }>(
      `SELECT mataikhoan AS "MaTaiKhoan", tendangnhap AS "TenDangNhap", vaitro AS "VaiTro",
            matkhauhash AS "MatKhauHash", trangthai AS "TrangThai"
     FROM taikhoan WHERE mataikhoan = $1`,
      [req.user!.MaTaiKhoan],
    );
    if (!row) {
      res.status(404).json({ error: "Không tìm thấy tài khoản." });
      return;
    }
    if (!(await bcrypt.compare(parsed.data.MatKhauHienTai, row.MatKhauHash))) {
      res.status(400).json({ error: "Mật khẩu hiện tại không chính xác." });
      return;
    }

    const nextHash = await bcrypt.hash(parsed.data.MatKhauMoi, 10);
    await postgres.execute(
      "UPDATE taikhoan SET matkhauhash = $1 WHERE mataikhoan = $2",
      [nextHash, row.MaTaiKhoan],
    );
    await postgres.execute(
      `INSERT INTO nhatkythaotac
      (thoigian, mataikhoan, tendangnhap, vaitro, hanhdong, bangtacdong, chitiet)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        new Date().toISOString(),
        row.MaTaiKhoan,
        row.TenDangNhap,
        row.VaiTro,
        "DOI_MAT_KHAU",
        "TAIKHOAN",
        `Tài khoản ${row.TenDangNhap} tự đổi mật khẩu cá nhân.`,
      ],
    );
    res.json({ success: true, message: "Đổi mật khẩu thành công." });
  }),
);
