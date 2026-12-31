import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { describe, it } from "node:test";
import { COMMENT_REVIEW_ADMIN_PUBKEY, loginBackoffMs, verifyConfigSignature } from "./config.ts";
import { hashSecret, issueToken, readSession, verifySecret } from "./crypto.ts";

describe("comment-review auth helpers", () => {
  it("stores a scrypt hash and verifies the original secret", async () => {
    const stored = await hashSecret("review-pass-1");
    assert.match(stored, /^scrypt\$/);
    assert.equal(await verifySecret("review-pass-1", stored), true);
    assert.equal(await verifySecret("wrong", stored), false);
    assert.equal(stored.includes("review-pass-1"), false);
  });

  it("issues a session token that expires", () => {
    const secret = "a".repeat(64);
    const issued = issueToken(secret, Date.parse("2026-12-30T00:00:00Z"));
    assert.equal(readSession(issued.token, secret, Date.parse("2026-12-30T01:00:00Z")).ok, true);
    const expired = readSession(issued.token, secret, Date.parse("2026-12-30T05:00:00Z"));
    assert.equal(expired.ok, false);
    if (!expired.ok) assert.equal(expired.error, "session expired");
  });

  it("verifies an Ed25519 signature over the raw body", () => {
    const keys = generateKeyPairSync("ed25519");
    const publicKey = keys.publicKey.export({ type: "spki", format: "pem" }).toString();
    const raw = '{"op":"set-password"}';
    const signature = sign(null, Buffer.from(raw, "utf8"), keys.privateKey).toString("base64");
    assert.equal(verifyConfigSignature(raw, signature, publicKey), true);
    assert.equal(verifyConfigSignature(`${raw} `, signature, publicKey), false);
    assert.match(COMMENT_REVIEW_ADMIN_PUBKEY, /BEGIN PUBLIC KEY/);
  });

  it("grows login backoff and then caps it", () => {
    assert.equal(loginBackoffMs(0), 800);
    assert.equal(loginBackoffMs(1), 1600);
    assert.equal(loginBackoffMs(2), 3200);
    assert.equal(loginBackoffMs(3), 6400);
    assert.equal(loginBackoffMs(4), 8000);
    assert.equal(loginBackoffMs(8), 8000);
  });
});
