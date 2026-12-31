import { createHash } from "node:crypto";
import { sql, type SqlQuery } from "../db.ts";

const TTL_MS = 15 * 60 * 1000;
const seen = new Map<string, number>();

let query: SqlQuery = sql;

export function setAdminVoteNonceQuery(next: SqlQuery | null): void {
  query = next ?? sql;
}

export function resetAdminVoteNonces(): void {
  seen.clear();
}

function nonceHash(nonce: string): string {
  return createHash("sha256").update(nonce).digest("hex");
}

function claimMemory(hash: string, now: number): boolean {
  for (const [key, expires] of seen) {
    if (expires <= now) seen.delete(key);
  }
  if (seen.has(hash)) return false;
  seen.set(hash, now + TTL_MS);
  return true;
}

/** Records an admin-vote nonce. Returns false when that nonce was already used. */
export async function claimAdminVoteNonce(nonce: string, now = Date.now()): Promise<boolean> {
  const hash = nonceHash(nonce);
  try {
    await query(`delete from tad_adminvote_nonces where expires_at < $1::timestamptz`, [new Date(now).toISOString()]);
    const rows = await query<{ nonce_hash: string }>(
      `insert into tad_adminvote_nonces (nonce_hash, expires_at)
       values ($1, $2::timestamptz)
       on conflict (nonce_hash) do nothing
       returning nonce_hash`,
      [hash, new Date(now + TTL_MS).toISOString()],
    );
    return rows.length > 0;
  } catch {
    console.error("[tad] adminvote nonce db failed");
    return claimMemory(hash, now);
  }
}
