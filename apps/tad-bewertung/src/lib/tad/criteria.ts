export type Criterion = {
  id: string;
  row: number;
  group: string;
  text: string;
  textEn?: string;
  rare: boolean;
};

export const CRITERIA: Criterion[] = [
  {
    "id": "c5",
    "row": 5,
    "group": "Standardsituationen",
    "text": "Sicheres Fahren mit angemessener Geschwindigkeit (unter Berücksichtigung von Schildern, Straßenverhältnissen und Verkehr)",
    "rare": false
  },
  {
    "id": "c6",
    "row": 6,
    "group": "Standardsituationen",
    "text": "Geschmeidiges und sicheres Wechseln der Spur im moderaten Verkehr",
    "rare": false
  },
  {
    "id": "c7",
    "row": 7,
    "group": "Standardsituationen",
    "text": "Geschmeidiges und sicheres Wechseln der Spur im dichten Verkehr (Stoßstange an Stoßstange)",
    "rare": false
  },
  {
    "id": "c8",
    "row": 8,
    "group": "Standardsituationen",
    "text": "Geschmeidiges und sicheres Fahren von Rechts-/Linksabbiegungen",
    "rare": false
  },
  {
    "id": "c9",
    "row": 9,
    "group": "Standardsituationen",
    "text": "Geschmeidiges und sicheres Linksabbiegen über mehrere Fahrstreifen bei Gegenverkehr",
    "rare": false
  },
  {
    "id": "c10",
    "row": 10,
    "group": "Standardsituationen",
    "text": "Geschmeidiges und sicheres Fahren von Haarnadelkurven",
    "rare": false
  },
  {
    "id": "c11",
    "row": 11,
    "group": "Standardsituationen",
    "text": "Geschmeidiges und sicheres Anhalten/Beschleunigen",
    "rare": false
  },
  {
    "id": "c12",
    "row": 12,
    "group": "Standardsituationen",
    "text": "Geschmeidiges und sicheres Verhalten an Stoppschildern",
    "rare": false
  },
  {
    "id": "c13",
    "row": 13,
    "group": "Standardsituationen",
    "text": "Geschmeidiges und sicheres Fahren von Kreisverkehren",
    "rare": false
  },
  {
    "id": "c14",
    "row": 14,
    "group": "Standardsituationen",
    "text": "Geschmeidiges und sicheres Reagieren auf verlangsamten Verkehr voraus",
    "rare": false
  },
  {
    "id": "c15",
    "row": 15,
    "group": "Standardsituationen",
    "text": "Geschmeidiges und sicheres Auffahren/Einfädeln auf Schnellstraßen mit starkem Verkehr",
    "rare": false
  },
  {
    "id": "c16",
    "row": 16,
    "group": "Standardsituationen",
    "text": "Geschmeidiges und sicheres Reagieren auf einfädelnde Autos in unsere Spur",
    "rare": false
  },
  {
    "id": "c17",
    "row": 17,
    "group": "Standardsituationen",
    "text": "Geschmeidiges und sicheres Verhalten rund um Fußgänger",
    "rare": false
  },
  {
    "id": "c18",
    "row": 18,
    "group": "Standardsituationen",
    "text": "Korrektes Verhalten an roten Ampeln",
    "rare": false
  },
  {
    "id": "c19",
    "row": 19,
    "group": "Standardsituationen",
    "text": "Korrekte Verwendung des Blinkers",
    "rare": false
  },
  {
    "id": "c20",
    "row": 20,
    "group": "Standardsituationen",
    "text": "Korrektes Verhalten bei gelb blinkenden oder ausgefallenen Ampeln",
    "rare": false
  },
  {
    "id": "c21",
    "row": 21,
    "group": "Standardsituationen",
    "text": "Korrekte Spurwahl/Planung für die Navigation",
    "rare": false
  },
  {
    "id": "c22",
    "row": 22,
    "group": "Standardsituationen",
    "text": "Zuverlässiges automatisches Losfahren nach Aktivierung",
    "rare": false
  },
  {
    "id": "c23",
    "row": 23,
    "group": "Standardsituationen",
    "text": "Zuverlässiges automatisches Parken am Ende einer Fahrt",
    "rare": false
  },
  {
    "id": "c24",
    "row": 24,
    "group": "Standardsituationen",
    "text": "Zügiges und sicheres Einparken in Parklücken (\"Auto Park\")",
    "rare": false
  },
  {
    "id": "c25",
    "row": 25,
    "group": "Standardsituationen",
    "text": "Verkehrsteilnehmerfreundliches und sicheres Positionieren des Fahrzeugs bei Stillstand",
    "rare": false
  },
  {
    "id": "c26",
    "row": 26,
    "group": "Standardsituationen",
    "text": "Geschmeidiges und sicheres Vermeiden von Schlaglöchern",
    "rare": false
  },
  {
    "id": "c27",
    "row": 27,
    "group": "Standardsituationen",
    "text": "Geschmeidiges und sicheres Wenden (sog. \"U-Turns\")",
    "rare": false
  },
  {
    "id": "c28",
    "row": 28,
    "group": "Standardsituationen",
    "text": "Sinnvolles und sicheres Navigieren durch Parkplätze",
    "rare": false
  },
  {
    "id": "c29",
    "row": 29,
    "group": "Ausnahmesituationen",
    "text": "Geschmeidiges und sicheres Navigieren durch Baustellen-/Absperrungsbereiche",
    "rare": false
  },
  {
    "id": "c30",
    "row": 30,
    "group": "Ausnahmesituationen",
    "text": "Geschmeidiges und sicheres Reagieren auf blockierte Spuren voraus (Stadtverkehr)",
    "rare": false
  },
  {
    "id": "c31",
    "row": 31,
    "group": "Ausnahmesituationen",
    "text": "Geschmeidiges und sicheres Reagieren auf blockierte Spuren voraus (Autobahn)",
    "rare": false
  },
  {
    "id": "c32",
    "row": 32,
    "group": "Ausnahmesituationen",
    "text": "Geschmeidiges und sicheres Vermeiden von Hindernissen auf Straße voraus (Tiere, Gegenstände, parkende Autos)",
    "rare": false
  },
  {
    "id": "c33",
    "row": 33,
    "group": "Ausnahmesituationen",
    "text": "Geschmeidiges und sicheres Vermeiden von Pfützen",
    "rare": false
  },
  {
    "id": "c34",
    "row": 34,
    "group": "Ausnahmesituationen",
    "text": "Geschmeidiges und sicheres Rückwärtsfahren für Korrekturen o.ä.",
    "rare": false
  },
  {
    "id": "c35",
    "row": 35,
    "group": "Ausnahmesituationen",
    "text": "Korrektes Verhalten bei Einsatzfahrzeugen",
    "rare": true
  },
  {
    "id": "c36",
    "row": 36,
    "group": "Ausnahmesituationen",
    "text": "Korrektes Verhalten bei Verkehrsregelung durch Polizisten/Handzeichen",
    "rare": true
  },
  {
    "id": "c37",
    "row": 37,
    "group": "Ausnahmesituationen",
    "text": "Geschmeidiges und sicheres Warten auf ein rückwärts einparkendes Fahrzeug voraus, mit rechtzeitigem Abstand",
    "rare": false
  },
  {
    "id": "c39",
    "row": 39,
    "group": "Gesamtwertungen",
    "text": "Fahrten ohne Betätigung des Fahrpedals",
    "rare": false
  },
  {
    "id": "c40",
    "row": 40,
    "group": "Gesamtwertungen",
    "text": "Fahrten ohne notwendige Übernahmen",
    "rare": false
  },
  {
    "id": "c41",
    "row": 41,
    "group": "Gesamtwertungen",
    "text": "Fahren bei Regen",
    "rare": false
  },
  {
    "id": "c42",
    "row": 42,
    "group": "Gesamtwertungen",
    "text": "Fahren bei Nacht",
    "rare": false
  },
  {
    "id": "c43",
    "row": 43,
    "group": "Gesamtwertungen",
    "text": "Angemessene Fahrerüberwachung",
    "textEn": "Appropriate driver monitoring",
    "rare": false
  }
];
