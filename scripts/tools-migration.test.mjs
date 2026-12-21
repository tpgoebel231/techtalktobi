import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { publishRootToolsPage, toolsRootSeo } from "./prepare-github-pages.mjs";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const TOOLS_DIR = join(REPO, "public", "tools");

const EXPECTED_HTML = [
  "transparency/index.html",
  "clone-stamp/index.html",
  "color-picker/index.html",
  "sounds/index.html",
  "misc/FSD-BuyOrSubscribe.html",
  "misc/FSD-Entscheidungshilfe.html",
  "misc/tesla-patent-explained.html",
];

const EXPECTED_ASSETS = [
  "sounds/FSD-Song.mp3",
  "sounds/MeepMeep1.wav",
  "sounds/MeepMeep2.wav",
  "sounds/MeepMeep3.wav",
  "sounds/MeepMeep4.wav",
  "misc/FSD-Song.mp3",
  "tesla/sae-level-comparison.pdf",
];

const FORBIDDEN_FILES = [
  "ads.txt",
  "privacy-policy.html",
  "terms.html",
  "contact.html",
  "Tobi.jpg",
];

test("all migrated ImageHero static files exist and dropped legal/ad files do not", () => {
  for (const rel of [...EXPECTED_HTML, ...EXPECTED_ASSETS]) {
    assert.ok(existsSync(join(TOOLS_DIR, rel)), `missing public/tools/${rel}`);
  }
  for (const rel of FORBIDDEN_FILES) {
    assert.ok(!existsSync(join(TOOLS_DIR, rel)), `should not ship public/tools/${rel}`);
  }
});

test("migrated tool HTML files have no imagehero.app URLs, no ads, no em/en dashes, and link to privacy + imprint", () => {
  for (const rel of EXPECTED_HTML) {
    const html = readFileSync(join(TOOLS_DIR, rel), "utf8");
    assert.ok(!/imagehero\.app/i.test(html), `imagehero.app URL left in ${rel}`);
    assert.ok(!/adsbygoogle|googlesyndication/i.test(html), `ad script found in ${rel}`);
    assert.ok(!/[\u2013\u2014]/.test(html), `em/en dash found in ${rel}`);
    assert.ok(
      html.includes('href="/privacy"') || html.includes('href="/de/privacy"'),
      `missing privacy link in ${rel}`,
    );
    assert.ok(
      html.includes('href="/en/imprint"') || html.includes('href="/de/impressum"'),
      `missing imprint link in ${rel}`,
    );
    assert.ok(
      html.includes('rel="canonical" href="https://techtalktobi.com/tools/'),
      `missing techtalktobi canonical in ${rel}`,
    );
    assert.ok(/<meta name="description" content="[^"]{40,}">/.test(html), `missing meta description in ${rel}`);
  }
});

test("src/pages/tools.tsx has no em/en dashes and links to every tool", () => {
  const src = readFileSync(join(REPO, "src/pages/tools.tsx"), "utf8");
  assert.ok(!/[\u2013\u2014]/.test(src), "em/en dash found in src/pages/tools.tsx");
  for (const href of [
    "/tools/transparency/",
    "/tools/clone-stamp/",
    "/tools/color-picker/",
    "/tools/sounds/",
    "/tools/misc/FSD-BuyOrSubscribe.html",
    "/tools/misc/FSD-Entscheidungshilfe.html",
    "/tools/misc/tesla-patent-explained.html",
    "/tools/tesla/sae-level-comparison.pdf",
  ]) {
    assert.ok(src.includes(href), `src/pages/tools.tsx missing link to ${href}`);
  }
});

test("public/sitemap.xml lists /tools and all migrated tool HTML pages", () => {
  const xml = readFileSync(join(REPO, "public/sitemap.xml"), "utf8");
  for (const url of [
    "https://techtalktobi.com/tools",
    "https://techtalktobi.com/tools/transparency/",
    "https://techtalktobi.com/tools/clone-stamp/",
    "https://techtalktobi.com/tools/color-picker/",
    "https://techtalktobi.com/tools/sounds/",
    "https://techtalktobi.com/tools/misc/FSD-BuyOrSubscribe.html",
    "https://techtalktobi.com/tools/misc/FSD-Entscheidungshilfe.html",
    "https://techtalktobi.com/tools/misc/tesla-patent-explained.html",
  ]) {
    assert.ok(xml.includes(`<loc>${url}</loc>`), `sitemap.xml missing ${url}`);
  }
});

test("publishRootToolsPage writes /tools.html with canonical head and /tools/index.html bounce", () => {
  const seo = toolsRootSeo();
  assert.equal(seo.canonical, "https://techtalktobi.com/tools");
  const tmp = mkdtempSync(join(tmpdir(), "ttt-tools-"));
  mkdirSync(join(tmp, "tools"), { recursive: true });
  writeFileSync(
    join(tmp, "tools", "index.html"),
    '<!DOCTYPE html><html lang="en"><head><title>x</title><meta name="description" content="placeholder"/></head><body><h1>Tools</h1><a href="/tools/transparency/">T</a></body></html>',
  );
  const written = publishRootToolsPage(tmp);
  assert.deepEqual(written, ["/tools"]);
  const html = readFileSync(join(tmp, "tools.html"), "utf8");
  assert.ok(html.includes('rel="canonical" href="https://techtalktobi.com/tools"'));
  const bounce = readFileSync(join(tmp, "tools", "index.html"), "utf8");
  assert.ok(bounce.includes('https://techtalktobi.com/tools'));
});
