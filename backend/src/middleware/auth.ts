import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import type { AuthUser, UserRole } from "@se104/library-shared/types/library";
import { postgres } from "../database/postgres";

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
    if (user.TrangThai !== "ACTIVE") {
      res
        .status(403)
        .json({ error: "Tài khoản hiện đang bị khóa. Liên hệ Quản trị viên." });
      return;
    }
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
        error: `Bạn không có quyền thực hiện thao tác này (${permissions.join(" / ")}).`,
      });
    } catch (error) {
      next(error);
    }
  };
}
