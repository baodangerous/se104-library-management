import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { postgres } from "../../database/postgres";
import { escapeEmailHtml, sendAuthEmail } from "../../shared/auth-email";

export function activationHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function inviteAccount(id: number) {
  const token = randomBytes(32).toString("base64url");
  const digest = activationHash(token);
  const initialPasswordHash = await bcrypt.hash("123456789", 12);
  const recipient = await postgres.one<{ Email: string; HoTen: string }>(
    `UPDATE taikhoan SET matkhauhash = $3, activation_hash = $1, activation_expires_at = NOW() + INTERVAL '30 minutes'
     WHERE mataikhoan = $2 AND trangthai = 'PENDING'
     RETURNING email AS "Email", hoten AS "HoTen"`,
    [digest, id, initialPasswordHash],
  );
  if (!recipient) return null;
  const origin = (process.env.FRONTEND_URL || "http://localhost:5173").replace(
    /\/$/,
    "",
  );
  const link = escapeEmailHtml(origin + "/#/login?activateToken=" + token);
  try {
    await sendAuthEmail(
      recipient.Email,
      "Kích hoạt tài khoản Thư viện UIT",
      `<p>Xin chào ${escapeEmailHtml(recipient.HoTen)},</p>
       <p>Thủ thư/quản trị viên đã tạo tài khoản Thư viện UIT cho bạn.</p>
       <p>Mật khẩu ban đầu: <strong>123456789</strong></p>
       <p>Hãy bấm liên kết bên dưới để xác nhận email và kích hoạt tài khoản trước khi đăng nhập.</p>
       <p><a href="${link}">Xác nhận email và kích hoạt tài khoản</a></p>
       <p>Liên kết chỉ dùng một lần trong 30 phút. Nếu bạn không yêu cầu, hãy bỏ qua email này.</p>`,
    );
    return true;
  } catch {
    await postgres.execute(
      "UPDATE taikhoan SET activation_hash = NULL, activation_expires_at = NULL WHERE activation_hash = $1",
      [digest],
    );
    return false;
  }
}
