/** Shared catalog for the TAD rating API. German labels match Tobias's sheet. */

export const COMMENT_MAX = 500;
export const DEVICE_ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const BODY_BYTES = 64_000;
export const MIN_VOTES_FOR_AVERAGE = 3;
export const COMMENT_PAGE_SIZE = 8;

export const COUNTRIES = ["DE", "CH"] as const;
export type Country = (typeof COUNTRIES)[number];

export const ROAD_TYPES = ["stadt", "land", "autobahn"] as const;
export type RoadType = (typeof ROAD_TYPES)[number];

export const UNSUPERVISED = ["ja", "nein"] as const;
export type Unsupervised = (typeof UNSUPERVISED)[number];

export const REGIONS: Record<Country, readonly string[]> = {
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

export type Criterion = {
  id: string;
  group: "Standardsituationen" | "Ausnahmesituationen" | "Gesamtwertungen";
  label: string;
  rare: boolean;
};

export const CRITERIA: readonly Criterion[] = [
  {
    id: "speed",
    group: "Standardsituationen",
    label:
      "Fahren mit angemessener Geschwindigkeit (mit Berücksichtigung von Schildern, Straßenverhältnisse, Verkehr)",
    rare: false,
  },
  {
    id: "lane-change-moderate",
    group: "Standardsituationen",
    label: "Geschmeidige und sichere Spurwechsel im moderaten Verkehr",
    rare: false,
  },
  {
    id: "lane-change-dense",
    group: "Standardsituationen",
    label: "Geschmeidige und sichere Spurwechsel im dichten Verkehr (Stoßstange an Stoßstange)",
    rare: false,
  },
  {
    id: "turns",
    group: "Standardsituationen",
    label: "Geschmeidiges und sicheres Fahren von Rechts-/Linksabbiegungen",
    rare: false,
  },
  {
    id: "multi-lane-left",
    group: "Standardsituationen",
    label: "Geschmeidiges und sicheres Fahren von mehrspurigen Linksabbiegungen (a la Chuck Cook)",
    rare: false,
  },
  {
    id: "hairpin",
    group: "Standardsituationen",
    label: "Geschmeidiges und sicheres Fahren von Haarnadelkurven",
    rare: false,
  },
  {
    id: "stop-accel",
    group: "Standardsituationen",
    label: "Geschmeidiges und sicheres Anhalten/Beschleunigen",
    rare: false,
  },
  {
    id: "stop-sign",
    group: "Standardsituationen",
    label: "Geschmeidiges und sicheres Verhalten an Stoppschildern",
    rare: false,
  },
  {
    id: "roundabout",
    group: "Standardsituationen",
    label: "Geschmeidiges und sicheres Fahren von Kreisverkehren",
    rare: false,
  },
  {
    id: "slowed-traffic",
    group: "Standardsituationen",
    label: "Geschmeidige und sichere Reaktion auf verlangsamten Verkehr voraus",
    rare: false,
  },
  {
    id: "merge-highway",
    group: "Standardsituationen",
    label: "Geschmeidiges und sicheres Auffahren/Einfädeln auf Schnellstraßen mit starkem Verkehr",
    rare: false,
  },
  {
    id: "merge-into-lane",
    group: "Standardsituationen",
    label: "Geschmeidiges und sicheres Reagieren auf einfädelnde Autos in unsere Spur",
    rare: false,
  },
  {
    id: "pedestrians",
    group: "Standardsituationen",
    label: "Geschmeidiges und sicheres Verhalten rund um Fußgänger",
    rare: false,
  },
  {
    id: "red-light",
    group: "Standardsituationen",
    label: "Korrektes Verhalten an roten Ampeln",
    rare: false,
  },
  {
    id: "turn-signal",
    group: "Standardsituationen",
    label: "Korrekte Verwendung des Blinkers",
    rare: false,
  },
  {
    id: "flashing-lights",
    group: "Standardsituationen",
    label: "Korrektes Verhalten bei blinkenden gelben oder roten Ampeln",
    rare: false,
  },
  {
    id: "lane-planning",
    group: "Standardsituationen",
    label: "Korrekte Spurwahl/Planung für die Navigation",
    rare: false,
  },
  {
    id: "auto-start",
    group: "Standardsituationen",
    label: "Automatisches Losfahren nach Aktivierung",
    rare: false,
  },
  {
    id: "auto-park-end",
    group: "Standardsituationen",
    label: "Automatisches Parken am Ende einer Fahrt",
    rare: false,
  },
  {
    id: "auto-park-spot",
    group: "Standardsituationen",
    label: 'Zügiges und sicheres Einparken in Parklücken ("Auto Park")',
    rare: false,
  },
  {
    id: "stationary-position",
    group: "Standardsituationen",
    label: "Verkehrsteilnehmerfreundliches und sicheres Positionieren des Fahrzeugs bei Stillstand",
    rare: false,
  },
  {
    id: "potholes",
    group: "Standardsituationen",
    label: "Geschmeidiges und sicheres Vermeiden von Schlaglöchern",
    rare: false,
  },
  {
    id: "u-turns",
    group: "Standardsituationen",
    label: 'Geschmeidiges und sicheres Wenden (sog. "U-Turns")',
    rare: false,
  },
  {
    id: "parking-lots",
    group: "Standardsituationen",
    label: "Sinnvolles und sicheres Navigieren durch Parkplätze",
    rare: false,
  },
  {
    id: "construction",
    group: "Ausnahmesituationen",
    label: "Geschmeidiges und sicheres Navigieren durch Baustellen-/Absperrungsbereiche",
    rare: false,
  },
  {
    id: "blocked-urban",
    group: "Ausnahmesituationen",
    label: "Geschmeidige und sichere Reaktion auf blockierte Spuren voraus (Stadtverkehr)",
    rare: false,
  },
  {
    id: "blocked-highway",
    group: "Ausnahmesituationen",
    label: "Geschmeidige und sichere Reaktion auf blockierte Spuren voraus (Autobahn)",
    rare: false,
  },
  {
    id: "obstacles",
    group: "Ausnahmesituationen",
    label:
      "Geschmeidiges und sicheres Vermeiden von Hindernissen auf Straße voraus (Tiere, Gegenstände, parkende Autos)",
    rare: false,
  },
  {
    id: "puddles",
    group: "Ausnahmesituationen",
    label: "Geschmeidiges und sicheres Vermeiden von Pfützen",
    rare: false,
  },
  {
    id: "reverse",
    group: "Ausnahmesituationen",
    label: "Rückwärtsfahren für Korrekturen o.ä.",
    rare: false,
  },
  {
    id: "emergency",
    group: "Ausnahmesituationen",
    label: "Korrektes Verhalten bei Einsatzfahrzeugen*",
    rare: true,
  },
  {
    id: "police",
    group: "Ausnahmesituationen",
    label: "Verkehrsregelung durch Polizisten/Handzeichen*",
    rare: true,
  },
  {
    id: "reversing-ahead",
    group: "Ausnahmesituationen",
    label: "Warten auf / rechtzeitiges Abstandhalten für ein rückwärts einparkendes Fahrzeugs voraus",
    rare: false,
  },
  {
    id: "no-accelerator",
    group: "Gesamtwertungen",
    label: "Fahrten ohne Betätigung des Gaspedals",
    rare: false,
  },
  {
    id: "no-takeover",
    group: "Gesamtwertungen",
    label: "Fahrten ohne notwendige Übernahmen",
    rare: false,
  },
  {
    id: "rain",
    group: "Gesamtwertungen",
    label: "Fahren bei Regen",
    rare: false,
  },
  {
    id: "night",
    group: "Gesamtwertungen",
    label: "Fahren bei Nacht",
    rare: false,
  },
];

export const CRITERION_IDS = new Set(CRITERIA.map((item) => item.id));

export const FOOTNOTE_RARE = "*schwer zu testen, da sehr selten";

export const DEFAULT_VERSION = {
  id: "2026.45.100-fsd-14.3.13",
  label: "2026.45.100 (FSD 14.3.13)",
};

export function isCountry(value: string): value is Country {
  return (COUNTRIES as readonly string[]).includes(value);
}

export function isRoadType(value: string): value is RoadType {
  return (ROAD_TYPES as readonly string[]).includes(value);
}

export function isUnsupervised(value: string): value is Unsupervised {
  return (UNSUPERVISED as readonly string[]).includes(value);
}

export function isRegion(country: Country, region: string): boolean {
  return REGIONS[country].includes(region);
}
