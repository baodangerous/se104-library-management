import { AsyncLocalStorage } from "node:async_hooks";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { Pool, type PoolClient, type QueryResultRow } from "pg";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import { Router } from "express";
import { postgresColumnNames } from "./postgres-column-names";

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../",
);
dotenv.config({
  path: process.env.ENV_FILE || path.join(repositoryRoot, "backend", ".env"),
});

const connectionString = process.env.DATABASE_URL?.trim();

if (!connectionString) {
  throw new Error(
    "DATABASE_URL is required. Configure it with the Supabase PostgreSQL connection string.",
  );
}

/** A single pool per backend process; use the Supabase direct or session-pooler URI. */
export const pool = new Pool({
  connectionString,
  max: Number(process.env.DB_POOL_MAX || 10),
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
});

pool.on("error", (error) => {
  console.error("Unexpected Supabase PostgreSQL pool error:", error);
});

const transactionContext = new AsyncLocalStorage<PoolClient>();

function postgresPlaceholders(sql: string): string {
  let index = 0;
  let quote: "'" | '"' | null = null;
  let lineComment = false;
  let blockComment = false;
  let output = "";

  for (let i = 0; i < sql.length; i += 1) {
    const char = sql[i];
    const next = sql[i + 1];

    if (lineComment) {
      output += char;
      if (char === "\n") lineComment = false;
      continue;
    }
    if (blockComment) {
      output += char;
      if (char === "*" && next === "/") {
        output += next;
        i += 1;
        blockComment = false;
      }
      continue;
    }
    if (quote) {
      output += char;
      if (char === quote) {
        if (next === quote) {
          output += next;
          i += 1;
        } else {
          quote = null;
        }
      } else if (char === "\\" && next) {
        output += next;
        i += 1;
      }
      continue;
    }

    if (char === "-" && next === "-") {
      output += char + next;
      i += 1;
      lineComment = true;
    } else if (char === "/" && next === "*") {
      output += char + next;
      i += 1;
      blockComment = true;
    } else if (char === "'" || char === '"') {
      quote = char;
      output += char;
    } else if (char === "?") {
      index += 1;
      output += `$${index}`;
    } else {
      output += char;
    }
  }

  return output;
}

export interface QueryExecutor {
  query<Row extends QueryResultRow = QueryResultRow>(
    sql: string,
    values?: unknown[],
  ): Promise<Row[]>;
  one<Row extends QueryResultRow = QueryResultRow>(
    sql: string,
    values?: unknown[],
  ): Promise<Row | undefined>;
  execute(sql: string, values?: unknown[]): Promise<number>;
}

function executorFor(client?: PoolClient): QueryExecutor {
  return {
    async query<Row extends QueryResultRow>(
      sql: string,
      values: unknown[] = [],
    ): Promise<Row[]> {
      const executor = client ?? transactionContext.getStore() ?? pool;
      const result = await executor.query<Row>(
        postgresPlaceholders(sql),
        values,
      );
      return result.rows.map(
        (row) =>
          Object.fromEntries(
            Object.entries(row).map(([key, value]) => [
              postgresColumnNames[key] ?? key,
              value,
            ]),
          ) as Row,
      );
    },
    async one<Row extends QueryResultRow>(
      sql: string,
      values: unknown[] = [],
    ): Promise<Row | undefined> {
      const rows = await this.query<Row>(sql, values);
      return rows[0];
    },
    async execute(sql: string, values: unknown[] = []): Promise<number> {
      const executor = client ?? transactionContext.getStore() ?? pool;
      const result = await executor.query(postgresPlaceholders(sql), values);
      return result.rowCount ?? 0;
    },
  };
}

export const postgres = executorFor();

export async function withPostgresTransaction<T>(
  work: (query: QueryExecutor) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await transactionContext.run(client, () =>
      work(executorFor(client)),
    );
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export function asyncHandler(
  handler: (
    req: Request,
    res: Response,
    next: NextFunction,
  ) => Promise<unknown>,
): RequestHandler {
  return (req, res, next) => {
    void handler(req, res, next).catch(next);
  };
}

/** Build an Express 4 router that forwards rejected async handlers to error middleware. */
export function createAsyncRouter() {
  const router = Router();
  for (const method of [
    "get",
    "post",
    "put",
    "patch",
    "delete",
    "options",
    "all",
    "use",
  ] as const) {
    const original = router[method].bind(router) as (
      ...args: unknown[]
    ) => unknown;
    (router as unknown as Record<string, unknown>)[method] = (
      ...args: unknown[]
    ) => {
      const wrappedArgs = args.map((arg) => {
        if (
          typeof arg !== "function" ||
          arg.constructor.name !== "AsyncFunction"
        )
          return arg;
        const handler = arg as RequestHandler;
        const forward: RequestHandler = (req, res, next) => {
          Promise.resolve(handler(req, res, next)).catch(next);
        };
        return forward;
      });
      return original(...wrappedArgs);
    };
  }
  return router;
}
