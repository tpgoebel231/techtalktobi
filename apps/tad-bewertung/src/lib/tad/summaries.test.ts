import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { after, beforeEach, describe, it } from "node:test";
import { closeDb } from "../db.ts";
import { SECTION_IDS } from "./catalog.ts";
import { handleTadRequest, resetTadRateLimit } from "./http.server.ts";
import { createMemoryTadStore, type TadStore } from "./store.server.ts";
import { parseSummaryBody, verifySummarySignature } from "./summaries.ts";

const keys = generateKeyPairSync("ed25519");
const publicKey = keys.publicKey.export({ type: "spki", format: "pem" }).toString();

function body(overrides: Record<string, unknown> = {}) {
  return {
    version: "tad-14.3.13",
    lang: "de",
    model: "summary-model",
    generatedAt: new Date().toISOString(),
    items: [
      { section: "general", text: "Allgemeine Zusammenfassung.", commentCount: 2, inputHash: "hash-general" },
      { section: "standard", text: "Zusammenfassung zu Standardsituationen.", commentCount: 1, inputHash: "hash-standard" },
    ],
    ...overrides,
  };
}

function signedRequest(payload: unknown, options: { tamper?: boolean; signature?: string; origin?: string } = {}) {
  const raw = JSON.stringify(payload);
  const signature =
    options.signature ?? sign(null, Buffer.from(raw, "utf8"), keys.privateKey).toString("base64");
  const sent = options.tamper ? `${raw} ` : raw;
  return new Request("http://localhost/api/tad?op=summaries", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": "203.0.113.44",
      "x-tad-summary-signature": signature,
      ...(options.origin ? { origin: options.origin } : {}),
    },
    body: sent,
  });
}

