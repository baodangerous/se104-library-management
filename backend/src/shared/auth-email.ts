import nodemailer from "nodemailer";

function provider() {
  return process.env.AUTH_EMAIL_PROVIDER?.trim().toLowerCase() || "resend";
}

function gmailCredentials() {
  const user = process.env.GMAIL_USER?.trim();
  const pass = process.env.GMAIL_APP_PASSWORD?.replace(/\s/g, "");
  if (!user || !/^[^\s@,<>;]+@[^\s@,<>;]+$/.test(user) || pass?.length !== 16) return null;
  return { user, pass };
}

export function gmailTransport() {
  const auth = gmailCredentials();
  if (provider() !== "gmail" || !auth) throw new Error("Gmail SMTP is not configured.");
  return nodemailer.createTransport({
    host: "smtp.gmail.com", port: 465, secure: true, auth,
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000,
    disableFileAccess: true, disableUrlAccess: true,
  });
}

export function isAuthEmailConfigured(): boolean {
  if (provider() === "gmail") return Boolean(gmailCredentials());
  return provider() === "resend" && Boolean(process.env.RESEND_API_KEY?.trim() && process.env.AUTH_EMAIL_FROM?.trim());
}

export function escapeEmailHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char] ?? char);
}

export async function sendAuthEmail(to: string, subject: string, html: string): Promise<void> {
  if (!isAuthEmailConfigured()) throw new Error("Email delivery is not configured.");
  if (provider() === "gmail") {
    try {
      await gmailTransport().sendMail({
        from: { name: "Thư viện UIT", address: gmailCredentials()!.user },
        to: { name: "", address: to }, subject, html,
      });
      return;
    } catch {
      throw new Error("Gmail SMTP delivery failed.");
    }
  }
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const sender = process.env.AUTH_EMAIL_FROM?.trim();
  if (!apiKey || !sender) throw new Error("Email delivery is not configured.");

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    signal: AbortSignal.timeout(10000),
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ from: sender, to: [to], subject, html }),
  });
  if (!response.ok) {
    let providerCode = "";
    try {
      const payload = await response.json() as { name?: unknown };
      providerCode = typeof payload.name === "string" ? payload.name : "";
    } catch {
      // Chú thích: Không đọc/ghi nội dung thư hoặc thông tin người nhận vào log.
    }
    const reason = response.status === 401
      ? "RESEND_API_KEY bị từ chối hoặc không hợp lệ."
      : response.status === 403
        ? "Resend chưa cho phép sender/recipient này; kiểm tra domain của AUTH_EMAIL_FROM đã xác minh chưa."
        : response.status === 422
          ? "Địa chỉ sender hoặc recipient không hợp lệ; kiểm tra AUTH_EMAIL_FROM."
          : "Resend không chấp nhận yêu cầu gửi thư.";
    console.error(`Resend email request rejected (HTTP ${response.status}${providerCode ? `, ${providerCode}` : ""}).`);
    throw new Error(reason);
  }
}
