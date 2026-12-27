import assert from "node:assert/strict";
import { createHmac, generateKeyPairSync, sign, constants } from "node:crypto";
import { describe, it } from "node:test";
import { keyExport, notifyVote, verifyKeyExportSignature } from "./notify.server.ts";
import type { StoredVote } from "./store.server.ts";

const vote: StoredVote = {
  id: "vote_1",
  deviceId: "device_aaaaaaaaaaaa",
  versionId: "tad-14.3.13",
  country: "DE",
  region: "Bayern",
  road: "autobahn",
  unsupervised: "nein",
  ratings: {},
  createdAt: "2026-12-27T08:00:00.000Z",
  updatedAt: "2026-12-27T08:00:00.000Z",
};

describe("TAD notify hook", () => {
  it("signs the timestamp and raw body with X-Tad-Signature", async () => {
    const previousUrl = process.env.TAD_NOTIFY_URL;
    const previousSecret = process.env.TAD_NOTIFY_SECRET;
    const previousKey = process.env.TAD_NOTIFY_KEY;
    process.env.TAD_NOTIFY_URL = "https://example.test/hook";
    process.env.TAD_NOTIFY_SECRET = "test-secret";
    process.env.TAD_NOTIFY_KEY = "ignored-key";
    const calls: { headers: Headers; body: string }[] = [];
    const original = globalThis.fetch;
    globalThis.fetch = (async (_url, init) => {
      calls.push({ headers: new Headers(init?.headers), body: String(init?.body ?? "") });
      return new Response(null, { status: 204 });
    }) as typeof fetch;
    try {
      await notifyVote(vote, "new");
      assert.equal(calls.length, 1);
      assert.equal(calls[0]?.headers.get("content-type"), "application/json");
      assert.equal(calls[0]?.headers.get("x-tad-event"), "vote.saved");
      assert.equal(calls[0]?.headers.get("x-hub-signature-256"), null);
      const header = calls[0]?.headers.get("x-tad-signature") ?? "";
      const match = /^t=(\d+),v1=([0-9a-f]+)$/.exec(header);
      assert.ok(match);
      const expected = createHmac("sha256", "test-secret").update(`${match[1]}.${calls[0]!.body}`).digest("hex");
      assert.equal(match[2], expected);
    } finally {
      globalThis.fetch = original;
      if (previousUrl === undefined) delete process.env.TAD_NOTIFY_URL;
      else process.env.TAD_NOTIFY_URL = previousUrl;
      if (previousSecret === undefined) delete process.env.TAD_NOTIFY_SECRET;
      else process.env.TAD_NOTIFY_SECRET = previousSecret;
      if (previousKey === undefined) delete process.env.TAD_NOTIFY_KEY;
      else process.env.TAD_NOTIFY_KEY = previousKey;
    }
  });

  it("exports only RSA ciphertext of the notify secret", () => {
    const previousSecret = process.env.TAD_NOTIFY_SECRET;
    process.env.TAD_NOTIFY_SECRET = "test-secret";
    try {
      const exported = keyExport();
      assert.equal(exported?.alg, "RSA-OAEP-256");
      assert.equal(typeof exported?.ciphertext, "string");
      assert.ok((exported?.ciphertext.length ?? 0) > 20);
      assert.equal(exported?.ciphertext.includes("test-secret"), false);
      assert.equal(JSON.stringify(exported).includes("test-secret"), false);
    } finally {
      if (previousSecret === undefined) delete process.env.TAD_NOTIFY_SECRET;
      else process.env.TAD_NOTIFY_SECRET = previousSecret;
    }
  });

  it("accepts a fresh RSA-PSS signature and rejects a stale one", () => {
    const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const pem = publicKey.export({ type: "spki", format: "pem" }).toString();
    const ts = Math.floor(Date.now() / 1000);
    const sig = sign("sha256", Buffer.from(`keyexport:${ts}`, "utf8"), {
      key: privateKey,
      padding: constants.RSA_PKCS1_PSS_PADDING,
      saltLength: 32,
    }).toString("base64");
    assert.equal(verifyKeyExportSignature(ts, sig, ts, pem), true);
    assert.equal(verifyKeyExportSignature(ts - 121, sig, ts, pem), false);
    assert.equal(verifyKeyExportSignature(ts, "AAAA", ts, pem), false);
  });
});
