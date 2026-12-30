import { DEVICE_ID_RE } from "./catalog.ts";

export const EMAILCODE_LANGS = new Set(["de", "en", "nl"]);
export const EMAILCODE_MAX_PER_HOUR = 3;
export const EMAILCODE_WINDOW_MS = 60 * 60 * 1000;

export type EmailCodeRequest = {
  email: string;
  lang: "de" | "en" | "nl";
  deviceId: string;
  optInVersion: boolean;
  optInWeekly: boolean;
};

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
  if (!DEVICE_ID_RE.test(deviceId)) return { ok: false, message: "Gerätekennung fehlt oder ist ungültig." };
  if (typeof body.optInVersion !== "boolean" || typeof body.optInWeekly !== "boolean") {
    return { ok: false, message: "Bitte die Angaben prüfen." };
  }
  return {
    ok: true,
    value: {
      email,
      lang,
      deviceId,
      optInVersion: body.optInVersion,
      optInWeekly: body.optInWeekly,
    },
  };
}
