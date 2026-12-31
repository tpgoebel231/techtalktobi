import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { after, beforeEach, describe, it } from "node:test";
import { closeDb } from "../db.ts";
import { CRITERION_IDS } from "./catalog.ts";
import { handleTadRequest, resetTadRateLimit } from "./http.server.ts";
import { createMemoryTadStore, type TadStore } from "./store.server.ts";

function ratings() {
  return Object.fromEntries(
    CRITERION_IDS.map((id, index) => [id, { score: index === CRITERION_IDS.length - 1 ? 8 : 7, comment: "" }]),
  );
}

function request(url: string, body: unknown, ip = "203.0.113.80") {
  return new Request(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "https://tadtracker.org",
      "x-forwarded-for": ip,
    },
    body: JSON.stringify(body),
  });
}

describe("TAD email code", () => {
  let store: TadStore;
  const previousUrl = process.env.TAD_NOTIFY_URL;
  const previousSecret = process.env.TAD_NOTIFY_SECRET;
  const originalFetch = globalThis.fetch;

  beforeEach(async () => {
    store = createMemoryTadStore();
    await resetTadRateLimit();
    process.env.TAD_NOTIFY_URL = "https://example.test/hook";
    process.env.TAD_NOTIFY_SECRET = "test-secret";
  });

  after(async () => {
    globalThis.fetch = originalFetch;
    if (previousUrl === undefined) delete process.env.TAD_NOTIFY_URL;
    else process.env.TAD_NOTIFY_URL = previousUrl;
    if (previousSecret === undefined) delete process.env.TAD_NOTIFY_SECRET;
    else process.env.TAD_NOTIFY_SECRET = previousSecret;
    await closeDb();
  });

  it("rejects a bad email and does not reveal a missing device", async () => {
    const calls: string[] = [];
    globalThis.fetch = (async (_url, init) => {
      calls.push(String(init?.body ?? ""));
      return new Response(null, { status: 204 });
    }) as typeof fetch;

    const bad = await handleTadRequest(
      request("http://localhost/api/tad?op=emailcode", {
        email: "not-an-email",
        lang: "de",
        deviceId: "device_aaaaaaaaaaaa",
        version: "tad-14.3.13",
        optInVersion: false,
        optInWeekly: true,
      }),
      store,
    );
    assert.equal(bad.status, 400);

    const missing = await handleTadRequest(
      request("http://localhost/api/tad?op=emailcode", {
        email: "rider@example.com",
        lang: "nl",
        deviceId: "device_aaaaaaaaaaaa",
        version: "tad-14.3.13",
        optInVersion: true,
        optInWeekly: false,
      }),
      store,
    );
    assert.equal(missing.status, 404);
    assert.equal(((await missing.json()) as { error: string }).error, "code_not_found");
    assert.equal(calls.length, 0);
  });

  it("emails the same recovery code the vote response issued", async () => {
    const calls: { headers: Headers; body: string }[] = [];
    globalThis.fetch = (async (_url, init) => {
      calls.push({ headers: new Headers(init?.headers), body: String(init?.body ?? "") });
      return new Response(null, { status: 204 });
    }) as typeof fetch;

    const saved = await handleTadRequest(
      request("http://localhost/api/tad", {
        deviceId: "device_emailcode0001",
        versionId: "tad-14.3.13",
        country: "DE",
        region: "Bayern",
        road: "autobahn",
        unsupervised: "nein",
        generalComment: "",
        ratings: ratings(),
      }),
      store,
    );
    assert.equal(saved.status, 201);
    const created = (await saved.json()) as { recoveryCode: string };
    const voteBody = JSON.parse(calls[0]?.body ?? "{}") as { type?: string };
    assert.equal(voteBody.type, undefined);
    assert.equal(calls[0]?.headers.get("x-tad-event"), "vote.saved");

    const mailed = await handleTadRequest(
      request("http://localhost/api/tad?op=emailcode", {
        email: "Rider@Example.com",
        lang: "en",
        deviceId: "device_emailcode0001",
        version: "tad-14.3.13",
        optInVersion: true,
        optInWeekly: false,
      }),
      store,
    );
    assert.equal(mailed.status, 200);
    assert.deepEqual(await mailed.json(), { ok: true });
    assert.equal(calls.length, 2);
    const payload = JSON.parse(calls[1]?.body ?? "{}") as {
      type: string;
      email: string;
      lang: string;
      code: string;
      optInVersion: boolean;
      optInWeekly: boolean;
      requestedAt: string;
    };
    assert.equal(payload.type, "emailcode");
    assert.equal(payload.email, "rider@example.com");
    assert.equal(payload.lang, "en");
    assert.equal(payload.code, created.recoveryCode);
    assert.equal(payload.optInVersion, true);
    assert.equal(payload.optInWeekly, false);
    assert.equal(Number.isNaN(Date.parse(payload.requestedAt)), false);
    const header = calls[1]?.headers.get("x-tad-signature") ?? "";
    const match = /^t=(\d+),v1=([0-9a-f]+)$/.exec(header);
    assert.ok(match);
    const expected = createHmac("sha256", "test-secret").update(`${match[1]}.${calls[1]!.body}`).digest("hex");
    assert.equal(match[2], expected);
    assert.equal(calls[1]?.headers.get("x-tad-event"), "emailcode");
  });

  it("rate limits email-code requests per email", async () => {
    globalThis.fetch = (async () => new Response(null, { status: 204 })) as typeof fetch;
    const body = {
      email: "limit@example.com",
      lang: "de",
      deviceId: "device_emaillimit001",
      version: "tad-14.3.13",
      optInVersion: false,
      optInWeekly: false,
    };
    for (let index = 0; index < 3; index += 1) {
      const response = await handleTadRequest(
        request("http://localhost/api/tad?op=emailcode", body, `203.0.113.${90 + index}`),
        store,
      );
      assert.equal(response.status, 404);
    }
    const blocked = await handleTadRequest(
      request("http://localhost/api/tad?op=emailcode", body, "203.0.113.99"),
      store,
    );
    assert.equal(blocked.status, 429);
  });

  it("emails a code looked up by the recovery code and reports a failed forward", async () => {
    const calls: string[] = [];
    globalThis.fetch = (async (_url, init) => {
      calls.push(String(init?.body ?? ""));
      return new Response(null, { status: 204 });
    }) as typeof fetch;
    const issued = await handleTadRequest(
      request(
        "http://localhost/api/tad?op=code",
        { deviceId: "device_emailbycode01", version: "tad-14.3.13", lang: "de" },
        "203.0.113.170",
      ),
      store,
    );
    const code = ((await issued.json()) as { code: string }).code;
    const mailed = await handleTadRequest(
      request(
        "http://localhost/api/tad?op=emailcode",
        {
          email: "bycode@example.com",
          lang: "de",
          code,
          version: "tad-14.3.13",
          optInVersion: false,
          optInWeekly: false,
        },
        "203.0.113.171",
      ),
      store,
    );
    assert.equal(mailed.status, 200);
    assert.equal(JSON.parse(calls[0] ?? "{}").code, code);

    globalThis.fetch = (async () => new Response(null, { status: 500 })) as typeof fetch;
    const failed = await handleTadRequest(
      request(
        "http://localhost/api/tad?op=emailcode",
        {
          email: "fail@example.com",
          lang: "de",
          deviceId: "device_emailbycode01",
          version: "tad-14.3.13",
          optInVersion: false,
          optInWeekly: false,
        },
        "203.0.113.172",
      ),
      store,
    );
    assert.equal(failed.status, 502);
    assert.equal(((await failed.json()) as { error: string }).error, "notify_failed");
  });

  it("allows more than three email-code requests from one shared address", async () => {
    globalThis.fetch = (async () => new Response(null, { status: 204 })) as typeof fetch;
    for (let index = 0; index < 4; index += 1) {
      const response = await handleTadRequest(
        request(
          "http://localhost/api/tad?op=emailcode",
          {
            email: `shared${index}@example.com`,
            lang: "de",
            deviceId: `device_sharedmail0${index}`,
            version: "tad-14.3.13",
            optInVersion: false,
            optInWeekly: false,
          },
          "203.0.113.180",
        ),
        store,
      );
      assert.equal(response.status, 404);
    }
  });

  it("issues one pending code per device and version and the first vote adopts it", async () => {
    const body = { deviceId: "device_pendingcode01", version: "tad-14.3.13", lang: "de" };
    const first = await handleTadRequest(request("http://localhost/api/tad?op=code", body, "203.0.113.140"), store);
    assert.equal(first.status, 200);
    const issued = (await first.json()) as { code: string; version: string; pending: boolean };
    assert.match(issued.code, /^TAD-/);
    assert.equal(issued.pending, true);
    const second = await handleTadRequest(request("http://localhost/api/tad?op=code", body, "203.0.113.140"), store);
    assert.deepEqual(await second.json(), issued);

    const saved = await handleTadRequest(
      request(
        "http://localhost/api/tad",
        {
          deviceId: "device_pendingcode01",
          versionId: "tad-14.3.13",
          country: "DE",
          region: "Bayern",
          road: "autobahn",
          unsupervised: "nein",
          ratings: ratings(),
        },
        "203.0.113.141",
      ),
      store,
    );
    assert.equal(saved.status, 201);
    assert.equal(((await saved.json()) as { recoveryCode: string }).recoveryCode, issued.code);

    const again = await handleTadRequest(request("http://localhost/api/tad?op=code", body, "203.0.113.142"), store);
    const shown = (await again.json()) as { code: string; pending: boolean };
    assert.equal(shown.code, issued.code);
    assert.equal(shown.pending, false);
  });

  it("replaces a pending code after 30 days", async () => {
    const body = { deviceId: "device_expiredcode01", version: "tad-14.3.13", lang: "en" };
    const first = await handleTadRequest(request("http://localhost/api/tad?op=code", body, "203.0.113.160"), store);
    const issued = (await first.json()) as { code: string };
    const pending = await store.findPendingCode("device_expiredcode01", "tad-14.3.13");
    assert.ok(pending);
    await store.deletePendingCode("device_expiredcode01", "tad-14.3.13");
    await store.insertPendingCode({
      ...pending,
      createdAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000).toISOString(),
    });
    const next = await handleTadRequest(request("http://localhost/api/tad?op=code", body, "203.0.113.161"), store);
    const replaced = (await next.json()) as { code: string; pending: boolean };
    assert.equal(replaced.pending, true);
    assert.notEqual(replaced.code, issued.code);
  });

  it("returns code_not_emailable for a legacy hash-only code", async () => {
    const saved = await handleTadRequest(
      request(
        "http://localhost/api/tad",
        {
          deviceId: "device_legacycode001",
          versionId: "tad-14.3.13",
          country: "DE",
          region: "Bayern",
          road: "autobahn",
          unsupervised: "nein",
          ratings: ratings(),
        },
        "203.0.113.150",
      ),
      store,
    );
    assert.equal(saved.status, 201);
    const vote = await store.findVote("device_legacycode001", "tad-14.3.13");
    assert.ok(vote?.recoveryHash);
    await store.setRecoveryHash(vote.id, vote.recoveryHash, null);
    const mailed = await handleTadRequest(
      request("http://localhost/api/tad?op=emailcode", {
        email: "legacy@example.com",
        lang: "de",
        deviceId: "device_legacycode001",
        version: "tad-14.3.13",
        optInVersion: false,
        optInWeekly: false,
      }),
      store,
    );
    assert.equal(mailed.status, 409);
    assert.equal(((await mailed.json()) as { error: string }).error, "code_not_emailable");
  });
});
