/**
 * HTTP API for the TAD rating backend.
 *
 *   GET  /api/tad?op=config
 *   GET  /api/tad?op=results&version=&country=&region=&road=
 *   GET  /api/tad?op=comments&criterion=&version=&country=&region=&road=&offset=
 *   POST /api/tad   vote or update
 *
 * CORS: techtalktobi.com and www.techtalktobi.com, plus local dev origins.
 * Raw IPs stay in memory for rate limits and are never written to the database.
 */

import {
  ALLOWED_ORIGINS,
  COUNTRIES,
  CRITERIA,
  CRITERION_ID_SET,
  DEVICE_ID_RE,
  GROUPS,
  LIMITS,
  RARE_FOOTNOTE,
  REGIONS,
  ROADS,
  UNSUPERVISED_LABEL,
} from "./catalog.ts";
import { parseResultFilters, parseVoteBody } from "./model.ts";
import { clientIp } from "./client-ip.ts";
import { claimKeyExport, keyExport, keyExportUsed, notifyVote, verifyKeyExportSignature } from "./notify.server.ts";
import { reviewSubmission } from "./outlier.ts";
import { TadUnavailable, tadStoreFromEnv, type TadStore } from "./store.server.ts";

type Hit = { at: number };

const buckets = new Map<string, Hit[]>();

export function resetTadRateLimit(): void {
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


function allowedOrigin(request: Request): string | null {
  const origin = request.headers.get("origin");
  if (!origin) return null;
  return (ALLOWED_ORIGINS as readonly string[]).includes(origin) ? origin : null;
}

function corsHeaders(request: Request): Record<string, string> {
  const origin = allowedOrigin(request);
  const headers: Record<string, string> = {
    vary: "Origin",
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "content-type",
    "access-control-max-age": "86400",
  };
  if (origin) headers["access-control-allow-origin"] = origin;
  return headers;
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

function empty(request: Request, status: number): Response {
  return new Response(null, {
    status,
    headers: {
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      ...corsHeaders(request),
    },
  });
}

async function handleKeyExport(request: Request): Promise<Response> {
  let body: unknown;
  try {
    body = await readJson(request);
  } catch {
    return empty(request, 401);
  }
  const record = body && typeof body === "object" ? (body as { ts?: unknown; sig?: unknown }) : {};
  if (!verifyKeyExportSignature(record.ts, record.sig)) return empty(request, 401);
  if (await keyExportUsed()) return empty(request, 410);
  const exported = keyExport();
  if (!exported) return empty(request, 503);
  if (!(await claimKeyExport())) return empty(request, 410);
  return json(request, 200, exported);
}

function fail(request: Request, status: number, message: string): Response {
  return json(request, status, {
    error: status === 404 ? "not_found" : status === 429 ? "rate_limited" : "error",
    message,
  });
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

export async function handleTadRequest(
  request: Request,
  store: TadStore = tadStoreFromEnv(),
): Promise<Response> {
  try {
    const method = request.method.toUpperCase();
    if (method === "OPTIONS") {
      const origin = request.headers.get("origin");
      if (origin && !allowedOrigin(request)) {
        return new Response(null, { status: 403, headers: corsHeaders(request) });
      }
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    const origin = request.headers.get("origin");
    if (origin && !allowedOrigin(request)) {
      return fail(request, 403, "Diese Herkunft darf die Bewertung nicht aufrufen.");
    }

    const url = new URL(request.url);
    const ip = clientIp(request);
    const versions = await store.listVersions();
    const versionIds = new Set(versions.map((item) => item.id));

    if (method === "GET") {
      if (!allow(`read:${ip}`, 120, 10 * 60 * 1000)) {
        return fail(request, 429, "Zu viele Anfragen. Bitte kurz warten.");
      }
      const op = url.searchParams.get("op") ?? "config";
      if (op === "config") {
        return json(request, 200, {
          versions: versions.map((item) => ({ id: item.id, labels: item.labels })),
          criteria: CRITERIA,
          groups: GROUPS,
          countries: COUNTRIES,
          regions: REGIONS,
          roads: ROADS,
          rareFootnote: RARE_FOOTNOTE,
          unsupervisedLabel: UNSUPERVISED_LABEL,
          commentMax: LIMITS.commentChars,
          minVotesForAverage: LIMITS.minVotesForAverage,
        });
      }
      if (op === "results") {
        const parsed = parseResultFilters(url.searchParams, versionIds);
        if (!parsed.ok) return fail(request, 400, parsed.message);
        return json(request, 200, await store.results(parsed.value));
      }
      if (op === "comments") {
        const parsed = parseResultFilters(url.searchParams, versionIds);
        if (!parsed.ok) return fail(request, 400, parsed.message);
        const criterion = (url.searchParams.get("criterion") ?? "").trim();
        if (!CRITERION_ID_SET.has(criterion)) return fail(request, 400, "Unbekanntes Kriterium.");
        const offsetRaw = Number(url.searchParams.get("offset") ?? "0");
        const offset = Number.isInteger(offsetRaw) && offsetRaw >= 0 && offsetRaw <= 10_000 ? offsetRaw : 0;
        return json(request, 200, await store.comments(parsed.value, criterion, offset));
      }
      return fail(request, 404, "Unbekannte Abfrage.");
    }

    if (method === "POST") {
      if (url.searchParams.get("op") === "keyexport") {
        return handleKeyExport(request);
      }
      if (!allow(`vote:${ip}`, 6, 60 * 60 * 1000)) {
        return fail(request, 429, "Zu viele Stimmen von diesem Netz. Bitte kurz warten.");
      }
      const parsed = parseVoteBody(await readJson(request), versionIds);
      if (!parsed.ok) return fail(request, 400, parsed.message);
      const prior = await store.votesForCountry(parsed.value.versionId, parsed.value.country);
      const review = reviewSubmission(parsed.value.ratings, prior, parsed.value.deviceId);
      if (!review.ok) return fail(request, 400, review.message);
      const result = await store.upsertVote(parsed.value);
      await notifyVote(result.vote, result.updated ? "update" : "new");
      return json(request, result.updated ? 200 : 201, { ok: true, updated: result.updated });
    }

    return new Response(null, {
      status: 405,
      headers: { ...corsHeaders(request), allow: "GET, POST, OPTIONS", "cache-control": "no-store" },
    });
  } catch (error) {
    if (error instanceof TadUnavailable) {
      return fail(request, 503, "Die Bewertung ist auf diesem Server noch nicht eingerichtet.");
    }
    const status = error && typeof error === "object" && "status" in error ? Number(error.status) : 0;
    if (status === 413) return fail(request, 413, "Die Anfrage ist zu groß.");
    if (status === 415) return fail(request, 415, "Bitte JSON senden.");
    if (status === 400) return fail(request, 400, "Bitte die Angaben prüfen.");
    console.error("[tad] request failed");
    return fail(request, 500, "Etwas ist schiefgelaufen.");
  }
}
