import { createHash } from "node:crypto";
import { CRITERION_ID_SET } from "./catalog.ts";

export const TRANSLATION_ITEM_MAX = 200;
export const TRANSLATION_TEXT_MAX = 2000;
export const TRANSLATION_BODY_BYTES = 512_000;
export const UNTRANSLATED_MAX = 500;
export const TRANSLATION_REPLAY_MS = 15 * 60 * 1000;
/** Old bodies without issuedAt stay accepted until this instant, and each use is logged. */
export const TRANSLATION_LEGACY_UNTIL_MS = Date.parse("2027-01-01T01:00:00.000Z");
const TRANSLATION_LANGS = new Set(["de", "en", "nl"]);

export type TranslationItem = {
  voteId: string;
  criterion: string;
  srcLang: string;
  de?: string;
  en?: string;
  nl?: string;
  sourceHash: string;
};

export type StoredTranslation = {
  voteId: string;
  criterion: string;
  srcLang: string;
  de: string;
  en: string;
  nl?: string;
  sourceHash: string;
};

export type UntranslatedComment = {
  voteId: string;
  criterion: string;
  text: string;
  version: string;
};

/** SHA-256 hex of the exact UTF-8 comment text. */
export function commentSourceHash(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function plainTranslation(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (value.length < 1 || value.length > TRANSLATION_TEXT_MAX) return null;
  if (value.includes("<")) return null;
  const lower = value.toLowerCase();
  if (lower.includes("http") || lower.includes("www.")) return null;
  return value;
}

export function parseTranslationBody(
  raw: unknown,
  now = Date.now(),
): { ok: true; items: TranslationItem[]; legacy: boolean } | { ok: false; message: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, message: "Ungültige Anfrage." };
  const body = raw as Record<string, unknown>;
  const issuedRaw = body.issuedAt ?? body.issued_at;
  let legacy = false;
  if (issuedRaw == null) {
    if (now > TRANSLATION_LEGACY_UNTIL_MS) return { ok: false, message: "Zeitstempel fehlt." };
    legacy = true;
  } else {
    if (typeof issuedRaw !== "string") return { ok: false, message: "Zeitstempel ungültig." };
    const issuedMs = Date.parse(issuedRaw);
    if (!Number.isFinite(issuedMs) || Math.abs(now - issuedMs) > TRANSLATION_REPLAY_MS) {
      return { ok: false, message: "Zeitstempel ungültig." };
    }
  }
  if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > TRANSLATION_ITEM_MAX) {
    return { ok: false, message: "Übersetzungen fehlen." };
  }
  const seen = new Set<string>();
  const items: TranslationItem[] = [];
  for (const entry of body.items) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      return { ok: false, message: "Übersetzung ungültig." };
    }
    const item = entry as Record<string, unknown>;
    const voteId = typeof item.voteId === "string" ? item.voteId.trim() : "";
    if (!voteId || voteId.length > 80) return { ok: false, message: "Stimme fehlt." };
    const criterion = typeof item.criterion === "string" ? item.criterion.trim() : "";
    if (criterion !== "general" && !CRITERION_ID_SET.has(criterion)) {
      return { ok: false, message: "Unbekanntes Kriterium." };
    }
    const key = `${voteId}:${criterion}`;
    if (seen.has(key)) return { ok: false, message: "Übersetzung doppelt." };
    seen.add(key);
    const srcLang = typeof item.srcLang === "string" ? item.srcLang.trim().toLowerCase() : "";
    if (!TRANSLATION_LANGS.has(srcLang)) return { ok: false, message: "Sprache ungültig." };
    const de = item.de === undefined ? undefined : plainTranslation(item.de);
    const en = item.en === undefined ? undefined : plainTranslation(item.en);
    const nl = item.nl === undefined ? undefined : plainTranslation(item.nl);
    if (de === null || en === null || nl === null) return { ok: false, message: "Übersetzung ungültig." };
    const full = de !== undefined && en !== undefined;
    const dutchOnly = de === undefined && en === undefined && nl !== undefined;
    if (!full && !dutchOnly) return { ok: false, message: "Übersetzung ungültig." };
    const sourceHash = typeof item.sourceHash === "string" ? item.sourceHash.trim().toLowerCase() : "";
    if (!/^[0-9a-f]{64}$/.test(sourceHash)) return { ok: false, message: "Quellhash ungültig." };
    items.push({
      voteId,
      criterion,
      srcLang,
      ...(de !== undefined ? { de } : {}),
      ...(en !== undefined ? { en } : {}),
      ...(nl !== undefined ? { nl } : {}),
      sourceHash,
    });
  }
  return { ok: true, items, legacy };
}

export function matchingTranslation(
  text: string,
  row: StoredTranslation | undefined,
): { lang: string; tr: { de: string; en: string; nl?: string } } | null {
  if (!row || row.sourceHash !== commentSourceHash(text)) return null;
  return {
    lang: row.srcLang,
    tr: { de: row.de, en: row.en, ...(row.nl ? { nl: row.nl } : {}) },
  };
}

export function mergeTranslation(
  item: TranslationItem,
  existing: StoredTranslation | undefined,
): StoredTranslation | null {
  if (item.de !== undefined && item.en !== undefined) {
    const nl = item.nl ?? (existing?.sourceHash === item.sourceHash ? existing.nl : undefined);
    return {
      voteId: item.voteId,
      criterion: item.criterion,
      srcLang: item.srcLang,
      de: item.de,
      en: item.en,
      ...(nl ? { nl } : {}),
      sourceHash: item.sourceHash,
    };
  }
  if (!item.nl || !existing || existing.sourceHash !== item.sourceHash) return null;
  return { ...existing, nl: item.nl, srcLang: item.srcLang || existing.srcLang };
}
