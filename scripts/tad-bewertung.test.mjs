import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import {
  DE_ONLY_PAGES,
  LEGACY_PAGE_REDIRECTS,
  canonicalRoutes,
  loadResearchPieces,
  seoForRoute,
} from "./prepare-github-pages.mjs";

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("TAD rating page is German-only, prerendered, and in the sitemap", async () => {
  const pieces = await loadResearchPieces();
  const routes = canonicalRoutes(pieces);
  assert.ok(routes.includes("/de/tad-bewertung"));
  assert.ok(!routes.includes("/en/tad-bewertung"));
  assert.equal(DE_ONLY_PAGES["tad-bewertung"].title, "TAD-Bewertung · TechTalkTobi");
  const seo = seoForRoute("/de/tad-bewertung", pieces);
  assert.equal(seo.htmlLang, "de");
  assert.deepEqual(
    seo.alternates.map((alt) => alt.hreflang),
    ["de"],
  );
  const sitemap = source("public/sitemap.xml");
  assert.match(sitemap, /<loc>https:\/\/techtalktobi.com\/de\/tad-bewertung<\/loc>/);
  assert.doesNotMatch(sitemap, /fsd-matrix/);
});

test("old FSD matrix URLs bounce to the TAD rating page", () => {
  assert.equal(LEGACY_PAGE_REDIRECTS["/de/research/fsd-matrix"], "/de/tad-bewertung");
  assert.equal(LEGACY_PAGE_REDIRECTS["/en/research/fsd-matrix"], "/de/tad-bewertung");
  assert.equal(LEGACY_PAGE_REDIRECTS["/research/fsd-matrix"], "/de/tad-bewertung");
  assert.equal(LEGACY_PAGE_REDIRECTS["/en/tad-bewertung"], "/de/tad-bewertung");
  assert.equal(existsSync(new URL("../src/components/fsd-matrix.tsx", import.meta.url)), false);
  assert.equal(existsSync(new URL("../public/research/fsd-matrix.png", import.meta.url)), false);
  assert.match(
    source("src/routes/$locale/research/fsd-matrix.tsx"),
    /to: "\/\$locale\/tad-bewertung"/,
  );
});
