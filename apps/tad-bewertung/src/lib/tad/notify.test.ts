import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { describe, it } from "node:test";
import { notifyVote } from "./notify.server.ts";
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
    process.env.TAD_NOTIFY_URL = "https://example.test/hook";
    process.env.TAD_NOTIFY_SECRET = "test-secret";
    const calls: { headers: Headers; body: string }[] = [];
    const original = globalThis.fetch;
    globalThis.fetch = (async (_url, init) => {
      calls.push({ headers: new Headers(init?.headers), body: String(init?.body ?? "") });
      return new Response(null, { status: 204 });
    }) as typeof fetch;
    try {
      notifyVote(vote, "new");
      await new Promise((resolve) => setTimeout(resolve, 20));
      assert.equal(calls.length, 1);
      assert.equal(calls[0]?.headers.get("content-type"), "application/json");
      assert.equal(calls[0]?.headers.get("x-tad-event"), "vote.created");
      const expected = createHmac("sha256", "test-secret").update(calls[0]!.body).digest("hex");
      assert.equal(calls[0]?.headers.get("x-hub-signature-256"), `sha256=${expected}`);
      assert.equal(calls[0]?.headers.get("x-tad-signature"), null);
    } finally {
      globalThis.fetch = original;
      if (previousUrl === undefined) delete process.env.TAD_NOTIFY_URL;
      else process.env.TAD_NOTIFY_URL = previousUrl;
      if (previousSecret === undefined) delete process.env.TAD_NOTIFY_SECRET;
      else process.env.TAD_NOTIFY_SECRET = previousSecret;
    }
  });
});
