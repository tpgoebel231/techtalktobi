/**
 * HTTP API for the TAD rating backend.
 *
 *   GET  /api/tad?op=config
 *   GET  /api/tad?op=results&version=&country=&region=&road=
 *   GET  /api/tad?op=comments&criterion=&version=&country=&region=&road=&offset=
 *   POST /api/tad?op=vote
 *
 * CORS: techtalktobi.com and www. Local Vite origins only when unpublished.
 * IPs are hashed in memory for rate limits and never stored.
 */

import { createHash } from "node:crypto";
import {
  BODY_BYTES,
  COMMENT_PAGE_SIZE,
  CRITERIA,
  CRITERION_IDS,
  FOOTNOTE_RARE,
  REGIONS,
} from "./catalog.ts";
import { parseResultFilters, parseVoteBody } from "./validate.ts";
import { TadUnavailable, tadStoreFromEnv, type TadStore } from "./store.server.ts";

const SITE_ORIGINS = new Set(["https://techtalktobi.com", "https://www.techtalktobi.com"]);

type Hit = { at: number };
const buckets = new Map<string, Hit[]>();

export function resetTadRateLimit(): void {
  buckets.clear();
}

function allow(key: string, max: number, windowMs: number, now = Date.now()): boolean {
  if (buckets.size > 8000) buckets.clear();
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

function hashIp(ip: string): string {
  return createHash("sha256").update(`tad-rate:${ip}`).digest("hex").slice(0, 32);
}

function published(): boolean {
  return (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";
}

function allowedOrigin(origin: string | null): string | null {
  if (!origin) return null;
  if (SITE_ORIGINS.has(origin)) return origin;
  if (published()) return null;
  try {
    const url = new URL(origin);
    if (url.hostname === "localhost" || url.hostname === "127.0.0.1") return origin;
  } catch {
    return null;
  }
  return null;
}

function corsHeaders(request: Request): Record<string, string> {
  const origin = allowedOrigin(request.headers.get("origin"));
  if (!origin) return { vary: "Origin" };
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "content-type",
    "access-control-max-age": "86400",
    vary: "Origin",
  };
}

function json(request: Request, status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      ...corsHeaders(request),
    },
  });
}

function fail(request: Request, status: number, message: string): Response {
  return json(request, status, {
    error: status === 404 ? "not_found" : status === 429 ? "rate_limited" : "error",
    message,
  });
}

async function readJson(request: Request): Promise<unknown> {
  const declared = request.headers.get("content-length");
  if (declared && Number(declared) > BODY_BYTES) {
    throw Object.assign(new Error("too_large"), { status: 413 });
  }
  const type = request.headers.get("content-type") ?? "";
  if (!type.toLowerCase().includes("application/json")) {
    throw Object.assign(new Error("content_type"), { status: 415 });
  }
  const text = await request.text();
  if (text.length > BODY_BYTES) {
    throw Object.assign(new Error("too_large"), { status: 413 });
  }
  try {
    return JSON.parse(text);
  } catch {
    throw Object.assign(new Error("invalid_json"), { status: 400 });
  }
}

export async function handleTadRequest(
  request: Request,
  store: TadStore = tadStoreFromEnv(),
): Promise<Response> {
  try {
    const method = request.method.toUpperCase();
    if (method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }
    const url = new URL(request.url);
    const op = url.searchParams.get("op") ?? "";
    const ipKey = hashIp(clientIp(request));

    if (method === "GET" && (op === "config" || op === "")) {
      if (!allow(`read:${ipKey}`, 120, 10 * 60 * 1000)) {
        return fail(request, 429, "Zu viele Anfragen. Bitte kurz warten.");
      }
      const versions = await store.listVersions();
      return json(request, 200, {
        versions,
        criteria: CRITERIA,
        footnoteRare: FOOTNOTE_RARE,
        regions: REGIONS,
        commentMax: 500,
        minVotes: 3,
      });
    }

    if (method === "GET" && op === "results") {
      if (!allow(`read:${ipKey}`, 120, 10 * 60 * 1000)) {
        return fail(request, 429, "Zu viele Anfragen. Bitte kurz warten.");
      }
      const parsed = parseResultFilters(url);
      if (!parsed.ok) return fail(request, 400, parsed.message);
      if (!(await store.hasVersion(parsed.value.versionId))) {
        return fail(request, 404, "Diese Softwareversion gibt es nicht.");
      }
      const results = await store.results(parsed.value);
      return json(request, 200, results);
    }

    if (method === "GET" && op === "comments") {
      if (!allow(`read:${ipKey}`, 120, 10 * 60 * 1000)) {
        return fail(request, 429, "Zu viele Anfragen. Bitte kurz warten.");
      }
      const parsed = parseResultFilters(url);
      if (!parsed.ok) return fail(request, 400, parsed.message);
      const criterionId = (url.searchParams.get("criterion") ?? "").trim();
      if (!CRITERION_IDS.has(criterionId)) return fail(request, 400, "Unbekanntes Kriterium.");
      const offsetRaw = Number(url.searchParams.get("offset") ?? "0");
      const offset = Number.isInteger(offsetRaw) && offsetRaw >= 0 && offsetRaw <= 500 ? offsetRaw : 0;
      const page = await store.comments(parsed.value, criterionId, offset);
      return json(request, 200, { ...page, pageSize: COMMENT_PAGE_SIZE });
    }

    if (method === "POST" && op === "vote") {
      if (!allow(`vote:${ipKey}`, 12, 10 * 60 * 1000)) {
        return fail(request, 429, "Zu viele Bewertungen von diesem Netz. Bitte kurz warten.");
      }
      const parsed = parseVoteBody(await readJson(request));
      if (!parsed.ok) return fail(request, 400, parsed.message);
      if (!(await store.hasVersion(parsed.value.versionId))) {
        return fail(request, 404, "Diese Softwareversion gibt es nicht.");
      }
      const result = await store.upsertVote(parsed.value);
      return json(request, result.updated ? 200 : 201, {
        ok: true,
        updated: result.updated,
      });
    }

    return new Response(null, {
      status: 405,
      headers: { allow: "GET, POST, OPTIONS", "cache-control": "no-store", ...corsHeaders(request) },
    });
  } catch (error) {
    if (error instanceof TadUnavailable) {
      return fail(request, 503, "Die Bewertung ist auf diesem Server noch nicht eingerichtet.");
    }
    const status = error && typeof error === "object" && "status" in error ? Number(error.status) : 0;
    if (status === 413) return fail(request, 413, "Die Bewertung ist zu groß.");
    if (status === 415) return fail(request, 415, "Bitte JSON senden.");
    if (status === 400) return fail(request, 400, "Bitte die Angaben prüfen.");
    console.error("[tad] request failed");
    return fail(request, 500, "Etwas ist schiefgelaufen.");
  }
}
