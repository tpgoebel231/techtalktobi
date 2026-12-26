import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  TAD_CRITERIA,
  TAD_DEFAULT_VERSION,
  TAD_FOOTNOTE_RARE,
  TAD_REGIONS,
} from "../data/tad-catalog.ts";

const source = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

describe("TAD rating catalog and page", () => {
  it("keeps Tobias's German criteria, drops the school bus, and never ships his scores", () => {
    assert.equal(TAD_CRITERIA.length, 37);
    assert.equal(TAD_REGIONS.DE.length, 16);
    assert.equal(TAD_REGIONS.CH.length, 26);
    assert.equal(TAD_DEFAULT_VERSION.label, "2026.45.100 (FSD 14.3.13)");
    assert.equal(
      TAD_CRITERIA.find((item) => item.id === "lane-change-dense")?.label,
      "Geschmeidige und sichere Spurwechsel im dichten Verkehr (Stoßstange an Stoßstange)",
    );
    assert.ok(!TAD_CRITERIA.some((item) => item.label.includes("Schulbus")));
    assert.equal(TAD_FOOTNOTE_RARE, "*schwer zu testen, da sehr selten");
    const page = source("src/pages/tad-bewertung.tsx");
    assert.match(page, /Deutschland und der Schweiz/);
    assert.match(page, /READY FOR UNSUPERVISED\?/);
    assert.match(page, /nicht getestet/);
    assert.doesNotMatch(page, /self-driving|selbstfahrend/i);
    assert.match(page, /überwachtes/);
    assert.match(page, /Stufe 2/);
    assert.doesNotMatch(page, /\u2014|\u2013/);
    assert.doesNotMatch(source("src/data/tad-catalog.ts"), /"14\.3\.13": "9"/);
  });

  it("replaces the old FSD matrix routes and lists the German page in the sitemap", () => {
    const research = source("src/data/research.ts");
    assert.doesNotMatch(research, /fsd-matrix/);
    assert.doesNotMatch(research, /fsdMatrix/);
    const sitemap = source("public/sitemap.xml");
    assert.doesNotMatch(sitemap, /fsd-matrix/);
    assert.match(sitemap, /https:\/\/techtalktobi.com\/de\/tad-bewertung/);
    assert.doesNotMatch(sitemap, /\/en\/tad-bewertung/);
    const redirects = source("scripts/prepare-github-pages.mjs");
    assert.match(redirects, /"\/de\/research\/fsd-matrix": "\/de\/tad-bewertung"/);
    assert.match(redirects, /"\/en\/research\/fsd-matrix": "\/de\/tad-bewertung"/);
    assert.match(source("src/pages/research-category.tsx"), /tad-bewertung/);
  });
});
