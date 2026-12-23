import bcrypt from "bcryptjs";
import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { Pool } from "pg";

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: process.env.ENV_FILE || path.join(backendDir, ".env") });

function readHidden(prompt: string): Promise<string> {
  if (!stdin.isTTY || typeof stdin.setRawMode !== "function") {
    return Promise.reject(new Error("Chạy lệnh này trong cửa sổ PowerShell tương tác."));
  }
  return new Promise((resolve, reject) => {
    const chars: string[] = [];
    stdout.write(prompt);
    stdin.setRawMode(true);
    stdin.resume();
    const restore = () => {
      stdin.off("data", onData);
      stdin.setRawMode(false);
      stdout.write("\n");
      stdin.pause();
    };
    const onData = (chunk: Buffer) => {
      for (const char of chunk.toString("utf8")) {
        if (char === "\u0003") {
          restore();
          reject(new Error("Đã hủy thao tác."));
          return;
        }
        if (char === "\r" || char === "\n") {
          restore();
          resolve(chars.join(""));
          return;
        }
        if (char === "\u007f" || char === "\b") {
          if (chars.length) {
            chars.pop();
            stdout.write("\b \b");
          }
          continue;
        }
        if (char >= " ") {
          chars.push(char);
          stdout.write("*");
        }
      }
    };
    stdin.on("data", onData);
  });
}

async function main() {
  const connectionString = process.env.DATABASE_URL?.trim();
  if (!connectionString) throw new Error("DATABASE_URL chưa được cấu hình trong backend/.env.");

  const pool = new Pool({ connectionString, max: 1, connectionTimeoutMillis: 10_000 });
  try {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock(hashtext('se104-first-admin-bootstrap'))");
      const accountCount = await client.query<{ count: string }>(
        "SELECT COUNT(*)::text AS count FROM taikhoan",
      );
      if (Number(accountCount.rows[0]?.count || 0) > 0) {
        throw new Error("Database đã có tài khoản. Lệnh bootstrap chỉ chạy khi bảng TAIKHOAN còn trống.");
      }

      const readline = createInterface({ input: stdin, output: stdout });
      const username = (await readline.question("Tên đăng nhập admin: ")).trim();
      const fullName = (await readline.question("Họ tên admin: ")).trim();
      readline.close();
      if (username.length < 3 || username.length > 100) {
        throw new Error("Tên đăng nhập phải có từ 3 đến 100 ký tự.");
      }
      if (fullName.length < 2 || fullName.length > 150) {
        throw new Error("Họ tên phải có từ 2 đến 150 ký tự.");
      }
      const password = await readHidden("Mật khẩu admin (tối thiểu 12 ký tự): ");
      if (password.length < 12) throw new Error("Mật khẩu admin cần tối thiểu 12 ký tự.");
      const confirmPassword = await readHidden("Nhập lại mật khẩu: ");
      if (password !== confirmPassword) throw new Error("Hai mật khẩu không khớp.");

      const passwordHash = await bcrypt.hash(password, 12);
      await client.query(
        `INSERT INTO taikhoan (tendangnhap, matkhauhash, hoten, vaitro, madocgia, trangthai, ngaytao)
         VALUES ($1, $2, $3, 'ADMIN', NULL, 'ACTIVE', $4)`,
        [username, passwordHash, fullName, new Date().toISOString()],
      );
      await client.query("COMMIT");
      stdout.write(`Đã tạo tài khoản ADMIN "${username}". Đăng nhập tại giao diện rồi tiếp tục nhập dữ liệu.\n`);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Không thể tạo tài khoản ADMIN.");
  process.exitCode = 1;
});
