import { Router } from "express";
import bcrypt from "bcryptjs";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import type { AuthUser } from "@se104/library-shared/types/library";
import {
  requireAuth,
  requireRole,
  signToken,
  type AuthenticatedRequest,
} from "../../middleware/auth";
import { postgres, withPostgresTransaction, asyncHandler, createAsyncRouter } from "../../database/postgres";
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
  TenDangNhap: z
    .string()
    .trim()
    .min(1, "Vui lòng nhập tên đăng nhập hoặc email UIT."),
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

    const { TenDangNhap, MatKhau } = parsed.data;
    const row = await postgres.one<AuthUser & { MatKhauHash: string }>(
      `SELECT mataikhoan AS "MaTaiKhoan", tendangnhap AS "TenDangNhap", matkhauhash AS "MatKhauHash",
            hoten AS "HoTen", vaitro AS "VaiTro", madocgia AS "MaDocGia", trangthai AS "TrangThai"
     FROM taikhoan WHERE LOWER(tendangnhap) = LOWER($1)`,
      [TenDangNhap],
    );

    if (!row || !(await bcrypt.compare(MatKhau, row.MatKhauHash))) {
      res
        .status(401)
        .json({ error: "Tên đăng nhập hoặc mật khẩu không chính xác." });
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
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const sender = process.env.AUTH_EMAIL_FROM?.trim();
  if (!apiKey || !sender) {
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
    `INSERT INTO pending_reader_registrations (email, full_name, password_hash, token_hash, expires_at)
     VALUES ($1, $2, $3, $4, NOW() + INTERVAL '30 minutes')
     ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name, password_hash = EXCLUDED.password_hash,
       token_hash = EXCLUDED.token_hash, expires_at = EXCLUDED.expires_at, created_at = NOW()`,
    [email, parsed.data.HoTen.trim(), passwordHash, tokenHash],
  );
  const frontendUrl = (process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/$/, "");
  const verifyUrl = `${frontendUrl}/#/login?verifyToken=${encodeURIComponent(token)}`;
  const emailResult = await fetch("https://api.resend.com/emails", {
    method: "POST", headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: sender, to: [email], subject: "Xác nhận tài khoản Thư viện UIT",
      html: `<p>Xin chào ${escapeHtml(parsed.data.HoTen.trim())},</p><p>Vui lòng xác nhận email để hoàn tất đăng ký tài khoản độc giả.</p><p><a href="${verifyUrl}" style="display:inline-block;padding:12px 18px;background:#0054a6;color:white;text-decoration:none;border-radius:8px">Xác nhận email</a></p><p>Liên kết hết hạn sau 30 phút.</p>`,
    }),
  });
  if (!emailResult.ok) throw new Error("Verification email could not be delivered.");
  res.status(202).json({ success: true, message: "Đã gửi email xác nhận. Hãy mở liên kết trong hộp thư để hoàn tất đăng ký." });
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
  const user = await withPostgresTransaction(async (tx) => {
    const created = await tx.one<AuthUser>(
      `INSERT INTO taikhoan (tendangnhap, matkhauhash, hoten, email, vaitro, madocgia, trangthai, ngaytao)
       VALUES ($1, $2, $3, $1, 'READER', NULL, 'ACTIVE', $4)
       RETURNING mataikhoan AS "MaTaiKhoan", tendangnhap AS "TenDangNhap", hoten AS "HoTen",
         vaitro AS "VaiTro", madocgia AS "MaDocGia", trangthai AS "TrangThai"`,
      [pending.Email, pending.MatKhauHash, pending.HoTen, new Date().toISOString().slice(0, 10)],
    );
    await tx.execute("DELETE FROM pending_reader_registrations WHERE token_hash = $1", [tokenHash]);
    return created;
  });
  if (!user) throw new Error("Could not create the verified library account.");
  res.json({ success: true, message: "Email đã xác nhận. Bạn có thể đăng nhập bằng tài khoản vừa tạo." });
}));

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
