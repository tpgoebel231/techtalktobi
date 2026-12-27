import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import {
  DE_ONLY_PAGES,
  LEGACY_PAGE_REDIRECTS,
  SITE_ORIGIN,
  canonicalRoutes,
  githubPagesStartOptions,
  loadResearchPieces,
  seoForRoute,
} from "./prepare-github-pages.mjs";

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("TAD rating page is German-only, prerendered, and listed in the sitemap", async () => {
  const pieces = await loadResearchPieces();
  const routes = canonicalRoutes(pieces);
  const prerendered = (await githubPagesStartOptions()).pages.map((page) => page.path);
  assert.ok(routes.includes("/de/tad-bewertung"));
  assert.ok(prerendered.includes("/de/tad-bewertung"));
  assert.ok(!routes.includes("/en/tad-bewertung"));
  const seo = seoForRoute("/de/tad-bewertung", pieces);
  assert.equal(seo.title, DE_ONLY_PAGES["tad-bewertung"].title);
  assert.deepEqual(seo.alternates.map((alt) => alt.hreflang), ["de"]);
  assert.equal(seo.canonical, `${SITE_ORIGIN}/de/tad-bewertung`);
  assert.doesNotMatch(seo.description, /\u2014|\u2013/);
  const sitemap = source("public/sitemap.xml");
  assert.match(sitemap, /<loc>https:\/\/techtalktobi.com\/de\/tad-bewertung<\/loc>/);
  assert.doesNotMatch(sitemap, /\/en\/tad-bewertung/);
  assert.doesNotMatch(sitemap, /fsd-matrix/);
});

test("old FSD matrix URLs forward to the TAD rating page", () => {
  assert.equal(LEGACY_PAGE_REDIRECTS["/de/research/fsd-matrix"], "/de/tad-bewertung");
  assert.equal(LEGACY_PAGE_REDIRECTS["/en/research/fsd-matrix"], "/de/tad-bewertung");
  assert.equal(LEGACY_PAGE_REDIRECTS["/research/fsd-matrix"], "/de/tad-bewertung");
  assert.equal(LEGACY_PAGE_REDIRECTS["/en/tad-bewertung"], "/de/tad-bewertung");
});

test("old simplified FSD matrix is gone and the topic page links to TAD", async () => {
  const pieces = await loadResearchPieces();
  assert.equal(
    pieces.some((piece) => piece.slug === "fsd-matrix"),
    false,
  );
  assert.equal(existsSync(new URL("../src/components/fsd-matrix.tsx", import.meta.url)), false);
  assert.equal(existsSync(new URL("../public/research/fsd-matrix.png", import.meta.url)), false);
  const topic = source("src/pages/research-category.tsx");
  assert.match(topic, /\/de\/tad-bewertung|tad-bewertung/);
  assert.match(topic, /Tesla Assisted Driving/);
  const page = source("src/pages/tad-bewertung.tsx");
  assert.match(page, /Deutschland und der\s+Schweiz/);
  assert.match(page, /Stufe 2/);
  assert.doesNotMatch(page, /autonom|selbstfahr|self-driving|Autopilot/i);
  const ui = source("src/components/tad-bewertung.tsx");
  assert.match(ui, /nicht getestet/);
  assert.match(ui, /Ich fahre diese Version selbst\./);
  assert.doesNotMatch(ui, /Melden/);
  assert.match(ui, /zu wenig Stimmen/);
  assert.match(source("src/lib/tad.ts"), /https:\/\/tad-bewertung\.apps\.grok\.bot/);
  assert.doesNotMatch(source("src/lib/tad.ts"), /tad-bewertung\.grok\.me/);
  assert.match(ui, /TAD_UNSUPERVISED_LABEL/);
  assert.match(source("src/lib/tad.ts"), /READY FOR UNSUPERVISED\?/);
  assert.doesNotMatch(ui, /dangerouslySetInnerHTML/);
  const criteriaSrc = source("src/data/tad-criteria.ts");
  assert.match(criteriaSrc, /Geschmeidige und sichere Spurwechsel im dichten Verkehr \(Stoßstange an Stoßstange\)/);
  assert.doesNotMatch(criteriaSrc, /Schulbus/);
  assert.match(criteriaSrc, /Linksabbiegen über mehrere Fahrstreifen bei Gegenverkehr/);
  assert.match(criteriaSrc, /gelb blinkenden oder ausgefallenen Ampeln/);
  assert.doesNotMatch(criteriaSrc, /Chuck Cook/);
  assert.doesNotMatch(page + ui, /ASTRA|Zulassung|Freigabe in der Schweiz/);
  assert.equal([...criteriaSrc.matchAll(/"id": "c/g)].length, 37);
  const dumped = criteriaSrc + source("apps/tad-bewertung/src/lib/tad/criteria.ts");
  assert.doesNotMatch(dumped, /"scores"/);
  assert.doesNotMatch(page + ui, /\u2014|\u2013/);
});

test("TAD page uses the new road label, a short intro, and scrolls to step 3", () => {
  const page = source("src/pages/tad-bewertung.tsx");
  const ui = source("src/components/tad-bewertung.tsx");
  assert.match(ui, /Überwiegend fahre ich/);
  assert.doesNotMatch(ui, /Wo fährst du hauptsächlich\?/);
  assert.doesNotMatch(page, /eingreifen|bleibst Fahrer|subjektive Einschätzungen/);
  assert.match(page, /Deutschland und der\s+Schweiz/);
  assert.match(ui, /Ich fahre diese Version selbst\./);
  assert.match(ui, /ratingRef/);
  assert.match(ui, /window\.scrollTo/);
});
