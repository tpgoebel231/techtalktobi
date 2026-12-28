import { createHash, createHmac, randomBytes } from "node:crypto";

/** Crockford base32 without I, L, O, or U. */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const CODE_CHARS = 12;

export function generateRecoveryCode(): string {
  const bytes = randomBytes(CODE_CHARS);
  let body = "";
  for (const byte of bytes) body += ALPHABET[byte % ALPHABET.length];
  return `TAD-${body.slice(0, 4)}-${body.slice(4, 8)}-${body.slice(8, 12)}`;
}

/** Case-insensitive. Accepts optional TAD prefix, spaces, and hyphens. */
export function normalizeRecoveryCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  let text = value.trim().toUpperCase().replace(/[\s-]/g, "");
  if (text.startsWith("TAD")) text = text.slice(3);
  text = text.replace(/O/g, "0").replace(/[IL]/g, "1");
  if (text.length !== CODE_CHARS) return null;
  for (const char of text) {
    if (!ALPHABET.includes(char)) return null;
  }
  return text;
}

export function formatRecoveryCode(normalized: string): string {
  return `TAD-${normalized.slice(0, 4)}-${normalized.slice(4, 8)}-${normalized.slice(8, 12)}`;
}

/** SHA-256 of the normalized code, HMAC-peppered with TAD_NOTIFY_SECRET when that secret is set. */
export function hashRecoveryCode(normalized: string): string {
  const pepper = process.env.TAD_NOTIFY_SECRET ?? "";
  if (pepper) return createHmac("sha256", pepper).update(normalized).digest("hex");
  return createHash("sha256").update(normalized).digest("hex");
}
