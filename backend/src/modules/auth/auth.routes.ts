import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import type { AuthUser } from "@se104/library-shared/types/library";
import {
  requireAuth,
  requireRole,
  signToken,
  type AuthenticatedRequest,
} from "../../middleware/auth";
import { postgres, asyncHandler, createAsyncRouter } from "../../database/postgres";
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

router.post(
  "/auth/demo-login",
  asyncHandler(async (req: AuthenticatedRequest, res) => {
    const roleSchema = z.object({
      role: z.enum([
        "ADMIN",
        "HEAD_LIBRARIAN",
        "LIBRARIAN",
        "CATALOGER",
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
    MatKhauMoi: z.string().min(6, "Mật khẩu mới phải có tối thiểu 6 ký tự."),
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
