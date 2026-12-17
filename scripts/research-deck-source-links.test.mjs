import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const embed = (slug, locale) =>
  readFileSync(new URL(`../public/research/embed/${slug}.${locale}.html`, import.meta.url), "utf8");

const LINKS = {
  "tesla-hw3-europa": [
    "https://www.irishstatutebook.ie/2025/en/si/0092.html",
    "https://www.nationaltransport.ie/wp-content/uploads/2023/07/SPSV-Age-Rules-July-2023.pdf",
    "https://documents.un.org/api/symbol/access?s=ECE/TRANS/WP.29/2026/86&amp;l=en&amp;t=pdf",
    "https://documents.un.org/api/symbol/access?s=ECE/TRANS/WP.29/1192&amp;l=en&amp;t=pdf",
    "https://media.mercedes-benz.com/en/article/20b8a6c7-b424-4225-af81-2b7d2cf89e21",
    "https://x.com/tpgoebel/status/2133148623651451373",
    "https://www.rdw.nl/en/news/2026/rdw-explanation-of-european-type-approval-for-tesla-assisted-driving",
    "https://notanfsdtracker.com/foi-uk-dft-no-objection-un-r171-series-02-tesla-fsd",
  ],
  "eu-abstimmung-15-dezember": [
    "https://x.com/PhilippeTabarot/status/2128806633266413803",
    "https://ec.europa.eu/transparency/comitology-register/screen/documents/120276/1",
    "https://www.bmv.de/SharedDocs/DE/Pressemitteilungen/2026/118-bilger-wichtiger-schritt-fuer-die-mobilitaet-der-zukunft-in-europa.html",
  ],
  "reality-view-gesetzeslage": [
    "https://verkehrslexikon.de/Urteile/Rspr9786.php",
    "https://www.gesetze-im-internet.de/stvo_2013/__23.html",
  ],
};

for (const [slug, urls] of Object.entries(LINKS)) {
  test(`${slug}: DE and EN embeds carry the source links, opening in a new tab`, () => {
    for (const locale of ["de", "en"]) {
      const html = embed(slug, locale);
      for (const url of urls) {
        if (slug === "reality-view-gesetzeslage") {
          // Footer links are rendered by the deck script from its sources list.
          assert.ok(html.includes(`url: '${url}'`), `${slug}.${locale}: ${url}`);
          assert.match(html, /target="_blank" rel="noopener noreferrer"/);
        } else {
          const re = new RegExp(
            `<a href=["']${url.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}["'][^>]*target=["']_blank["'][^>]*rel=["']noopener noreferrer["']`,
          );
          assert.match(html, re, `${slug}.${locale}: ${url}`);
        }
      }
      assert.doesNotMatch(html, /\u2014|\u2013|&mdash;|&ndash;/);
    }
  });
}

test("HW3 deck uses the expected R171.02 date and the dated RDW status", () => {
  const de = embed("tesla-hw3-europa", "de");
  const en = embed("tesla-hw3-europa", "en");
  assert.ok(de.includes("voraussichtlich ab 27. Dezember 2026"));
  assert.ok(!/im Januar in Europa greift/.test(de));
  assert.ok(en.includes("expected from December 27, 2026"));
  assert.ok(!/takes effect in Europe in January/.test(en));
  assert.ok(de.includes("Stand 16.12.2026:"));
  assert.ok(en.includes("As of December 16, 2026:"));
});

test("EU vote deck shows the December 15 result and keeps the simulator", () => {
  const de = embed("eu-abstimmung-15-dezember", "de");
  const en = embed("eu-abstimmung-15-dezember", "en");
  assert.ok(de.includes("Ergebnis 15.12.2026: positive Stellungnahme"));
  assert.ok(
    de.includes(
      "22 Mitgliedstaaten stimmten dafür, 0 dagegen, 1 enthielt sich, 4 waren nicht vertreten",
    ),
  );
  assert.ok(en.includes("Result on December 15, 2026: positive opinion"));
  assert.ok(de.includes('id="simRoot"'));
  assert.ok(en.includes('id="simRoot"'));
});

test("Reality View law deck describes the OLG Karlsruhe ruling as the wiper decision", () => {
  assert.ok(embed("reality-view-gesetzeslage", "de").includes("SCHEIBENWISCHER"));
  assert.ok(embed("reality-view-gesetzeslage", "en").includes("WINDSHIELD-WIPER"));
});
