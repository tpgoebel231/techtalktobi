/**
 * HTTP API for the TAD rating backend.
 *
 *   GET  /api/tad?op=config
 *   GET  /api/tad?op=results&version=&country=&region=&road=
 *   GET  /api/tad?op=comments&criterion=&version=&country=&region=&road=&offset=
 *   GET  /api/tad?op=commentcounts&version=&country=&region=&road=
 *   GET  /api/tad?op=recover&code=&version=
 *   GET  /api/tad?op=summaries&version=&lang=
 *   POST /api/tad?op=summaries   signed summary upsert
 *   GET  /api/tad?op=untranslated&lang=
 *   POST /api/tad?op=translations   signed translation upsert
 *   POST /api/tad?op=emailcode   email the device recovery code
 *   POST /api/tad?op=code   issue or return the device recovery code
 *   POST /api/tad   vote or update
 *
 * CORS: tadtracker.org, www.tadtracker.org, the GitHub preview origin, plus local dev origins.
 * Rate limits store only a keyed hash of the client address, and only for up to 24 hours.
 */

import {
  ALLOWED_ORIGINS,
  COUNTRIES,
  CATALOG,
  CRITERIA,
  CRITERION_ID_SET,
  DEVICE_ID_RE,
  GROUPS,
  LIMITS,
  SECTIONS,
  RARE_FOOTNOTE,
  REGIONS,
  ROADS,
  UNSUPERVISED_LABEL,
} from "./catalog.ts";
import { parseResultFilters, parseVoteBody } from "./model.ts";
import { clientIp } from "./client-ip.ts";
import { claimTranslationNonce } from "./translation-nonce.ts";
import { notifyEmailCode, notifyVote } from "./notify.server.ts";
import {
  CODE_DEVICE_MAX_PER_HOUR,
  EMAILCODE_IP_MAX_PER_HOUR,
  EMAILCODE_TARGET_MAX_PER_HOUR,
  EMAILCODE_WINDOW_MS,
  PENDING_CODE_TTL_MS,
  parseCodeIssueBody,
  parseEmailCodeBody,
} from "./emailcode.ts";
import {
  decryptRecoveryCode,
  encryptRecoveryCode,
  formatRecoveryCode,
  generateRecoveryCode,
  hashRecoveryCode,
  normalizeRecoveryCode,
} from "./recovery.ts";
import {
  allCriteriaSameScore,
  MIN_SCORED_CRITERIA,
  MIN_SCORED_MESSAGE,
  outlierCheckEnabled,
  reviewSubmission,
  SAME_SCORE_MESSAGE,
  scoredCriteriaCount,
} from "./outlier.ts";
import {
  SUMMARY_BODY_BYTES,
  SUMMARY_PUBLIC_KEY,
  orderSummaries,
  parseSummaryBody,
  verifySummarySignature,
} from "./summaries.ts";
import { allowRateLimit, resetTadRateLimit, retryAfterSeconds } from "./rate-limit.ts";
import { TadUnavailable, tadStoreFromEnv, type TadStore } from "./store.server.ts";
import {
  TRANSLATION_BODY_BYTES,
  UNTRANSLATED_MAX,
  commentSourceHash,
  mergeTranslation,
  parseTranslationBody,
} from "./translations.ts";

export { resetTadRateLimit };
export { resetTranslationNonces } from "./translation-nonce.ts";

function pendingCutoff(now = Date.now()): string {
  return new Date(now - PENDING_CODE_TTL_MS).toISOString();
}

async function emailableCode(
  store: TadStore,
  deviceId: string,
  versionId: string,
): Promise<{ status: "ok"; code: string } | { status: "missing" } | { status: "legacy" }> {
  await store.deleteExpiredPendingCodes(pendingCutoff());
  const vote = await store.findVote(deviceId, versionId);
  if (vote?.recoveryHash) {
    const code = decryptRecoveryCode(vote.recoveryCodeEnc);
    return code ? { status: "ok", code } : { status: "legacy" };
  }
  const pending = await store.findPendingCode(deviceId, versionId);
  if (!pending) return { status: "missing" };
  const code = decryptRecoveryCode(pending.recoveryCodeEnc);
  return code ? { status: "ok", code } : { status: "legacy" };
}

