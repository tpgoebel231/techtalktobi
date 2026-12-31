import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { boolFlag, normalizeDecision } from "./decision.ts";

const ids = new Set(["Ugx1", "Ugx2"]);
const at = "2026-11-20T17:00:00.000Z";

function clean(decision: unknown, index = 0) {
  const errs: string[] = [];
  const out = normalizeDecision(decision, "yt-week-2026-11-20", ids, index, errs, at);
  return { out, errs };
}

describe("normalizeDecision", () => {
  it("boolFlag is true only for boolean true", () => {
    assert.equal(boolFlag(true), true);
    assert.equal(boolFlag(false), false);
    assert.equal(boolFlag(undefined), false);
    assert.equal(boolFlag("true"), false);
    assert.equal(boolFlag(1), false);
  });

  it("keeps existing fields and adds like/heart booleans", () => {
    const { out, errs } = clean({
      comment_id: "Ugx1",
      action: "skip",
      reply_text: "ignored for skip",
      instructions: "nope",
      like: true,
      heart: false,
    });
    assert.deepEqual(errs, []);
    assert.deepEqual(out, {
      batch_id: "yt-week-2026-11-20",
      comment_id: "Ugx1",
      action: "skip",
      reply_text: "ignored for skip",
      instructions: "",
      like: true,
      heart: false,
      decided_at: at,
    });
  });

  it("allows a heart without a Post/Skip/Instructions action", () => {
    const { out, errs } = clean({ comment_id: "Ugx1", like: false, heart: true });
    assert.deepEqual(errs, []);
    assert.equal(out.action, "");
    assert.equal(out.like, false);
    assert.equal(out.heart, true);
  });

  it("older payloads without like/heart default both to false", () => {
    const { out, errs } = clean({ comment_id: "Ugx1", action: "post", reply_text: "Thanks!" });
    assert.deepEqual(errs, []);
    assert.equal(out.like, false);
    assert.equal(out.heart, false);
    assert.equal(out.action, "post");
    assert.equal(out.reply_text, "Thanks!");
  });

  it("rejects empty action when both reactions are off", () => {
    const { errs } = clean({ comment_id: "Ugx1" });
    assert.ok(errs.some((error) => error.includes("like/heart must be set")));
  });

  it("still requires reply text for Post", () => {
    const { errs } = clean({ comment_id: "Ugx1", action: "post", reply_text: "  ", like: true });
    assert.ok(errs.some((error) => error.includes("reply_text is empty")));
  });

  it("rejects an unknown comment_id", () => {
    const { errs } = clean({ comment_id: "nope", action: "skip" });
    assert.ok(errs.some((error) => error.includes("unknown comment_id")));
  });
});
