import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { copy } from "../data/copy.ts";

describe("About pages after removing the Talk-to-Helga call", () => {
  it("does not import the Helga call component", () => {
    const src = readFileSync(new URL("../pages/about.tsx", import.meta.url), "utf8");
    assert.equal(src.includes("HelgaCall"), false);
    assert.equal(src.includes("helga-call"), false);
  });

  it("does not ship Helga call copy", () => {
    assert.equal("helga" in copy.en, false);
    assert.equal("helga" in copy.de, false);
  });
});
