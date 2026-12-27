import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import {
  LEGACY_PAGE_REDIRECTS,
  SITE_ORIGIN,
  TAD_WIKI_PAGES,
  canonicalRoutes,
  githubPagesStartOptions,
  loadResearchPieces,
  seoForRoute,
} from "./prepare-github-pages.mjs";

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("TAD WIKI pages are German-only, prerendered, and listed in the sitemap", async () => {
  const pieces = await loadResearchPieces();
  const routes = canonicalRoutes(pieces);
  const prerendered = (await githubPagesStartOptions()).pages.map((page) => page.path);
  for (const path of Object.keys(TAD_WIKI_PAGES)) {
    assert.ok(routes.includes(path));
    assert.ok(prerendered.includes(path));
    const seo = seoForRoute(path, pieces);
    assert.equal(seo.title, TAD_WIKI_PAGES[path].title);
    assert.deepEqual(seo.alternates.map((alt) => alt.hreflang), ["de"]);
    assert.equal(seo.canonical, `${SITE_ORIGIN}${path}`);
    assert.doesNotMatch(seo.description, /\u2014|\u2013/);
  }
  assert.ok(!routes.includes("/en/tad-bewertung"));
  assert.ok(!routes.includes("/de/tad-bewertung"));
  const sitemap = source("public/sitemap.xml");
  assert.match(sitemap, /<loc>https:\/\/techtalktobi.com\/tad-wiki<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/techtalktobi.com\/tad-wiki\/bewerten<\/loc>/);
  assert.match(sitemap, /<loc>https:\/\/techtalktobi.com\/tad-wiki\/bewertungen<\/loc>/);
  assert.doesNotMatch(sitemap, /tad-bewertung/);
  assert.doesNotMatch(sitemap, /fsd-matrix/);
});

test("old TAD and FSD matrix URLs forward to the matching TAD WIKI page", () => {
  assert.equal(LEGACY_PAGE_REDIRECTS["/de/research/fsd-matrix"], "/tad-wiki");
  assert.equal(LEGACY_PAGE_REDIRECTS["/en/research/fsd-matrix"], "/tad-wiki");
  assert.equal(LEGACY_PAGE_REDIRECTS["/research/fsd-matrix"], "/tad-wiki");
  assert.equal(LEGACY_PAGE_REDIRECTS["/en/tad-bewertung"], "/tad-wiki");
  assert.equal(LEGACY_PAGE_REDIRECTS["/de/tad-bewertung"], "/tad-wiki");
  assert.equal(LEGACY_PAGE_REDIRECTS["/tad-bewertung"], "/tad-wiki");
  assert.equal(LEGACY_PAGE_REDIRECTS["/de/tad-wiki"], "/tad-wiki");
  assert.equal(LEGACY_PAGE_REDIRECTS["/de/tad-wiki/bewerten"], "/tad-wiki/bewerten");
  assert.equal(LEGACY_PAGE_REDIRECTS["/de/tad-wiki/bewertungen"], "/tad-wiki/bewertungen");
});

