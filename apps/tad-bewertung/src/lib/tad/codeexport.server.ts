import { constants, createCipheriv, publicEncrypt, randomBytes } from "node:crypto";
import {
  formatRecoveryCode,
  generateRecoveryCode,
  hashRecoveryCode,
  normalizeRecoveryCode,
} from "./recovery.ts";
import type { CodeExportPayload, TadStore } from "./store.server.ts";

/** Same box public key used by the removed notify-secret export. */
export const CODEEXPORT_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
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

export type BackfillRow = {
  voteId: string;
  version: string;
  country: string;
  region: string;
  createdAt: string;
  updatedAt: string;
  recoveryCode: string;
};

/**
 * Hybrid envelope: AES-256-GCM for the JSON list, RSA-OAEP-256 for the AES key.
 * OAEP and MGF1 both use SHA-256. The GCM tag is returned separately.
 */
export function encryptCodeExport(
  plaintext: string,
  publicKey = CODEEXPORT_PUBLIC_KEY,
): CodeExportPayload {
  const aesKey = randomBytes(32);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", aesKey, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  const encryptedKey = publicEncrypt(
    {
      key: publicKey,
      padding: constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: "sha256",
    },
    aesKey,
  );
  aesKey.fill(0);
  return {
    alg: "RSA-OAEP-256+AES-256-GCM",
    encryptedKey: encryptedKey.toString("base64"),
    iv: iv.toString("base64"),
    ciphertext: ciphertext.toString("base64"),
    tag: tag.toString("base64"),
  };
}

function issueCode(): { normalized: string; formatted: string } {
  for (let attempt = 0; attempt < 8; attempt++) {
    const normalized = normalizeRecoveryCode(generateRecoveryCode());
    if (normalized) return { normalized, formatted: formatRecoveryCode(normalized) };
  }
  throw new Error("recovery code");
}

/**
 * One-time backfill. Assigns codes to votes that have none, stores only hashes,
 * and keeps the encrypted list so later reads return the same ciphertext.
 * Plaintext codes exist only in memory while the envelope is built.
 */
export async function exportRecoveryCodes(store: TadStore): Promise<CodeExportPayload> {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      return await store.completeCodeExport((missing) => {
        const hashes: { voteId: string; recoveryHash: string }[] = [];
        const rows: BackfillRow[] = [];
        for (const vote of missing) {
          const issued = issueCode();
          hashes.push({ voteId: vote.id, recoveryHash: hashRecoveryCode(issued.normalized) });
          rows.push({
            voteId: vote.id,
            version: vote.versionId,
            country: vote.country,
            region: vote.region,
            createdAt: vote.createdAt,
            updatedAt: vote.updatedAt,
            recoveryCode: issued.formatted,
          });
        }
        return { hashes, payload: encryptCodeExport(JSON.stringify(rows)) };
      });
    } catch (error) {
      if (!(error instanceof Error) || error.message !== "recovery backfill raced" || attempt === 3) throw error;
    }
  }
  throw new Error("recovery backfill raced");
}
