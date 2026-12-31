import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { after, beforeEach, describe, it } from "node:test";
import { closeDb } from "../db.ts";
import { CRITERION_IDS } from "./catalog.ts";
import { handleTadRequest, resetTadRateLimit, resetTranslationNonces } from "./http.server.ts";
import { setTranslationNonceQuery } from "./translation-nonce.ts";
import { createMemoryTadStore, type TadStore } from "./store.server.ts";
import { commentSourceHash } from "./translations.ts";

const keys = generateKeyPairSync("ed25519");
const publicKey = keys.publicKey.export({ type: "spki", format: "pem" }).toString();

function ratings(comment: string) {
  return Object.fromEntries(
    CRITERION_IDS.map((id, index) => [
      id,
      { score: index === CRITERION_IDS.length - 1 ? 8 : 7, comment: id === "c5" ? comment : "" },
    ]),
  );
}

async function saveVote(store: TadStore, comment: string, generalComment = "") {
  const response = await handleTadRequest(
    new Request("http://localhost/api/tad", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "https://tadtracker.org",
        "x-forwarded-for": "203.0.113.55",
      },
      body: JSON.stringify({
        deviceId: "device_translate01",
        versionId: "tad-14.3.13",
        country: "DE",
        region: "Bayern",
        road: "autobahn",
        unsupervised: "nein",
        generalComment,
        ratings: ratings(comment),
      }),
    }),
    store,
    publicKey,
  );
  assert.equal(response.status, 201);
  const comments = await handleTadRequest(
    new Request("http://localhost/api/tad?op=comments&version=tad-14.3.13&criterion=c5", {
      headers: { origin: "https://tadtracker.org", "x-forwarded-for": "203.0.113.56" },
    }),
    store,
    publicKey,
  );
  const body = (await comments.json()) as { items: { id: string; comment: string }[] };
  const id = body.items[0]?.id ?? "";
  return id.slice(0, id.lastIndexOf(":"));
}

function signed(payload: unknown, options: { signature?: string; tamper?: boolean } = {}) {
  const raw = JSON.stringify(payload);
  const signature =
    options.signature ?? sign(null, Buffer.from(raw, "utf8"), keys.privateKey).toString("base64");
  return new Request("http://localhost/api/tad?op=translations", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": "203.0.113.57",
      "x-tad-translation-signature": signature,
    },
    body: options.tamper ? `${raw} ` : raw,
  });
}