test("TAD WIKI landing, form, and results keep the approved copy", async () => {
  const pieces = await loadResearchPieces();
  assert.equal(
    pieces.some((piece) => piece.slug === "fsd-matrix"),
    false,
  );
  assert.equal(existsSync(new URL("../src/components/fsd-matrix.tsx", import.meta.url)), false);
  const topic = source("src/pages/research-category.tsx");
  assert.match(topic, /\/tad-wiki/);
  assert.match(topic, /Tesla Assisted Driving/);
  const landing = source("src/pages/tad-wiki.tsx");
  assert.match(
    landing,
    /Nutzer und Nutzerinnen von Tesla TAD bewerten subjektiv die Reife des Systems in diversen Fahr- und Verkehrssituationen\. Die Seite zeigt den Mittelwert aller eingereichten Bewertungen pro Land und Version\./,
  );
  assert.match(landing, /Subjektive Bewertung abgeben/);
  assert.match(landing, /Bewertungen einsehen/);
  assert.match(landing, /Zur Diskussion mit der Community/);
  assert.match(landing, /https:\/\/discord\.gg\/BXxCesG2d/);
  assert.match(landing, /rel="noopener noreferrer"/);
  assert.doesNotMatch(landing, /Fahrerassistenzsystem der Stufe 2/);
  const form = source("src/components/tad-wiki-form.tsx");
  const results = source("src/components/tad-wiki-results.tsx");
  assert.match(form, /zu selten getestet/);
  assert.doesNotMatch(form, /nicht getestet/);
  assert.doesNotMatch(form, /Ich fahre diese Version selbst\./);
  assert.match(form, /Überwiegend fahre ich/);
  assert.doesNotMatch(form, /Skala 0 bis 10/);
  assert.match(form, /So sind die Bewertungen gedacht: 0 = vollständig unfähig/);
  assert.doesNotMatch(form, /setStep|Weiter|>\s*Zurück\s*</);
  assert.match(form, /Version wählen/);
  assert.match(form, /Wo fährst du\?/);
  assert.match(form, /Kriterien bewerten/);
  assert.match(form, /deutlich besser als ein Mensch\./);
  assert.match(form, /Was du zu selten erlebt hast, markierst du als "zu selten getestet"\./);
  assert.doesNotMatch(form, /sehr schwach/);
  assert.match(form, /border-t border-border pt-8/);
  assert.match(form, /text-2xl font-bold text-fg">\{group\}/);
  assert.match(results, /border-t border-border pt-8/);
  assert.match(results, /text-2xl font-bold text-fg sm:px-5">\{group\}/);
  assert.match(form, /scrollToField/);
  assert.match(results, /zu wenig Stimmen/);
  assert.match(results, /Kommentare/);
  assert.match(results, /aria-modal="true"/);
  assert.match(results, /Escape/);
  assert.doesNotMatch(results, /Melden/);
  assert.doesNotMatch(results, /disabled=\{!filterCountry\}/);
  assert.match(results, /<optgroup label="Deutschland">/);
  assert.match(results, /<optgroup label="Schweiz">/);
  assert.match(results, /setFilterCountry\(country\)/);
  assert.match(results, /filterCountry === "DE" \? "Bundesland"/);
  assert.match(source("src/lib/tad.ts"), /https:\/\/tad-bewertung\.apps\.grok\.bot/);
  assert.doesNotMatch(landing + form + results, /ASTRA|Zulassung|Freigabe in der Schweiz/);
  assert.doesNotMatch(landing + form + results, /\u2014|\u2013/);
  const criteriaSrc = source("src/data/tad-criteria.ts");
  assert.doesNotMatch(criteriaSrc, /Einsatzfahrzeugen\*/);
  assert.doesNotMatch(criteriaSrc, /Handzeichen\*/);
  assert.equal([...criteriaSrc.matchAll(/"id": "c/g)].length, 37);
  assert.match(criteriaSrc, /Fahrten ohne Betätigung des Fahrpedals/);
  assert.doesNotMatch(criteriaSrc, /Gaspedal/);
  const bewertungen = source("src/routes/tad-wiki/bewertungen.tsx");
  assert.doesNotMatch(bewertungen, /drei Stimmen/);
  assert.match(bewertungen, /Wie gut meistert TAD bereits diverse Fahr- und Verkehrssituationen\?/);
  assert.match(bewertungen, /So sind die Bewertungen gedacht: 0 = vollständig unfähig/);
  const backLink = source("src/components/tad-wiki-back-link.tsx");
  assert.match(backLink, /to="\/tad-wiki"/);
  assert.match(backLink, /Zurück zum TAD WIKI/);
  for (const page of [source("src/routes/tad-wiki/bewerten.tsx"), bewertungen]) {
    assert.equal([...page.matchAll(/<TadWikiBackLink \/>/g)].length, 2);
  }
  assert.doesNotMatch(backLink, /\u2014|\u2013/);
});
