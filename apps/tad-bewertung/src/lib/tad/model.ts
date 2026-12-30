import { normalizeRecoveryCode } from "./recovery.ts";
import {
  COUNTRY_ID_SET,
  CRITERION_IDS,
  CRITERION_ID_SET,
  DEVICE_ID_RE,
  LIMITS,
  REGIONS,
  ROADS,
  type CountryId,
  type RoadId,
} from "./catalog.ts";

export type RatingValue = {
  score: number | null;
  comment: string;
};

export type VoteInput = {
  deviceId: string;
  versionId: string;
  country: CountryId;
  region: string;
  road: RoadId;
  unsupervised: "ja" | "nein";
  ratings: Record<string, RatingValue>;
  generalComment: string;
};

export type ParsedVote = VoteInput & {
  recoveryCode: string | null;
};

export type ParseResult<T> = { ok: true; value: T } | { ok: false; message: string };

const ROAD_IDS = new Set(ROADS.map((item) => item.id));

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function cleanComment(value: unknown): ParseResult<string> {
  if (value == null) return { ok: true, value: "" };
  if (typeof value !== "string") return { ok: false, message: "Kommentar muss Text sein." };
  const text = value.replace(/\u0000/g, "").trim();
  if (text.length > LIMITS.commentChars) {
    return { ok: false, message: `Kommentare dürfen höchstens ${LIMITS.commentChars} Zeichen haben.` };
  }
  return { ok: true, value: text };
}

export function parseVoteBody(raw: unknown, versionIds: Set<string>): ParseResult<ParsedVote> {
  const body = asRecord(raw);
  if (!body) return { ok: false, message: "Ungültige Anfrage." };

  const recoveryRaw = body.recoveryCode;
  let recoveryCode: string | null = null;
  if (recoveryRaw != null && recoveryRaw !== "") {
    recoveryCode = normalizeRecoveryCode(recoveryRaw);
    if (!recoveryCode) return { ok: false, message: "Wiederherstellungscode ist ungültig." };
  }

  const deviceId = typeof body.deviceId === "string" ? body.deviceId.trim() : "";
  if (!recoveryCode && !DEVICE_ID_RE.test(deviceId)) {
    return { ok: false, message: "Gerätekennung fehlt oder ist ungültig." };
  }
  if (deviceId && !DEVICE_ID_RE.test(deviceId)) {
    return { ok: false, message: "Gerätekennung fehlt oder ist ungültig." };
  }

  const versionId = typeof body.versionId === "string" ? body.versionId.trim() : "";
  if (!versionIds.has(versionId)) return { ok: false, message: "Unbekannte Version." };

  const country =
    typeof body.country === "string" && COUNTRY_ID_SET.has(body.country) ? (body.country as CountryId) : null;
  if (!country) return { ok: false, message: "Bitte ein Land wählen." };

  const region = typeof body.region === "string" ? body.region.trim() : "";
  if (!REGIONS[country].includes(region)) {
    return { ok: false, message: "Bitte eine Region wählen." };
  }

  const road = typeof body.road === "string" && ROAD_IDS.has(body.road as RoadId) ? (body.road as RoadId) : null;
  if (!road) return { ok: false, message: "Bitte Stadt, Land oder Autobahn wählen." };

  const unsupervised = body.unsupervised === "ja" || body.unsupervised === "nein" ? body.unsupervised : null;
  if (!unsupervised) return { ok: false, message: "Bitte die Frage READY FOR UNSUPERVISED? mit Ja oder Nein beantworten." };

  const ratingsRaw = asRecord(body.ratings);
  if (!ratingsRaw) return { ok: false, message: "Bewertungen fehlen." };

  const ratings: Record<string, RatingValue> = {};
  for (const id of CRITERION_IDS) {
    const entry = asRecord(ratingsRaw[id]);
    if (!entry) {
      // Older clients may omit the newest criterion. Treat that as skipped.
      if (id === "c43") {
        ratings[id] = { score: null, comment: "" };
        continue;
      }
      return { ok: false, message: "Bitte jedes Kriterium bewerten oder als zu selten getestet markieren." };
    }
    let score: number | null = null;
    if (entry.score === null || entry.score === "skip") {
      score = null;
    } else if (typeof entry.score === "number" && Number.isInteger(entry.score) && entry.score >= 0 && entry.score <= 10) {
      score = entry.score;
    } else {
      return { ok: false, message: "Bewertungen müssen ganze Zahlen von 0 bis 10 sein, oder zu selten getestet." };
    }
    const comment = cleanComment(entry.comment);
    if (!comment.ok) return comment;
    ratings[id] = { score, comment: comment.value };
  }

  for (const key of Object.keys(ratingsRaw)) {
    if (!CRITERION_ID_SET.has(key)) return { ok: false, message: "Unbekanntes Kriterium." };
  }

  const generalComment = cleanComment(body.generalComment);
  if (!generalComment.ok) return generalComment;

  return {
    ok: true,
    value: {
      deviceId,
      versionId,
      country,
      region,
      road,
      unsupervised,
      ratings,
      generalComment: generalComment.value,
      recoveryCode,
    },
  };
}

export type ResultFilters = {
  versionId: string;
  country: CountryId | null;
  region: string | null;
  road: RoadId | null;
};

export function parseResultFilters(
  params: URLSearchParams,
  versionIds: Set<string>,
): ParseResult<ResultFilters> {
  const versionId = (params.get("version") ?? "").trim();
  if (!versionIds.has(versionId)) return { ok: false, message: "Unbekannte Version." };

  const countryRaw = (params.get("country") ?? "").trim();
  const country = countryRaw === "" ? null : COUNTRY_ID_SET.has(countryRaw) ? (countryRaw as CountryId) : undefined;
  if (country === undefined) return { ok: false, message: "Ungültiges Land." };

  const regionRaw = (params.get("region") ?? "").trim();
  let region: string | null = null;
  if (regionRaw) {
    if (!country) return { ok: false, message: "Region braucht ein Land." };
    if (!REGIONS[country].includes(regionRaw)) return { ok: false, message: "Ungültige Region." };
    region = regionRaw;
  }

  const roadRaw = (params.get("road") ?? "").trim();
  const road =
    roadRaw === "" ? null : ROAD_IDS.has(roadRaw as RoadId) ? (roadRaw as RoadId) : undefined;
  if (road === undefined) return { ok: false, message: "Ungültiger Straßentyp." };

  return { ok: true, value: { versionId, country, region, road } };
}
