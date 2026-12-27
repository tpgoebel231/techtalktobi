import assert from "node:assert/strict";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import ts from "typescript";
import {
  LEGACY_PAGE_REDIRECTS,
  NOINDEX_REDIRECTS,
  canonicalRoutes,
  loadResearchPieces,
  publishLegacyAliases,
} from "./prepare-github-pages.mjs";

const source = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

async function loadTs(rel, fileName) {
  const src = source(rel);
  const { outputText } = ts.transpileModule(src, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    fileName,
  });
  const stripped = outputText.replace(/^import type .*?;\n/gm, "");
  return import(`data:text/javascript;base64,${Buffer.from(stripped).toString("base64")}`);
}

const REMOVED = {
  "/impressum": "/",
  "/imprint": "/",
  "/en/imprint": "/",
  "/en/impressum": "/",
  "/de/impressum": "/de/",
  "/de/imprint": "/de/",
};

test("Impressum is removed from pages, footer, sitemap and locale switcher", async () => {
  const { copy } = await loadTs("src/data/copy.ts", "copy.ts");
  const locale = await loadTs("src/lib/locale.ts", "locale.ts");
  assert.equal(copy.de.nav.imprint, undefined);
  assert.equal(copy.en.nav.imprint, undefined);
  assert.equal(locale.impressumPath, undefined);
  for (const rel of [
    "src/data/impressum.ts",
    "src/pages/impressum.tsx",
    "src/routes/$locale/impressum.tsx",
    "src/routes/$locale/imprint.tsx",
  ]) {
    assert.ok(!existsSync(new URL(`../${rel}`, import.meta.url)), `${rel} should be removed`);
  }
  const footer = source("src/components/site-footer.tsx");
  assert.doesNotMatch(footer, /impressum|imprint/i);
  assert.match(footer, /privacyPath\(locale\)/);
  assert.doesNotMatch(source("public/sitemap.xml"), /impressum|imprint/i);
  for (const rel of [
    "public/tools/clone-stamp/index.html",
    "public/tools/color-picker/index.html",
    "public/tools/misc/FSD-BuyOrSubscribe.html",
    "public/tools/misc/FSD-Entscheidungshilfe.html",
    "public/tools/misc/tesla-patent-explained.html",
    "public/tools/sounds/index.html",
    "public/tools/transparency/index.html",
  ]) {
    assert.doesNotMatch(source(rel), /impressum|imprint/i, rel);
    assert.match(source(rel), /href="\/(de\/)?privacy"/, `${rel} keeps its privacy link`);
  }
});

test("old Impressum URLs forward to the home page with noindex", async () => {
  const pieces = await loadResearchPieces();
  const routes = canonicalRoutes(pieces);
  for (const [from, to] of Object.entries(REMOVED)) {
    assert.ok(!routes.includes(from), `${from} must not be prerendered`);
    assert.equal(LEGACY_PAGE_REDIRECTS[from], to);
    assert.ok(NOINDEX_REDIRECTS.has(from), `${from} must be noindex`);
  }
  const dir = mkdtempSync(join(tmpdir(), "impressum-removed-"));
  try {
    cpSync(new URL("../public", import.meta.url), dir, { recursive: true });
    publishLegacyAliases(dir);
    for (const [from, to] of Object.entries(REMOVED)) {
      for (const file of [`${from.slice(1)}.html`, join(from.slice(1), "index.html")]) {
        const html = readFileSync(join(dir, file), "utf8");
        assert.match(html, /<meta name="robots" content="noindex"\/>/, file);
        assert.ok(html.includes(`location.replace(${JSON.stringify(to)})`), `${file} -> ${to}`);
        assert.doesNotMatch(html, /impressum|imprint/i, file);
      }
    }
    // Other legacy redirects stay indexable as before.
    assert.doesNotMatch(readFileSync(join(dir, "research.html"), "utf8"), /noindex/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
