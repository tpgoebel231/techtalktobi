import { createHmac } from "node:crypto";
import { sql, type SqlQuery } from "../db.ts";

type Hit = { at: number };

const MEMORY_MAX = 5000;
const RETENTION_MS = 24 * 60 * 60 * 1000;
const buckets = new Map<string, Hit[]>();

let query: SqlQuery = sql;

export function setRateLimitQuery(next: SqlQuery | null): void {
  query = next ?? sql;
}

export function resetMemoryRateLimit(): void {
  buckets.clear();
}

export async function resetTadRateLimit(): Promise<void> {
  buckets.clear();
  try {
    await query("delete from tad_rate_limits");
  } catch {
    // The table is absent until migrations run, and tests may inject a failing query.
  }
}

function rateLimitPepper(): string | null {
  const pepper = process.env.TAD_NOTIFY_SECRET ?? "";
  if (!pepper) {
    console.error("[tad] TAD_NOTIFY_SECRET missing; rate limit refused");
    return null;
  }
  return pepper;
}

/** HMAC-SHA256 of scope and IP. The raw IP is never stored. */
export function rateLimitBucketKey(scope: string, ip: string, pepper = process.env.TAD_NOTIFY_SECRET ?? ""): string {
  if (!pepper) throw new Error("TAD_NOTIFY_SECRET missing");
  return createHmac("sha256", pepper).update(`${scope}:${ip}`).digest("hex");
}

function allowMemory(key: string, max: number, windowMs: number, now: number): boolean {
  if (!buckets.has(key) && buckets.size >= MEMORY_MAX) {
    const oldest = buckets.keys().next().value;
    if (oldest) buckets.delete(oldest);
  }
  const fresh = (buckets.get(key) ?? []).filter((hit) => now - hit.at < windowMs);
  buckets.delete(key);
  if (fresh.length >= max) {
    buckets.set(key, fresh);
    return false;
  }
  fresh.push({ at: now });
  buckets.set(key, fresh);
  return true;
}

export function memoryRateLimitSize(): number {
  return buckets.size;
}

export function memoryRateLimitKeys(): string[] {
  return [...buckets.keys()];
}

async function allowDatabase(
  scope: string,
  ip: string,
  max: number,
  windowMs: number,
  now: number,
): Promise<boolean> {
  const pepper = rateLimitPepper();
  if (!pepper) throw new Error("TAD_NOTIFY_SECRET missing");
  const bucketKey = rateLimitBucketKey(scope, ip, pepper);
  const windowStart = new Date(Math.floor(now / windowMs) * windowMs).toISOString();
  const rows = await query<{ count: number | string }>(
    `insert into tad_rate_limits (bucket_key, window_start, count)
     values ($1, $2::timestamptz, 1)
     on conflict (bucket_key, window_start)
     do update set count = tad_rate_limits.count + 1
     where tad_rate_limits.count < $3
     returning count`,
    [bucketKey, windowStart, max],
  );
  try {
    await query(`delete from tad_rate_limits where window_start < $1::timestamptz`, [
      new Date(now - RETENTION_MS).toISOString(),
    ]);
  } catch {
    console.error("[tad] rate limit cleanup failed");
  }
  return rows.length > 0 && Number(rows[0]?.count ?? 0) <= max;
}

export function retryAfterSeconds(windowMs: number, now = Date.now()): number {
  const windowStart = Math.floor(now / windowMs) * windowMs;
  return Math.max(1, Math.ceil((windowStart + windowMs - now) / 1000));
}

export async function allowRateLimit(
  scope: string,
  ip: string,
  max: number,
  windowMs: number,
  now = Date.now(),
): Promise<boolean> {
  const pepper = rateLimitPepper();
  if (!pepper) return false;
  try {
    return await allowDatabase(scope, ip, max, windowMs, now);
  } catch {
    console.error("[tad] rate limit db failed");
    return allowMemory(rateLimitBucketKey(scope, ip, pepper), max, windowMs, now);
  }
}
