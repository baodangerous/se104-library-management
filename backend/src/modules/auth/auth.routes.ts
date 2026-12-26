import { Router } from "express";
import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import type { AuthUser } from "@se104/library-shared/types/library";
import { todayIsoDate, validateReaderCard } from "@se104/library-shared/lib/businessRules";
import {
  requireAuth,
  requireRole,
  signToken,
  type AuthenticatedRequest,
} from "../../middleware/auth";
import { postgres, withPostgresTransaction, asyncHandler, createAsyncRouter } from "../../database/postgres";
import { db, generateNextId, writeAuditLog } from "../../database/legacy-db";
import { sendAuthEmail } from "../../shared/auth-email";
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
    const row = await postgres.one<AuthUser & { MatKhauHash: string }>(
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
      TrangThai: row.TrangThai,
    };
    await auditLogin(user);
    res.json({ token: signToken(user), user });
  }),
);

const registerSchema = z.object({
  HoTen: z.string().trim().min(2).max(120),
  Email: z.string().trim().email().max(254),
  MatKhau: z.string().min(8).max(128),
});

router.post("/auth/register", loginLimiter, asyncHandler(async (req: AuthenticatedRequest, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) return sendZodError(res, parsed.error);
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
  await postgres.execute(
    `INSERT INTO taikhoan (tendangnhap, matkhauhash, hoten, email, vaitro, madocgia, trangthai, ngaytao)
     VALUES ($1, $2, $3, $1, 'READER', NULL, 'ACTIVE', $4)`,
    [email, passwordHash, parsed.data.HoTen.trim(), todayIsoDate()],
  );
  await postgres.execute("DELETE FROM pending_reader_registrations WHERE email = $1", [email]);
  res.status(201).json({
    success: true,
    message: "Tài khoản đã tạo. Bạn có thể đăng nhập ngay; thẻ độc giả sẽ được cấp sau khi admin hoặc thủ thư duyệt.",
  });
}));

router.post("/auth/verify-registration", recoveryLimiter, asyncHandler(async (req: AuthenticatedRequest, res) => {
  const token = z.string().min(32).max(128).safeParse((req.body as { token?: unknown })?.token);
  if (!token.success) return res.status(400).json({ error: "Verification link is invalid or expired." });
  const tokenHash = createHash("sha256").update(token.data).digest("hex");
  const pending = await postgres.one<{ Email: string; HoTen: string; MatKhauHash: string }>(
    `SELECT email AS "Email", full_name AS "HoTen", password_hash AS "MatKhauHash"
     FROM pending_reader_registrations WHERE token_hash = $1 AND expires_at > NOW()`, [tokenHash],
  );
  if (!pending) return res.status(400).json({ error: "Verification link is invalid or expired." });
  await postgres.execute(
    "UPDATE pending_reader_registrations SET email_verified_at = COALESCE(email_verified_at, NOW()) WHERE token_hash = $1",
    [tokenHash],
  );
  res.json({ success: true, message: "Email đã xác nhận. Hồ sơ đang chờ admin/thủ thư duyệt trước khi cấp thẻ độc giả." });
}));

router.get(
  "/auth/reader-registrations",
  requireAuth,
  requireRole("ADMIN", "LIBRARIAN"),
  asyncHandler(async (_req, res) => {
    const rows = await postgres.query(
      `SELECT email, full_name AS "fullName", birth_date AS "birthDate", address,
              created_at AS "createdAt", email_verified_at AS "emailVerifiedAt"
       FROM pending_reader_registrations
       ORDER BY email_verified_at ASC NULLS FIRST, created_at ASC`,
    );
    res.json(rows);
  }),
);

router.get(
  "/auth/unlinked-reader-accounts",
  requireAuth,
  requireRole("ADMIN", "LIBRARIAN"),
  asyncHandler(async (_req, res) => {
    const rows = await postgres.query(
      `SELECT mataikhoan AS "MaTaiKhoan", email AS "Email", hoten AS "HoTen", ngaytao AS "NgayTao"
       FROM taikhoan
       WHERE vaitro = 'READER' AND madocgia IS NULL AND email IS NOT NULL AND BTRIM(email) <> ''
       ORDER BY ngaytao ASC, mataikhoan ASC`,
    );
    res.json(rows);
  }),
);

