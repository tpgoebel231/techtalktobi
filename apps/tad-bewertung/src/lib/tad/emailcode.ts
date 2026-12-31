import { DEVICE_ID_RE } from "./catalog.ts";

export const EMAILCODE_LANGS = new Set(["de", "en", "nl"]);
export const EMAILCODE_IP_MAX_PER_HOUR = 20;
export const EMAILCODE_TARGET_MAX_PER_HOUR = 3;
export const EMAILCODE_WINDOW_MS = 60 * 60 * 1000;

export type EmailCodeRequest = {
  email: string;
  lang: "de" | "en" | "nl";
  deviceId: string;
  code: string;
  version: string;
  optInVersion: boolean;
  optInWeekly: boolean;
};

export type CodeIssueRequest = {
  deviceId: string;
  version: string;
  lang: "de" | "en" | "nl";
};

export const CODE_DEVICE_MAX_PER_HOUR = 20;
export const PENDING_CODE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parseEmailCodeBody(
  raw: unknown,
): { ok: true; value: EmailCodeRequest } | { ok: false; message: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, message: "Ungültige Anfrage." };
  const body = raw as Record<string, unknown>;
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) return { ok: false, message: "E-Mail ungültig." };
  const lang = body.lang === "de" || body.lang === "en" || body.lang === "nl" ? body.lang : null;
  if (!lang) return { ok: false, message: "Unbekannte Sprache." };
  const deviceId = typeof body.deviceId === "string" ? body.deviceId.trim() : "";
  const code = typeof body.code === "string" ? body.code.trim() : "";
  if (deviceId && !DEVICE_ID_RE.test(deviceId)) return { ok: false, message: "Gerätekennung fehlt oder ist ungültig." };
  if (!deviceId && !code) return { ok: false, message: "Gerätekennung oder Code fehlt." };
  const version = typeof body.version === "string" ? body.version.trim() : "";
  if (!version) return { ok: false, message: "Unbekannte Version." };
  if (typeof body.optInVersion !== "boolean" || typeof body.optInWeekly !== "boolean") {
    return { ok: false, message: "Bitte die Angaben prüfen." };
  }
  return {
    ok: true,
    value: {
      email,
      lang,
      deviceId,
      code,
      version,
      optInVersion: body.optInVersion,
      optInWeekly: body.optInWeekly,
    },
  };
}

export function parseCodeIssueBody(
  raw: unknown,
): { ok: true; value: CodeIssueRequest } | { ok: false; message: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, message: "Ungültige Anfrage." };
  const body = raw as Record<string, unknown>;
  const deviceId = typeof body.deviceId === "string" ? body.deviceId.trim() : "";
  if (!DEVICE_ID_RE.test(deviceId)) return { ok: false, message: "Gerätekennung fehlt oder ist ungültig." };
  const version = typeof body.version === "string" ? body.version.trim() : "";
  if (!version) return { ok: false, message: "Unbekannte Version." };
  const lang = body.lang === "de" || body.lang === "en" || body.lang === "nl" ? body.lang : null;
  if (!lang) return { ok: false, message: "Unbekannte Sprache." };
  return { ok: true, value: { deviceId, version, lang } };
}
