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
  generalComment: "",
  recoveryHash: null,
  ratings: {},
  createdAt: "2026-12-27T08:00:00.000Z",
  updatedAt: "2026-12-27T08:00:00.000Z",
};

describe("TAD notify hook", () => {
  it("signs the timestamp and raw body with X-Tad-Signature", async () => {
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
      const payload = JSON.parse(calls[0]!.body) as {
        generalComment?: string;
        criteria?: { id: string; label?: string; comment?: string }[];
      };
      assert.equal(payload.generalComment, "");
      assert.equal(calls[0]!.body.indexOf("generalComment") < calls[0]!.body.indexOf("criteria"), true);
      assert.equal(payload.criteria?.every((item) => item.label === undefined), true);
      assert.equal(payload.criteria?.every((item) => item.comment === undefined), true);
      assert.equal(Buffer.byteLength(calls[0]!.body) < 4096, true);
    } finally {
      globalThis.fetch = original;
      if (previousUrl === undefined) delete process.env.TAD_NOTIFY_URL;
      else process.env.TAD_NOTIFY_URL = previousUrl;
      if (previousSecret === undefined) delete process.env.TAD_NOTIFY_SECRET;
      else process.env.TAD_NOTIFY_SECRET = previousSecret;
    }
  });

  it("posts to the configured notification URL", async () => {
    const previousUrl = process.env.TAD_NOTIFY_URL;
    const previousSecret = process.env.TAD_NOTIFY_SECRET;
    process.env.TAD_NOTIFY_URL = "https://example.test/configured-hook";
    process.env.TAD_NOTIFY_SECRET = "test-secret";
    const calls: string[] = [];
    const original = globalThis.fetch;
    globalThis.fetch = (async (url) => {
      calls.push(String(url));
      return new Response(null, { status: 204 });
    }) as typeof fetch;
    try {
      await notifyVote(vote, "new");
      assert.deepEqual(calls, ["https://example.test/configured-hook"]);
    } finally {
      globalThis.fetch = original;
      if (previousUrl === undefined) delete process.env.TAD_NOTIFY_URL;
      else process.env.TAD_NOTIFY_URL = previousUrl;
      if (previousSecret === undefined) delete process.env.TAD_NOTIFY_SECRET;
      else process.env.TAD_NOTIFY_SECRET = previousSecret;
    }
  });

  it("skips notifying when the notification URL is unset", async () => {
    const previousUrl = process.env.TAD_NOTIFY_URL;
    delete process.env.TAD_NOTIFY_URL;
    const original = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      return new Response(null, { status: 204 });
    }) as typeof fetch;
    try {
      await notifyVote(vote, "new");
      assert.equal(calls, 0);
    } finally {
      globalThis.fetch = original;
      if (previousUrl === undefined) delete process.env.TAD_NOTIFY_URL;
      else process.env.TAD_NOTIFY_URL = previousUrl;
    }
  });

  it("does not notify for a demo device", async () => {
    const previousUrl = process.env.TAD_NOTIFY_URL;
    process.env.TAD_NOTIFY_URL = "https://example.test/hook";
    const original = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = (async () => {
      calls += 1;
      return new Response(null, { status: 204 });
    }) as typeof fetch;
    try {
      await notifyVote({ ...vote, deviceId: "demo-it-general-0001", generalComment: "Nur Test." }, "new");
      assert.equal(calls, 0);
    } finally {
      globalThis.fetch = original;
      if (previousUrl === undefined) delete process.env.TAD_NOTIFY_URL;
      else process.env.TAD_NOTIFY_URL = previousUrl;
    }
  });
});
