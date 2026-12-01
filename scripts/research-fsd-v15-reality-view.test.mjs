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
const SLUG = "fsd-v15-reality-view";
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
    assert.doesNotMatch(html, /\u2014|\u2013|&mdash;|&ndash;|&#8212;|&#8211;/);
    // Deck standard: no STATUS legend row; recording mode hides the title
    // lines but keeps the tabs.
    assert.doesNotMatch(html, /class="legend"/);
    assert.match(html, /body\.recording-mode \.deck-header/);
    assert.match(html, /body\.recording-mode \.nav-controls/);
    assert.doesNotMatch(html, /body\.recording-mode[^{]*\.(tabs-bar|nav-strip)/);
    assert.doesNotMatch(html, /Live in Bonn/i);
  }
});

test("German file keeps the deck text", () => {
  for (const phrase of [
    "FSD v15 Reality View: Elon Musks Erklärung",
    "Vom Server-World-Model bis zum 1B-Diffusionsmodell direkt auf dem Bordcomputer.",
    "Aufnahmemodus",
    "Elon Musk auf X (FSD v15 Reality View)",
    'href="https://x.com/elonmusk/status/2124458557525397780"',
    "PIXELGENAUES",
    "3 Mrd.",
    "1 Mrd.",
    "0,5",
    "−35 % Latenz",
    "Leertaste",
    "Vollbild",
  ]) {
    assert.ok(de.includes(phrase), phrase);
  }
});

test("English file is translated: no leftover German UI, English number formats", () => {
  const visible = withoutComments(en);
  assert.doesNotMatch(
    visible,
    /\b(Quellen|Quelle|Aufnahmemodus|Leertaste|Vollbild|Sektionen|Fortschritt|Schritt|Latenz|Rechenzentrum|Rechenleistung|Bordcomputer|Fahrzeug|Parametern|Fahrvideos|Fahrmanöver|Fazit|Mrd|Nulllinie|Beschleunigen|Bremsen|Entrauschen|Weltbild|pixelgenaues|PIXELGENAUES)\b/,
  );
  assert.ok(en.includes("FSD v15 Reality View: Elon Musk's Explanation"));
  assert.ok(en.includes("From the server-side world model to the 1B diffusion model running directly on the onboard computer."));
  assert.ok(en.includes("Recording mode"));
  assert.ok(en.includes("Elon Musk on X (FSD v15 Reality View)"));
  assert.ok(en.includes('href="https://x.com/elonmusk/status/2124458557525397780"'));
  for (const html of [de, en]) {
    assert.equal([...html.matchAll(/https:\/\/x\.com\/elonmusk\/status\/2124458557525397780/g)].length, 9);
    assert.ok(html.includes('target="_blank"'));
    assert.ok(html.includes('rel="noopener"'));
    assert.ok(!html.includes('rel="noopener noreferrer"'));
  }
  assert.ok(en.includes("PIXEL-ACCURATE"));
  assert.ok(en.includes("3 billion"));
  assert.ok(en.includes("1 billion"));
  assert.ok(en.includes("0.5"));
  assert.ok(!en.includes("0,5"));
  assert.ok(en.includes("−35% latency") || en.includes("−35% LATENCY"));
  assert.ok(en.includes("Space · R recording mode · F fullscreen"));
  assert.ok(en.includes("← Back"));
  assert.ok(en.includes("Next →"));
  assert.ok(en.includes("Bottom line:"));
  for (const term of ["FSD v15", "Reality View", "Universal Vision Encoder", "AI5", "HW4", "TRIP"]) {
    assert.ok(en.includes(term), term);
  }
});

test("research piece, SEO, sitemap and the /research/fsd-v15-reality-view bounce", async () => {
  const pieces = await loadResearchPieces();
  const piece = pieces.find((p) => p.slug === SLUG);
  assert.ok(piece);
  assert.equal(piece.kind, "tool");
  assert.equal(piece.category, "autonomous-driving");
  assert.deepEqual(piece.locales ?? ["en", "de"], ["en", "de"]);
  assert.equal(piece.title.de, "FSD v15 Reality View: Elon Musks Erklärung");
  assert.equal(piece.title.en, "FSD v15 Reality View: Elon Musk's Explanation");
  assert.equal(piece.cardTitle.de, "FSD v15 Reality View");
  assert.equal(piece.cardTitle.en, "FSD v15 Reality View");
  assert.equal(piece.published, "2026-12-01");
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
      sitemap.includes(`<loc>${SITE_ORIGIN}/${locale}/research/${SLUG}</loc>\n    <lastmod>2026-12-01</lastmod>`),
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
  assert.match(detail, /case "fsd-v15-reality-view":\s*return <FsdV15RealityViewDashboard \/>/);
  const component = source("src/components/fsd-v15-reality-view-dashboard.tsx");
  assert.ok(component.includes('"/research/embed/fsd-v15-reality-view.de.html"'));
  assert.ok(component.includes('"/research/embed/fsd-v15-reality-view.en.html"'));
  assert.ok(component.includes("<DeckOpenLink href={src} />"));
});
