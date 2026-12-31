import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  APPROVED_ON,
  CATALOG,
  COUNTRIES,
  REGIONS,
  approvedCountries,
  countryIsApproved,
  regionIdsFor,
  versionLabels,
  GROUPS,
  SECTIONS,
} from "./catalog.ts";
import { parseVoteBody } from "./model.ts";
import { CRITERION_IDS } from "./catalog.ts";

const EXISTING_REGION_IDS: Record<string, string[]> = {
  BE: [
    "Antwerp",
    "Brussels-Capital Region",
    "East Flanders",
    "Flemish Brabant",
    "Hainaut",
    "Liège",
    "Limburg",
    "Luxembourg",
    "Namur",
    "Walloon Brabant",
    "West Flanders",
  ],
  CH: [
    "Aargau",
    "Appenzell Ausserrhoden",
    "Appenzell Innerrhoden",
    "Basel-Landschaft",
    "Basel-Stadt",
    "Bern",
    "Freiburg",
    "Genf",
    "Glarus",
    "Graubünden",
    "Jura",
    "Luzern",
    "Neuenburg",
    "Nidwalden",
    "Obwalden",
    "Schaffhausen",
    "Schwyz",
    "Solothurn",
    "St. Gallen",
    "Tessin",
    "Thurgau",
    "Uri",
    "Waadt",
    "Wallis",
    "Zug",
    "Zürich",
  ],
  DE: [
    "Baden-Württemberg",
    "Bayern",
    "Berlin",
    "Brandenburg",
    "Bremen",
    "Hamburg",
    "Hessen",
    "Mecklenburg-Vorpommern",
    "Niedersachsen",
    "Nordrhein-Westfalen",
    "Rheinland-Pfalz",
    "Saarland",
    "Sachsen",
    "Sachsen-Anhalt",
    "Schleswig-Holstein",
    "Thüringen",
  ],
  IT: [
    "Abruzzo",
    "Aosta Valley",
    "Apulia",
    "Basilicata",
    "Calabria",
    "Campania",
    "Emilia-Romagna",
    "Friuli-Venezia Giulia",
    "Lazio",
    "Liguria",
    "Lombardy",
    "Marche",
    "Molise",
    "Piedmont",
    "Sardinia",
    "Sicily",
    "Trentino-South Tyrol",
    "Tuscany",
    "Umbria",
    "Veneto",
  ],
};

function vote(country: string, region: string) {
  return {
    deviceId: "device_aaaaaaaaaaaa",
    versionId: "tad-14.3.13",
    country,
    region,
    road: "stadt",
    unsupervised: "nein",
    ratings: Object.fromEntries(CRITERION_IDS.map((id) => [id, { score: 7, comment: "" }])),
  };
}

describe("European country catalog", () => {
  it("keeps the existing approved country and region ids", () => {
    assert.deepEqual(
      COUNTRIES.map((country) => country.id).sort(),
      ["BE", "CH", "CZ", "DE", "DK", "EE", "FI", "HR", "IT", "LT", "LV", "NL", "SE", "SI", "SK"],
    );
    assert.equal(APPROVED_ON.SE, "2026-12-28");
    assert.equal(REGIONS.SE?.length, 21);
    assert.equal(APPROVED_ON.NL, "2026-04-10");
    assert.equal(APPROVED_ON.DE, "2026-12-22");
    assert.equal(APPROVED_ON.CH, "2026-12-21");
    for (const [country, ids] of Object.entries(EXISTING_REGION_IDS)) {
      assert.deepEqual(REGIONS[country], ids);
    }
    assert.equal(CATALOG.length >= 47, true);
    assert.equal(CATALOG.every((country) => country.regions.length > 0), true);
    assert.equal(CATALOG.every((country) => country.de && country.en), true);
  });

  it("opens a new country by setting approvedOn only", () => {
    assert.equal(countryIsApproved("AT"), false);
    assert.equal(REGIONS.AT, undefined);
    const rejected = parseVoteBody(vote("AT", "AT-9"), new Set(["tad-14.3.13"]));
    assert.equal(rejected.ok, false);

    const opened = CATALOG.map((country) =>
      country.id === "AT" ? { ...country, approvedOn: "2027-03-01" } : country,
    );
    assert.equal(countryIsApproved("AT", opened), true);
    assert.equal(approvedCountries(opened).some((country) => country.id === "AT"), true);
    assert.equal(regionIdsFor("AT", opened).includes("AT-9"), true);
    assert.equal(versionLabels("tad-14.3.13", opened).AT, "TAD 14.3.13");
    assert.equal(versionLabels("tad-14.2.2.5", opened).AT, "FSD (Supervised) 14.2.2.5");
    assert.equal(versionLabels("tad-14.2.2.7", opened).DE, "TAD 14.2.2.7");
  });

  it("derives stable section ids from the existing groups", () => {
    assert.deepEqual([...GROUPS], ["Standardsituationen", "Ausnahmesituationen", "Gesamtwertungen"]);
    assert.deepEqual(
      SECTIONS.map((section) => section.id),
      ["standard", "exception", "overall"],
    );
    assert.deepEqual(
      SECTIONS.map((section) => section.label),
      [...GROUPS],
    );
    assert.equal(SECTIONS.flatMap((section) => section.criteria).join(","), CRITERION_IDS.join(","));
  });
});