const linkReaderAccountSchema = z.object({
  MaLoaiDocGia: z.string().trim().min(1, "Vui lòng chọn loại độc giả."),
  NgaySinh: z.string().trim().min(1, "Vui lòng nhập ngày sinh."),
  DiaChi: z.string().trim().min(2, "Vui lòng nhập địa chỉ.").max(300),
});

router.post(
  "/auth/unlinked-reader-accounts/:accountId/approve",
  requireAuth,
  requireRole("ADMIN", "LIBRARIAN"),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const parsed = linkReaderAccountSchema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);
    const accountId = Number(req.params.accountId);
    if (!Number.isInteger(accountId) || accountId <= 0) {
      return res.status(400).json({ error: "Mã tài khoản không hợp lệ." });
    }
    const account = await postgres.one<{
      MaTaiKhoan: number; Email: string; HoTen: string; VaiTro: string; MaDocGia: string | null;
    }>(
      `SELECT mataikhoan AS "MaTaiKhoan", email AS "Email", hoten AS "HoTen", vaitro AS "VaiTro", madocgia AS "MaDocGia"
       FROM taikhoan WHERE mataikhoan = $1`, [accountId],
    );
    if (!account || account.VaiTro !== "READER" || account.MaDocGia || !account.Email) {
      return res.status(404).json({ error: "Không tìm thấy tài khoản độc giả chưa liên kết thẻ." });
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
    const created = await withPostgresTransaction(async (tx) => {
      const locked = await tx.one<{ MaTaiKhoan: number; MaDocGia: string | null }>(
        `SELECT mataikhoan AS "MaTaiKhoan", madocgia AS "MaDocGia"
         FROM taikhoan WHERE mataikhoan = $1 AND vaitro = 'READER' FOR UPDATE`, [accountId],
      );
      if (!locked || locked.MaDocGia) return undefined;
      await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["reader-card-id-generation"]);
      const maDocGia = await generateNextId("DOCGIA", "MaDocGia", "DG");
      await tx.execute(
        `INSERT INTO docgia (madocgia, hoten, maloaidocgia, ngaysinh, diachi, email, ngaylapthe, ngayhethan, tongno)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 0)`,
        [maDocGia, account.HoTen, parsed.data.MaLoaiDocGia, parsed.data.NgaySinh, parsed.data.DiaChi.trim(), account.Email, issueDate, readerCheck.ngayHetHan],
      );
      await tx.execute(
        `INSERT INTO thethuvien (mathe, madocgia, ngaylap, ngayhethan, trangthai, lydokhoa)
         VALUES ($1, $2, $3, $4, 'Đang dùng', NULL)`,
        [`TV-${maDocGia}`, maDocGia, issueDate, readerCheck.ngayHetHan],
      );
      await tx.execute("UPDATE taikhoan SET madocgia = $1 WHERE mataikhoan = $2 AND madocgia IS NULL", [maDocGia, accountId]);
      return { maDocGia };
    });
    if (!created) return res.status(409).json({ error: "Tài khoản này đã được liên kết với thẻ độc giả." });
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
  requireRole("ADMIN", "LIBRARIAN"),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const parsed = approveReaderRegistrationSchema.safeParse(req.body);
    if (!parsed.success) return sendZodError(res, parsed.error);
    const email = req.params.email.trim().toLowerCase();
    const pending = await postgres.one<{
      Email: string; HoTen: string; MatKhauHash: string; NgaySinh: string | null; DiaChi: string | null;
    }>(
      `SELECT email AS "Email", full_name AS "HoTen", password_hash AS "MatKhauHash",
              birth_date AS "NgaySinh", address AS "DiaChi"
       FROM pending_reader_registrations WHERE email = $1`,
      [email],
    );
    if (!pending) return res.status(404).json({ error: "Reader registration was not found." });
    if (!pending.NgaySinh || !pending.DiaChi) {
      return res.status(400).json({ error: "Registration is missing birth date or address. Ask the applicant to register again." });
    }

    const readerType = await postgres.one<{ code: string }>(
      "SELECT maloaidocgia AS code FROM loaidocgia WHERE maloaidocgia = $1",
      [parsed.data.MaLoaiDocGia],
    );
    if (!readerType) return res.status(400).json({ error: "The selected reader type does not exist." });
    const account = await postgres.one<{ exists: number }>(
      "SELECT 1 AS present FROM taikhoan WHERE LOWER(email) = LOWER($1) OR LOWER(tendangnhap) = LOWER($1) LIMIT 1",
      [email],
    );
    if (account) return res.status(409).json({ error: "An account already uses this email address." });

    const issueDate = todayIsoDate();
    const regulations = await getThamSo();
    const readerCheck = validateReaderCard(pending.NgaySinh, issueDate, regulations);
    if (!readerCheck.valid || !readerCheck.ngayHetHan) {
      return res.status(400).json({ error: readerCheck.error || "Reader card details are invalid." });
    }

    const created = await withPostgresTransaction(async (tx) => {
      await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["reader-card-id-generation"]);
      const locked = await tx.one<{ email: string }>(
        "SELECT email FROM pending_reader_registrations WHERE email = $1 FOR UPDATE",
        [email],
      );
      if (!locked) return undefined;

      const maDocGia = await generateNextId("DOCGIA", "MaDocGia", "DG");
      await tx.execute(
        `INSERT INTO docgia (madocgia, hoten, maloaidocgia, ngaysinh, diachi, email, ngaylapthe, ngayhethan, tongno)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 0)`,
        [maDocGia, pending.HoTen, parsed.data.MaLoaiDocGia, pending.NgaySinh, pending.DiaChi, email, issueDate, readerCheck.ngayHetHan],
      );
      await tx.execute(
        `INSERT INTO thethuvien (mathe, madocgia, ngaylap, ngayhethan, trangthai, lydokhoa)
         VALUES ($1, $2, $3, $4, 'Đang dùng', NULL)`,
        [`TV-${maDocGia}`, maDocGia, issueDate, readerCheck.ngayHetHan],
      );
      const user = await tx.one<AuthUser>(
        `INSERT INTO taikhoan (tendangnhap, matkhauhash, hoten, email, vaitro, madocgia, trangthai, ngaytao)
         VALUES ($1, $2, $3, $1, 'READER', $4, 'ACTIVE', $5)
         RETURNING mataikhoan AS "MaTaiKhoan", tendangnhap AS "TenDangNhap", hoten AS "HoTen",
           vaitro AS "VaiTro", madocgia AS "MaDocGia", trangthai AS "TrangThai"`,
        [email, pending.MatKhauHash, pending.HoTen, maDocGia, issueDate],
      );
      await tx.execute("DELETE FROM pending_reader_registrations WHERE email = $1", [email]);
      await writeAuditLog({
        MaTaiKhoan: req.user!.MaTaiKhoan,
        TenDangNhap: req.user!.TenDangNhap,
        VaiTro: req.user!.VaiTro,
        HanhDong: "DUYET_DANG_KY_DOC_GIA",
        BangTacDong: "DOCGIA",
        ChiTiet: `Duyệt hồ sơ ${email}; tạo thẻ độc giả ${maDocGia}.`,
      });
      return { user, maDocGia };
    });
    if (!created) return res.status(404).json({ error: "Reader registration was not found." });

    let emailSent = true;
    try {
      await sendAuthEmail(
        email,
        "Hồ sơ Thư viện UIT đã được duyệt",
        `<p>Xin chào ${escapeHtml(pending.HoTen)},</p><p>Hồ sơ của bạn đã được duyệt và thẻ độc giả <strong>${created.maDocGia}</strong> đã được tạo.</p><p>Bạn có thể đăng nhập bằng email và mật khẩu đã đăng ký.</p>`,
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
  requireRole("ADMIN", "LIBRARIAN"),
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const email = req.params.email.trim().toLowerCase();
    const pending = await postgres.one<{ HoTen: string }>(
      `SELECT full_name AS "HoTen" FROM pending_reader_registrations
       WHERE email = $1 AND email_verified_at IS NOT NULL`,
      [email],
    );
    if (!pending) return res.status(404).json({ error: "Reader registration was not found." });

    await withPostgresTransaction(async (tx) => {
      await tx.execute("DELETE FROM pending_reader_registrations WHERE email = $1 AND email_verified_at IS NOT NULL", [email]);
      await writeAuditLog({
        MaTaiKhoan: req.user!.MaTaiKhoan,
        TenDangNhap: req.user!.TenDangNhap,
        VaiTro: req.user!.VaiTro,
        HanhDong: "TU_CHOI_DANG_KY_DOC_GIA",
        BangTacDong: "PENDING_READER_REGISTRATIONS",
        ChiTiet: `Từ chối hồ sơ đăng ký độc giả ${email}.`,
      });
    });

    let emailSent = true;
    try {
      await sendAuthEmail(
        email,
        "Cập nhật hồ sơ đăng ký Thư viện UIT",
        `<p>Xin chào ${escapeHtml(pending.HoTen)},</p><p>Hồ sơ đăng ký thẻ độc giả của bạn chưa được duyệt. Vui lòng liên hệ thư viện để được hướng dẫn.</p>`,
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
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const sender = process.env.AUTH_EMAIL_FROM?.trim();
  if (!apiKey || !sender) {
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
    const emailResult = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: sender, to: [email], subject: "Đặt lại mật khẩu Thư viện UIT",
        html: `<p>Xin chào ${escapeHtml(account.HoTen)},</p><p>Bấm nút dưới đây để đặt lại mật khẩu. Liên kết hết hạn sau 30 phút.</p><p><a href="${resetUrl}" style="display:inline-block;padding:12px 18px;background:#0054a6;color:white;text-decoration:none;border-radius:8px">Đặt lại mật khẩu</a></p><p>Nếu bạn không yêu cầu, hãy bỏ qua email này.</p>`,
      }),
    });
    if (!emailResult.ok) {
      await postgres.execute("UPDATE password_reset_tokens SET used_at = NOW() WHERE token_hash = $1", [tokenHash]);
      throw new Error("Password recovery email could not be delivered.");
    }
  }
  res.json({ success: true, message: "Nếu email thuộc một tài khoản đang hoạt động, hướng dẫn đặt lại mật khẩu sẽ được gửi đến hộp thư." });
}));

