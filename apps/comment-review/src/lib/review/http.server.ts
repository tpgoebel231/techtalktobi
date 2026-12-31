/**
 * HTTP API matching the legacy Vercel comment-review backend.
 *
 *   GET  /api/health
 *   POST /api/login
 *   GET  /api/review[?batch_id=]
 *   POST /api/decisions
 *   GET/POST/DELETE /api/admin/batch
 *   GET  /api/admin/decisions?batch_id=
 *   POST /api/admin/unlock
 *   POST /api/admin/test-webhook
 *   POST /api/admin/import          admin key; legacy Blob JSON files
 *   POST /api/admin/config          Ed25519-signed password / admin key / webhook
 */

import {
  ALLOWED_ORIGINS,
  BODY_BYTES,
  CONFIG_BODY_BYTES,
  CONFIG_REPLAY_MS,
  IMPORT_BODY_BYTES,
  LOGIN_WINDOW_MS,
  MAX_FAILS_GLOBAL,
  MAX_FAILS_PER_IP,
  loginBackoffMs,
  COMMENT_REVIEW_ADMIN_PUBKEY,
  validId,
  verifyConfigSignature,
} from "./config.ts";
import { clientIp } from "./client-ip.ts";
import { bearerToken, ipHash, issueToken, readSession, signatureHash } from "./crypto.ts";
import { normalizeDecision } from "./decision.ts";
import { collectLegacyFiles, importLegacyFiles } from "./import.ts";
import { reviewStoreFromEnv, type ReviewStore } from "./store.server.ts";
import { commentCount, commentIds, validateBatch, type BatchPayload } from "./validate.ts";
import { notifySubmitSaved, postWebhook, webhookConfigured } from "./webhook.ts";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let sleeper = sleep;

export function setReviewSleep(next: ((ms: number) => Promise<void>) | null): void {
  sleeper = next ?? sleep;
}

function allowedOrigin(request: Request): string | null {
  const origin = request.headers.get("origin");
  if (!origin) return null;
  return ALLOWED_ORIGINS.has(origin) ? origin : null;
}

function corsHeaders(request: Request, methods: string): Record<string, string> {
  const origin = allowedOrigin(request);
  const headers: Record<string, string> = { vary: "Origin" };
  if (origin) {
    headers["access-control-allow-origin"] = origin;
    headers["access-control-allow-methods"] = `${methods}, OPTIONS`;
    headers["access-control-allow-headers"] = "Authorization, Content-Type";
    headers["access-control-max-age"] = "600";
  }
  return headers;
}

function json(
  request: Request,
  status: number,
  body: unknown,
  methods: string,
  extra: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "x-robots-tag": "noindex, nofollow",
      "referrer-policy": "no-referrer",
      ...corsHeaders(request, methods),
      ...extra,
    },
  });
}

function corsPreflight(request: Request, methods: string): Response | null {
  const origin = request.headers.get("origin");
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: origin && ALLOWED_ORIGINS.has(origin) ? 204 : 403,
      headers: corsHeaders(request, methods),
    });
  }
  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    return json(request, 403, { error: "origin not allowed" }, methods);
  }
  return null;
}

async function readRaw(request: Request, maxBytes: number): Promise<string> {
  const declared = request.headers.get("content-length");
  if (declared && Number(declared) > maxBytes) {
    throw Object.assign(new Error("too_large"), { status: 413 });
  }
  const text = await request.text();
  if (text.length > maxBytes) {
    throw Object.assign(new Error("too_large"), { status: 413 });
  }
  return text;
}

