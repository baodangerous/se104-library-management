import { createHash, randomBytes } from "node:crypto";
import { postgres } from "../../database/postgres";
import { escapeEmailHtml, sendAuthEmail } from "../../shared/auth-email";

export function activationHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function inviteAccount(id: number) {
  const token = randomBytes(32).toString("base64url");
  const digest = activationHash(token);
  const recipient = await postgres.one<{ Email: string; HoTen: string }>(
    `UPDATE taikhoan SET activation_hash = $1, activation_expires_at = NOW() + INTERVAL '30 minutes'
     WHERE mataikhoan = $2 AND trangthai = 'PENDING'
     RETURNING email AS "Email", hoten AS "HoTen"`, [digest, id],
  );
  if (!recipient) return null;
  const origin = (process.env.FRONTEND_URL || "http://localhost:5173").replace(/\/$/, "");
  const link = escapeEmailHtml(origin + "/#/login?activateToken=" + token);
  try {
    await sendAuthEmail(recipient.Email, "Kích hoạt tài khoản Thư viện UIT",
      `<p>Xin chào ${escapeEmailHtml(recipient.HoTen)},</p>
       <p>Quản trị viên đã mời bạn sử dụng Thư viện UIT. Hãy xác nhận email và tự đặt mật khẩu.</p>
       <p><a href="${link}">Kích hoạt tài khoản</a></p>
       <p>Liên kết chỉ dùng một lần trong 30 phút. Nếu bạn không yêu cầu, hãy bỏ qua email này.</p>`);
    return true;
  } catch {
    await postgres.execute(
      "UPDATE taikhoan SET activation_hash = NULL, activation_expires_at = NULL WHERE activation_hash = $1",
      [digest],
    );
    return false;
  }
}
