import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CRITERION_IDS } from "./catalog.ts";
import {
  OUTLIER_MESSAGE,
  OUTLIER_MIN_CRITERIA,
  OUTLIER_MIN_DELTA,
  OUTLIER_MIN_REAL_VOTES,
  SAME_SCORE_MESSAGE,
  reviewSubmission,
} from "./outlier.ts";

function ratings(score: number | null, overrides: Record<string, number | null> = {}) {
  return Object.fromEntries(
    CRITERION_IDS.map((id) => [id, { score: id in overrides ? overrides[id]! : score, comment: "" }]),
  );
}

function prior(count: number, score: number, demo = false) {
  return Array.from({ length: count }, (_, i) => ({
    deviceId: demo ? `demo-${i + 1}` : `device_${String(i).padStart(12, "0")}`,
    ratings: ratings(score),
  }));
}

describe("TAD outlier rule", () => {
  it("rejects a submission where every criterion has the same score", () => {
    const result = reviewSubmission(ratings(7), [], "device_newnewnewnew");
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.message, SAME_SCORE_MESSAGE);
  });

  it("allows a varied submission before five real votes", () => {
    const varied = ratings(8, { c5: 6, c6: 9 });
    const result = reviewSubmission(varied, prior(OUTLIER_MIN_REAL_VOTES - 1, 8), "device_newnewnewnew");
    assert.equal(result.ok, true);
  });

  it("does not count demo votes toward the five real votes", () => {
    const varied = ratings(1, { c5: 2 });
    const result = reviewSubmission(varied, prior(5, 8, true), "device_newnewnewnew");
    assert.equal(result.ok, true);
  });

  it("rejects a varied submission that misses the mean by M points in N criteria", () => {
    const overrides: Record<string, number> = {};
    for (const id of CRITERION_IDS.slice(0, OUTLIER_MIN_CRITERIA)) overrides[id] = 8 - OUTLIER_MIN_DELTA;
    const result = reviewSubmission(
      ratings(8, overrides),
      prior(OUTLIER_MIN_REAL_VOTES, 8),
      "device_newnewnewnew",
    );
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.message, OUTLIER_MESSAGE);
  });

  it("keeps a submission that misses the mean in fewer than N criteria", () => {
    const overrides: Record<string, number> = {};
    for (const id of CRITERION_IDS.slice(0, OUTLIER_MIN_CRITERIA - 1)) overrides[id] = 8 - OUTLIER_MIN_DELTA;
    const result = reviewSubmission(
      ratings(8, overrides),
      prior(OUTLIER_MIN_REAL_VOTES, 8),
      "device_newnewnewnew",
    );
    assert.equal(result.ok, true);
  });
});
