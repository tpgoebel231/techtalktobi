import { CRITERION_IDS } from "./catalog.ts";
import type { RatingValue } from "./model.ts";

/** Named constants for the outlier rule. */
export const OUTLIER_MIN_REAL_VOTES = 5;
export const OUTLIER_MIN_CRITERIA = 6;
export const OUTLIER_MIN_DELTA = 4;

export const SAME_SCORE_MESSAGE =
  "Bitte nicht bei jedem Kriterium dieselbe Note vergeben. Die Stimme wurde nicht gespeichert.";
export const OUTLIER_MESSAGE =
  "Diese Bewertung weicht in mehreren Kriterien stark vom bisherigen Mittelwert ab und wurde nicht gespeichert. Bitte prüfe deine Noten.";

export function isDemoDevice(deviceId: string): boolean {
  return deviceId === "demo-1" || deviceId === "demo-2" || deviceId === "demo-3" || deviceId.startsWith("demo-");
}

export function allCriteriaSameScore(ratings: Record<string, RatingValue>): boolean {
  const scores = CRITERION_IDS.map((id) => ratings[id]?.score);
  if (scores.some((score) => typeof score !== "number")) return false;
  return scores.every((score) => score === scores[0]);
}

export type BaselineVote = {
  deviceId: string;
  ratings: Record<string, RatingValue>;
};

/** Off unless TAD_OUTLIER_CHECK is 1 or true. */
export function outlierCheckEnabled(): boolean {
  const value = process.env.TAD_OUTLIER_CHECK?.trim().toLowerCase() ?? "";
  return value === "1" || value === "true";
}

export function reviewSubmission(
  ratings: Record<string, RatingValue>,
  priorVotes: BaselineVote[],
  deviceId: string,
): { ok: true } | { ok: false; message: string } {
  if (allCriteriaSameScore(ratings)) return { ok: false, message: SAME_SCORE_MESSAGE };

  const others = priorVotes.filter((vote) => vote.deviceId !== deviceId);
  const realCount = others.filter((vote) => !isDemoDevice(vote.deviceId)).length;
  if (realCount < OUTLIER_MIN_REAL_VOTES) return { ok: true };

  let deviant = 0;
  for (const id of CRITERION_IDS) {
    const score = ratings[id]?.score;
    if (typeof score !== "number") continue;
    const prior = others
      .map((vote) => vote.ratings[id]?.score)
      .filter((value): value is number => typeof value === "number");
    if (prior.length === 0) continue;
    const mean = prior.reduce((sum, value) => sum + value, 0) / prior.length;
    if (Math.abs(score - mean) >= OUTLIER_MIN_DELTA) deviant += 1;
  }
  if (deviant >= OUTLIER_MIN_CRITERIA) return { ok: false, message: OUTLIER_MESSAGE };
  return { ok: true };
}
