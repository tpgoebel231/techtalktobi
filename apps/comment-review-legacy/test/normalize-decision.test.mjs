import test from "node:test";
import assert from "node:assert/strict";
import { boolFlag, normalizeDecision } from "../server/lib/decision.js";

const ids = new Set(["Ugx1", "Ugx2"]);
const at = "2026-11-20T17:00:00.000Z";

function clean(d, i = 0) {
  const errs = [];
  const out = normalizeDecision(d, "yt-week-2026-11-20", ids, i, errs, at);
  return { out, errs };
}

test("boolFlag is true only for boolean true", () => {
  assert.equal(boolFlag(true), true);
  assert.equal(boolFlag(false), false);
  assert.equal(boolFlag(undefined), false);
  assert.equal(boolFlag("true"), false);
  assert.equal(boolFlag(1), false);
});

test("keeps existing fields and adds like/heart booleans", () => {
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

test("allows a heart without a Post/Skip/Instructions action", () => {
  const { out, errs } = clean({ comment_id: "Ugx1", like: false, heart: true });
  assert.deepEqual(errs, []);
  assert.equal(out.action, "");
  assert.equal(out.like, false);
  assert.equal(out.heart, true);
});

test("older payloads without like/heart default both to false", () => {
  const { out, errs } = clean({ comment_id: "Ugx1", action: "post", reply_text: "Thanks!" });
  assert.deepEqual(errs, []);
  assert.equal(out.like, false);
  assert.equal(out.heart, false);
  assert.equal(out.action, "post");
  assert.equal(out.reply_text, "Thanks!");
});

test("rejects empty action when both reactions are off", () => {
  const { errs } = clean({ comment_id: "Ugx1" });
  assert.ok(errs.some((e) => e.includes("like/heart must be set")));
});

test("still requires reply text for Post", () => {
  const { errs } = clean({ comment_id: "Ugx1", action: "post", reply_text: "  ", like: true });
  assert.ok(errs.some((e) => e.includes("reply_text is empty")));
});

test("rejects an unknown comment_id", () => {
  const { errs } = clean({ comment_id: "nope", action: "skip" });
  assert.ok(errs.some((e) => e.includes("unknown comment_id")));
});
