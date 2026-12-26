import {
  COMMENT_MAX,
  CRITERION_IDS,
  DEVICE_ID_RE,
  isCountry,
  isRegion,
  isRoadType,
  isUnsupervised,
  type Country,
  type RoadType,
  type Unsupervised,
} from "./catalog.ts";

export type RatingInput = {
  criterionId: string;
  score: number | null;
  skipped: boolean;
  comment: string | null;
};

export type VoteInput = {
  deviceId: string;
  versionId: string;
  country: Country;
  region: string;
  roadType: RoadType;
  unsupervised: Unsupervised | null;
  ratings: RatingInput[];
};

export type ParseResult<T> = { ok: true; value: T } | { ok: false; message: string };

const HTML_RE = /<\/?[a-z][\s\S]*>/i;
const CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

export function sanitizeComment(raw: unknown): ParseResult<string | null> {
  if (raw == null) return { ok: true, value: null };
  if (typeof raw !== "string") return { ok: false, message: "Kommentar muss Text sein." };
  const trimmed = raw.replace(/\r\n/g, "\n").trim();
  if (trimmed === "") return { ok: true, value: null };
  if (trimmed.length > COMMENT_MAX) {
    return { ok: false, message: `Kommentare dürfen höchstens ${COMMENT_MAX} Zeichen haben.` };
  }
  if (CONTROL_RE.test(trimmed) || HTML_RE.test(trimmed) || trimmed.includes("<") || trimmed.includes(">")) {
    return { ok: false, message: "Kommentare dürfen kein HTML enthalten." };
  }
  return { ok: true, value: trimmed };
}

export function parseVoteBody(body: unknown): ParseResult<VoteInput> {
  if (!body || typeof body !== "object") return { ok: false, message: "Ungültige Bewertung." };
  const data = body as Record<string, unknown>;
  const deviceId = typeof data.deviceId === "string" ? data.deviceId.trim() : "";
  if (!DEVICE_ID_RE.test(deviceId)) return { ok: false, message: "Gerätekennung fehlt oder ist ungültig." };
  const versionId = typeof data.versionId === "string" ? data.versionId.trim() : "";
  if (!/^[a-z0-9._-]{3,80}$/i.test(versionId)) return { ok: false, message: "Softwareversion fehlt." };
  const country = typeof data.country === "string" ? data.country.trim() : "";
  if (!isCountry(country)) return { ok: false, message: "Bitte Deutschland oder Schweiz wählen." };
  const region = typeof data.region === "string" ? data.region.trim() : "";
  if (!isRegion(country, region)) {
    return { ok: false, message: country === "DE" ? "Bitte ein Bundesland wählen." : "Bitte einen Kanton wählen." };
  }
  const roadType = typeof data.roadType === "string" ? data.roadType.trim() : "";
  if (!isRoadType(roadType)) return { ok: false, message: "Bitte Stadt, Land oder Autobahn wählen." };

  let unsupervised: Unsupervised | null = null;
  if (data.unsupervised != null && data.unsupervised !== "") {
    if (typeof data.unsupervised !== "string" || !isUnsupervised(data.unsupervised)) {
      return { ok: false, message: "Die Abschlussfrage braucht Ja oder Nein." };
    }
    unsupervised = data.unsupervised;
  }

  if (!Array.isArray(data.ratings)) return { ok: false, message: "Bewertungen fehlen." };
  if (data.ratings.length > CRITERION_IDS.size) return { ok: false, message: "Zu viele Kriterien." };

  const seen = new Set<string>();
  const ratings: RatingInput[] = [];
  for (const row of data.ratings) {
    if (!row || typeof row !== "object") return { ok: false, message: "Ungültiges Kriterium." };
    const item = row as Record<string, unknown>;
    const criterionId = typeof item.criterionId === "string" ? item.criterionId.trim() : "";
    if (!CRITERION_IDS.has(criterionId) || seen.has(criterionId)) {
      return { ok: false, message: "Unbekanntes oder doppeltes Kriterium." };
    }
    seen.add(criterionId);
    const skipped = item.skipped === true || item.score === "skip" || item.score == null;
    let score: number | null = null;
    if (!skipped) {
      const n = typeof item.score === "number" ? item.score : Number(item.score);
      if (!Number.isInteger(n) || n < 0 || n > 10) {
        return { ok: false, message: "Bewertungen gehen von 0 bis 10." };
      }
      score = n;
    }
    const comment = sanitizeComment(item.comment);
    if (!comment.ok) return comment;
    ratings.push({ criterionId, score, skipped, comment: comment.value });
  }

  const answered = ratings.some((row) => !row.skipped) || unsupervised != null;
  if (!answered) return { ok: false, message: "Bitte mindestens ein Kriterium oder die Abschlussfrage bewerten." };

  return {
    ok: true,
    value: { deviceId, versionId, country, region, roadType, unsupervised, ratings },
  };
}

export type ResultFilters = {
  versionId: string;
  country: Country | null;
  region: string | null;
  roadType: RoadType | null;
};

export function parseResultFilters(url: URL): ParseResult<ResultFilters> {
  const versionId = (url.searchParams.get("version") ?? "").trim();
  if (!/^[a-z0-9._-]{3,80}$/i.test(versionId)) return { ok: false, message: "Softwareversion fehlt." };
  const countryRaw = (url.searchParams.get("country") ?? "").trim();
  if (countryRaw !== "" && !isCountry(countryRaw)) return { ok: false, message: "Unbekanntes Land." };
  const country = countryRaw === "" ? null : countryRaw;
  const regionRaw = (url.searchParams.get("region") ?? "").trim();
  const region = regionRaw === "" ? null : regionRaw;
  if (region && (!country || !isRegion(country, region))) {
    return { ok: false, message: "Unbekanntes Bundesland oder Kanton." };
  }
  const roadRaw = (url.searchParams.get("road") ?? "").trim();
  if (roadRaw !== "" && !isRoadType(roadRaw)) return { ok: false, message: "Unbekannte Straßenart." };
  const roadType = roadRaw === "" ? null : roadRaw;
  return { ok: true, value: { versionId, country, region, roadType } };
}
