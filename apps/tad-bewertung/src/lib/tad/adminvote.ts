import { SUMMARY_REPLAY_MS } from "./summaries.ts";

export const ADMINVOTE_BODY_BYTES = 4_000;
export const ADMINVOTE_MAX_PER_HOUR = 60;

export type AdminVoteRequest = {
  voteId: string;
  issuedAt: string;
  nonce: string;
};

export function parseAdminVoteBody(
  raw: unknown,
  now = Date.now(),
): { ok: true; value: AdminVoteRequest } | { ok: false; message: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, message: "Ungültige Anfrage." };
  const body = raw as Record<string, unknown>;
  const voteId = typeof body.voteId === "string" ? body.voteId.trim() : "";
  if (!voteId || voteId.length > 80) return { ok: false, message: "Stimme fehlt." };
  const nonce = typeof body.nonce === "string" ? body.nonce.trim() : "";
  if (nonce.length < 8 || nonce.length > 128) return { ok: false, message: "Nonce ungültig." };
  if (typeof body.issuedAt !== "string") return { ok: false, message: "Zeitstempel fehlt." };
  const issuedMs = Date.parse(body.issuedAt);
  if (!Number.isFinite(issuedMs) || Math.abs(now - issuedMs) > SUMMARY_REPLAY_MS) {
    return { ok: false, message: "Zeitstempel ungültig." };
  }
  return { ok: true, value: { voteId, issuedAt: new Date(issuedMs).toISOString(), nonce } };
}
