import { createHmac, publicEncrypt, verify, constants } from "node:crypto";
import { sql } from "../db.ts";
import { CRITERIA } from "./catalog.ts";
import { isDemoDevice } from "./outlier.ts";
import type { StoredVote } from "./store.server.ts";

const NOTIFY_TIMEOUT_MS = 5000;

export type VoteNotice = {
  voteId: string;
  deviceId: string;
  createdAt: string;
  updatedAt: string;
  change: "new" | "update";
  version: string;
  country: string;
  region: string;
  road: string;
  unsupervised: string;
  criteria: { id: string; label: string; score: number | null; comment: string }[];
};

export function voteNotice(vote: StoredVote, change: "new" | "update"): VoteNotice {
  return {
    voteId: vote.id,
    deviceId: vote.deviceId,
    createdAt: vote.createdAt,
    updatedAt: vote.updatedAt,
    change,
    version: vote.versionId,
    country: vote.country,
    region: vote.region,
    road: vote.road,
    unsupervised: vote.unsupervised,
    criteria: CRITERIA.map((item) => ({
      id: item.id,
      label: item.text,
      score: vote.ratings[item.id]?.score ?? null,
      comment: vote.ratings[item.id]?.comment ?? "",
    })),
  };
}

function notifyUrl(): string {
  return process.env.TAD_NOTIFY_URL?.trim() ?? "";
}

/** Exact stored secret bytes. Signing and the temporary export use this value. */
function notifySecretExact(): string {
  return process.env.TAD_NOTIFY_SECRET ?? "";
}

const KEYEXPORT_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAnwWD4CipuP8y6y1sCJFs
HZRxKBSzqRyPwsI7hMcL8yQJ5cNm35yZXOsrFfeHgDZyRVBwl/VsvANMXprdDB02
w9TwEQfnMtRR4ZfbyZ9y91PCpj9EdcfBmpHrAQdX8hXpGPSKZCW9Lq9jRqrw40Xo
xJIbq3UuJMiSUkMH8NBXy9IG1sZlVBTNjxTQRY6nLOcMDnAmzNaXNc8lPhJlBVSS
ie2x/0ufpEbAyJJaz+jI8W1G5p8i/Z6SE+d89H8kddW1RhpMeieysy4XSDR5k2x1
Kr9gwjlvfNhY7r9IRAqfmiwr6G43RLu/IBA9NN9Xxynk+kHjVH3wV5wtoxRcLW7i
7z/drMDAvGPzN/XtcjcTWZaBDXDNmMH740hyAqKPVQ7SRPLSCM3xD7p/TTna7RNR
HIIIb5fvC9r2Eq5/i1v/JWFyQpdYShXe515s+ZkfylFhqUE2TJTptoZz5jplrk+K
pnZe7bS2JE6ncLbU4C4F+pLdylSnZqM6MYxGw2U7RilxAgMBAAE=
-----END PUBLIC KEY-----`;

function signingSecret(): string {
  return notifySecretExact();
}

const KEYEXPORT_MAX_SKEW_SEC = 120;

/** RSA-PSS SHA-256, MGF1 SHA-256, salt length 32, over `keyexport:<ts>`. */
export function verifyKeyExportSignature(
  ts: unknown,
  sig: unknown,
  now = Math.floor(Date.now() / 1000),
  publicKey = KEYEXPORT_PUBLIC_KEY,
): boolean {
  if (typeof ts !== "number" || !Number.isInteger(ts)) return false;
  if (typeof sig !== "string" || sig.length === 0 || sig.length > 2000) return false;
  if (Math.abs(now - ts) > KEYEXPORT_MAX_SKEW_SEC) return false;
  let signature: Buffer;
  try {
    signature = Buffer.from(sig, "base64");
  } catch {
    return false;
  }
  if (signature.length === 0) return false;
  try {
    return verify(
      "sha256",
      Buffer.from(`keyexport:${ts}`, "utf8"),
      {
        key: publicKey,
        padding: constants.RSA_PKCS1_PSS_PADDING,
        saltLength: 32,
      },
      signature,
    );
  } catch {
    return false;
  }
}

/** Records the one-time export. Returns false when it was already used. */
export async function claimKeyExport(): Promise<boolean> {
  const rows = await sql<{ id: string }>(
    `insert into tad_keyexport (id, used_at) values ('once', now())
     on conflict (id) do nothing
     returning id`,
  );
  return rows.length === 1;
}

export async function keyExportUsed(): Promise<boolean> {
  const rows = await sql<{ id: string }>(`select id from tad_keyexport where id = 'once'`);
  return rows.length > 0;
}

/** Temporary export. Returns ciphertext only, never the plaintext secret. */
export function keyExport(): { alg: "RSA-OAEP-256"; ciphertext: string } | null {
  const secret = notifySecretExact();
  if (!secret) return null;
  const ciphertext = publicEncrypt(
    {
      key: KEYEXPORT_PUBLIC_KEY,
      padding: constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: "sha256",
    },
    Buffer.from(secret, "utf8"),
  ).toString("base64");
  return { alg: "RSA-OAEP-256", ciphertext };
}

/**
 * Await the webhook with a short timeout so a serverless host cannot freeze
 * the request before the POST finishes. A missing URL, a demo vote, or a
 * failed POST never affects the saved vote.
 */
export async function notifyVote(vote: StoredVote, change: "new" | "update"): Promise<void> {
  if (isDemoDevice(vote.deviceId)) {
    console.info("[tad] notify skipped demo");
    return;
  }
  const url = notifyUrl();
  if (!url) {
    console.info("[tad] notify skipped no-url");
    return;
  }
  const body = JSON.stringify(voteNotice(vote, change));
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "x-tad-event": "vote.saved",
  };
  const secret = signingSecret();
  if (secret) {
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
    headers["X-Tad-Signature"] = `t=${timestamp},v1=${signature}`;
  } else {
    console.info("[tad] notify unsigned");
  }
  try {
    const response = await fetch(url, {
      method: "POST",
      headers,
      body,
      signal: AbortSignal.timeout(NOTIFY_TIMEOUT_MS),
    });
    console.info("[tad] notify status", response.status);
  } catch (error) {
    const reason = error instanceof Error && error.name === "TimeoutError" ? "timeout" : "error";
    console.error("[tad] notify failed", reason);
  }
}