describe("TAD comment translations", () => {
  let store: TadStore;

  beforeEach(async () => {
    process.env.TAD_NOTIFY_SECRET = "test-secret";
    store = createMemoryTadStore();
    await resetTadRateLimit();
    resetTranslationNonces();
    setTranslationNonceQuery(async () => {
      throw new Error("nonce db unused in memory tests");
    });
  });

  after(async () => {
    setTranslationNonceQuery(null);
    await closeDb();
  });

  it("rejects unsigned and tampered translation writes", async () => {
    const voteId = await saveVote(store, "Bitte prüfen.");
    const payload = {
      items: [
        {
          voteId,
          criterion: "c5",
          srcLang: "de",
          de: "Bitte prüfen.",
          en: "Please check.",
          sourceHash: commentSourceHash("Bitte prüfen."),
        },
      ],
    };
    const unsigned = await handleTadRequest(
      new Request("http://localhost/api/tad?op=translations", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "203.0.113.58" },
        body: JSON.stringify(payload),
      }),
      store,
      publicKey,
    );
    assert.equal(unsigned.status, 401);
    const tampered = await handleTadRequest(signed(payload, { tamper: true }), store, publicKey);
    assert.equal(tampered.status, 401);
    const bad = await handleTadRequest(signed(payload, { signature: "bm90LWEtc2ln" }), store, publicKey);
    assert.equal(bad.status, 401);
  });

  it("stores a matching translation and hides it after the comment changes", async () => {
    const voteId = await saveVote(store, "Bitte prüfen.", "Alles gut.");
    const open = await handleTadRequest(
      new Request("http://localhost/api/tad?op=untranslated", {
        headers: { "x-forwarded-for": "203.0.113.59" },
      }),
      store,
      publicKey,
    );
    assert.equal(open.status, 200);
    const openBody = (await open.json()) as { items: { voteId: string; criterion: string; text: string; version: string }[] };
    assert.equal(openBody.items.some((item) => item.voteId === voteId && item.criterion === "c5" && item.text === "Bitte prüfen."), true);
    assert.equal(openBody.items.some((item) => item.criterion === "general" && item.version === "tad-14.3.13"), true);

    const saved = await handleTadRequest(
      signed({
        issuedAt: new Date().toISOString(),
        items: [
          {
            voteId,
            criterion: "c5",
            srcLang: "DE",
            de: "Bitte prüfen.",
            en: "Please check.",
            sourceHash: commentSourceHash("Bitte prüfen."),
          },
        ],
      }),
      store,
      publicKey,
    );
    assert.equal(saved.status, 200);
    assert.deepEqual(await saved.json(), { ok: true, stored: 1 });

    const comments = await handleTadRequest(
      new Request("http://localhost/api/tad?op=comments&version=tad-14.3.13&criterion=c5", {
        headers: { origin: "https://tadtracker.org", "x-forwarded-for": "203.0.113.60" },
      }),
      store,
      publicKey,
    );
    const commentBody = (await comments.json()) as {
      items: { comment: string; lang?: string; tr?: { de: string; en: string } }[];
    };
    assert.equal(commentBody.items[0]?.lang, "de");
    assert.deepEqual(commentBody.items[0]?.tr, { de: "Bitte prüfen.", en: "Please check." });

    const dutch = await handleTadRequest(
      signed({
        issuedAt: new Date().toISOString(),
        items: [
          {
            voteId,
            criterion: "c5",
            srcLang: "de",
            nl: "Graag controleren.",
            sourceHash: commentSourceHash("Bitte prüfen."),
          },
        ],
      }),
      store,
      publicKey,
    );
    assert.equal(dutch.status, 200);
    const withNl = await handleTadRequest(
      new Request("http://localhost/api/tad?op=comments&version=tad-14.3.13&criterion=c5", {
        headers: { origin: "https://tadtracker.org", "x-forwarded-for": "203.0.113.62" },
      }),
      store,
      publicKey,
    );
    const nlBody = (await withNl.json()) as { items: { tr?: { de: string; en: string; nl?: string } }[] };
    assert.deepEqual(nlBody.items[0]?.tr, { de: "Bitte prüfen.", en: "Please check.", nl: "Graag controleren." });

    const missingNl = await handleTadRequest(
      new Request("http://localhost/api/tad?op=untranslated&lang=nl", {
        headers: { "x-forwarded-for": "203.0.113.63" },
      }),
      store,
      publicKey,
    );
    const missingBody = (await missingNl.json()) as { items: { voteId: string; criterion: string }[] };
    assert.equal(missingBody.items.some((item) => item.voteId === voteId && item.criterion === "c5"), false);
    assert.equal(missingBody.items.some((item) => item.criterion === "general"), true);

    const edited = await handleTadRequest(
      new Request("http://localhost/api/tad", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "https://tadtracker.org",
          "x-forwarded-for": "203.0.113.55",
        },
        body: JSON.stringify({
          deviceId: "device_translate01",
          versionId: "tad-14.3.13",
          country: "DE",
          region: "Bayern",
          road: "autobahn",
          unsupervised: "nein",
          generalComment: "Alles gut.",
          ratings: ratings("Bitte nochmal prüfen."),
        }),
      }),
      store,
      publicKey,
    );
    assert.equal(edited.status, 200);

    const after = await handleTadRequest(
      new Request("http://localhost/api/tad?op=comments&version=tad-14.3.13&criterion=c5", {
        headers: { origin: "https://tadtracker.org", "x-forwarded-for": "203.0.113.61" },
      }),
      store,
      publicKey,
    );
    const afterBody = (await after.json()) as { items: { comment: string; lang?: string; tr?: unknown }[] };
    assert.equal(afterBody.items[0]?.comment, "Bitte nochmal prüfen.");
    assert.equal(afterBody.items[0]?.lang, undefined);
    assert.equal(afterBody.items[0]?.tr, undefined);

    const orphan = await handleTadRequest(
      signed({
        items: [
          {
            voteId,
            criterion: "general",
            srcLang: "de",
            nl: "Alles goed.",
            sourceHash: commentSourceHash("Alles gut."),
          },
        ],
      }),
      store,
      publicKey,
    );
    assert.equal(orphan.status, 400);

    const stale = await handleTadRequest(
      signed({
        items: [
          {
            voteId,
            criterion: "c5",
            srcLang: "de",
            de: "Bitte prüfen.",
            en: "Please check.",
            sourceHash: commentSourceHash("Bitte prüfen."),
          },
        ],
      }),
      store,
      publicKey,
    );
    assert.equal(stale.status, 400);
  });

  it("rejects a replayed signature, a stale issuedAt, and unsafe translation text", async () => {
    const voteId = await saveVote(store, "Bitte prüfen.");
    const payload = {
      issuedAt: new Date().toISOString(),
      items: [
        {
          voteId,
          criterion: "c5",
          srcLang: "de",
          de: "Bitte prüfen.",
          en: "Please check.",
          sourceHash: commentSourceHash("Bitte prüfen."),
        },
      ],
    };
    const first = signed(payload);
    const raw = await first.clone().text();
    const signature = first.headers.get("x-tad-translation-signature") ?? "";
    assert.equal((await handleTadRequest(first, store, publicKey)).status, 200);
    const replay = new Request("http://localhost/api/tad?op=translations", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": "203.0.113.57",
        "x-tad-translation-signature": signature,
      },
      body: raw,
    });
    assert.equal((await handleTadRequest(replay, store, publicKey)).status, 409);

    const stale = await handleTadRequest(
      signed({ ...payload, issuedAt: "2020-01-01T00:00:00.000Z" }),
      store,
      publicKey,
    );
    assert.equal(stale.status, 400);

    const linked = await handleTadRequest(
      signed({
        issuedAt: new Date().toISOString(),
        items: [{ ...payload.items[0], en: "See https://example.com" }],
      }),
      store,
      publicKey,
    );
    assert.equal(linked.status, 400);

    const foreign = await handleTadRequest(
      signed({
        issuedAt: new Date().toISOString(),
        items: [{ ...payload.items[0], srcLang: "fr" }],
      }),
      store,
      publicKey,
    );
    assert.equal(foreign.status, 400);
  });
});
