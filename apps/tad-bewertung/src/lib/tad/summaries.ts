import { verify } from "node:crypto";
import { SECTION_ID_SET, SECTION_IDS } from "./catalog.ts";

/** Public Ed25519 key for signed summary uploads. */
export const SUMMARY_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAe9XCTZLm34uX3PzT4CRR9816nYhYI57S23xUO8jdAqI=
-----END PUBLIC KEY-----`;

export const SUMMARY_LANGS = new Set(["de", "en", "nl"]);
export const SUMMARY_SECTION_IDS = [...SECTION_IDS, "general"];
export const SUMMARY_TEXT_MAX = 1500;
export const SUMMARY_REPLAY_MS = 15 * 60 * 1000;
export const SUMMARY_BODY_BYTES = 128_000;

export type SummaryItem = {
  section: string;
  text: string;
  commentCount: number;
  inputHash: string;
};

export type SummaryWrite = {
  version: string;
  lang: "de" | "en" | "nl";
  model: string;
  generatedAt: string;
  items: SummaryItem[];
};

export type SummaryRead = {
  section: string;
  text: string;
  commentCount: number;
  model: string;
  generatedAt: string;
};

export function verifySummarySignature(
  rawBody: string,
  signature: string | null,
  publicKey = SUMMARY_PUBLIC_KEY,
): boolean {
  if (!signature) return false;
  let bytes: Buffer;
  try {
    bytes = Buffer.from(signature, "base64");
  } catch {
    return false;
  }
  if (bytes.length === 0) return false;
  try {
    return verify(null, Buffer.from(rawBody, "utf8"), publicKey, bytes);
  } catch {
    return false;
  }
}

function plainSummaryText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (value.length < 1 || value.length > SUMMARY_TEXT_MAX) return null;
  if (value.includes("\u2014") || value.includes("\u2013") || value.includes("<")) return null;
  const lower = value.toLowerCase();
  if (lower.includes("http") || lower.includes("www.")) return null;
  return value;
}

export function parseSummaryBody(
  raw: unknown,
  versionIds: Set<string>,
  now = Date.now(),
): { ok: true; value: SummaryWrite } | { ok: false; message: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, message: "Ungültige Anfrage." };
  const body = raw as Record<string, unknown>;
  const version = typeof body.version === "string" ? body.version.trim() : "";
  if (!versionIds.has(version)) return { ok: false, message: "Unbekannte Version." };
  const lang = body.lang === "de" || body.lang === "en" || body.lang === "nl" ? body.lang : null;
  if (!lang) return { ok: false, message: "Unbekannte Sprache." };
  const model = typeof body.model === "string" ? body.model.trim() : "";
  if (!model || model.length > 120) return { ok: false, message: "Modell fehlt." };
  if (typeof body.generatedAt !== "string") return { ok: false, message: "Zeitstempel fehlt." };
  const generatedMs = Date.parse(body.generatedAt);
  if (!Number.isFinite(generatedMs) || Math.abs(now - generatedMs) > SUMMARY_REPLAY_MS) {
    return { ok: false, message: "Zeitstempel ungültig." };
  }
  if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > SUMMARY_SECTION_IDS.length) {
    return { ok: false, message: "Zusammenfassungen fehlen." };
  }
  const seen = new Set<string>();
  const items: SummaryItem[] = [];
  for (const entry of body.items) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      return { ok: false, message: "Zusammenfassung ungültig." };
    }
    const item = entry as Record<string, unknown>;
    const section = typeof item.section === "string" ? item.section.trim() : "";
    if (section !== "general" && !SECTION_ID_SET.has(section)) {
      return { ok: false, message: "Unbekannter Abschnitt." };
    }
    if (seen.has(section)) return { ok: false, message: "Abschnitt doppelt." };
    seen.add(section);
    const text = plainSummaryText(item.text);
    if (text == null) return { ok: false, message: "Text ungültig." };
    if (!Number.isInteger(item.commentCount) || (item.commentCount as number) < 0) {
      return { ok: false, message: "Kommentarzahl ungültig." };
    }
    const inputHash = typeof item.inputHash === "string" ? item.inputHash.trim() : "";
    if (!inputHash || inputHash.length > 128) return { ok: false, message: "Eingabehash fehlt." };
    items.push({
      section,
      text,
      commentCount: item.commentCount as number,
      inputHash,
    });
  }
  return {
    ok: true,
    value: {
      version,
      lang,
      model,
      generatedAt: new Date(generatedMs).toISOString(),
      items,
    },
  };
}

export function orderSummaries(rows: SummaryRead[]): SummaryRead[] {
  const bySection = new Map(rows.map((row) => [row.section, row]));
  return SUMMARY_SECTION_IDS.flatMap((section) => {
    const row = bySection.get(section);
    return row ? [row] : [];
  });
}
