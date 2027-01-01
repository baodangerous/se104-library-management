import { mayGrant } from "@se104/library-shared/lib/permissions";
import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import type { AuthUser, UserRole } from "@se104/library-shared/types/library";
import { postgres } from "../database/postgres";

import { todayIsoDate } from "@se104/library-shared/lib/businessRules";

export async function loadCardStatus(user: AuthUser) {
  if (user.VaiTro !== "READER") return;
  user.hasActiveCard = Boolean(
    user.MaDocGia &&
    (await postgres.one(
      `SELECT 1 FROM docgia d WHERE d.madocgia = $1 AND d.ngayhethan >= $2
       AND (NOT EXISTS (SELECT 1 FROM thethuvien WHERE madocgia = d.madocgia)
         OR EXISTS (SELECT 1 FROM thethuvien WHERE madocgia = d.madocgia AND trangthai = 'Đang dùng' AND ngayhethan >= $2))`,
      [user.MaDocGia, todayIsoDate()],
    )),
  );
}

export function requireActiveCard(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
) {
  if (req.user?.VaiTro === "READER" && !req.user.hasActiveCard) {
    res
      .status(403)
      .json({
        code: "CARD_REQUIRED",
        message: "Bạn cần thẻ độc giả còn hiệu lực để sử dụng dịch vụ này.",
      });
    return;
  }
  next();
}

function resolveJwtSecret(): string {
  const secret = process.env.JWT_SECRET?.trim();
  if (!secret || secret.length < 32) {
    throw new Error(
      "JWT_SECRET must be configured with at least 32 characters.",
    );
  }
  return secret;
}

const JWT_SECRET = resolveJwtSecret();

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

interface TokenPayload {
  sub: number;
  role: UserRole;
  username: string;
}

export function signToken(user: AuthUser): string {
  const payload: TokenPayload = {
    sub: user.MaTaiKhoan,
    role: user.VaiTro,
    username: user.TenDangNhap,
  };
  return jwt.sign(payload, JWT_SECRET, { expiresIn: "12h" });
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    res.status(401).json({ error: "Vui lòng đăng nhập để tiếp tục." });
    return;
  }

  let decoded: TokenPayload;
  try {
    const payload = jwt.verify(
      authHeader.slice("Bearer ".length).trim(),
      JWT_SECRET,
    );
    if (
      typeof payload !== "object" ||
      payload === null ||
      typeof payload.sub !== "number" ||
      typeof payload.username !== "string" ||
      typeof payload.role !== "string"
    ) {
      throw new Error("Invalid token payload");
    }
    decoded = {
      sub: payload.sub,
      username: payload.username,
      role: payload.role as UserRole,
    };
  } catch {
    res
      .status(401)
      .json({ error: "Phiên đăng nhập đã hết hạn hoặc không hợp lệ." });
    return;
  }

  try {
    const user = await postgres.one<AuthUser>(
      `SELECT mataikhoan AS "MaTaiKhoan", tendangnhap AS "TenDangNhap", hoten AS "HoTen",
              vaitro AS "VaiTro", madocgia AS "MaDocGia", trangthai AS "TrangThai", macn AS "MaCN"
       FROM taikhoan WHERE mataikhoan = $1`,
      [decoded.sub],
    );
    if (!user) {
      res
        .status(401)
        .json({ error: "Tài khoản không tồn tại hoặc đã bị xóa." });
      return;
    }
    if (
      decoded.role !== user.VaiTro ||
      decoded.username !== user.TenDangNhap ||
      user.TrangThai !== "ACTIVE"
    ) {
      res
        .status(401)
        .json({
          code: "SESSION_INVALID",
          message:
            "Tài khoản đã thay đổi hoặc bị khóa. Vui lòng đăng nhập lại.",
        });
      return;
    }
    await loadCardStatus(user);
    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
}

export async function hasPermission(
  role: UserRole,
  maQuyen: string,
): Promise<boolean> {
  if (!mayGrant(role, maQuyen)) return false;
  // Admin inherits every defined permission, including newly added ones.
  if (role === "ADMIN") {
    return Boolean(
      await postgres.one("SELECT 1 FROM quyen WHERE maquyen = $1", [maQuyen]),
    );
  }
  const row = await postgres.one(
    "SELECT 1 FROM vaitroquyen WHERE mavaitro = $1 AND maquyen = $2",
    [role, maQuyen],
  );
  return Boolean(row);
}

export async function hasBranchScope(
  maTaiKhoan: number,
  maCN: string,
): Promise<boolean> {
  const rows = await postgres.query<{ MaCN: string }>(
    'SELECT macn AS "MaCN" FROM phamvichinhanh WHERE mataikhoan = $1',
    [maTaiKhoan],
  );
  if (rows.length === 0) return true;
  return rows.some((row) => row.MaCN === maCN);
}

export function requireRole(...roles: UserRole[]) {
  return (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ): void => {
    if (!req.user) {
      res.status(401).json({ error: "Chưa xác thực người dùng." });
      return;
    }
    if (!roles.includes(req.user.VaiTro)) {
      res
        .status(403)
        .json({ error: "Bạn không có quyền truy cập chức năng này." });
      return;
    }
    next();
  };
}

// Reader handlers below this middleware must also verify record ownership.
export function staffPermission(...permissions: string[]) {
  const check = requirePermission(...permissions);
  return (req: AuthenticatedRequest, res: Response, next: NextFunction) =>
    req.user?.VaiTro === "READER" ? next() : check(req, res, next);
}

export function requirePermission(...permissions: string[]) {
  return async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    if (!req.user) {
      res.status(401).json({ error: "Chưa xác thực người dùng." });
      return;
    }
    try {
      for (const permission of permissions) {
        if (await hasPermission(req.user.VaiTro, permission)) {
          next();
          return;
        }
      }
      res.status(403).json({
        code: "PERMISSION_DENIED",
        message:
          "Tài khoản chưa được cấp quyền thực hiện thao tác này. Vui lòng liên hệ quản trị viên.",
      });
    } catch (error) {
      next(error);
    }
  };
}
