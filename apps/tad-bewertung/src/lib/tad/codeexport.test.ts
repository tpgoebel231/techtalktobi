import assert from "node:assert/strict";
import { constants, createDecipheriv, generateKeyPairSync, privateDecrypt } from "node:crypto";
import { describe, it } from "node:test";
import { encryptCodeExport, exportRecoveryCodes } from "./codeexport.server.ts";
import { createMemoryTadStore } from "./store.server.ts";
import { CRITERION_IDS } from "./catalog.ts";

function decryptExport(
  payload: { encryptedKey: string; iv: string; ciphertext: string; tag: string },
  privateKey: string,
): string {
  const aesKey = privateDecrypt(
    {
      key: privateKey,
      padding: constants.RSA_PKCS1_OAEP_PADDING,
      oaepHash: "sha256",
    },
    Buffer.from(payload.encryptedKey, "base64"),
  );
  const decipher = createDecipheriv("aes-256-gcm", aesKey, Buffer.from(payload.iv, "base64"));
  decipher.setAuthTag(Buffer.from(payload.tag, "base64"));
  return Buffer.concat([
    decipher.update(Buffer.from(payload.ciphertext, "base64")),
    decipher.final(),
  ]).toString("utf8");
}

describe("recovery code export", () => {
  it("round-trips a hybrid envelope with a generated key", () => {
    const pair = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const publicKey = pair.publicKey.export({ type: "spki", format: "pem" }).toString();
    const privateKey = pair.privateKey.export({ type: "pkcs8", format: "pem" }).toString();
    const plain = JSON.stringify([{ voteId: "v1", recoveryCode: "TAD-0000-0000-0000" }]);
    const payload = encryptCodeExport(plain, publicKey);
    assert.equal(payload.alg, "RSA-OAEP-256+AES-256-GCM");
    assert.equal(decryptExport(payload, privateKey), plain);
    assert.equal(JSON.stringify(payload).includes("TAD-"), false);
  });

  it("stores hashes for votes that had no code and keeps one ciphertext", async () => {
    const store = createMemoryTadStore();
    const ratings = Object.fromEntries(CRITERION_IDS.map((id) => [id, { score: 8, comment: "" }]));
    await store.upsertVote({
      deviceId: "device_backfill0001",
      versionId: "tad-14.3.13",
      country: "NL",
      region: "Utrecht",
      road: "stadt",
      unsupervised: "nein",
      generalComment: "",
      ratings,
    });
    const first = await exportRecoveryCodes(store);
    const second = await exportRecoveryCodes(store);
    assert.deepEqual(second, first);
    const votes = await store.votesForCountry("tad-14.3.13", "NL");
    assert.equal(votes[0]?.recoveryHash?.length, 64);
    assert.equal(JSON.stringify(first).includes("TAD-"), false);
  });
});
