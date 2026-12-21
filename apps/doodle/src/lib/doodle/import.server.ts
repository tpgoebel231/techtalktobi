/**
 * One-time Blob import into the published database.
 * Enabled only when DOODLE_IMPORT_TOKEN is set. The token is never logged.
 */

import { createHash, timingSafeEqual } from "node:crypto";
import { doodleStoreFromEnv, importDoodleExport, type DoodleStore } from "./store.server.ts";

const IMPORT_LIMITS = {
  bodyBytes: 2_000_000,
  polls: 500,
} as const;

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-robots-tag": "noindex, nofollow",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

function tokenMatches(provided: string, expected: string): boolean {
  const left = createHash("sha256").update(provided).digest();
  const right = createHash("sha256").update(expected).digest();
  return timingSafeEqual(left, right);
}

function bearer(request: Request): string | null {
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(\S+)$/.exec(header);
  return match ? match[1] : null;
}

export async function handleDoodleImport(
  request: Request,
  store: DoodleStore = doodleStoreFromEnv(),
  expectedToken = process.env.DOODLE_IMPORT_TOKEN?.trim() ?? "",
): Promise<Response> {
  if (!expectedToken) return json(404, { error: "not_found", message: "This poll does not exist." });
  if (request.method.toUpperCase() !== "POST") {
    return new Response(null, {
      status: 405,
      headers: { ...JSON_HEADERS, allow: "POST" },
    });
  }
  const provided = bearer(request);
  if (!provided || !tokenMatches(provided, expectedToken)) {
    return json(403, { error: "error", message: "That import token was refused." });
  }
  const declared = request.headers.get("content-length");
  if (declared && Number(declared) > IMPORT_LIMITS.bodyBytes) {
    return json(413, { error: "error", message: "That is too large." });
  }
  const type = request.headers.get("content-type") ?? "";
  if (!type.toLowerCase().includes("application/json")) {
    return json(415, { error: "error", message: "Send JSON." });
  }
  const text = await request.text();
  if (text.length > IMPORT_LIMITS.bodyBytes) {
    return json(413, { error: "error", message: "That is too large." });
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return json(400, { error: "error", message: "Check the details and try again." });
  }
  try {
    const items =
      raw && typeof raw === "object" && Array.isArray((raw as { items?: unknown }).items)
        ? (raw as { items: unknown[] }).items
        : raw && typeof raw === "object" && Array.isArray((raw as { polls?: unknown }).polls)
          ? (raw as { polls: unknown[] }).polls
          : null;
    if (!items || items.length > IMPORT_LIMITS.polls) {
      return json(400, { error: "error", message: "Check the details and try again." });
    }
    const result = await importDoodleExport(store, raw);
    return json(200, { ok: true, polls: result.polls, votes: result.votes });
  } catch {
    return json(400, { error: "error", message: "Check the details and try again." });
  }
}