describe("TAD summaries", () => {
  let store: TadStore;

  beforeEach(async () => {
    process.env.TAD_NOTIFY_SECRET = "test-secret";
    store = createMemoryTadStore();
    await resetTadRateLimit();
  });

  after(async () => {
    await closeDb();
  });

  it("accepts a valid signature and rejects a bad or tampered one", async () => {
    const raw = JSON.stringify(body());
    const signature = sign(null, Buffer.from(raw, "utf8"), keys.privateKey).toString("base64");
    assert.equal(verifySummarySignature(raw, signature, publicKey), true);
    assert.equal(verifySummarySignature(raw, "aaaa", publicKey), false);
    assert.equal(verifySummarySignature(`${raw} `, signature, publicKey), false);

    const saved = await handleTadRequest(signedRequest(body(), { origin: "https://evil.example" }), store, publicKey);
    assert.equal(saved.status, 200);

    const bad = await handleTadRequest(signedRequest(body(), { signature: "bm90LWEtc2ln" }), store, publicKey);
    assert.equal(bad.status, 401);

    const tampered = await handleTadRequest(signedRequest(body(), { tamper: true }), store, publicKey);
    assert.equal(tampered.status, 401);
  });

  it("rejects a replayed timestamp and forbidden summary text", () => {
    const versions = new Set(["tad-14.3.13"]);
    const stale = parseSummaryBody(body({ generatedAt: "2020-01-01T00:00:00.000Z" }), versions);
    assert.equal(stale.ok, false);
    const dashed = parseSummaryBody(
      body({ items: [{ section: "standard", text: "Text mit Gedankenstrich \u2014 hier.", commentCount: 1, inputHash: "h" }] }),
      versions,
    );
    assert.equal(dashed.ok, false);
    const linked = parseSummaryBody(
      body({ items: [{ section: "standard", text: "Siehe https://example.test", commentCount: 1, inputHash: "h" }] }),
      versions,
    );
    assert.equal(linked.ok, false);
    const marked = parseSummaryBody(
      body({ items: [{ section: "standard", text: "Text mit <b>Markup</b>", commentCount: 1, inputHash: "h" }] }),
      versions,
    );
    assert.equal(marked.ok, false);
    const criterion = parseSummaryBody(
      body({ items: [{ section: "c5", text: "Einzelkriterium.", commentCount: 1, inputHash: "h" }] }),
      versions,
    );
    assert.equal(criterion.ok, false);
  });

  it("upserts summaries and reads them in config order with general last", async () => {
    const first = await handleTadRequest(signedRequest(body()), store, publicKey);
    assert.equal(first.status, 200);
    const updated = await handleTadRequest(
      signedRequest(
        body({
          items: [{ section: "standard", text: "Neue Zusammenfassung zu Standardsituationen.", commentCount: 3, inputHash: "hash-standard-2" }],
        }),
      ),
      store,
      publicKey,
    );
    assert.equal(updated.status, 200);

    const read = await handleTadRequest(
      new Request("http://localhost/api/tad?op=summaries&version=tad-14.3.13&lang=de", {
        headers: { origin: "https://tadtracker.org", "x-forwarded-for": "203.0.113.45" },
      }),
      store,
      publicKey,
    );
    assert.equal(read.status, 200);
    assert.equal(read.headers.get("cache-control"), "public, max-age=300");
    assert.equal(read.headers.get("access-control-allow-origin"), "https://tadtracker.org");
    const payload = (await read.json()) as {
      summaries: { section: string; text: string; commentCount: number; model: string; generatedAt: string }[];
    };
    assert.deepEqual(
      payload.summaries.map((item) => item.section),
      ["standard", "general"],
    );
    assert.equal(payload.summaries[0]?.text, "Neue Zusammenfassung zu Standardsituationen.");
    assert.equal(payload.summaries[0]?.commentCount, 3);
    assert.equal(payload.summaries[1]?.section, "general");
    assert.deepEqual(SECTION_IDS, ["standard", "exception", "overall"]);

    const empty = await handleTadRequest(
      new Request("http://localhost/api/tad?op=summaries&version=tad-14.3.13&lang=en", {
        headers: { "x-forwarded-for": "203.0.113.46" },
      }),
      store,
      publicKey,
    );
    assert.deepEqual(await empty.json(), { summaries: [] });

    const dutchWrite = await handleTadRequest(
      signedRequest(body({ lang: "nl", items: [{ section: "general", text: "Nederlandse samenvatting.", commentCount: 1, inputHash: "hash-nl" }] })),
      store,
      publicKey,
    );
    assert.equal(dutchWrite.status, 200);
    const dutchRead = await handleTadRequest(
      new Request("http://localhost/api/tad?op=summaries&version=tad-14.3.13&lang=nl", {
        headers: { "x-forwarded-for": "203.0.113.48" },
      }),
      store,
      publicKey,
    );
    assert.equal(dutchRead.status, 200);
    const dutchBody = (await dutchRead.json()) as { summaries: { section: string; text: string }[] };
    assert.equal(dutchBody.summaries[0]?.text, "Nederlandse samenvatting.");

    const ordered = await handleTadRequest(
      signedRequest(
        body({
          items: [
            { section: "overall", text: "Gesamtwertungen.", commentCount: 1, inputHash: "hash-overall" },
            { section: "exception", text: "Ausnahmesituationen.", commentCount: 1, inputHash: "hash-exception" },
            { section: "standard", text: "Standardsituationen.", commentCount: 1, inputHash: "hash-standard-3" },
            { section: "general", text: "Allgemeine Zusammenfassung.", commentCount: 2, inputHash: "hash-general" },
          ],
        }),
      ),
      store,
      publicKey,
    );
    assert.equal(ordered.status, 200);
    const orderedRead = await handleTadRequest(
      new Request("http://localhost/api/tad?op=summaries&version=tad-14.3.13&lang=de", {
        headers: { "x-forwarded-for": "203.0.113.47" },
      }),
      store,
      publicKey,
    );
    const orderedPayload = (await orderedRead.json()) as { summaries: { section: string }[] };
    assert.deepEqual(
      orderedPayload.summaries.map((item) => item.section),
      ["standard", "exception", "overall", "general"],
    );

    const rejected = await handleTadRequest(
      signedRequest(body({ items: [{ section: "c5", text: "Einzelkriterium.", commentCount: 1, inputHash: "h" }] })),
      store,
      publicKey,
    );
    assert.equal(rejected.status, 400);
  });
});
