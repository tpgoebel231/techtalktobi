import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { describe, it } from "node:test";
import { notifyCheck, notifyVote } from "./notify.server.ts";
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
  it("signs the raw body with X-Hub-Signature-256 and does not throw", async () => {
    const previousUrl = process.env.TAD_NOTIFY_URL;
    const previousSecret = process.env.TAD_NOTIFY_SECRET;
    const previousKey = process.env.TAD_NOTIFY_KEY;
    process.env.TAD_NOTIFY_URL = "https://example.test/hook";
    process.env.TAD_NOTIFY_SECRET = "test-secret";
    delete process.env.TAD_NOTIFY_KEY;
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
      assert.equal(calls[0]?.headers.get("x-tad-event"), "vote.created");
      const expected = createHmac("sha256", "test-secret").update(calls[0]!.body).digest("hex");
      assert.equal(calls[0]?.headers.get("x-hub-signature-256"), `sha256=${expected}`);
      assert.equal(calls[0]?.headers.get("x-tad-signature"), null);
      const check = notifyCheck();
      assert.equal(check.urlSet, true);
      assert.equal(check.secretSet, true);
      assert.equal(check.urlHost, "example.test");
      assert.equal(check.secretSha256First12, createHash("sha256").update("test-secret").digest("hex").slice(0, 12));
      assert.equal(check.keySet, false);
      assert.equal(check.signingWith, "TAD_NOTIFY_SECRET");
      assert.equal(JSON.stringify(check).includes("test-secret"), false);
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

  it("signs with TAD_NOTIFY_KEY when that value is set", async () => {
    const previousUrl = process.env.TAD_NOTIFY_URL;
    const previousSecret = process.env.TAD_NOTIFY_SECRET;
    const previousKey = process.env.TAD_NOTIFY_KEY;
    process.env.TAD_NOTIFY_URL = "https://example.test/hook";
    process.env.TAD_NOTIFY_SECRET = "old-secret";
    process.env.TAD_NOTIFY_KEY = "new-key";
    const calls: { headers: Headers; body: string }[] = [];
    const original = globalThis.fetch;
    globalThis.fetch = (async (_url, init) => {
      calls.push({ headers: new Headers(init?.headers), body: String(init?.body ?? "") });
      return new Response(null, { status: 204 });
    }) as typeof fetch;
    try {
      await notifyVote(vote, "new");
      const expected = createHmac("sha256", "new-key").update(calls[0]!.body).digest("hex");
      assert.equal(calls[0]?.headers.get("x-hub-signature-256"), `sha256=${expected}`);
      const check = notifyCheck();
      assert.equal(check.keySet, true);
      assert.equal(check.signingWith, "TAD_NOTIFY_KEY");
      assert.equal(check.keySha256First12, createHash("sha256").update("new-key").digest("hex").slice(0, 12));
      assert.equal(JSON.stringify(check).includes("new-key"), false);
      assert.equal(JSON.stringify(check).includes("old-secret"), false);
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
});