async function issueDeviceCode(
  store: TadStore,
  deviceId: string,
  versionId: string,
): Promise<
  | { ok: true; code: string; pending: boolean }
  | { ok: false; status: number; error: string; message: string }
> {
  const existing = await emailableCode(store, deviceId, versionId);
  if (existing.status === "ok") {
    const vote = await store.findVote(deviceId, versionId);
    return { ok: true, code: existing.code, pending: !vote };
  }
  if (existing.status === "legacy") {
    return {
      ok: false,
      status: 409,
      error: "code_not_emailable",
      message: "Dieser Code kann nicht erneut angezeigt werden.",
    };
  }
  const issued = generateRecoveryCode();
  const normalized = normalizeRecoveryCode(issued);
  if (!normalized) {
    return { ok: false, status: 500, error: "error", message: "Etwas ist schiefgelaufen." };
  }
  const code = formatRecoveryCode(normalized);
  const enc = encryptRecoveryCode(code);
  if (!enc) {
    return { ok: false, status: 503, error: "error", message: "Der Code kann gerade nicht ausgestellt werden." };
  }
  const stored = await store.insertPendingCode({
    deviceId,
    versionId,
    recoveryHash: hashRecoveryCode(normalized),
    recoveryCodeEnc: enc,
    createdAt: new Date().toISOString(),
  });
  const saved = decryptRecoveryCode(stored.recoveryCodeEnc);
  if (!saved) {
    return { ok: false, status: 503, error: "error", message: "Der Code kann gerade nicht ausgestellt werden." };
  }
  return { ok: true, code: saved, pending: true };
}

async function adoptPendingCode(
  store: TadStore,
  deviceId: string,
  versionId: string,
  voteId: string,
): Promise<string | null> {
  await store.deleteExpiredPendingCodes(pendingCutoff());
  const pending = await store.findPendingCode(deviceId, versionId);
  if (!pending) return null;
  const code = decryptRecoveryCode(pending.recoveryCodeEnc);
  if (!code) return null;
  const stored = await store.setRecoveryHash(voteId, pending.recoveryHash, pending.recoveryCodeEnc);
  await store.deletePendingCode(deviceId, versionId);
  return stored === pending.recoveryHash ? code : null;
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

function json(request: Request, status: number, body: unknown, cacheControl = "no-store"): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": cacheControl,
      "x-content-type-options": "nosniff",
      "referrer-policy": "no-referrer",
      ...corsHeaders(request),
    },
  });
}

const PUBLIC_READ_CACHE = "public, max-age=30";

function fail(request: Request, status: number, message: string, code?: string): Response {
  return json(request, status, {
    error: status === 404 ? "not_found" : status === 429 ? "rate_limited" : "error",
    message,
    ...(code ? { code } : {}),
  });
}

const VOTE_NETWORK_MESSAGE =
  "Deine Bewertung wurde nicht gespeichert, weil über diese Internetverbindung gerade viele Bewertungen eingegangen sind. Viele Menschen teilen sich unterwegs eine Verbindung. Bitte versuch es später noch einmal oder wechsle von mobilen Daten zu WLAN.";
const VOTE_DEVICE_MESSAGE =
  "Du hast in kurzer Zeit sehr oft gespeichert. Bitte warte ein paar Minuten und versuch es dann noch einmal.";

