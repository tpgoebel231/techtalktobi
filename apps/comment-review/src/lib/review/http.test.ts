import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { after, beforeEach, describe, it } from "node:test";
import { handleReviewRequest, setReviewSleep } from "./http.server.ts";
import { setWebhookFetch } from "./webhook.ts";
import { freshStore, sampleBatch } from "./test-helpers.ts";
import type { ReviewStore } from "./store.server.ts";
import type { PGlite } from "@electric-sql/pglite";

const keys = generateKeyPairSync("ed25519");
const publicKey = keys.publicKey.export({ type: "spki", format: "pem" }).toString();
const PASSWORD = "review-pass-1";
const ADMIN = "admin-key-16chars";

function request(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {},
): Request {
  return new Request(`http://localhost${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": "203.0.113.10",
      origin: "https://techtalktobi.com",
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function adminRequest(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Request {
  return new Request(`http://localhost${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${ADMIN}`,
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

describe("comment-review API", () => {
  let db: PGlite;
  let store: ReviewStore;
  let token = "";

  beforeEach(async () => {
    if (db) await db.close();
    ({ db, store } = await freshStore());
    await store.setPassword(PASSWORD);
    await store.setAdminKey(ADMIN);
    setReviewSleep(async () => undefined);
    setWebhookFetch(null);
    token = "";
  });

  after(async () => {
    if (db) await db.close();
  });

  async function login(password = PASSWORD) {
    const response = await handleReviewRequest(request("POST", "/api/login", { password }), store, publicKey);
    const body = (await response.json()) as { token?: string; expires_at?: string; error?: string };
    return { response, body };
  }

  it("returns the legacy health payload", async () => {
    const response = await handleReviewRequest(new Request("http://localhost/api/health"), store, publicKey);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true, service: "techtalktobi-review" });
  });

  it("rejects a wrong password and issues a session token for the right one", async () => {
    const bad = await login("nope");
    assert.equal(bad.response.status, 401);
    assert.equal(bad.body.error, "wrong password");
    assert.equal(bad.response.headers.get("access-control-allow-origin"), "https://techtalktobi.com");

    const good = await login();
    assert.equal(good.response.status, 200);
    assert.equal(typeof good.body.token, "string");
    assert.equal(typeof good.body.expires_at, "string");
    token = good.body.token ?? "";

    const review = await handleReviewRequest(
      request("GET", "/api/review", undefined, { authorization: `Bearer ${token}` }),
      store,
      publicKey,
    );
    assert.equal(review.status, 200);
    assert.deepEqual(await review.json(), { batches: [], batch: null, decisions: [] });
  });

  it("rejects a missing or foreign origin on browser endpoints", async () => {
    const foreign = await handleReviewRequest(
      request("POST", "/api/login", { password: PASSWORD }, { origin: "https://evil.example" }),
      store,
      publicKey,
    );
    assert.equal(foreign.status, 403);
    assert.deepEqual(await foreign.json(), { error: "origin not allowed" });

    const preflight = await handleReviewRequest(
      request("OPTIONS", "/api/login", undefined, { origin: "https://www.techtalktobi.com" }),
      store,
      publicKey,
    );
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("access-control-allow-origin"), "https://www.techtalktobi.com");
  });

  it("rate limits login attempts per IP", async () => {
    for (let i = 0; i < 8; i += 1) {
      const attempt = await login("wrong");
      assert.equal(attempt.response.status, 401);
    }
    const locked = await login("wrong");
    assert.equal(locked.response.status, 429);
    assert.equal(locked.body.error, "too many attempts, try again in 15 minutes");

    const unlock = await handleReviewRequest(adminRequest("POST", "/api/admin/unlock"), store, publicKey);
    assert.equal(unlock.status, 200);
    const unlocked = (await unlock.json()) as { ok: boolean; cleared: number };
    assert.equal(unlocked.ok, true);
    assert.ok(unlocked.cleared >= 8);

    const after = await login();
    assert.equal(after.response.status, 200);
  });

  it("does not lock a different client IP when one address is locked out", async () => {
    for (let i = 0; i < 8; i += 1) {
      const attempt = await handleReviewRequest(
        request("POST", "/api/login", { password: "wrong" }, { "x-forwarded-for": "203.0.113.10" }),
        store,
        publicKey,
      );
      assert.equal(attempt.status, 401);
    }
    const locked = await handleReviewRequest(
      request("POST", "/api/login", { password: "wrong" }, { "x-forwarded-for": "203.0.113.10" }),
      store,
      publicKey,
    );
    assert.equal(locked.status, 429);

    const other = await handleReviewRequest(
      request("POST", "/api/login", { password: PASSWORD }, { "x-forwarded-for": "198.51.100.20" }),
      store,
      publicKey,
    );
    assert.equal(other.status, 200);
  });

  it("keys the login lockout on the proxy-appended right-most hop", async () => {
    for (let i = 0; i < 8; i += 1) {
      const attempt = await handleReviewRequest(
        request("POST", "/api/login", { password: "wrong" }, { "x-forwarded-for": "198.51.100.9, 203.0.113.10" }),
        store,
        publicKey,
      );
      assert.equal(attempt.status, 401);
    }
    const spoofed = await handleReviewRequest(
      request("POST", "/api/login", { password: PASSWORD }, { "x-forwarded-for": "1.2.3.4, 203.0.113.10" }),
      store,
      publicKey,
    );
    assert.equal(spoofed.status, 429);
  });

  it("still applies a high global ceiling across many client IPs", async () => {
    const secret = await store.ensureSessionSecret();
    const { ipHash } = await import("./crypto.ts");
    for (let i = 0; i < 200; i += 1) {
      await store.recordLoginFailure(ipHash(`198.51.100.${i}`, secret));
    }
    const blocked = await handleReviewRequest(
      request("POST", "/api/login", { password: PASSWORD }, { "x-forwarded-for": "203.0.113.200" }),
      store,
      publicKey,
    );
    assert.equal(blocked.status, 429);
  });

  it("backs off failed logins with a growing delay", async () => {
    const delays: number[] = [];
    setReviewSleep(async (ms) => {
      delays.push(ms);
    });
    await login("wrong");
    await login("wrong");
    await login("wrong");
    assert.deepEqual(delays, [800, 1600, 3200]);
  });

  it("requires a session for review and decisions", async () => {
    const review = await handleReviewRequest(request("GET", "/api/review"), store, publicKey);
    assert.equal(review.status, 401);
    assert.deepEqual(await review.json(), { error: "unauthorized" });
  });

  it("pushes a batch, saves decisions, and returns the legacy review payload", async () => {
    const pushed = await handleReviewRequest(adminRequest("POST", "/api/admin/batch", sampleBatch), store, publicKey);
    assert.equal(pushed.status, 200);
    assert.deepEqual(await pushed.json(), {
      ok: true,
      batch_id: sampleBatch.batch_id,
      videos: 1,
      comments: 2,
    });

    const listed = await handleReviewRequest(adminRequest("GET", "/api/admin/batch"), store, publicKey);
    const listedBody = (await listed.json()) as { batches: { batch_id: string }[] };
    assert.equal(listedBody.batches[0]?.batch_id, sampleBatch.batch_id);

    const session = await login();
    token = session.body.token ?? "";
    const review = await handleReviewRequest(
      request("GET", `/api/review?batch_id=${sampleBatch.batch_id}`, undefined, { authorization: `Bearer ${token}` }),
      store,
      publicKey,
    );
    assert.equal(review.status, 200);
    const reviewBody = (await review.json()) as { batch: { batch_id: string }; decisions: unknown[] };
    assert.equal(reviewBody.batch.batch_id, sampleBatch.batch_id);
    assert.deepEqual(reviewBody.decisions, []);

    const saved = await handleReviewRequest(
      request(
        "POST",
        "/api/decisions",
        {
          batch_id: sampleBatch.batch_id,
          decisions: [{ comment_id: "test-c1", action: "post", reply_text: "Edited", like: true, heart: false }],
        },
        { authorization: `Bearer ${token}` },
      ),
      store,
      publicKey,
    );
    assert.equal(saved.status, 200);
    const savedBody = (await saved.json()) as { saved: number; decisions: { comment_id: string; like: boolean }[] };
    assert.equal(savedBody.saved, 1);
    assert.equal(savedBody.decisions[0]?.comment_id, "test-c1");
    assert.equal(savedBody.decisions[0]?.like, true);

    const pulled = await handleReviewRequest(
      adminRequest("GET", `/api/admin/decisions?batch_id=${sampleBatch.batch_id}`),
      store,
      publicKey,
    );
    const pulledBody = (await pulled.json()) as { total_comments: number; decisions: { reply_text: string }[] };
    assert.equal(pulledBody.total_comments, 2);
    assert.equal(pulledBody.decisions[0]?.reply_text, "Edited");
  });

  it("refuses admin calls from a browser origin and without the admin key", async () => {
    const browser = await handleReviewRequest(
      adminRequest("GET", "/api/admin/batch", undefined, { origin: "https://techtalktobi.com" }),
      store,
      publicKey,
    );
    assert.equal(browser.status, 403);
    assert.deepEqual(await browser.json(), { error: "admin endpoints are not for browsers" });

    const missing = await handleReviewRequest(new Request("http://localhost/api/admin/batch"), store, publicKey);
    assert.equal(missing.status, 401);
  });

  it("keeps decisions when the same batch is pushed again, and deletes both together", async () => {
    await handleReviewRequest(adminRequest("POST", "/api/admin/batch", sampleBatch), store, publicKey);
    const session = await login();
    await handleReviewRequest(
      request(
        "POST",
        "/api/decisions",
        { batch_id: sampleBatch.batch_id, decisions: [{ comment_id: "test-c2", action: "skip" }] },
        { authorization: `Bearer ${session.body.token}` },
      ),
      store,
      publicKey,
    );
    await handleReviewRequest(adminRequest("POST", "/api/admin/batch", sampleBatch), store, publicKey);
    const pulled = await handleReviewRequest(
      adminRequest("GET", `/api/admin/decisions?batch_id=${sampleBatch.batch_id}`),
      store,
      publicKey,
    );
    const body = (await pulled.json()) as { decisions: unknown[] };
    assert.equal(body.decisions.length, 1);

    const deleted = await handleReviewRequest(
      adminRequest("DELETE", `/api/admin/batch?batch_id=${sampleBatch.batch_id}`),
      store,
      publicKey,
    );
    assert.equal(deleted.status, 200);
    const deletedBody = (await deleted.json()) as { ok: boolean; deleted_objects: number };
    assert.equal(deletedBody.ok, true);
    assert.ok(deletedBody.deleted_objects >= 2);
  });

  it("sends the submit webhook with the legacy payload and headers", async () => {
    const calls: { url: string; headers: Record<string, string>; body: unknown }[] = [];
    setWebhookFetch(async (url, init) => {
      calls.push({
        url: String(url),
        headers: init?.headers as Record<string, string>,
        body: JSON.parse(String(init?.body)),
      });
      return new Response(null, { status: 204 });
    });
    await store.setWebhook({ url: "https://hooks.example/review", key: "hook-secret", keyHeader: "" });
    await handleReviewRequest(adminRequest("POST", "/api/admin/batch", sampleBatch), store, publicKey);
    const session = await login();
    const saved = await handleReviewRequest(
      request(
        "POST",
        "/api/decisions",
        { batch_id: sampleBatch.batch_id, decisions: [{ comment_id: "test-c1", action: "skip" }] },
        { authorization: `Bearer ${session.body.token}` },
      ),
      store,
      publicKey,
    );
    assert.equal(saved.status, 200);
    assert.equal(calls.length, 1);
    assert.equal(calls[0]?.url, "https://hooks.example/review");
    assert.equal(calls[0]?.headers.Authorization, "Bearer hook-secret");
    assert.equal(calls[0]?.headers["X-Webhook-Key"], "hook-secret");
    const payload = calls[0]?.body as { batch_id: string; count: number; comment_ids: string[] };
    assert.equal(payload.batch_id, sampleBatch.batch_id);
    assert.equal(payload.count, 1);
    assert.deepEqual(payload.comment_ids, ["test-c1"]);

    const testHook = await handleReviewRequest(adminRequest("POST", "/api/admin/test-webhook"), store, publicKey);
    assert.deepEqual(await testHook.json(), { status: 204 });
  });

  it("accepts a signed config op and rejects a tampered body", async () => {
    const payload = {
      op: "set-password",
      issued_at: new Date().toISOString(),
      password: "another-pass",
    };
    const raw = JSON.stringify(payload);
    const signature = sign(null, Buffer.from(raw, "utf8"), keys.privateKey).toString("base64");
    const ok = await handleReviewRequest(
      new Request("http://localhost/api/admin/config", {
        method: "POST",
        headers: { "content-type": "application/json", "x-comment-review-signature": signature },
        body: raw,
      }),
      store,
      publicKey,
    );
    assert.equal(ok.status, 200);
    const loginOk = await login("another-pass");
    assert.equal(loginOk.response.status, 200);

    const tampered = await handleReviewRequest(
      new Request("http://localhost/api/admin/config", {
        method: "POST",
        headers: { "content-type": "application/json", "x-comment-review-signature": signature },
        body: `${raw} `,
      }),
      store,
      publicKey,
    );
    assert.equal(tampered.status, 401);
  });
});