function parseJson(raw: string): unknown {
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function requireSession(request: Request, store: ReviewStore, methods: string): Promise<Response | null> {
  const secret = await store.ensureSessionSecret();
  const token = bearerToken(request.headers.get("authorization"));
  const session = readSession(token, secret);
  if (!session.ok) return json(request, 401, { error: session.error }, methods);
  return null;
}

async function requireAdmin(request: Request, store: ReviewStore): Promise<Response | null> {
  if (request.headers.get("origin")) {
    return json(request, 403, { error: "admin endpoints are not for browsers" }, "GET");
  }
  const token = bearerToken(request.headers.get("authorization"));
  if (!(await store.checkAdminKey(token))) {
    return json(request, 401, { error: "unauthorized" }, "GET");
  }
  return null;
}

function pathnameOf(request: Request): string {
  const url = new URL(request.url);
  return url.pathname.replace(/\/+$/, "") || "/";
}

export async function handleReviewRequest(
  request: Request,
  store: ReviewStore = reviewStoreFromEnv(),
  publicKey = COMMENT_REVIEW_ADMIN_PUBKEY,
): Promise<Response> {
  const method = request.method.toUpperCase();
  const path = pathnameOf(request);
  const url = new URL(request.url);

  try {
    await store.ensureSessionSecret();

    if (path === "/api/health") {
      if (method !== "GET" && method !== "HEAD") {
        return json(request, 405, { error: "method not allowed" }, "GET");
      }
      return json(request, 200, { ok: true, service: "techtalktobi-review" }, "GET");
    }

    if (path === "/api/login") {
      const blocked = corsPreflight(request, "POST");
      if (blocked) return blocked;
      if (method !== "POST") return json(request, 405, { error: "method not allowed" }, "POST");
      return handleLogin(request, store);
    }

    if (path === "/api/review") {
      const blocked = corsPreflight(request, "GET");
      if (blocked) return blocked;
      if (method !== "GET") return json(request, 405, { error: "method not allowed" }, "GET");
      const unauthorized = await requireSession(request, store, "GET");
      if (unauthorized) return unauthorized;
      const batches = await store.listBatches();
      let id = url.searchParams.get("batch_id") ?? "";
      if (id && !validId(id)) return json(request, 400, { error: "bad batch_id" }, "GET");
      if (!id) id = batches[0]?.batch_id ?? "";
      if (!id) return json(request, 200, { batches: [], batch: null, decisions: [] }, "GET");
      const batch = await store.loadBatch(id);
      if (!batch) return json(request, 404, { error: "batch not found", batches }, "GET");
      const decisions = await store.loadDecisions(id);
      return json(request, 200, { batches: batches.slice(0, 60), batch, decisions }, "GET");
    }

    if (path === "/api/decisions") {
      const blocked = corsPreflight(request, "POST");
      if (blocked) return blocked;
      if (method !== "POST") return json(request, 405, { error: "method not allowed" }, "POST");
      const unauthorized = await requireSession(request, store, "POST");
      if (unauthorized) return unauthorized;
      return handleDecisions(request, store);
    }

    if (path === "/api/admin/batch") {
      const denied = await requireAdmin(request, store);
      if (denied) return denied;
      return handleAdminBatch(request, store, url);
    }

    if (path === "/api/admin/decisions") {
      const denied = await requireAdmin(request, store);
      if (denied) return denied;
      if (method !== "GET") return json(request, 405, { error: "method not allowed" }, "GET");
      const id = url.searchParams.get("batch_id");
      if (!validId(id)) return json(request, 400, { error: "batch_id required" }, "GET");
      const batch = await store.loadBatch(id);
      if (!batch) return json(request, 404, { error: "batch not found" }, "GET");
      const decisions = await store.loadDecisions(id);
      return json(request, 200, { batch_id: id, total_comments: commentCount(batch), decisions }, "GET");
    }

    if (path === "/api/admin/unlock") {
      const denied = await requireAdmin(request, store);
      if (denied) return denied;
      if (method !== "POST") return json(request, 405, { error: "method not allowed" }, "POST");
      const cleared = await store.clearLoginFailures();
      return json(request, 200, { ok: true, cleared }, "POST");
    }

    if (path === "/api/admin/test-webhook") {
      const denied = await requireAdmin(request, store);
      if (denied) return denied;
      if (method !== "POST") return json(request, 405, { error: "method not allowed" }, "POST");
      const webhook = await store.getWebhook();
      if (!webhookConfigured(webhook)) return json(request, 200, { status: "not configured" }, "POST");
      const result = await postWebhook(webhook, {
        batch_id: "test",
        submitted_at: new Date().toISOString(),
        count: 0,
        comment_ids: [],
        test: true,
      });
      return json(request, 200, { status: result.status ?? result.error ?? "error" }, "POST");
    }

    if (path === "/api/admin/import") {
      const denied = await requireAdmin(request, store);
      if (denied) return denied;
      if (method !== "POST") return json(request, 405, { error: "method not allowed" }, "POST");
      const raw = await readRaw(request, IMPORT_BODY_BYTES);
      const files = collectLegacyFiles(parseJson(raw));
      if (!files) return json(request, 400, { error: "expected {files:[{pathname, json}]}" }, "POST");
      const result = await importLegacyFiles(store, files);
      return json(request, 200, result, "POST");
    }

    if (path === "/api/admin/config") {
      if (request.headers.get("origin")) {
        return json(request, 403, { error: "admin endpoints are not for browsers" }, "POST");
      }
      if (method !== "POST") return json(request, 405, { error: "method not allowed" }, "POST");
      return handleConfig(request, store, publicKey);
    }

    return json(request, 404, { error: "not found" }, "GET");
  } catch (error) {
    const status = typeof error === "object" && error && "status" in error ? Number((error as { status: number }).status) : 500;
    if (status === 413) return json(request, 413, { error: "request too large" }, method);
    console.error("comment-review error", error instanceof Error ? error.message : "error");
    return json(request, 500, { error: "server error" }, method);
  }
}

async function handleLogin(request: Request, store: ReviewStore): Promise<Response> {
  const secret = await store.ensureSessionSecret();
  const ip = clientIp(request);
  const hashed = ipHash(ip, secret);
  const since = new Date(Date.now() - LOGIN_WINDOW_MS).toISOString();
  const counts = await store.countRecentFailures(hashed, since);
  if (counts.ip >= MAX_FAILS_PER_IP || counts.global >= MAX_FAILS_GLOBAL) {
    await sleeper(1000);
    return json(request, 429, { error: "too many attempts, try again in 15 minutes" }, "POST");
  }
  const body = parseJson(await readRaw(request, BODY_BYTES));
  const password = body && typeof body === "object" ? (body as { password?: unknown }).password : undefined;
  let ok = false;
  try {
    ok = typeof password === "string" && (await store.checkPassword(password));
  } catch (error) {
    if (error instanceof Error && error.message === "server not configured") {
      return json(request, 500, { error: "server error" }, "POST");
    }
    throw error;
  }
  if (!ok) {
    await store.recordLoginFailure(hashed);
    await sleeper(loginBackoffMs(counts.ip));
    return json(request, 401, { error: "wrong password" }, "POST");
  }
  await store.pruneLoginFailures(since);
  return json(request, 200, issueToken(secret), "POST");
}

async function handleDecisions(request: Request, store: ReviewStore): Promise<Response> {
  const body = parseJson(await readRaw(request, BODY_BYTES));
  const record = body && typeof body === "object" ? (body as Record<string, unknown>) : null;
  if (
    !record ||
    !validId(record.batch_id) ||
    !Array.isArray(record.decisions) ||
    !record.decisions.length ||
    record.decisions.length > 10
  ) {
    return json(request, 400, { error: "expected {batch_id, decisions:[1..10]}" }, "POST");
  }
  const batch = await store.loadBatch(record.batch_id);
  if (!batch) return json(request, 404, { error: "batch not found" }, "POST");
  const ids = commentIds(batch);
  const errs: string[] = [];
  const clean = record.decisions.map((decision, index) =>
    normalizeDecision(decision, record.batch_id as string, ids, index, errs),
  );
  if (errs.length) return json(request, 400, { error: errs.join("; ") }, "POST");
  await store.saveDecisions(record.batch_id, clean);
  const submittedAt = new Date().toISOString();
  const submittedIds = clean.map((decision) => decision.comment_id);
  await store.saveSubmission(record.batch_id, submittedAt, submittedIds);
  await notifySubmitSaved(await store.getWebhook(), {
    batch_id: record.batch_id,
    submitted_at: submittedAt,
    count: clean.length,
    comment_ids: submittedIds,
  });
  return json(request, 200, { saved: clean.length, decisions: clean }, "POST");
}

async function handleAdminBatch(request: Request, store: ReviewStore, url: URL): Promise<Response> {
  const method = request.method.toUpperCase();
  if (method === "GET") {
    return json(request, 200, { batches: await store.listBatches() }, "GET");
  }
  if (method === "POST") {
    const body = parseJson(await readRaw(request, BODY_BYTES));
    const errs = validateBatch(body);
    if (errs.length) return json(request, 400, { error: errs.join("; ") }, "POST");
    const batch = { ...(body as BatchPayload) };
    if (!batch.generated_at) batch.generated_at = new Date().toISOString();
    await store.saveBatch(batch);
    return json(
      request,
      200,
      { ok: true, batch_id: batch.batch_id, videos: batch.videos.length, comments: commentCount(batch) },
      "POST",
    );
  }
  if (method === "DELETE") {
    const id = url.searchParams.get("batch_id");
    if (!validId(id)) return json(request, 400, { error: "batch_id required" }, "DELETE");
    const deleted = await store.deleteBatch(id);
    return json(request, 200, { ok: true, deleted_objects: deleted }, "DELETE");
  }
  return json(request, 405, { error: "method not allowed" }, "GET, POST, DELETE");
}

async function handleConfig(request: Request, store: ReviewStore, publicKey: string): Promise<Response> {
  const raw = await readRaw(request, CONFIG_BODY_BYTES);
  const signature = request.headers.get("x-comment-review-signature");
  if (!verifyConfigSignature(raw, signature, publicKey)) {
    return json(request, 401, { error: "unauthorized" }, "POST");
  }
  const body = parseJson(raw);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json(request, 400, { error: "invalid config body" }, "POST");
  }
  const record = body as Record<string, unknown>;
  if (typeof record.issued_at !== "string") return json(request, 400, { error: "issued_at required" }, "POST");
  const issuedMs = Date.parse(record.issued_at);
  if (!Number.isFinite(issuedMs) || Math.abs(Date.now() - issuedMs) > CONFIG_REPLAY_MS) {
    return json(request, 400, { error: "issued_at invalid" }, "POST");
  }
  if (!(await store.rememberConfigSignature(signatureHash(signature ?? "")))) {
    return json(request, 409, { error: "signature already used" }, "POST");
  }

  const op = record.op;
  if (op === "set-password") {
    if (typeof record.password !== "string" || record.password.length < 8) {
      return json(request, 400, { error: "password must be at least 8 characters" }, "POST");
    }
    await store.setPassword(record.password);
    return json(request, 200, { ok: true, op }, "POST");
  }
  if (op === "set-admin-key") {
    if (typeof record.admin_key !== "string" || record.admin_key.length < 16) {
      return json(request, 400, { error: "admin_key must be at least 16 characters" }, "POST");
    }
    await store.setAdminKey(record.admin_key);
    return json(request, 200, { ok: true, op }, "POST");
  }
  if (op === "set-webhook") {
    const url = typeof record.url === "string" ? record.url.trim() : "";
    const key = typeof record.key === "string" ? record.key : "";
    const keyHeader = typeof record.key_header === "string" ? record.key_header.trim() : "";
    if (!url && !key) {
      await store.setWebhook(null);
      return json(request, 200, { ok: true, op, configured: false }, "POST");
    }
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return json(request, 400, { error: "webhook url invalid" }, "POST");
    }
    if (parsed.protocol !== "https:") return json(request, 400, { error: "webhook url must be https" }, "POST");
    if (!key) return json(request, 400, { error: "webhook key required" }, "POST");
    await store.setWebhook({ url, key, keyHeader });
    return json(request, 200, { ok: true, op, configured: true }, "POST");
  }
  if (op === "rotate-session-secret") {
    await store.rotateSessionSecret();
    return json(request, 200, { ok: true, op }, "POST");
  }
  return json(request, 400, { error: "unknown op" }, "POST");
}
