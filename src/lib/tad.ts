import { TAD_CRITERIA, type TadCriterion } from "@/data/tad-criteria";

export type { TadCriterion };
export { TAD_CRITERIA };
export const TAD_GROUPS = ["Standardsituationen", "Ausnahmesituationen", "Gesamtwertungen"] as const;
export const TAD_RARE_FOOTNOTE = "*schwer zu testen, da sehr selten";
export const TAD_UNSUPERVISED_LABEL = "READY FOR UNSUPERVISED?";
export const TAD_COMMENT_MAX = 500;
export const TAD_DEVICE_KEY = "tad.deviceId";
export const TAD_PAGE_PATH = "/de/tad-bewertung";
export const TAD_DEFAULT_API = "https://tad-bewertung.apps.grok.bot";

export const TAD_COUNTRIES = [
  { id: "DE", label: "Deutschland" },
  { id: "CH", label: "Schweiz" },
] as const;

export type TadCountry = (typeof TAD_COUNTRIES)[number]["id"];

export const TAD_REGIONS: Record<TadCountry, readonly string[]> = {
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

export const TAD_ROADS = [
  { id: "stadt", label: "Stadt" },
  { id: "land", label: "Land" },
  { id: "autobahn", label: "Autobahn" },
] as const;

export type TadRoad = (typeof TAD_ROADS)[number]["id"];

export type TadRating = { score: number | null; comment: string };

export function tadApiOrigin(): string {
  const fromEnv = (import.meta.env.VITE_TAD_API_URL as string | undefined)?.trim();
  if (fromEnv) return fromEnv.replace(/\/$/, "");
  if (import.meta.env.DEV) return "http://127.0.0.1:8090";
  return TAD_DEFAULT_API;
}

export function getOrCreateDeviceId(): string {
  const existing = window.localStorage.getItem(TAD_DEVICE_KEY)?.trim() ?? "";
  if (/^[A-Za-z0-9_-]{16,80}$/.test(existing)) return existing;
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  const id = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  window.localStorage.setItem(TAD_DEVICE_KEY, id);
  return id;
}

export function emptyRatings(): Record<string, TadRating> {
  return Object.fromEntries(TAD_CRITERIA.map((item) => [item.id, { score: null, comment: "" }]));
}
