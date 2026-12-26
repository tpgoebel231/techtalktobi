import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { OWNER_USER_ID, ownerMayModerate } from "./owner.ts";

describe("TAD admin owner check", () => {
  it("accepts only the owner, and the local simulated viewer only when unpublished", () => {
    assert.equal(
      ownerMayModerate({ verified: true, kind: "person", simulated: false, userId: OWNER_USER_ID }, true),
      true,
    );
    assert.equal(
      ownerMayModerate({ verified: true, kind: "person", simulated: false, userId: 1 }, true),
      false,
    );
    assert.equal(
      ownerMayModerate({ verified: true, kind: "person", simulated: true, userId: 0 }, true),
      false,
    );
    assert.equal(
      ownerMayModerate({ verified: true, kind: "person", simulated: true, userId: 0 }, false),
      true,
    );
    assert.equal(ownerMayModerate({ verified: false }, true), false);
  });
});
