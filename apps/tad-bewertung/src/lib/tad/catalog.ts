import { CRITERIA, type Criterion } from "./criteria.ts";

export type { Criterion };

export { CRITERIA };
export const CRITERION_IDS = CRITERIA.map((item) => item.id);
export const CRITERION_ID_SET = new Set(CRITERION_IDS);

export const GROUPS = ["Standardsituationen", "Ausnahmesituationen", "Gesamtwertungen"] as const;

export const RARE_FOOTNOTE = "*schwer zu testen, da sehr selten";
export const UNSUPERVISED_LABEL = "READY FOR UNSUPERVISED?";

export const COUNTRIES = [
  { id: "BE", label: "Belgien" },
  { id: "CH", label: "Schweiz" },
  { id: "CZ", label: "Tschechien" },
  { id: "DE", label: "Deutschland" },
  { id: "DK", label: "Dänemark" },
  { id: "EE", label: "Estland" },
  { id: "FI", label: "Finnland" },
  { id: "HR", label: "Kroatien" },
  { id: "IT", label: "Italien" },
  { id: "LT", label: "Litauen" },
  { id: "LV", label: "Lettland" },
  { id: "NL", label: "Niederlande" },
  { id: "SI", label: "Slowenien" },
  { id: "SK", label: "Slowakei" },
] as const;

export type CountryId = (typeof COUNTRIES)[number]["id"];
export const COUNTRY_ID_SET = new Set<string>(COUNTRIES.map((item) => item.id));

export const REGIONS: Record<CountryId, readonly string[]> = {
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
  CZ: [
    "Central Bohemian",
    "Hradec Králové",
    "Karlovy Vary",
    "Liberec",
    "Moravian-Silesian",
    "Olomouc",
    "Pardubice",
    "Plzeň",
    "Prague",
    "South Bohemian",
    "South Moravian",
    "Ústí nad Labem",
    "Vysočina",
    "Zlín",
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
  DK: [
    "Capital Region of Denmark",
    "Central Denmark",
    "North Denmark",
    "Southern Denmark",
    "Zealand",
  ],
  EE: [
    "Harju",
    "Hiiu",
    "Ida-Viru",
    "Järva",
    "Jõgeva",
    "Lääne",
    "Lääne-Viru",
    "Pärnu",
    "Põlva",
    "Rapla",
    "Saare",
    "Tartu",
    "Valga",
    "Viljandi",
    "Võru",
  ],
  FI: [
    "Åland",
    "Central Finland",
    "Central Ostrobothnia",
    "Kainuu",
    "Kanta-Häme",
    "Kymenlaakso",
    "Lapland",
    "North Karelia",
    "North Ostrobothnia",
    "North Savo",
    "Ostrobothnia",
    "Päijät-Häme",
    "Pirkanmaa",
    "Satakunta",
    "South Karelia",
    "South Ostrobothnia",
    "South Savo",
    "Southwest Finland",
    "Uusimaa",
  ],
  HR: [
    "Bjelovar-Bilogora",
    "Brod-Posavina",
    "City of Zagreb",
    "Dubrovnik-Neretva",
    "Istria",
    "Karlovac",
    "Koprivnica-Križevci",
    "Krapina-Zagorje",
    "Lika-Senj",
    "Međimurje",
    "Osijek-Baranja",
    "Požega-Slavonia",
    "Primorje-Gorski Kotar",
    "Šibenik-Knin",
    "Sisak-Moslavina",
    "Split-Dalmatia",
    "Varaždin",
    "Virovitica-Podravina",
    "Vukovar-Srijem",
    "Zadar",
    "Zagreb County",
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
  LT: [
    "Alytus",
    "Kaunas",
    "Klaipėda",
    "Marijampolė",
    "Panevėžys",
    "Šiauliai",
    "Tauragė",
    "Telšiai",
    "Utena",
    "Vilnius",
  ],
  LV: ["Kurzeme", "Latgale", "Riga", "Vidzeme", "Zemgale"],
  NL: [
    "Drenthe",
    "Flevoland",
    "Friesland",
    "Gelderland",
    "Groningen",
    "Limburg",
    "North Brabant",
    "North Holland",
    "Overijssel",
    "South Holland",
    "Utrecht",
    "Zeeland",
  ],
  SI: [
    "Central Sava",
    "Central Slovenia",
    "Coastal-Karst",
    "Drava",
    "Gorizia",
    "Carinthia",
    "Littoral-Inner Carniola",
    "Lower Sava",
    "Mura",
    "Savinja",
    "Southeast Slovenia",
    "Upper Carniola",
  ],
  SK: [
    "Banská Bystrica",
    "Bratislava",
    "Košice",
    "Nitra",
    "Prešov",
    "Trenčín",
    "Trnava",
    "Žilina",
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

const VERSION_LABEL = "TAD 14.3.13";

/** Per-country display labels. Change a label here; the internal id stays put. */
export const VERSION_LABELS: Record<string, Record<CountryId, string>> = {
  "tad-14.3.13": Object.fromEntries(COUNTRIES.map((item) => [item.id, VERSION_LABEL])) as Record<CountryId, string>,
};

export function versionLabel(versionId: string, country: CountryId | null | undefined): string {
  const labels = VERSION_LABELS[versionId];
  if (!labels) return versionId;
  if (country && labels[country]) return labels[country];
  return labels.DE;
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
