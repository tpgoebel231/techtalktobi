import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";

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

function recoveryKey(): Buffer | null {
  const secret = process.env.TAD_NOTIFY_SECRET ?? "";
  if (!secret) return null;
  return createHash("sha256").update(`recovery-code:${secret}`).digest();
}

/** AES-256-GCM. Returns null when TAD_NOTIFY_SECRET is unset. */
export function encryptRecoveryCode(code: string): string | null {
  const key = recoveryKey();
  if (!key) return null;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(code, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64url");
}

export function decryptRecoveryCode(value: string | null | undefined): string | null {
  const key = recoveryKey();
  if (!key || !value) return null;
  try {
    const raw = Buffer.from(value, "base64url");
    if (raw.length < 29) return null;
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const encrypted = raw.subarray(28);
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const code = Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
    const normalized = normalizeRecoveryCode(code);
    return normalized ? formatRecoveryCode(normalized) : null;
  } catch {
    return null;
  }
}
