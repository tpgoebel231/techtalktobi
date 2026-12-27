import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import {
  LEGACY_PAGE_REDIRECTS,
  canonicalRoutes,
  githubPagesStartOptions,
  loadResearchPieces,
} from "./prepare-github-pages.mjs";

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const exists = (path) => existsSync(new URL(`../${path}`, import.meta.url));

const REMOVED_TAD_PATHS = [
  "/tad-wiki",
  "/tad-wiki/bewerten",
  "/tad-wiki/bewertungen",
  "/tad-bewertung",
  "/de/tad-bewertung",
  "/en/tad-bewertung",
  "/de/tad-wiki",
  "/en/tad-wiki",
  "/de/tad-wiki/bewerten",
  "/de/tad-wiki/bewertungen",
  "/en/tad-wiki/bewerten",
  "/en/tad-wiki/bewertungen",
  "/research/fsd-matrix",
  "/en/research/fsd-matrix",
  "/de/research/fsd-matrix",
];

test("TAD WIKI moved to tadtracker.org: its pages and forwards are gone from techtalktobi.com", async () => {
  const pieces = await loadResearchPieces();
  const routes = canonicalRoutes(pieces);
  const prerendered = (await githubPagesStartOptions()).pages.map((page) => page.path);
  for (const path of REMOVED_TAD_PATHS) {
    assert.ok(!routes.includes(path), `${path} is still a canonical route`);
    assert.ok(!prerendered.includes(path), `${path} is still prerendered`);
    assert.ok(!(path in LEGACY_PAGE_REDIRECTS), `${path} still forwards somewhere`);
  }
  for (const [from, to] of Object.entries(LEGACY_PAGE_REDIRECTS)) {
    assert.doesNotMatch(to, /tad-wiki|tad-bewertung/, `${from} forwards to a removed TAD page`);
  }
  const sitemap = source("public/sitemap.xml");
  assert.doesNotMatch(sitemap, /tad-wiki|tad-bewertung/);
});

test("TAD WIKI frontend sources are removed, the tad-bewertung backend app stays", () => {
  for (const path of [
    "src/routes/tad-wiki.tsx",
    "src/routes/tad-wiki/bewerten.tsx",
    "src/routes/tad-wiki/bewertungen.tsx",
    "src/routes/tad-bewertung.tsx",
    "src/routes/$locale/tad-bewertung.tsx",
    "src/components/tad-wiki-form.tsx",
    "src/components/tad-wiki-results.tsx",
    "src/pages/tad-wiki.tsx",
    "src/lib/tad.ts",
  ]) {
    assert.equal(exists(path), false, `${path} should be deleted`);
  }
  assert.ok(exists("apps/tad-bewertung/src/routes/api/tad.ts"));
});

test("the autonomous driving topic links to TAD Tracker on tadtracker.org", () => {
  const topic = source("src/pages/research-category.tsx");
  assert.match(topic, /href="https:\/\/tadtracker\.org"/);
  assert.match(topic, />\s*TAD Tracker\s*</);
  assert.doesNotMatch(topic, /tad-wiki|TAD WIKI/);
  assert.doesNotMatch(topic, /\u2014|\u2013/);
});

test("the Impressum forwards from the removal stay in place", () => {
  assert.equal(LEGACY_PAGE_REDIRECTS["/impressum"], "/");
  assert.equal(LEGACY_PAGE_REDIRECTS["/de/impressum"], "/de/");
});
