import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { TAD_CRITERIA } from "../data/tad-criteria.ts";

describe("TAD catalog", () => {
  it("keeps 37 German criteria without the school-bus row", () => {
    assert.equal(TAD_CRITERIA.length, 37);
    assert.ok(TAD_CRITERIA.some((item) => item.rare));
    assert.equal(
      TAD_CRITERIA.some((item) => /Schulbus|READY FOR UNSUPERVISED/.test(item.text)),
      false,
    );
    assert.equal(
      TAD_CRITERIA.find((item) => item.id === "c7")?.text,
      "Geschmeidiges und sicheres Wechseln der Spur im dichten Verkehr (Stoßstange an Stoßstange)",
    );
    assert.equal(
      TAD_CRITERIA.find((item) => item.id === "c9")?.text,
      "Geschmeidiges und sicheres Linksabbiegen über mehrere Fahrstreifen bei Gegenverkehr",
    );
    assert.equal(
      TAD_CRITERIA.find((item) => item.id === "c20")?.text,
      "Korrektes Verhalten bei gelb blinkenden oder ausgefallenen Ampeln",
    );
    assert.equal(
      TAD_CRITERIA.find((item) => item.id === "c39")?.text,
      "Fahrten ohne Betätigung des Fahrpedals",
    );
    assert.equal(
      TAD_CRITERIA.some((item) => /Gaspedal/.test(item.text)),
      false,
    );
  });
});
