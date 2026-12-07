import { postgres, withPostgresTransaction } from "./postgres";

export interface RunResult {
  changes: number;
  lastInsertRowid?: number;
}

type TransactionRunner<T> = (() => Promise<T>) & {
  immediate: () => Promise<T>;
};

const identityKeys: Record<string, string> = {
  tacgia: "matacgia",
  sach_tacgia: "masachtacgia",
  chitietphieumuon: "machitietmuon",
  chitietphieutra: "machitiettra",
  taikhoan: "mataikhoan",
  nhatkythaotac: "manhatky",
  lichsutrangthaibansao: "malichsu",
  lichsucauhinh: "malichsucauhinh",
  chitietdondatmua: "machitietdat",
  lichsudieuchuyen: "malichsu",
  danhgia: "madanhgia",
  thongbao: "matb",
  luotdocso: "maluotdoc",
};

function normalizeSql(sql: string): string {
  let statement = sql.trim().replace(/;\s*$/, "");
  if (/^INSERT\s+OR\s+IGNORE\s+INTO\b/i.test(statement)) {
    statement = statement.replace(
      /^INSERT\s+OR\s+IGNORE\s+INTO\b/i,
      "INSERT INTO",
    );
    if (!/\bON\s+CONFLICT\b/i.test(statement))
      statement += " ON CONFLICT DO NOTHING";
  }
  if (/^INSERT\s+OR\s+REPLACE\s+INTO\b/i.test(statement)) {
    throw new Error(
      "INSERT OR REPLACE must be rewritten as a PostgreSQL ON CONFLICT clause.",
    );
  }
  return statement;
}

function prepareInsert(sql: string): { sql: string; identityKey?: string } {
  const statement = normalizeSql(sql);
  const table = /^INSERT\s+INTO\s+([a-z0-9_]+)/i
    .exec(statement)?.[1]
    ?.toLowerCase();
  const identityKey = table ? identityKeys[table] : undefined;
  if (!identityKey || /\bRETURNING\b/i.test(statement))
    return { sql: statement, identityKey };
  return { sql: `${statement} RETURNING ${identityKey}`, identityKey };
}

export const db = {
  prepare(sql: string) {
    return {
      async all<T = Record<string, unknown>>(
        ...values: unknown[]
      ): Promise<T[]> {
        return postgres.query<T>(normalizeSql(sql), values);
      },
      async get<T = Record<string, unknown>>(
        ...values: unknown[]
      ): Promise<T | undefined> {
        return postgres.one<T>(normalizeSql(sql), values);
      },
      async run(...values: unknown[]): Promise<RunResult> {
        const prepared = prepareInsert(sql);
        if (!prepared.identityKey) {
          return { changes: await postgres.execute(normalizeSql(sql), values) };
        }
        const rows = await postgres.query<Record<string, unknown>>(
          prepared.sql,
          values,
        );
        const identityColumn = Object.keys(rows[0] ?? {}).find(
          (key) => key.toLowerCase() === prepared.identityKey,
        );
        const identityValue = identityColumn
          ? rows[0]?.[identityColumn]
          : undefined;
        return {
          changes: rows.length,
          lastInsertRowid:
            identityValue === undefined ? undefined : Number(identityValue),
        };
      },
    };
  },

  async exec(sql: string): Promise<void> {
    await postgres.query(sql);
  },

  transaction<T>(work: () => T | Promise<T>): TransactionRunner<T> {
    const runner = (() =>
      withPostgresTransaction(async () => work())) as TransactionRunner<T>;
    runner.immediate = runner;
    return runner;
  },
};

export function getSeedPassword(): string {
  return process.env.SEED_DEMO_PASSWORD?.trim() || "Uit@2026";
}

export async function generateNextId(
  table: "DOCGIA" | "SACH" | "PHIEUMUON" | "PHIEUTRA" | "PHIEUTHUTIENPHAT",
  column: string,
  prefix: string,
): Promise<string> {
  const allowed: Record<string, string[]> = {
    DOCGIA: ["MaDocGia"],
    SACH: ["MaSach"],
    PHIEUMUON: ["MaPhieuMuon"],
    PHIEUTRA: ["MaPhieuTra"],
    PHIEUTHUTIENPHAT: ["MaPhieuThu"],
  };
  if (!allowed[table]?.includes(column)) throw new Error("Invalid ID column.");
  const rows = await db
    .prepare(`SELECT ${column} AS id FROM ${table}`)
    .all<{ id: string }>();
  let maxNum = 0;
  const pattern = new RegExp(`^${prefix}(\\d+)$`);
  for (const row of rows) {
    const match = pattern.exec(row.id);
    if (match) maxNum = Math.max(maxNum, Number(match[1]));
  }
  return `${prefix}${String(maxNum + 1).padStart(3, "0")}`;
}

export async function writeAuditLog(entry: {
  MaTaiKhoan: number | null;
  TenDangNhap: string;
  VaiTro: string;
  HanhDong: string;
  BangTacDong: string;
  ChiTiet: string;
}): Promise<void> {
  await postgres.execute(
    `INSERT INTO nhatkythaotac
       (thoigian, mataikhoan, tendangnhap, vaitro, hanhdong, bangtacdong, chitiet)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      new Date().toISOString(),
      entry.MaTaiKhoan,
      entry.TenDangNhap,
      entry.VaiTro,
      entry.HanhDong,
      entry.BangTacDong,
      entry.ChiTiet,
    ],
  );
}
