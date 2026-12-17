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
const SLUG = "tesla-hw3-europa";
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
    assert.ok(
      html.includes(`<link rel="canonical" href="${SITE_ORIGIN}/${locale}/research/${SLUG}">`),
    );
    assert.ok(!html.includes("fonts.googleapis.com"));
    assert.ok(!html.includes("fonts.gstatic.com"));
    assert.ok(html.includes("/research/embed/fonts/inter-latin-wght-normal.woff2"));
    assert.ok(html.includes("TESLATOBI"));
    assert.doesNotMatch(html, /\u2014|\u2013|&mdash;|&ndash;|&#8212;|&#8211;|\\u2013|\\u2014/);
    assert.doesNotMatch(html, /class="legend"/);
    // Recording mode hides the header (title lines) and nav bar, and keeps the tabs.
    assert.match(
      html,
      /body\.recording-mode \.deck-header,\s*body\.recording-mode \.nav-bar \{\s*display: none;/,
    );
    assert.doesNotMatch(
      html,
      /body\.recording-mode[^{]*\.(folder-tabs|tabs-wrapper|progress-track)/,
    );
    assert.doesNotMatch(html, /Live in Bonn/i);
  }
});

test("German file keeps the deck text", () => {
  for (const phrase of [
    'TESLA <span class="accent">HW3</span> IN EUROPA: DIE LÖSUNGSOPTIONEN',
    "Fakten zur RDW-Zulassung, Europa-Flottenanalyse und geschätzte Kosten für Tesla",
    "Aufnahmemodus",
    "Quellen:",
    "Leertaste",
    "DIE DOPPELTE",
    "KEIN</span> ANTRAG BEIM RDW",
    "UNECE R171.02",
    "Stand 16.12.2026:",
    "voraussichtlich ab 27. Dezember 2026 (laut britischem Verkehrsministerium,",
    "Option 5: Volle Rückerstattung",
    "~450-540 MIO. €",
    "Baujahre 2019-2023",
  ]) {
    assert.ok(de.includes(phrase), phrase);
  }
});

test("English file is translated: no leftover German UI, English date and number formats", () => {
  const visible = withoutComments(en);
  assert.doesNotMatch(
    visible,
    /\b(Quellen|Quelle|Aufnahmemodus|Aufnahme|Leertaste|Vollbild|Zurück|Weiter|Fazit|Zeitfalle|Nachrüstung|Guthaben|Rückerstattung|Vergleich|Kostenvergleich|Anträge|Jahre|Monate|Mio)\b/,
  );
  assert.ok(!/[äöüßÄÖÜ]/.test(visible), "German umlauts left in EN");
  assert.ok(en.includes('TESLA <span class="accent">HW3</span> IN EUROPE: THE SOLUTION OPTIONS'));
  assert.ok(en.includes('THE DOUBLE <span class="accent">TIME TRAP</span>'));
  assert.ok(en.includes("Recording [R]"));
  assert.ok(en.includes("Sources:"));
  assert.ok(en.includes("December 2026"));
  assert.ok(en.includes("As of December 16, 2026:"));
  assert.ok(en.includes("Dec 16, 2026"));
  assert.ok(!/\b\d{1,2}\.\d{1,2}\.\d{4}\b/.test(visible));
  assert.ok(en.includes("← Back"));
  assert.ok(en.includes("Next →"));
  assert.ok(en.includes("Go to step ${idx + 1}"));
  assert.ok(en.includes("800,000"));
  assert.ok(en.includes("7.5%"));
  assert.ok(!visible.includes("800.000"));
  assert.ok(en.includes("495 million € (450-540 million)"));
  for (const term of ["HW3", "RDW", "UNECE R171.02", "Mercedes-Benz", "AI4", "FSD v14", "Woo"]) {
    assert.ok(en.includes(term), term);
  }
});

test("research piece, SEO, sitemap and the /research/tesla-hw3-europa bounce", async () => {
  const pieces = await loadResearchPieces();
  const piece = pieces.find((p) => p.slug === SLUG);
  assert.ok(piece);
  assert.equal(piece.kind, "tool");
  assert.equal(piece.category, "autonomous-driving");
  assert.deepEqual(piece.locales ?? ["en", "de"], ["en", "de"]);
  assert.equal(piece.title.de, "Tesla HW3 in Europa: Die Lösungsoptionen");
  assert.equal(piece.title.en, "Tesla HW3 in Europe: The Solution Options");
  assert.equal(piece.cardTitle.de, "Tesla HW3 in Europa: Die Lösungsoptionen");
  assert.equal(piece.cardTitle.en, "Tesla HW3 in Europe: The Solution Options");
  assert.equal(piece.published, "2026-12-17");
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
  assert.deepEqual(
    seoDe.alternates.map((alt) => [alt.hreflang, alt.href]),
    alts,
  );
  assert.deepEqual(
    seoEn.alternates.map((alt) => [alt.hreflang, alt.href]),
    alts,
  );
  for (const file of ["", "-480", "-800", "-1200"]) {
    readFileSync(
      new URL(`../public/images/research-${SLUG}${file}.${file ? "webp" : "jpg"}`, import.meta.url),
    );
  }

  const sitemap = source("public/sitemap.xml");
  for (const locale of ["en", "de"]) {
    assert.ok(
      sitemap.includes(
        `<loc>${SITE_ORIGIN}/${locale}/research/${SLUG}</loc>\n    <lastmod>2026-12-17</lastmod>`,
      ),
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
      (r) =>
        r.source === `/research/${SLUG}` && r.destination === `/de/research/${SLUG}` && r.permanent,
    ),
  );
});

test("detail page frames the per-locale deck file", () => {
  const detail = source("src/pages/research-detail.tsx");
  assert.match(detail, /case "tesla-hw3-europa":\s*return <TeslaHw3EuropaDashboard \/>/);
  const component = source("src/components/tesla-hw3-europa-dashboard.tsx");
  assert.ok(component.includes('"/research/embed/tesla-hw3-europa.de.html"'));
  assert.ok(component.includes('"/research/embed/tesla-hw3-europa.en.html"'));
  assert.ok(component.includes("<DeckOpenLink href={src} />"));
});
