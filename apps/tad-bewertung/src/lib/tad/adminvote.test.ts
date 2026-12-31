import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { after, beforeEach, describe, it } from "node:test";
import { closeDb } from "../db.ts";
import { CRITERION_IDS } from "./catalog.ts";
import { setAdminVoteNonceQuery } from "./adminvote-nonce.ts";
import { handleTadRequest, resetAdminVoteNonces, resetTadRateLimit } from "./http.server.ts";
import { createMemoryTadStore, type TadStore } from "./store.server.ts";

const keys = generateKeyPairSync("ed25519");
const publicKey = keys.publicKey.export({ type: "spki", format: "pem" }).toString();
const longComment = `Langer Kommentar ${"x".repeat(400)}`;

function ratings() {
  return Object.fromEntries(
    CRITERION_IDS.map((id, index) => [
      id,
      { score: index === CRITERION_IDS.length - 1 ? 8 : 7, comment: id === "c19" ? longComment : "" },
    ]),
  );
}

async function saveVote(store: TadStore) {
  const response = await handleTadRequest(
    new Request("http://localhost/api/tad", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://tadtracker.org",
        "x-forwarded-for": "203.0.113.210",
      },
      body: JSON.stringify({
        deviceId: "device_adminvote0001",
        versionId: "tad-14.3.13",
        country: "DE",
        region: "Bayern",
        road: "autobahn",
        unsupervised: "nein",
        generalComment: "Alles gut.",
        ratings: ratings(),
      }),
    }),
    store,
    publicKey,
  );
  assert.equal(response.status, 201);
  const vote = await store.findVote("device_adminvote0001", "tad-14.3.13");
  assert.ok(vote);
  return vote;
}

function signed(payload: unknown, options: { signature?: string; tamper?: boolean } = {}) {
  const raw = JSON.stringify(payload);
  const signature =
    options.signature ?? sign(null, Buffer.from(raw, "utf8"), keys.privateKey).toString("base64");
  return new Request("http://localhost/api/tad?op=adminvote", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": "203.0.113.211",
      "x-tad-adminvote-signature": signature,
    },
    body: options.tamper ? `${raw} ` : raw,
  });
}

describe("TAD admin vote read", () => {
  let store: TadStore;

  beforeEach(async () => {
    process.env.TAD_NOTIFY_SECRET = "test-secret";
    store = createMemoryTadStore();
    await resetTadRateLimit();
    resetAdminVoteNonces();
    setAdminVoteNonceQuery(async () => {
      throw new Error("nonce db unused in memory tests");
    });
  });

  after(async () => {
    setAdminVoteNonceQuery(null);
    await closeDb();
  });

  it("returns the full notify-shaped vote and hides recovery data", async () => {
    const vote = await saveVote(store);
    const response = await handleTadRequest(
      signed({ voteId: vote.id, issuedAt: new Date().toISOString(), nonce: "nonce-admin-0001" }),
      store,
      publicKey,
    );
    assert.equal(response.status, 200);
    const body = (await response.json()) as Record<string, unknown> & {
      criteria: { id: string; comment?: string }[];
    };
    assert.equal(body.change, "current");
    assert.equal(body.voteId, vote.id);
    assert.equal(body.deviceId, "device_adminvote0001");
    assert.equal(body.version, "tad-14.3.13");
    assert.equal(body.generalComment, "Alles gut.");
    assert.equal(body.criteria.length, CRITERION_IDS.length);
    assert.equal(body.criteria.find((item) => item.id === "c19")?.comment, longComment);
    assert.equal("recoveryHash" in body, false);
    assert.equal(JSON.stringify(body).includes("recovery"), false);
  });

  it("rejects a bad signature, a reused nonce, a stale timestamp, and an unknown vote", async () => {
    const vote = await saveVote(store);
    const payload = { voteId: vote.id, issuedAt: new Date().toISOString(), nonce: "nonce-admin-0002" };
    const unsigned = await handleTadRequest(signed(payload, { signature: "bm90LWEtc2ln" }), store, publicKey);
    assert.equal(unsigned.status, 401);
    const tampered = await handleTadRequest(signed(payload, { tamper: true }), store, publicKey);
    assert.equal(tampered.status, 401);

    const first = signed(payload);
    assert.equal((await handleTadRequest(first, store, publicKey)).status, 200);
    const replay = await handleTadRequest(
      signed({ ...payload, nonce: "nonce-admin-0002" }),
      store,
      publicKey,
    );
    assert.equal(replay.status, 409);

    const stale = await handleTadRequest(
      signed({ voteId: vote.id, issuedAt: "2020-01-01T00:00:00.000Z", nonce: "nonce-admin-0003" }),
      store,
      publicKey,
    );
    assert.equal(stale.status, 400);

    const missing = await handleTadRequest(
      signed({ voteId: "missing-vote-id", issuedAt: new Date().toISOString(), nonce: "nonce-admin-0004" }),
      store,
      publicKey,
    );
    assert.equal(missing.status, 404);
  });
});
