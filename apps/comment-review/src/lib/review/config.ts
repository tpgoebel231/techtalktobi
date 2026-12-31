import { verify } from "node:crypto";

/**
 * Public Ed25519 key for signed config ops (password, admin key, webhook).
 * Reuses the TAD summary public key already committed in apps/tad-bewertung.
 */
export const COMMENT_REVIEW_ADMIN_PUBKEY = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAe9XCTZLm34uX3PzT4CRR9816nYhYI57S23xUO8jdAqI=
-----END PUBLIC KEY-----`;

export const ALLOWED_ORIGINS = new Set(["https://techtalktobi.com", "https://www.techtalktobi.com"]);
export const SESSION_TTL_SECONDS = 4 * 60 * 60;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const MAX_FAILS_PER_IP = 8;
export const MAX_FAILS_GLOBAL = 200;
export const LOGIN_BACKOFF_BASE_MS = 800;
export const LOGIN_BACKOFF_CAP_MS = 8000;

export function loginBackoffMs(priorFailures: number): number {
  if (priorFailures <= 0) return LOGIN_BACKOFF_BASE_MS;
  return Math.min(LOGIN_BACKOFF_BASE_MS * 2 ** priorFailures, LOGIN_BACKOFF_CAP_MS);
}
export const CONFIG_REPLAY_MS = 15 * 60 * 1000;
export const BODY_BYTES = 4 * 1024 * 1024;
export const IMPORT_BODY_BYTES = 32 * 1024 * 1024;
export const CONFIG_BODY_BYTES = 16_384;
export const ID_RE = /^[A-Za-z0-9._-]{1,120}$/;

export function validId(value: unknown): value is string {
  return typeof value === "string" && ID_RE.test(value);
}

export function verifyConfigSignature(
  rawBody: string,
  signature: string | null,
  publicKey = COMMENT_REVIEW_ADMIN_PUBKEY,
): boolean {
  if (!signature) return false;
  let bytes: Buffer;
  try {
    bytes = Buffer.from(signature, "base64");
  } catch {
    return false;
  }
  if (bytes.length === 0) return false;
  try {
    return verify(null, Buffer.from(rawBody, "utf8"), publicKey, bytes);
  } catch {
    return false;
  }
}
