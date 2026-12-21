/**
 * HTTP API for /api/doodle.
 *
 *   POST   /api/doodle           create
 *   GET    /api/doodle?id=       public poll
 *   PUT    /api/doodle?id=       host replaces name, length, and times
 *   DELETE /api/doodle?id=       host deletes
 *   POST   /api/doodle?id=       add or update a response (body.editToken)
 *
 * The admin token is a Bearer token, never stored in the clear.
 * A response edit token is returned once to that participant.
 */

import { LIMITS, POLL_ID_RE, parseCreateBody, parseVoteBody, type PublicPoll } from "./model.ts";
import {
  DoodleUnavailable,
  doodleStoreFromEnv,
  hashToken,
  newPollId,
  newToken,
  tokenMatches,
  type DoodleStore,
  type StoredPoll,
  type StoredVote,
} from "./store.server.ts";

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-robots-tag": "noindex, nofollow",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
};

type Hit = { at: number };

const buckets = new Map<string, Hit[]>();

export function resetDoodleRateLimit(): void {
  buckets.clear();
}

function allow(key: string, max: number, windowMs: number, now = Date.now()): boolean {
  if (buckets.size > 5000) buckets.clear();
  const fresh = (buckets.get(key) ?? []).filter((hit) => now - hit.at < windowMs);
  if (fresh.length >= max) {
    buckets.set(key, fresh);
    return false;
  }
  fresh.push({ at: now });
  buckets.set(key, fresh);
  return true;
}

function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  const raw = forwarded ? forwarded.split(",")[0] : request.headers.get("x-real-ip");
  const ip = (raw ?? "unknown").trim().slice(0, 64);
  return ip || "unknown";
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

function fail(status: number, message: string): Response {
  return json(status, {
    error: status === 404 ? "not_found" : status === 429 ? "rate_limited" : "error",
    message,
  });
}

function sameOrigin(request: Request): boolean {
  // Published Grok Build hosts rewrite Host to the provider address, so Origin
  // will not match Host. Browsers send Sec-Fetch-Site on same-origin writes.
  const site = request.headers.get("sec-fetch-site");
  if (site === "same-origin" || site === "none") return true;
  if (site) return false;
  const origin = request.headers.get("origin");
  if (!origin) return true;
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    return false;
  }
  const forwarded = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (forwarded && originHost === forwarded.split(",")[0]!.trim()) return true;
  try {
    return originHost === new URL(request.url).host;
  } catch {
    return false;
  }
}

function bearer(request: Request): string | null {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+([A-Za-z0-9_-]{43})$/.exec(header);
  return match ? match[1] : null;
}

async function readJson(request: Request): Promise<unknown> {
  const declared = request.headers.get("content-length");
  if (declared && Number(declared) > LIMITS.bodyBytes) {
    throw Object.assign(new Error("too_large"), { status: 413 });
  }
  const type = request.headers.get("content-type") ?? "";
  if (!type.toLowerCase().includes("application/json")) {
    throw Object.assign(new Error("content_type"), { status: 415 });
  }
  const text = await request.text();
  if (text.length > LIMITS.bodyBytes) {
    throw Object.assign(new Error("too_large"), { status: 413 });
  }
  try {
    return JSON.parse(text);
  } catch {
    throw Object.assign(new Error("invalid_json"), { status: 400 });
  }
}

function toPublic(poll: StoredPoll, votes: StoredVote[]): PublicPoll {
  const allowed = new Set(poll.options.map((option) => option.id));
  const participants = votes
    .map((vote) => ({
      id: vote.id,
      name: vote.name,
      votes: Object.fromEntries(
        Object.entries(vote.votes).filter(
          ([id, choice]) => allowed.has(id) && (choice === "yes" || choice === "maybe"),
        ),
      ) as StoredVote["votes"],
      createdAt: vote.createdAt,
      updatedAt: vote.updatedAt,
    }))
    .sort((a, b) =>
      a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : 1,
    );
  return {
    id: poll.id,
    title: poll.title,
    hostTimezone: poll.hostTimezone,
    slotMinutes: poll.slotMinutes,
    options: poll.options,
    participants,
    createdAt: poll.createdAt,
    updatedAt: poll.updatedAt,
  };
}

function pollIdFrom(url: URL): string | null {
  const id = url.searchParams.get("id") ?? "";
  return POLL_ID_RE.test(id) ? id : null;
}

const locks = new Map<string, Promise<unknown>>();

function withLock<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(key) ?? Promise.resolve();
  const run = prev.then(fn, fn);
  const settled = run.then(
    () => undefined,
    () => undefined,
  );
  locks.set(key, settled);
  void settled.then(() => {
    if (locks.get(key) === settled) locks.delete(key);
  });
  return run;
}

export async function handleDoodleRequest(
  request: Request,
  store: DoodleStore = doodleStoreFromEnv(),
): Promise<Response> {
  try {
    if (!sameOrigin(request)) return fail(403, "That request was blocked.");
    const method = request.method.toUpperCase();
    const url = new URL(request.url);
    const ip = clientIp(request);
    if (method === "POST" && !url.searchParams.get("id")) return createPoll(request, store, ip);
    const id = pollIdFrom(url);
    if (!id) return fail(404, "This poll does not exist.");
    if (method === "GET") return readPoll(store, id, ip);
    if (method === "PUT") return updatePoll(request, store, id, ip);
    if (method === "DELETE") return deletePoll(request, store, id, ip);
    if (method === "POST") return vote(request, store, id, ip);
    return new Response(null, {
      status: 405,
      headers: { ...JSON_HEADERS, allow: "GET, POST, PUT, DELETE" },
    });
  } catch (error) {
    if (error instanceof DoodleUnavailable) {
      return fail(503, "Scheduling is not set up on this server yet.");
    }
    const status =
      error && typeof error === "object" && "status" in error ? Number(error.status) : 0;
    if (status === 413) return fail(413, "That is too large.");
    if (status === 415) return fail(415, "Send JSON.");
    if (status === 400) return fail(400, "Check the details and try again.");
    console.error("[doodle] request failed");
    return fail(500, "Something went wrong.");
  }
}