function rateLimited(
  request: Request,
  error: "vote_rate_limited_device" | "vote_rate_limited_network",
  retryAfter: number,
  message: string,
): Response {
  const response = json(request, 429, { error, message, retryAfter });
  response.headers.set("retry-after", String(retryAfter));
  response.headers.set("access-control-expose-headers", "retry-after");
  return response;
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
  summaryPublicKey = SUMMARY_PUBLIC_KEY,
): Promise<Response> {
  try {
    const method = request.method.toUpperCase();
    const url = new URL(request.url);
    const opName = url.searchParams.get("op");
    const summaryWrite =
      (opName === "summaries" || opName === "translations") && (method === "POST" || method === "OPTIONS");
    if (method === "OPTIONS") {
      const origin = request.headers.get("origin");
      if (!summaryWrite && origin && !allowedOrigin(request)) {
        return new Response(null, { status: 403, headers: corsHeaders(request) });
      }
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    const origin = request.headers.get("origin");
    if (!summaryWrite && origin && !allowedOrigin(request)) {
      return fail(request, 403, "Diese Herkunft darf die Bewertung nicht aufrufen.");
    }

    const ip = clientIp(request);
    const versions = await store.listVersions();
    const versionIds = new Set(versions.map((item) => item.id));

    if (method === "GET") {
      const op = url.searchParams.get("op") ?? "config";
      if (op !== "recover" && !(await allowRateLimit("read", ip, 600, 10 * 60 * 1000))) {
        return fail(request, 429, "Zu viele Anfragen. Bitte kurz warten.");
      }
      if (op === "config") {
        return json(request, 200, {
          versions: versions.map((item) => ({
            id: item.id,
            labels: item.labels,
            releasedOn: item.releasedOn,
            sortOrder: item.sortOrder,
            current: item.current,
          })),
          criteria: CRITERIA,
          groups: GROUPS,
          sections: SECTIONS,
          countries: COUNTRIES,
          regions: REGIONS,
          allCountries: CATALOG.map((country) => ({
            id: country.id,
            label: country.de,
            name: { de: country.de, en: country.en },
            approvedOn: country.approvedOn,
          })),
          roads: ROADS,
          rareFootnote: RARE_FOOTNOTE,
          unsupervisedLabel: UNSUPERVISED_LABEL,
          commentMax: LIMITS.commentChars,
          minVotesForAverage: LIMITS.minVotesForAverage,
          minScoredCriteria: MIN_SCORED_CRITERIA,
        }, PUBLIC_READ_CACHE);
      }
      if (op === "results") {
        const parsed = parseResultFilters(url.searchParams, versionIds);
        if (!parsed.ok) return fail(request, 400, parsed.message);
        return json(request, 200, await store.results(parsed.value), PUBLIC_READ_CACHE);
      }
      if (op === "commentcounts") {
        const parsed = parseResultFilters(url.searchParams, versionIds);
        if (!parsed.ok) return fail(request, 400, parsed.message);
        return json(request, 200, await store.commentCounts(parsed.value), PUBLIC_READ_CACHE);
      }
      if (op === "recover") {
        if (!(await allowRateLimit("recover", ip, 40, 10 * 60 * 1000))) {
          return fail(request, 429, "Zu viele Versuche. Bitte kurz warten.");
        }
        const versionId = (url.searchParams.get("version") ?? "").trim();
        if (!versionIds.has(versionId)) return fail(request, 400, "Unbekannte Version.");
        const normalized = normalizeRecoveryCode(url.searchParams.get("code") ?? "");
        if (!normalized) return fail(request, 404, "Code unbekannt.");
        const vote = await store.findVoteByRecoveryHash(hashRecoveryCode(normalized), versionId);
        if (!vote) return fail(request, 404, "Code unbekannt.");
        return json(request, 200, {
          deviceId: vote.deviceId,
          version: vote.versionId,
          country: vote.country,
          region: vote.region,
          road: vote.road,
          unsupervised: vote.unsupervised,
          generalComment: vote.generalComment,
          ratings: vote.ratings,
        });
      }
      if (op === "summaries") {
        const versionId = (url.searchParams.get("version") ?? "").trim();
        if (!versionIds.has(versionId)) return fail(request, 400, "Unbekannte Version.");
        const lang = url.searchParams.get("lang");
        if (lang !== "de" && lang !== "en" && lang !== "nl") return fail(request, 400, "Unbekannte Sprache.");
        const summaries = orderSummaries(await store.listSummaries(versionId, lang));
        return json(request, 200, { summaries }, "public, max-age=300");
      }
      if (op === "untranslated") {
        const lang = url.searchParams.get("lang");
        if (lang != null && lang !== "" && lang !== "nl") return fail(request, 400, "Unbekannte Sprache.");
        return json(request, 200, {
          items: await store.untranslated(UNTRANSLATED_MAX, lang === "nl" ? "nl" : undefined),
        });
      }
      if (op === "comments") {
        const parsed = parseResultFilters(url.searchParams, versionIds);
        if (!parsed.ok) return fail(request, 400, parsed.message);
        const criterion = (url.searchParams.get("criterion") ?? "").trim();
        if (criterion !== "general" && !CRITERION_ID_SET.has(criterion)) {
          return fail(request, 400, "Unbekanntes Kriterium.");
        }
        const offsetRaw = Number(url.searchParams.get("offset") ?? "0");
        const offset = Number.isInteger(offsetRaw) && offsetRaw >= 0 && offsetRaw <= 10_000 ? offsetRaw : 0;
        return json(request, 200, await store.comments(parsed.value, criterion, offset));
      }
      return fail(request, 404, "Unbekannte Abfrage.");
    }

    if (method === "POST" && url.searchParams.get("op") === "translations") {
      if (!(await allowRateLimit("translations", ip, 30, 10 * 60 * 1000))) {
        return fail(request, 429, "Zu viele Anfragen. Bitte kurz warten.");
      }
      const declared = request.headers.get("content-length");
      if (declared && Number(declared) > TRANSLATION_BODY_BYTES) return fail(request, 413, "Die Anfrage ist zu groß.");
      const raw = await request.text();
      if (raw.length > TRANSLATION_BODY_BYTES) return fail(request, 413, "Die Anfrage ist zu groß.");
      if (!verifySummarySignature(raw, request.headers.get("x-tad-translation-signature"), summaryPublicKey)) {
        return fail(request, 401, "Signatur ungültig.");
      }
      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(raw);
      } catch {
        return fail(request, 400, "Bitte die Angaben prüfen.");
      }
      const parsed = parseTranslationBody(parsedJson);
      if (!parsed.ok) return fail(request, 400, parsed.message);
      if (parsed.legacy) console.error("[tad] translation upload used the legacy body without issuedAt");
      const signature = request.headers.get("x-tad-translation-signature") ?? "";
      if (!(await claimTranslationNonce(signature))) return fail(request, 409, "Signatur bereits verwendet.");
      const merged = [];
      for (const item of parsed.items) {
        const text = await store.commentText(item.voteId, item.criterion);
        if (text == null || commentSourceHash(text) !== item.sourceHash) {
          return fail(request, 400, "Kommentar passt nicht zum Quellhash.");
        }
        const existing = (await store.translationsFor([{ voteId: item.voteId, criterion: item.criterion }]))[0];
        const row = mergeTranslation(item, existing);
        if (!row) return fail(request, 400, "Übersetzung ungültig.");
        merged.push(row);
      }
      await store.upsertTranslations(merged);
      return json(request, 200, { ok: true, stored: parsed.items.length });
    }

    if (method === "POST" && url.searchParams.get("op") === "summaries") {
      if (!(await allowRateLimit("summaries", ip, 30, 10 * 60 * 1000))) {
        return fail(request, 429, "Zu viele Anfragen. Bitte kurz warten.");
      }
      const declared = request.headers.get("content-length");
      if (declared && Number(declared) > SUMMARY_BODY_BYTES) return fail(request, 413, "Die Anfrage ist zu groß.");
      const raw = await request.text();
      if (raw.length > SUMMARY_BODY_BYTES) return fail(request, 413, "Die Anfrage ist zu groß.");
      if (!verifySummarySignature(raw, request.headers.get("x-tad-summary-signature"), summaryPublicKey)) {
        return fail(request, 401, "Signatur ungültig.");
      }
      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(raw);
      } catch {
        return fail(request, 400, "Bitte die Angaben prüfen.");
      }
      const parsed = parseSummaryBody(parsedJson, versionIds);
      if (!parsed.ok) return fail(request, 400, parsed.message);
      await store.upsertSummaries(parsed.value);
      return json(request, 200, { ok: true, stored: parsed.value.items.length });
    }

    if (method === "POST" && url.searchParams.get("op") === "code") {
      const hourMs = 60 * 60 * 1000;
      if (!(await allowRateLimit("vote-request", ip, 150, hourMs))) {
        return rateLimited(request, "vote_rate_limited_network", retryAfterSeconds(hourMs), VOTE_NETWORK_MESSAGE);
      }
      const parsed = parseCodeIssueBody(await readJson(request));
      if (!parsed.ok) return fail(request, 400, parsed.message);
      if (!versionIds.has(parsed.value.version)) return fail(request, 400, "Unbekannte Version.");
      if (!(await allowRateLimit("code-device", parsed.value.deviceId, CODE_DEVICE_MAX_PER_HOUR, hourMs))) {
        return fail(request, 429, "Zu viele Anfragen. Bitte kurz warten.");
      }
      const issued = await issueDeviceCode(store, parsed.value.deviceId, parsed.value.version);
      if (!issued.ok) return json(request, issued.status, { error: issued.error, message: issued.message });
      return json(request, 200, { code: issued.code, version: parsed.value.version, pending: issued.pending });
    }

    if (method === "POST" && url.searchParams.get("op") === "emailcode") {
      const parsed = parseEmailCodeBody(await readJson(request));
      if (!parsed.ok) return fail(request, 400, parsed.message);
      if (!versionIds.has(parsed.value.version)) return fail(request, 400, "Unbekannte Version.");
      const target = parsed.value.deviceId || parsed.value.code;
      const ipAllowed = await allowRateLimit("emailcode-ip", ip, EMAILCODE_IP_MAX_PER_HOUR, EMAILCODE_WINDOW_MS);
      const targetAllowed = await allowRateLimit(
        "emailcode-target",
        target,
        EMAILCODE_TARGET_MAX_PER_HOUR,
        EMAILCODE_WINDOW_MS,
      );
      const emailAllowed = await allowRateLimit(
        "emailcode-mail",
        parsed.value.email,
        EMAILCODE_TARGET_MAX_PER_HOUR,
        EMAILCODE_WINDOW_MS,
      );
      if (!ipAllowed || !targetAllowed || !emailAllowed) {
        return fail(request, 429, "Zu viele Anfragen. Bitte kurz warten.");
      }
      let deviceId = parsed.value.deviceId;
      if (!deviceId) {
        const normalized = normalizeRecoveryCode(parsed.value.code);
        if (!normalized) return fail(request, 400, "Code ungültig.");
        const found = await store.findVoteByRecoveryHash(hashRecoveryCode(normalized), parsed.value.version);
        const pending = found ? null : await store.findPendingCodeByHash(hashRecoveryCode(normalized), parsed.value.version);
        deviceId = found?.deviceId ?? pending?.deviceId ?? "";
        if (!deviceId) {
          return json(request, 404, { error: "code_not_found", message: "Für dieses Gerät ist kein Code gespeichert." });
        }
      }
      const emailable = await emailableCode(store, deviceId, parsed.value.version);
      if (emailable.status === "missing") {
        return json(request, 404, { error: "code_not_found", message: "Für dieses Gerät ist kein Code gespeichert." });
      }
      if (emailable.status === "legacy") {
        return json(request, 409, {
          error: "code_not_emailable",
          message: "Dieser Code kann nicht per E-Mail gesendet werden.",
        });
      }
      const sent = await notifyEmailCode({
        type: "emailcode",
        email: parsed.value.email,
        lang: parsed.value.lang,
        code: emailable.code,
        optInVersion: parsed.value.optInVersion,
        optInWeekly: parsed.value.optInWeekly,
        requestedAt: new Date().toISOString(),
      });
      if (!sent) {
        return json(request, 502, { error: "notify_failed", message: "Die E-Mail konnte nicht gesendet werden." });
      }
      return json(request, 200, { ok: true });
    }

    if (method === "POST") {
      const hourMs = 60 * 60 * 1000;
      if (!(await allowRateLimit("vote-request", ip, 150, hourMs))) {
        return rateLimited(request, "vote_rate_limited_network", retryAfterSeconds(hourMs), VOTE_NETWORK_MESSAGE);
      }
      const parsed = parseVoteBody(await readJson(request), versionIds);
      if (!parsed.ok) return fail(request, 400, parsed.message);
      let deviceId = parsed.value.deviceId;
      if (parsed.value.recoveryCode) {
        const found = await store.findVoteByRecoveryHash(
          hashRecoveryCode(parsed.value.recoveryCode),
          parsed.value.versionId,
        );
        if (!found) return fail(request, 404, "Code unbekannt.");
        deviceId = found.deviceId;
      }
      const voteInput = {
        deviceId,
        versionId: parsed.value.versionId,
        country: parsed.value.country,
        region: parsed.value.region,
        road: parsed.value.road,
        unsupervised: parsed.value.unsupervised,
        ratings: parsed.value.ratings,
        generalComment: parsed.value.generalComment,
      };
      if (scoredCriteriaCount(voteInput.ratings) < MIN_SCORED_CRITERIA) {
        return fail(request, 400, MIN_SCORED_MESSAGE, "min_scored");
      }
      if (allCriteriaSameScore(voteInput.ratings)) return fail(request, 400, SAME_SCORE_MESSAGE);
      if (outlierCheckEnabled()) {
        const prior = await store.votesForCountry(voteInput.versionId, voteInput.country);
        const review = reviewSubmission(voteInput.ratings, prior, voteInput.deviceId);
        if (!review.ok) return fail(request, 400, review.message);
      }
      const existing = deviceId ? await store.findVote(deviceId, parsed.value.versionId) : null;
      if (deviceId && !(await allowRateLimit("vote-device", deviceId, 10, hourMs))) {
        return rateLimited(request, "vote_rate_limited_device", retryAfterSeconds(hourMs), VOTE_DEVICE_MESSAGE);
      }
      if (!existing && !(await allowRateLimit("vote", ip, 60, hourMs))) {
        return rateLimited(request, "vote_rate_limited_network", retryAfterSeconds(hourMs), VOTE_NETWORK_MESSAGE);
      }
      const result = await store.upsertVote(voteInput);
      let recoveryCode: string | undefined;
      if (!result.vote.recoveryHash) {
        const adopted = await adoptPendingCode(store, deviceId, parsed.value.versionId, result.vote.id);
        if (adopted) {
          recoveryCode = adopted;
        } else {
          const issued = generateRecoveryCode();
          const normalized = normalizeRecoveryCode(issued);
          if (normalized) {
            const formatted = formatRecoveryCode(normalized);
            const hash = hashRecoveryCode(normalized);
            const stored = await store.setRecoveryHash(result.vote.id, hash, encryptRecoveryCode(formatted));
            if (stored === hash) recoveryCode = formatted;
          }
        }
      }
      await notifyVote(result.vote, result.updated ? "update" : "new");
      return json(request, result.updated ? 200 : 201, {
        ok: true,
        updated: result.updated,
        ...(recoveryCode ? { recoveryCode } : {}),
      });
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
