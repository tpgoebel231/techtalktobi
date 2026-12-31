/**
 * Server-only SQL. Postgres when DATABASE_URL is set, otherwise local PGlite.
 * Published hosts refuse to run without DATABASE_URL.
 */
import { readdir, readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim() ?? "";
const published = (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";
const migrationsDir = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "migrations");

export type SqlQuery = <T = Record<string, unknown>>(
  text: string,
  params?: unknown[],
) => Promise<T[]>;

const cache = globalThis as unknown as {
  reviewDbPool?: pg.Pool;
  reviewDbLocal?: Promise<PGlite>;
};

function pool(): pg.Pool {
  cache.reviewDbPool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
  return cache.reviewDbPool;
}

export async function sql<T = Record<string, unknown>>(
  text: string,
  params: unknown[] = [],
): Promise<T[]> {
  if (databaseUrl !== "") {
    return (await pool().query(text, params)).rows as T[];
  }
  const building = process.env.npm_lifecycle_event === "build";
  if (published && !building) {
    throw new Error("DATABASE_URL is not set: declare the database in cursor-app.json and publish again");
  }
  cache.reviewDbLocal ??= startLocal().catch((error: unknown) => {
    cache.reviewDbLocal = undefined;
    throw error;
  });
  return (await (await cache.reviewDbLocal).query<T>(text, params)).rows;
}

async function startLocal(): Promise<PGlite> {
  const dataDir = process.env.COMMENT_REVIEW_PGLITE_DIR?.trim() || ".pglite";
  const db = new PGlite(process.env.NODE_ENV === "production" && !process.env.COMMENT_REVIEW_PGLITE_DIR ? undefined : dataDir);
  try {
    await applyMigrations(db);
    return db;
  } catch (error) {
    await db.close().catch(() => undefined);
    throw error;
  }
}

export async function applyMigrations(db: {
  exec: (sql: string) => Promise<unknown>;
  query: (sql: string, params?: unknown[]) => Promise<{ rows: { name: string }[] }>;
  transaction: <T>(
    fn: (tx: {
      exec: (sql: string) => Promise<unknown>;
      query: (sql: string, params?: unknown[]) => Promise<unknown>;
    }) => Promise<T>,
  ) => Promise<T>;
}): Promise<void> {
  await db.exec("create table if not exists schema_migrations (name text primary key)");
  const done = new Set((await db.query("select name from schema_migrations")).rows.map((row) => row.name));
  const files = (await readdir(migrationsDir).catch(() => [])).filter((file) => file.endsWith(".sql")).sort();
  for (const file of files.filter((name) => !done.has(name))) {
    const migration = await readFile(join(migrationsDir, file), "utf8");
    await db.transaction(async (tx) => {
      await tx.exec(migration);
      await tx.query("insert into schema_migrations (name) values ($1)", [file]);
    });
  }
}

export async function closeDb(): Promise<void> {
  if (cache.reviewDbPool) {
    await cache.reviewDbPool.end();
    cache.reviewDbPool = undefined;
  }
  if (cache.reviewDbLocal) {
    const db = await cache.reviewDbLocal.catch(() => null);
    cache.reviewDbLocal = undefined;
    await db?.close().catch(() => undefined);
  }
}
