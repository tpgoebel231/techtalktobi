import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  LEGACY_PAGE_REDIRECTS,
  canonicalRoutes,
  loadResearchPieces,
  seoForRoute,
  SITE_ORIGIN,
} from "./prepare-github-pages.mjs";

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const SLUG = "eu-abstimmung-15-dezember";
const de = source(`public/research/embed/${SLUG}.de.html`);
const en = source(`public/research/embed/${SLUG}.en.html`);

/** Visible text and JS strings, without HTML/JS comments. */
function withoutComments(html) {
  return html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/\s\/\/ .*$/gm, "");
}

test("both deck files exist with the right lang, noindex, canonical and fonts", () => {
  assert.match(de, /<html lang="de">/);
  assert.match(en, /<html lang="en">/);
  for (const [html, locale] of [
    [de, "de"],
    [en, "en"],
  ]) {
    assert.match(html, /<meta name="robots" content="noindex, follow">/);
    assert.ok(html.includes(`<link rel="canonical" href="${SITE_ORIGIN}/${locale}/research/${SLUG}">`));
    assert.ok(!html.includes("fonts.googleapis.com"));
    assert.ok(html.includes("/research/embed/fonts/inter-latin-wght-normal.woff2"));
    assert.ok(html.includes("TESLATOBI"));
    assert.doesNotMatch(html, /\u2014|\u2013|&mdash;|&ndash;|&#8212;|&#8211;|\\u2013|\\u2014/);
    assert.doesNotMatch(html, /class="legend"/);
    assert.match(html, /body\.recording-mode \.deck-header/);
    assert.match(html, /body\.recording-mode \.nav-controls/);
    assert.doesNotMatch(html, /body\.recording-mode[^{]*\.(section-tabs|tabs-wrapper|tabs-bar)/);
    assert.doesNotMatch(html, /Live in Bonn/i);
    assert.ok(!html.includes("/research/embed/fsd-v15-reality-view"));
    assert.ok(!html.includes("/research/embed/reality-view-gesetzeslage"));
  }
});

test("German file keeps the deck text", () => {
  for (const phrase of [
    "EU-Abstimmung am 15. Dezember",
    "Tesla Assisted Driving (TAD) im TCMV: Frankreichs Kehrtwende,",
    "Aufnahmemodus",
    "Quelle:",
    "Leertaste",
    "PARIS SAGT",
    "TCMV",
    "FAZIT",
    "15.12.2026",
    "Startblock",
  ]) {
    assert.ok(de.includes(phrase), phrase);
  }
});

test("English file is translated: no leftover German UI, English date formats", () => {
  const visible = withoutComments(en);
  assert.doesNotMatch(
    visible,
    /\b(Quellen|Quelle|Aufnahmemodus|Leertaste|Vollbild|Zurück|Fazit|Kehrtwende|Länderstatus|Stimmen-Simulator|Tagesordnung|Spielregeln|Komitologie|Prüfländer|Wartenden|Enthaltung|Auflage|Tempolimit|Ja-Zusage|Nachzügler|Mitgliedstaaten)\b/,
  );
  assert.ok(en.includes("EU Vote on December 15"));
  assert.ok(en.includes("Tesla Assisted Driving (TAD) in the TCMV: France's U-turn, country status, and a live vote simulator."));
  assert.ok(en.includes("Recording (R)"));
  assert.ok(en.includes("Source:"));
  assert.ok(en.includes("December 5, 2026"));
  assert.ok(en.includes("December 15, 2026"));
  assert.ok(en.includes("December 4, 2026"));
  assert.ok(!/\b\d{1,2}\.\d{1,2}\.\d{4}\b/.test(visible));
  assert.ok(en.includes("&larr; Back"));
  assert.ok(en.includes("Next &rarr;"));
  assert.ok(en.includes("Step ${currentStep} of"));
  assert.ok(en.includes("Starting bloc"));
  assert.ok(en.includes("qualified majority"));
  assert.ok(en.includes("Assisted driving is not autonomous driving."));
  assert.ok(en.includes("62.5%"));
  assert.ok(!visible.includes("62,5"));
  for (const term of ["TAD", "TCMV", "RDW", "UTAC", "ETSC", "Philippe Tabarot", "with possible vote"]) {
    assert.ok(en.includes(term), term);
  }
});

test("research piece, SEO, sitemap and the /research/eu-abstimmung-15-dezember bounce", async () => {
  const pieces = await loadResearchPieces();
  const piece = pieces.find((p) => p.slug === SLUG);
  assert.ok(piece);
  assert.equal(piece.kind, "tool");
  assert.equal(piece.category, "autonomous-driving");
  assert.deepEqual(piece.locales ?? ["en", "de"], ["en", "de"]);
  assert.equal(piece.title.de, "EU-Abstimmung am 15. Dezember");
  assert.equal(piece.title.en, "EU Vote on December 15");
  assert.equal(piece.cardTitle.de, "EU-Abstimmung am 15. Dezember");
  assert.equal(piece.cardTitle.en, "EU Vote on December 15");
  assert.equal(piece.published, "2026-12-05");
  const routes = canonicalRoutes(pieces);
  assert.ok(routes.includes(`/de/research/${SLUG}`));
  assert.ok(routes.includes(`/en/research/${SLUG}`));

  const seoDe = seoForRoute(`/de/research/${SLUG}`, pieces);
  const seoEn = seoForRoute(`/en/research/${SLUG}`, pieces);
  assert.equal(seoDe.title, `${piece.title.de} · TechTalkTobi`);
  assert.equal(seoEn.title, `${piece.title.en} · TechTalkTobi`);
  assert.equal(seoDe.canonical, `${SITE_ORIGIN}/de/research/${SLUG}`);
  assert.equal(seoEn.canonical, `${SITE_ORIGIN}/en/research/${SLUG}`);
  assert.equal(seoDe.description, piece.dek.de);
  assert.equal(seoEn.description, piece.dek.en);
  assert.equal(seoDe.image, `${SITE_ORIGIN}/images/research-${SLUG}.jpg`);
  const alts = [
    ["en", `${SITE_ORIGIN}/en/research/${SLUG}`],
    ["de", `${SITE_ORIGIN}/de/research/${SLUG}`],
    ["x-default", `${SITE_ORIGIN}/en/research/${SLUG}`],
  ];
  assert.deepEqual(seoDe.alternates.map((alt) => [alt.hreflang, alt.href]), alts);
  assert.deepEqual(seoEn.alternates.map((alt) => [alt.hreflang, alt.href]), alts);
  for (const file of ["", "-480", "-800", "-1200"]) {
    readFileSync(new URL(`../public/images/research-${SLUG}${file}.${file ? "webp" : "jpg"}`, import.meta.url));
  }

  const sitemap = source("public/sitemap.xml");
  for (const locale of ["en", "de"]) {
    assert.ok(
      sitemap.includes(`<loc>${SITE_ORIGIN}/${locale}/research/${SLUG}</loc>\n    <lastmod>2026-12-05</lastmod>`),
      `${locale} sitemap entry`,
    );
  }
  assert.ok(!sitemap.includes(`/research/embed/${SLUG}`));
  assert.ok(!sitemap.includes(`${SITE_ORIGIN}/research/${SLUG}<`));

  assert.equal(LEGACY_PAGE_REDIRECTS[`/research/${SLUG}`], `/de/research/${SLUG}`);
  assert.ok(!(`/en/research/${SLUG}` in LEGACY_PAGE_REDIRECTS));
  const vercel = JSON.parse(source("vercel.json"));
  assert.ok(
    vercel.redirects.some(
      (r) => r.source === `/research/${SLUG}` && r.destination === `/de/research/${SLUG}` && r.permanent,
    ),
  );
});

test("detail page frames the per-locale deck file", () => {
  const detail = source("src/pages/research-detail.tsx");
  assert.match(detail, /case "eu-abstimmung-15-dezember":\s*return <EuAbstimmung15DezemberDashboard \/>/);
  const component = source("src/components/eu-abstimmung-15-dezember-dashboard.tsx");
  assert.ok(component.includes('"/research/embed/eu-abstimmung-15-dezember.de.html"'));
  assert.ok(component.includes('"/research/embed/eu-abstimmung-15-dezember.en.html"'));
  assert.ok(component.includes("<DeckOpenLink href={src} />"));
});
