import { CRITERIA, type Criterion } from "./criteria.ts";
import { EUROPE_COUNTRIES, type EuropeCountry } from "./europe-data.ts";

export type { Criterion };

export { CRITERIA };
export const CRITERION_IDS = CRITERIA.map((item) => item.id);
export const CRITERION_ID_SET = new Set(CRITERION_IDS);

export const GROUPS = ["Standardsituationen", "Ausnahmesituationen", "Gesamtwertungen"] as const;

const SECTION_META = [
  { id: "standard", label: "Standardsituationen", labelEn: "Standard situations" },
  { id: "exception", label: "Ausnahmesituationen", labelEn: "Edge cases" },
  { id: "overall", label: "Gesamtwertungen", labelEn: "Overall ratings" },
] as const;

export const SECTIONS = SECTION_META.map((section) => ({
  id: section.id,
  label: section.label,
  labelEn: section.labelEn,
  criteria: CRITERIA.filter((item) => item.group === section.label).map((item) => item.id),
}));

export const SECTION_IDS = SECTIONS.map((section) => section.id);
export const SECTION_ID_SET = new Set<string>(SECTION_IDS);

export const RARE_FOOTNOTE = "*schwer zu testen, da sehr selten";
export const UNSUPERVISED_LABEL = "READY FOR UNSUPERVISED?";

export { EUROPE_COUNTRIES };
export type { EuropeCountry };

/** To add a newly approved country, set approvedOn here. Region ids stay in the catalog data. */
export const APPROVED_ON: Record<string, string> = {
  BE: "2026-06-10",
  CH: "2026-12-21",
  CZ: "2026-09-21",
  DE: "2026-12-22",
  DK: "2026-06-09",
  EE: "2026-05-29",
  FI: "2026-11-10",
  HR: "2026-09-29",
  IT: "2026-11-19",
  LT: "2026-05-20",
  LV: "2026-10-26",
  NL: "2026-04-10",
  SE: "2026-12-28",
  SI: "2026-09-08",
  SK: "2026-10-16",
};

export const CATALOG: EuropeCountry[] = EUROPE_COUNTRIES.map((country) => ({
  ...country,
  approvedOn: APPROVED_ON[country.id] ?? country.approvedOn,
}));

/** Countries with an approval date. Setting approvedOn is enough to open a country. */
export function approvedCountries(catalog: readonly EuropeCountry[] = CATALOG): EuropeCountry[] {
  return catalog.filter((country) => Boolean(country.approvedOn));
}

export function countryIsApproved(
  countryId: string,
  catalog: readonly EuropeCountry[] = CATALOG,
): boolean {
  return catalog.some((country) => country.id === countryId && Boolean(country.approvedOn));
}

export function regionIdsFor(
  countryId: string,
  catalog: readonly EuropeCountry[] = CATALOG,
): readonly string[] {
  return catalog.find((country) => country.id === countryId)?.regions.map((region) => region.id) ?? [];
}

const APPROVED_COUNTRIES = approvedCountries();

export const COUNTRIES = APPROVED_COUNTRIES.map((country) => ({
  id: country.id,
  label: country.de,
  approvedOn: country.approvedOn as string,
}));

export type CountryId = string;
export const COUNTRY_ID_SET = new Set<string>(COUNTRIES.map((item) => item.id));

export const REGIONS: Record<string, readonly string[]> = Object.fromEntries(
  APPROVED_COUNTRIES.map((country) => [country.id, country.regions.map((region) => region.id)]),
);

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

export const CURRENT_VERSION_ID = "tad-14.3.13";

export const VERSION_CATALOG = [
  {
    id: "tad-14.2.2.5",
    label: "FSD (Supervised) 14.2.2.5",
    softwareBuild: "2026.3.6",
    releasedOn: "2026-04-01",
    sortOrder: 1,
    current: false,
  },
  {
    id: "tad-14.2.2.6",
    label: "FSD (Supervised) 14.2.2.6",
    softwareBuild: "",
    releasedOn: "2026-06-01",
    sortOrder: 2,
    current: false,
  },
  {
    id: "tad-14.2.2.7",
    label: "TAD 14.2.2.7",
    softwareBuild: "2026.39.100",
    releasedOn: "2026-11-10",
    sortOrder: 3,
    current: false,
  },
  {
    id: "tad-14.3.13",
    label: "TAD 14.3.13",
    softwareBuild: "2026.45.100",
    releasedOn: "2026-12-04",
    sortOrder: 4,
    current: true,
  },
] as const;

const VERSION_BY_ID = new Map<string, (typeof VERSION_CATALOG)[number]>(
  VERSION_CATALOG.map((item) => [item.id, item]),
);

export function defaultVersionLabel(versionId: string): string {
  return VERSION_BY_ID.get(versionId)?.label ?? versionId;
}

/** Labels for every approved country. A newly approved country gets the default label automatically. */
export function versionLabels(
  versionId: string,
  catalog: readonly EuropeCountry[] = CATALOG,
): Record<string, string> {
  const label = defaultVersionLabel(versionId);
  return Object.fromEntries(approvedCountries(catalog).map((country) => [country.id, label]));
}

/** Per-country display labels. Change a label here; the internal id stays put. */
export const VERSION_LABELS: Record<string, Record<string, string>> = Object.fromEntries(
  VERSION_CATALOG.map((item) => [item.id, versionLabels(item.id)]),
);

export function versionLabel(versionId: string, country: CountryId | null | undefined): string {
  const labels = versionLabels(versionId);
  if (country && labels[country]) return labels[country];
  return defaultVersionLabel(versionId);
}

export const ALLOWED_ORIGINS = [
  "https://tadtracker.org",
  "https://www.tadtracker.org",
  "https://tpgoebel231.github.io",
  "http://localhost:8080",
  "http://127.0.0.1:8080",
  "http://localhost:8090",
  "http://127.0.0.1:8090",
] as const;
