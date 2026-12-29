import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CRITERION_IDS } from "./catalog.ts";
import {
  MIN_SCORED_CRITERIA,
  MIN_SCORED_MESSAGE,
  OUTLIER_MESSAGE,
  OUTLIER_MIN_CRITERIA,
  OUTLIER_MIN_DELTA,
  OUTLIER_MIN_REAL_VOTES,
  SAME_SCORE_MESSAGE,
  allCriteriaSameScore,
  outlierCheckEnabled,
  reviewSubmission,
  scoredCriteriaCount,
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

  it("treats skipped criteria as absent when checking for one repeated score", () => {
    const skipped = ratings(7, { [CRITERION_IDS[0]!]: null });
    assert.equal(allCriteriaSameScore(skipped), true);
    assert.equal(allCriteriaSameScore(ratings(7, { [CRITERION_IDS[0]!]: 6 })), false);
    assert.equal(allCriteriaSameScore(ratings(null, { [CRITERION_IDS[0]!]: 7 })), false);
  });

  it("requires at least half of the criteria to have a numeric score", () => {
    assert.equal(MIN_SCORED_CRITERIA, Math.ceil(CRITERION_IDS.length / 2));
    assert.equal(MIN_SCORED_CRITERIA, 19);
    assert.equal(
      MIN_SCORED_MESSAGE,
      "Bitte mindestens 19 der 37 Kriterien benoten. Die Stimme wurde nicht gespeichert.",
    );
    const eighteen = ratings(null, Object.fromEntries(CRITERION_IDS.slice(0, 18).map((id) => [id, 8])));
    const nineteen = ratings(null, Object.fromEntries(CRITERION_IDS.slice(0, 19).map((id) => [id, 8])));
    assert.equal(scoredCriteriaCount(eighteen), 18);
    assert.equal(scoredCriteriaCount(nineteen), 19);
  });

  it("keeps the outlier check on unless TAD_OUTLIER_CHECK is 0 or false", () => {
    const previous = process.env.TAD_OUTLIER_CHECK;
    try {
      delete process.env.TAD_OUTLIER_CHECK;
      assert.equal(outlierCheckEnabled(), true);
      process.env.TAD_OUTLIER_CHECK = "0";
      assert.equal(outlierCheckEnabled(), false);
      process.env.TAD_OUTLIER_CHECK = "false";
      assert.equal(outlierCheckEnabled(), false);
      process.env.TAD_OUTLIER_CHECK = "1";
      assert.equal(outlierCheckEnabled(), true);
    } finally {
      if (previous === undefined) delete process.env.TAD_OUTLIER_CHECK;
      else process.env.TAD_OUTLIER_CHECK = previous;
    }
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
