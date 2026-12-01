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
const SLUG = "reality-view-gesetzeslage";
const de = source(`public/research/embed/${SLUG}.de.html`);
const en = source(`public/research/embed/${SLUG}.en.html`);
const DECK_SOURCES = [
  "https://eur-lex.europa.eu/LexUriServ/LexUriServ.do?uri=OJ:L:2008:216:0001:0042:DE:PDF",
  "https://unece.org/transport/vehicle-regulations",
  "https://www.gesetze-im-internet.de/stvo_2013/__23.html",
];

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
    for (const url of DECK_SOURCES) assert.ok(html.includes(url), url);
    assert.doesNotMatch(html, /class="legend"/);
    assert.match(html, /body\.recording-mode \.deck-header/);
    assert.match(html, /body\.recording-mode \.nav-controls/);
    assert.doesNotMatch(html, /body\.recording-mode[^{]*\.(tabs-bar|tabs-wrapper)/);
    assert.doesNotMatch(html, /Live in Bonn/i);
    assert.ok(!html.includes("/research/embed/fsd-v15-reality-view"));
  }
});

test("German file keeps the deck text", () => {
  for (const phrase of [
    "Könnten Gesetze Reality View verbieten?",
    "Prüfung der drei relevanten Regelwerke in Europa und Deutschland.",
    "Aufnahmemodus",
    "Handy-Paragraph",
    "Scheibenwischer",
    "2008/653/EG",
    "§ 23 Abs. 1a",
    "Quelle:",
    "Leertaste",
    "Fazit",
  ]) {
    assert.ok(de.includes(phrase), phrase);
  }
});

test("English file is translated: no leftover German UI, English date formats", () => {
  const visible = withoutComments(en);
  assert.doesNotMatch(
    visible,
    /\b(Quellen|Quelle|Aufnahmemodus|Leertaste|Vollbild|Zurück|Fazit|Regelwerke|Abschnitt|Angriffspunkte|Straßenverkehrsordnung|Kommissionsempfehlung|Handy-Paragraph|Scheibenwischer|Typgenehmigungsbehörden|Fahrverbot|Blickzuwendung|unverbindlich|Anwendbarkeit)\b/,
  );
  assert.ok(en.includes("Could Laws Ban Reality View?"));
  assert.ok(en.includes("A review of the three relevant legal frameworks in Europe and Germany."));
  assert.ok(en.includes("Recording mode"));
  assert.ok(en.includes("<span>Source:</span>"));
  assert.ok(en.includes("December 1, 2026"));
  assert.ok(en.includes("March 27, 2020"));
  assert.ok(en.includes("April 14, 2026"));
  assert.ok(en.includes("May 26, 2008"));
  assert.ok(en.includes("26 May 2008")); // official instrument title
  assert.ok(en.includes("2008/653/EC"));
  assert.ok(!en.includes("2008/653/EG"));
  assert.ok(en.includes("phone paragraph"));
  assert.ok(en.includes("WINDSHIELD-WIPER"));
  assert.ok(en.includes("§ 23(1a)"));
  assert.ok(en.includes("&larr; Back"));
  assert.ok(en.includes("Next &rarr;"));
  assert.ok(en.includes("4. Conclusion"));
  assert.ok(en.includes("Row ${step.visibleRows} of"));
  for (const term of ["Reality View", "UNECE", "StVO", "DCAS", "shall aim to", "OLG Karlsruhe"]) {
    assert.ok(en.includes(term), term);
  }
});

test("research piece, SEO, sitemap and the /research/reality-view-gesetzeslage bounce", async () => {
  const pieces = await loadResearchPieces();
  const piece = pieces.find((p) => p.slug === SLUG);
  assert.ok(piece);
  assert.equal(piece.kind, "tool");
  assert.equal(piece.category, "autonomous-driving");
  assert.deepEqual(piece.locales ?? ["en", "de"], ["en", "de"]);
  assert.equal(piece.title.de, "Könnten Gesetze Reality View verbieten?");
  assert.equal(piece.title.en, "Could Laws Ban Reality View?");
  assert.equal(piece.cardTitle.de, "Könnten Gesetze Reality View verbieten?");
  assert.equal(piece.cardTitle.en, "Could Laws Ban Reality View?");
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
  assert.match(detail, /case "reality-view-gesetzeslage":\s*return <RealityViewGesetzeslageDashboard \/>/);
  const component = source("src/components/reality-view-gesetzeslage-dashboard.tsx");
  assert.ok(component.includes('"/research/embed/reality-view-gesetzeslage.de.html"'));
  assert.ok(component.includes('"/research/embed/reality-view-gesetzeslage.en.html"'));
  assert.ok(component.includes("<DeckOpenLink href={src} />"));
});
