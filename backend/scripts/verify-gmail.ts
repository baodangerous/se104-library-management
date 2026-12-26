import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import { gmailTransport, isAuthEmailConfigured } from '../src/shared/auth-email';

dotenv.config({ path: process.env.ENV_FILE || fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });
if (process.env.AUTH_EMAIL_PROVIDER?.trim().toLowerCase() !== 'gmail' || !isAuthEmailConfigured()) {
  console.error('Trong backend/.env, chọn AUTH_EMAIL_PROVIDER=gmail và điền GMAIL_USER cùng GMAIL_APP_PASSWORD gồm 16 ký tự.');
  process.exitCode = 1;
} else {
  const transport = gmailTransport();
  try {
    await transport.verify();
    console.log('Đã kết nối và xác thực Gmail SMTP. Chưa gửi thư.');
  } catch (err) {
    console.error((err as { code?: string }).code === 'EAUTH'
      ? 'Google từ chối đăng nhập. Kiểm tra địa chỉ Gmail, xác minh hai bước và mật khẩu ứng dụng.'
      : 'Không kết nối được Gmail SMTP. Kiểm tra mạng và cổng 465.');
    process.exitCode = 1;
  } finally {
    transport.close();
  }
}
