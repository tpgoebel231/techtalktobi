import { CRITERIA, type Criterion } from "./criteria.ts";

export type { Criterion };

export { CRITERIA };
export const CRITERION_IDS = CRITERIA.map((item) => item.id);
export const CRITERION_ID_SET = new Set(CRITERION_IDS);

export const GROUPS = ["Standardsituationen", "Ausnahmesituationen", "Gesamtwertungen"] as const;

export const RARE_FOOTNOTE = "*schwer zu testen, da sehr selten";
export const UNSUPERVISED_LABEL = "READY FOR UNSUPERVISED?";

export const COUNTRIES = [
  { id: "DE", label: "Deutschland" },
  { id: "CH", label: "Schweiz" },
] as const;

export type CountryId = (typeof COUNTRIES)[number]["id"];

export const REGIONS: Record<CountryId, readonly string[]> = {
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
};

export const ROADS = [
  { id: "stadt", label: "Stadt" },
  { id: "land", label: "Land" },
  { id: "autobahn", label: "Autobahn" },
] as const;

export type RoadId = (typeof ROADS)[number]["id"];

export const LIMITS = {
  commentChars: 500,
  bodyBytes: 32_000,
  commentsPage: 10,
  minVotesForAverage: 1,
  deviceIdMin: 16,
  deviceIdMax: 80,
} as const;

export const DEVICE_ID_RE = /^[A-Za-z0-9_-]{16,80}$/;

/** Per-country display labels. Change a label here; the internal id stays put. */
export const VERSION_LABELS: Record<string, Record<CountryId, string>> = {
  "tad-14.3.13": { DE: "TAD 14.3.13", CH: "TAD 14.3.13" },
};

export function versionLabel(versionId: string, country: CountryId | null | undefined): string {
  const labels = VERSION_LABELS[versionId];
  if (!labels) return versionId;
  return country === "CH" ? labels.CH : labels.DE;
}

export const ALLOWED_ORIGINS = [
  "https://techtalktobi.com",
  "https://www.techtalktobi.com",
  "https://tadtracker.org",
  "https://www.tadtracker.org",
  "https://tpgoebel231.github.io",
  "http://localhost:8080",
  "http://127.0.0.1:8080",
  "http://localhost:8090",
  "http://127.0.0.1:8090",
] as const;