async function createPoll(request: Request, store: DoodleStore, ip: string): Promise<Response> {
  if (!allow(`create:${ip}`, 8, 60 * 60 * 1000)) {
    return fail(429, "Too many new polls from this network. Wait a bit and try again.");
  }
  const parsed = parseCreateBody(await readJson(request));
  if (!parsed.ok) return fail(400, parsed.message);
  const now = new Date().toISOString();
  const id = newPollId();
  const adminToken = newToken();
  const poll: StoredPoll = {
    v: 1,
    id,
    title: parsed.value.title,
    hostTimezone: parsed.value.hostTimezone,
    slotMinutes: parsed.value.slotMinutes,
    options: parsed.value.options,
    adminTokenHash: hashToken(adminToken),
    createdAt: now,
    updatedAt: now,
  };
  await store.putPoll(poll);
  return json(201, {
    id,
    adminToken,
    sharePath: `/doodle/${id}`,
    adminPath: `/doodle/${id}?key=${adminToken}`,
  });
}

async function readPoll(store: DoodleStore, id: string, ip: string): Promise<Response> {
  if (!allow(`read:${ip}`, 120, 10 * 60 * 1000)) {
    return fail(429, "Too many requests. Wait a minute and try again.");
  }
  const poll = await store.getPoll(id);
  if (!poll) return fail(404, "This poll does not exist.");
  const votes = await store.listVotes(id);
  return json(200, { poll: toPublic(poll, votes) });
}

async function updatePoll(
  request: Request,
  store: DoodleStore,
  id: string,
  ip: string,
): Promise<Response> {
  if (!allow(`write:${ip}`, 30, 10 * 60 * 1000)) {
    return fail(429, "Too many edits. Wait a minute and try again.");
  }
  const token = bearer(request);
  const body = await readJson(request);
  return withLock(`poll:${id}`, async () => {
    const poll = await store.getPoll(id);
    if (!poll) return fail(404, "This poll does not exist.");
    if (!token || !tokenMatches(token, poll.adminTokenHash)) {
      return fail(403, "That link cannot edit this poll.");
    }
    const keep = new Set(poll.options.map((option) => option.id));
    const parsed = parseCreateBody(body, Date.now(), keep);
    if (!parsed.ok) return fail(400, parsed.message);
    const next: StoredPoll = {
      ...poll,
      title: parsed.value.title,
      hostTimezone: parsed.value.hostTimezone,
      slotMinutes: parsed.value.slotMinutes,
      options: parsed.value.options,
      updatedAt: new Date().toISOString(),
    };
    await store.putPoll(next);
    const votes = await store.listVotes(id);
    return json(200, { poll: toPublic(next, votes) });
  });
}

async function deletePoll(
  request: Request,
  store: DoodleStore,
  id: string,
  ip: string,
): Promise<Response> {
  if (!allow(`write:${ip}`, 30, 10 * 60 * 1000)) {
    return fail(429, "Too many requests. Wait a minute and try again.");
  }
  const token = bearer(request);
  return withLock(`poll:${id}`, async () => {
    const poll = await store.getPoll(id);
    if (!poll) return fail(404, "This poll does not exist.");
    if (!token || !tokenMatches(token, poll.adminTokenHash)) {
      return fail(403, "That link cannot edit this poll.");
    }
    await store.deletePoll(id);
    return json(200, { ok: true });
  });
}

async function vote(
  request: Request,
  store: DoodleStore,
  id: string,
  ip: string,
): Promise<Response> {
  if (!allow(`vote:${ip}`, 30, 10 * 60 * 1000) || !allow(`vote:${ip}:${id}`, 15, 10 * 60 * 1000)) {
    return fail(429, "Too many responses. Wait a minute and try again.");
  }
  const body = await readJson(request);
  return withLock(`poll:${id}`, async () => {
    const poll = await store.getPoll(id);
    if (!poll) return fail(404, "This poll does not exist.");
    const parsed = parseVoteBody(body, new Set(poll.options.map((option) => option.id)));
    if (!parsed.ok) return fail(400, parsed.message);
    const existingVotes = await store.listVotes(id);
    const now = new Date().toISOString();
    let voteRow: StoredVote | null = null;
    let editToken = parsed.editToken;
    if (parsed.editToken) {
      voteRow =
        existingVotes.find((row) => tokenMatches(parsed.editToken!, row.editTokenHash)) ?? null;
      if (!voteRow) return fail(403, "This browser’s saved response could not be matched.");
      voteRow = {
        ...voteRow,
        name: parsed.name,
        votes: parsed.votes,
        updatedAt: now,
      };
    } else {
      if (existingVotes.length >= LIMITS.participants) {
        return fail(409, "This poll is full.");
      }
      editToken = newToken();
      voteRow = {
        v: 1,
        id: newPollId(),
        name: parsed.name,
        votes: parsed.votes,
        editTokenHash: hashToken(editToken),
        createdAt: now,
        updatedAt: now,
      };
    }
    await store.putVote(id, voteRow);
    const votes = existingVotes.filter((row) => row.id !== voteRow!.id).concat(voteRow);
    return json(200, {
      poll: toPublic(poll, votes),
      participantId: voteRow.id,
      editToken,
    });
  });
}