const resetPasswordSchema = z.object({
  token: z.string().min(32).max(128),
  MatKhauMoi: z.string().min(8).max(128),
  XacNhanMatKhau: z.string().min(1),
}).refine((data) => data.MatKhauMoi === data.XacNhanMatKhau, {
  message: "Password confirmation does not match.", path: ["XacNhanMatKhau"],
});
router.post("/auth/reset-password", recoveryLimiter, asyncHandler(async (req: AuthenticatedRequest, res) => {
  const parsed = resetPasswordSchema.safeParse(req.body);
  if (!parsed.success) return sendZodError(res, parsed.error);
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

    const row = await postgres.one<AuthUser>(
      `SELECT mataikhoan AS "MaTaiKhoan", tendangnhap AS "TenDangNhap", hoten AS "HoTen",
              vaitro AS "VaiTro", madocgia AS "MaDocGia", trangthai AS "TrangThai"
       FROM taikhoan WHERE LOWER(email) = LOWER($1)`,
      [google.email],
    );
    if (!row) {
      res.status(403).json({ error: "Google email is not linked to a library account." });
      return;
    }
    if (row.TrangThai !== "ACTIVE") {
      res.status(403).json({ error: "This library account is locked." });
      return;
    }
    await auditLogin(row);
    res.json({ token: signToken(row), user: row });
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

    await auditLogin(row);
    res.json({ token: signToken(row), user: row });
  }),
);

router.get("/auth/me", requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.user });
});

const changePasswordSchema = z
  .object({
    MatKhauHienTai: z.string().min(1, "Vui lòng nhập mật khẩu hiện tại."),
    MatKhauMoi: z.string().min(8, "Mật khẩu mới phải có tối thiểu 8 ký tự."),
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
