import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import {
  canonicalRoutes,
  githubPagesStartOptions,
  loadResearchModule,
  loadResearchPieces,
  seoForRoute,
} from "./prepare-github-pages.mjs";

const source = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const exists = (path) => existsSync(new URL("../" + path, import.meta.url));

test("the autonomous driving topic starts with a localized TAD Tracker card", async () => {
  const mod = await loadResearchModule();
  const pieces = await loadResearchPieces();
  for (const [locale, url] of [
    ["de", "https://tadtracker.org/"],
    ["en", "https://tadtracker.org/en/"],
  ]) {
    const cards = mod.researchCategoryCards("autonomous-driving", locale);
    const first = cards[0];
    assert.equal(first.slug, "tad-tracker");
    assert.equal(first.title[locale], "TAD Tracker");
    assert.equal(first.externalUrl[locale], url);
    assert.doesNotMatch(first.dek[locale], /[\u2014\u2013]|autonom/i);
    assert.match(first.dek[locale], /Level 2/);
    assert.deepEqual(
      cards.slice(1).map((p) => p.slug),
      mod.researchInCategory("autonomous-driving", locale).map((p) => p.slug),
    );
    assert.ok(seoForRoute("/" + locale + "/research/topics/autonomous-driving", pieces).description.includes("TAD Tracker"));
    for (const topic of ["robotics", "muskonomy"]) {
      assert.deepEqual(mod.researchCategoryCards(topic, locale), mod.researchInCategory(topic, locale));
    }
  }
  const topic = source("src/pages/research-category.tsx");
  assert.match(topic, /researchCategoryCards\(slug, locale\)/);
  assert.match(source("src/components/research-category-tile.tsx"), /researchCategoryCards\(category\.slug, locale\)/);
  const card = source("src/components/research-card.tsx");
  assert.match(card, /<a href=\{piece\.externalUrl\[locale\]\}/);
  assert.match(card, /to="\/\$locale\/research\/\$slug"/);
  assert.doesNotMatch(topic, /tad-wiki|TAD WIKI/);
  assert.doesNotMatch(topic, /[\u2014\u2013]/);
});

test("external research cards create no detail pages or sitemap entries", async () => {
  const mod = await loadResearchModule();
  const pieces = await loadResearchPieces();
  const routes = canonicalRoutes(pieces);
  const prerendered = (await githubPagesStartOptions()).pages.map((page) => page.path);
  const sitemap = source("public/sitemap.xml");
  assert.doesNotMatch(sitemap, /tadtracker\.org|\/research\/tad-tracker/);
  for (const piece of mod.externalResearch) {
    assert.equal(mod.isResearchSlug(piece.slug), false);
    assert.equal(mod.getResearch(piece.slug), undefined);
    for (const locale of ["de", "en"]) {
      const path = "/" + locale + "/research/" + piece.slug;
      assert.ok(!routes.includes(path), path);
      assert.ok(!prerendered.includes(path), path);
    }
    assert.ok(exists("public" + piece.image));
  }
});
