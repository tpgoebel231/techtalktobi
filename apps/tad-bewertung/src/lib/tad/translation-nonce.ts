import { createHash } from "node:crypto";
import { sql, type SqlQuery } from "../db.ts";

const TTL_MS = 15 * 60 * 1000;
const seen = new Map<string, number>();

let query: SqlQuery = sql;

export function setTranslationNonceQuery(next: SqlQuery | null): void {
  query = next ?? sql;
}

export function resetTranslationNonces(): void {
  seen.clear();
}

function signatureHash(signature: string): string {
  return createHash("sha256").update(signature).digest("hex");
}

function claimMemory(hash: string, now: number): boolean {
  for (const [key, expires] of seen) {
    if (expires <= now) seen.delete(key);
  }
  if (seen.has(hash)) return false;
  seen.set(hash, now + TTL_MS);
  return true;
}

/** Records a translation signature. Returns false when that signature was already used. */
export async function claimTranslationNonce(signature: string, now = Date.now()): Promise<boolean> {
  const hash = signatureHash(signature);
  try {
    await query(`delete from tad_translation_nonces where expires_at < $1::timestamptz`, [new Date(now).toISOString()]);
    const rows = await query<{ signature_hash: string }>(
      `insert into tad_translation_nonces (signature_hash, expires_at)
       values ($1, $2::timestamptz)
       on conflict (signature_hash) do nothing
       returning signature_hash`,
      [hash, new Date(now + TTL_MS).toISOString()],
    );
    return rows.length > 0;
  } catch {
    console.error("[tad] translation nonce db failed");
    return claimMemory(hash, now);
  }
}
