#!/usr/bin/env node
/**
 * Post-build prep for the gh-pages static snapshot.
 *
 * TanStack Start (spa + prerender pages) writes real HTML for each
 * canonical route and an empty SPA shell at `_shell.html`. This script
 * keeps those route bodies, injects per-route title/description/canonical/
 * hreflang/OG/JSON-LD, and copies each file to the `.html` + `/index.html`
 * pair GitHub Pages needs for HTTP 200. 404.html stays the SPA shell.
 */
import { copyFileSync, existsSync, mkdirSync, writeFileSync, accessSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { escapeHtml } from "./grok-pwa-shared.mjs";
import { publish as publishMediaKit } from "./media-kit.mjs";
import {
  GUARDED_ROUTES,
  allowPlaceholders,
  assertNoLegalPlaceholders,
  htmlHasPlaceholder,
} from "./check-legal-placeholders.mjs";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));

export const SITE_ORIGIN = "https://techtalktobi.com";
export const DEFAULT_OG_IMAGE = `${SITE_ORIGIN}/og.jpg`;

/** Page-specific share cards (1200x630, public/og/), per locale. */
export const PAGE_OG_IMAGES = {
  "": "home",
  about: "about",
  media: "media",
  research: "research",
};

export function pageOgImage(rest, locale) {
  const name = PAGE_OG_IMAGES[rest];
  return name ? `${SITE_ORIGIN}/og/og-${name}-${locale}.jpg` : undefined;
}

/** Press headshot (public/images/), used for Person JSON-LD. */
export const HEADSHOT_URL = `${SITE_ORIGIN}/images/tobias-goebel-headshot-800.jpg`;

/** English privacy lives at /privacy; /en/privacy is a same-text alias. /de/privacy is the German text. */
export const PRIVACY_CANONICAL = `${SITE_ORIGIN}/privacy`;

/** EN/DE legal-notice pair uses different slugs. */
export const IMPRESSUM_PATHS = { en: "/en/imprint", de: "/de/impressum" };

export const IMPRESSUM_SEO = {
  en: {
    title: "Legal notice · TechTalkTobi",
    description:
      "Information pursuant to § 5 of the German Digital Services Act (DDG) for techtalktobi.com.",
  },
  de: {
    title: "Impressum · TechTalkTobi",
    description: "Angaben gemäß § 5 Digitale-Dienste-Gesetz (DDG) für techtalktobi.com.",
  },
};

const locales = ["en", "de"];
const pages = ["", "about", "consulting", "media-kit", "media", "privacy", "research"];

/**
 * German-only pages that ship as real HTML (HTTP 200) and may be indexed,
 * but are NOT in public/sitemap.xml or the site nav yet. When Tobias says
 * to advertise Live in Bonn, add it to the sitemap and nav, and flip
 * LIVE_IN_BONN_LISTED in src/lib/clean-routes.ts. Copy from
 * src/routes/$locale/{live-in-bonn,datenschutz}.tsx.
 */
export const DE_ONLY_PAGES = {
  "live-in-bonn": {
    title: "Live in Bonn · TeslaTobi Stammtisch",
    description:
      "Der erste TeslaTobi Stammtisch zum Anfassen: Samstag, 19.12.2026, ab 18 Uhr in Bonn. Termin und Ort stehen fest.",
    // Own social card (Rhonda, picked by Tobias Nov 2 2026). Main og.jpg unchanged.
    image: `${SITE_ORIGIN}/live-in-bonn/og-live-in-bonn-v2.jpg`,
    imageWidth: 1200,
    imageHeight: 630,
  },
  "live-in-bonn/details": {
    title: "Event-Details · Live in Bonn",
    description:
      "Event-Details zum TeslaTobi Stammtisch in Bonn. Passwort erforderlich.",
    image: `${SITE_ORIGIN}/live-in-bonn/og-live-in-bonn-v2.jpg`,
    imageWidth: 1200,
    imageHeight: 630,
    robots: "noindex, nofollow",
  },
  "live-in-bonn/fotos": {
    title: "Fotos vom Stammtisch · Live in Bonn",
    description:
      "Fotogalerie zum TeslaTobi Stammtisch am 19.12.2026 in Bonn. Passwort erforderlich.",
    image: `${SITE_ORIGIN}/live-in-bonn/og-live-in-bonn-v2.jpg`,
    imageWidth: 1200,
    imageHeight: 630,
    robots: "noindex, nofollow",
  },
  datenschutz: {
    title: "Datenschutzerklärung · TechTalkTobi",
    description:
      "Datenschutzerklärung für die Seite Live in Bonn und die Interessenbekundung für den TeslaTobi-Stammtisch in Bonn über Google Forms.",
  },
};

export const TAD_WIKI_PAGES = {
  "/tad-wiki": {
    title: "TAD WIKI · TechTalkTobi",
    description:
      "Nutzer und Nutzerinnen von Tesla TAD bewerten subjektiv die Reife des Systems in diversen Fahr- und Verkehrssituationen. TAD ist ein überwachtes Fahrerassistenzsystem der Stufe 2.",
  },
  "/tad-wiki/bewerten": {
    title: "TAD WIKI bewerten · TechTalkTobi",
    description:
      "Subjektive Bewertung von Tesla Assisted Driving. TAD ist ein überwachtes Fahrerassistenzsystem der Stufe 2.",
  },
  "/tad-wiki/bewertungen": {
    title: "TAD WIKI Bewertungen · TechTalkTobi",
    description:
      "Mittelwerte der eingereichten TAD Bewertungen pro Land und Version. TAD ist ein überwachtes Fahrerassistenzsystem der Stufe 2.",
  },
};

/**
 * Root `/` on GitHub Pages is a tiny HTML bounce to `/en` (same pattern as
 * trailing-slash and bare-page aliases). Search Console was splitting
 * impressions across `/` and `/en` while `/` served a full English shell with
 * only a JS redirect. Vercel gets a matching permanent redirect in vercel.json.
 */

/**
 * Locale-less page URLs that still get typed or linked. GitHub Pages has no
 * server redirects, so prepare writes tiny HTML bounce pages to /en/*.
 * Keep destination labels short and mechanical (no new Tobias-voice copy).
 */
export const LEGACY_PAGE_REDIRECTS = {
  "/about": "/en/about",
  "/consulting": "/en/consulting",
  "/cv": "/en/about",
  "/en/live-in-bonn": "/de/live-in-bonn",
  "/live-in-bonn": "/de/live-in-bonn",
  "/en/live-in-bonn/details": "/de/live-in-bonn/details",
  "/live-in-bonn/details": "/de/live-in-bonn/details",
  "/en/live-in-bonn/fotos": "/de/live-in-bonn/fotos",
  "/live-in-bonn/fotos": "/de/live-in-bonn/fotos",
  "/media": "/en/media",
  "/media-kit": "/en/media-kit",
  "/muskonomy": "/en/research/muskonomy",
  "/research": "/en/research",
  "/research/tesla-gruenheide": "/de/research/tesla-gruenheide",
  "/research/mercedes-mb-drive-assist-pro": "/de/research/mercedes-mb-drive-assist-pro",
  "/research/tuev-adac-ev-tests": "/de/research/tuev-adac-ev-tests",
  "/research/vw-automatisiertes-fahren": "/de/research/vw-automatisiertes-fahren",
  "/research/tesla-sicherheit-model-3-y": "/de/research/tesla-sicherheit-model-3-y",
  "/research/fsd-v15-reality-view": "/de/research/fsd-v15-reality-view",
  "/research/reality-view-gesetzeslage": "/de/research/reality-view-gesetzeslage",
  "/research/eu-abstimmung-15-dezember": "/de/research/eu-abstimmung-15-dezember",
  "/research/tesla-hw3-europa": "/de/research/tesla-hw3-europa",
  "/research/fsd-matrix": "/tad-wiki",
  "/en/research/fsd-matrix": "/tad-wiki",
  "/de/research/fsd-matrix": "/tad-wiki",
  "/en/tad-bewertung": "/tad-wiki",
  "/tad-bewertung": "/tad-wiki",
  "/de/tad-bewertung": "/tad-wiki",
  "/de/tad-wiki": "/tad-wiki",
  "/en/tad-wiki": "/tad-wiki",
  "/de/tad-wiki/bewerten": "/tad-wiki/bewerten",
  "/de/tad-wiki/bewertungen": "/tad-wiki/bewertungen",
  "/en/tad-wiki/bewerten": "/tad-wiki/bewerten",
  "/en/tad-wiki/bewertungen": "/tad-wiki/bewertungen",
  // Bare category URLs follow /research (English index).
  "/research/topics": "/en/research",
  "/research/topics/autonomous-driving": "/en/research/topics/autonomous-driving",
  "/research/topics/robotics": "/en/research/topics/robotics",
  "/research/topics/muskonomy": "/en/research/topics/muskonomy",
  "/en/research/topics": "/en/research",
  "/de/research/topics": "/de/research",
  "/imprint": "/en/imprint",
  "/impressum": "/de/impressum",
  "/en/impressum": "/en/imprint",
  "/de/imprint": "/de/impressum",
};

/**
 * Old file paths that still appear in Search Console or bookmarks.
 * Values are paths under the publish root (usually copied from public/).
 */
export const LEGACY_FILE_ALIASES = {
  "ai-robotics/Humanoid_Robotics_Stack_May2026.pdf":
    "research/Humanoid_Robotics_Stack_May2026.pdf",
};

/**
 * GitHub Pages has no server, so the dynamic `/__grok/manifest.webmanifest`
 * that every page links to 404s there. Ship it as a static file with the
 * site's own name.
 */
export const STATIC_WEB_MANIFEST = {
  name: "TechTalkTobi",
  short_name: "TechTalkTobi",
  id: "/",
  start_url: "/",
  scope: "/",
  display: "standalone",
  background_color: "#000000",
  theme_color: "#000000",
  icons: [{ src: "/__grok/icon-180.png", sizes: "180x180", type: "image/png" }],
};

export function publishWebManifest(root) {
  const dir = join(root, "__grok");
  mkdirSync(dir, { recursive: true });
  const body = `${JSON.stringify(STATIC_WEB_MANIFEST, null, 2)}\n`;
  writeFileSync(join(dir, "manifest.webmanifest"), body);
  writeFileSync(join(dir, "manifest.json"), body);
  return ["/__grok/manifest.webmanifest", "/__grok/manifest.json"];
}

export function legacyRedirectHtml(toPath) {
  const dest = `${SITE_ORIGIN}${toPath}`;
  const safeDest = escapeHtml(dest);
  const safePath = escapeHtml(toPath);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<title>Redirecting...</title>
<link rel="canonical" href="${safeDest}"/>
<meta http-equiv="refresh" content="0;url=${safeDest}"/>
<script>location.replace(${JSON.stringify(toPath)});</script>
</head>
<body>
<p><a href="${safePath}">Continue</a></p>
</body>
</html>
`;
}

export function publishLegacyAliases(root) {
  const pages = [];
  for (const [fromPath, toPath] of Object.entries(LEGACY_PAGE_REDIRECTS)) {
    const html = legacyRedirectHtml(toPath);
    const bare = fromPath.slice(1);
    const fileHtml = join(root, `${bare}.html`);
    const dirIndex = join(root, bare, "index.html");
    mkdirSync(dirname(fileHtml), { recursive: true });
    mkdirSync(dirname(dirIndex), { recursive: true });
    writeFileSync(fileHtml, html);
    writeFileSync(dirIndex, html);
    pages.push(fromPath);
  }

  const files = [];
  for (const [alias, source] of Object.entries(LEGACY_FILE_ALIASES)) {
    const src = join(root, source);
    if (!existsSync(src)) throw new Error(`legacy alias missing source ${source}`);
    const dest = join(root, alias);
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(src, dest);
    files.push(`/${alias}`);
  }
  return { pages, files };
}


/** Copy from src/routes/$locale/route.tsx */
export const LOCALE_HEAD = {
  en: {
    title: "TeslaTobi (Tobias P. Goebel) | Media & Advisory",
    description:
      "Journalist and advisor on autonomous systems. TeslaTobi, TechTalkTobi, published analysis. Advisory on the technology and the rules. Online: tpgoebel.",
  },
  de: {
    title: "TeslaTobi (Tobias P. Goebel) | Medien & Beratung",
    description:
      "Journalist und Berater für autonome Systeme. TeslaTobi, TechTalkTobi, öffentliche Analysen. Beratung zu Technik und Regulierung. Online: tpgoebel.",
  },
};

/** Titles from src/routes/$locale/** (home uses locale title). */
export const PAGE_TITLES = {
  about: { en: "Tobias P. Goebel: About · TechTalkTobi", de: "Tobias P. Goebel: Über mich · TechTalkTobi" },
  consulting: { en: "Advisory · TechTalkTobi", de: "Beratung · TechTalkTobi" },
  "media-kit": { en: "Media Kit · TechTalkTobi", de: "Media Kit · TechTalkTobi" },
  media: { en: "Media · TechTalkTobi", de: "Medien · TechTalkTobi" },
  privacy: { en: "Privacy Policy · TechTalkTobi", de: "Datenschutzhinweise zur Google- und YouTube-API · TechTalkTobi" },
  research: { en: "Research · TechTalkTobi", de: "Recherche · TechTalkTobi" },
};

/** Existing page deks from src/data/copy.ts (never invent new Tobias-voice copy). */
export const PAGE_DESCRIPTIONS = {
  about: {
    en: "Content and advisory on autonomous driving systems (robotaxis, driver assistance), AI, and robotics.",
    de: "Content und Beratung zu autonomen Fahrsystemen (Robotaxis, Fahrerassistenz), KI und Robotik.",
  },
  consulting: {
    en: "Paid, independent briefings. I drive these systems in US daily use and read the European rulebook. That gap is the work.",
    de: "Bezahlte, unabhängige Einordnung auf Deutsch: Stand der Technik, nationales Recht, EU- und UNECE-Regelwerk: was schon gilt, was noch kommt.",
  },
  "media-kit": {
    en: "Bio, channels, and contacts for producers, journalists, agencies, and partners.",
    de: "Bio, Kanäle und Kontakt für Redaktionen, Produktionen, Agenturen und Partner.",
  },
  media: {
    en: "Two commentary channels and TV-format event reports. For producers, event agencies, and press officers.",
    de: "Zwei Kommentar-Kanäle und Eventberichte im TV-Stil. Für Produktionen, Eventagenturen und Pressestellen.",
  },
  privacy: {
    en: "How Tobias Goebel uses Google and YouTube API access on TechTalkTobi to manage his own YouTube channels.",
    de: "Wie Tobias Goebel den Zugriff auf die Google- und YouTube-API über TechTalkTobi nutzt, um seine eigenen YouTube-Kanäle zu verwalten.",
  },
  research: {
    en: "I dive deeper into the self-driving vehicle industry, analyze the emerging humanoid robotics space, and cover the general Elon Musk ecosystem: AI, AV technologies and regulation, robotaxis, EVs, and more.",
    de: "Ich steige tiefer ein in autonome Fahrzeuge, analysiere den aufkommenden Markt für humanoide Roboter, und decke allgemein das Elon Musk Ökosystem ab: KI, automatisiertes Fahren, Robotaxis, E-Autos, und mehr.",
  },
};

export { escapeHtml };

export function absoluteUrl(pathOrUrl) {
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  return `${SITE_ORIGIN}${pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`}`;
}

function mustReplace(html, pattern, replacement, label) {
  if (!pattern.test(html)) {
    throw new Error(`prepare-github-pages: failed to replace ${label} in shell HTML`);
  }
  return html.replace(pattern, replacement);
}

/** Compiled src/data/research.ts (set by loadResearchPieces). */
let researchModule;

export async function loadResearchPieces() {
  const src = readFileSync(join(repoRoot, "src/data/research.ts"), "utf8");
  const { outputText } = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
    fileName: "research.ts",
  });
  if (/\bfrom\s+['"]/.test(outputText)) {
    throw new Error(
      "prepare-github-pages: research.ts compiled with runtime imports; cannot load via transpile-only",
    );
  }
  const mod = await import(
    `data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`
  );
  if (!Array.isArray(mod.research)) {
    throw new Error("prepare-github-pages: compiled research.ts did not export research[]");
  }
  researchModule = mod;
  return mod.research;
}

/** Whole compiled research.ts module (helpers like newestResearch). */
export async function loadResearchModule() {
  await loadResearchPieces();
  return researchModule;
}

export function seoForRoute(route, pieces) {
  const bySlug = new Map(pieces.map((piece) => [piece.slug, piece]));

  if (route === "/") {
    const en = seoForRoute("/en", pieces);
    return { ...en, canonical: `${SITE_ORIGIN}/en`, ogUrl: `${SITE_ORIGIN}/en` };
  }

  if (TAD_WIKI_PAGES[route]) {
    return {
      image: DEFAULT_OG_IMAGE,
      ...TAD_WIKI_PAGES[route],
      canonical: `${SITE_ORIGIN}${route}`,
      ogUrl: `${SITE_ORIGIN}${route}`,
      type: "website",
      locale: "de_DE",
      htmlLang: "de",
      alternates: [{ hreflang: "de", href: `${SITE_ORIGIN}${route}` }],
    };
  }

  const match = route.match(/^\/(en|de)(?:\/(.*))?$/);
  if (!match) {
    throw new Error(`prepare-github-pages: unsupported route ${route}`);
  }
  const locale = match[1];
  const rest = match[2] || "";
  const enPath = locale === "en" ? route : route.replace(/^\/de/, "/en");
  const dePath = locale === "de" ? route : route.replace(/^\/en/, "/de");
  const alternates = [
    { hreflang: "en", href: `${SITE_ORIGIN}${enPath}` },
    { hreflang: "de", href: `${SITE_ORIGIN}${dePath}` },
    { hreflang: "x-default", href: `${SITE_ORIGIN}${enPath}` },
  ];

  if (DE_ONLY_PAGES[rest]) {
    if (locale !== "de") {
      throw new Error(`prepare-github-pages: ${rest} is German-only`);
    }
    return {
      image: DEFAULT_OG_IMAGE,
      ...DE_ONLY_PAGES[rest],
      canonical: `${SITE_ORIGIN}${route}`,
      ogUrl: `${SITE_ORIGIN}${route}`,
      type: "website",
      locale: "de_DE",
      htmlLang: "de",
      alternates: [{ hreflang: "de", href: `${SITE_ORIGIN}${route}` }],
    };
  }

  const topicMatch = rest.match(/^research\/topics\/([^/]+)$/);
  if (topicMatch) {
    const slug = topicMatch[1];
    if (!researchModule?.isResearchCategorySlug(slug)) {
      throw new Error(`prepare-github-pages: unknown research topic ${slug}`);
    }
    const lead = bySlug.get(researchModule.getResearchCategory(slug).imageFrom);
    return {
      title: researchModule.researchCategoryTitle(slug, locale),
      description: researchModule.researchCategoryDescription(slug, locale),
      canonical: `${SITE_ORIGIN}${route}`,
      ogUrl: `${SITE_ORIGIN}${route}`,
      image: lead ? absoluteUrl(lead.image) : DEFAULT_OG_IMAGE,
      type: "website",
      locale: locale === "de" ? "de_DE" : "en_US",
      htmlLang: locale,
      alternates,
    };
  }

  const researchMatch = rest.match(/^research\/([^/]+)$/);
  if (researchMatch) {
    const piece = bySlug.get(researchMatch[1]);
    if (!piece) {
      throw new Error(`prepare-github-pages: unknown research slug ${researchMatch[1]}`);
    }
    const published = researchModule?.researchPublishedLocales
      ? researchModule.researchPublishedLocales(piece)
      : piece.locales ?? locales;
    if (!published.includes(locale)) {
      throw new Error(
        `prepare-github-pages: ${researchMatch[1]} is not published in ${locale}`,
      );
    }
    const title = `${piece.title[locale]} · TechTalkTobi`;
    const description = piece.dek[locale];
    const datePublished = piece.published ?? piece.date;
    const lastmod = sitemapLastmod(route);
    const pieceAlternates =
      published.length === 1
        ? published.map((lang) => ({
            hreflang: lang,
            href: `${SITE_ORIGIN}/${lang}/research/${piece.slug}`,
          }))
        : alternates;
    return {
      title,
      description,
      datePublished,
      dateModified: lastmod && lastmod >= datePublished ? lastmod : datePublished,
      canonical: `${SITE_ORIGIN}${route}`,
      ogUrl: `${SITE_ORIGIN}${route}`,
      image: absoluteUrl(piece.image),
      type: "article",
      locale: locale === "de" ? "de_DE" : "en_US",
      htmlLang: locale,
      alternates: pieceAlternates,
    };
  }

  if (rest === "imprint" || rest === "impressum") {
    const expected = locale === "de" ? "impressum" : "imprint";
    if (rest !== expected) {
      throw new Error(`prepare-github-pages: ${route} is not the canonical legal-notice path`);
    }
    const canonical = `${SITE_ORIGIN}${IMPRESSUM_PATHS[locale]}`;
    return {
      title: IMPRESSUM_SEO[locale].title,
      description: IMPRESSUM_SEO[locale].description,
      canonical,
      ogUrl: canonical,
      image: DEFAULT_OG_IMAGE,
      type: "website",
      locale: locale === "de" ? "de_DE" : "en_US",
      htmlLang: locale,
      alternates: [
        { hreflang: "en", href: `${SITE_ORIGIN}${IMPRESSUM_PATHS.en}` },
        { hreflang: "de", href: `${SITE_ORIGIN}${IMPRESSUM_PATHS.de}` },
        { hreflang: "x-default", href: `${SITE_ORIGIN}${IMPRESSUM_PATHS.en}` },
      ],
    };
  }

  const pageTitle = rest ? PAGE_TITLES[rest]?.[locale] : LOCALE_HEAD[locale].title;
  if (!pageTitle) {
    throw new Error(`prepare-github-pages: no title for ${route}`);
  }
  const pageDescription = rest
    ? PAGE_DESCRIPTIONS[rest]?.[locale]
    : LOCALE_HEAD[locale].description;
  if (!pageDescription) {
    throw new Error(`prepare-github-pages: no description for ${route}`);
  }
  if (rest === "privacy") {
    // /en/privacy is the same English text as /privacy: canonical there, no redirect.
    // /de/privacy is the German translation, so it is canonical for itself.
    const canonical = locale === "de" ? `${SITE_ORIGIN}/de/privacy` : PRIVACY_CANONICAL;
    return {
      title: pageTitle,
      description: pageDescription,
      canonical,
      ogUrl: canonical,
      image: DEFAULT_OG_IMAGE,
      type: "website",
      locale: locale === "de" ? "de_DE" : "en_US",
      htmlLang: locale,
      alternates: [
        { hreflang: "en", href: PRIVACY_CANONICAL },
        { hreflang: "de", href: `${SITE_ORIGIN}/de/privacy` },
        { hreflang: "x-default", href: PRIVACY_CANONICAL },
      ],
    };
  }
  const ogImage = pageOgImage(rest, locale);
  return {
    title: pageTitle,
    description: pageDescription,
    canonical: `${SITE_ORIGIN}${route}`,
    ogUrl: `${SITE_ORIGIN}${route}`,
    image: ogImage ?? DEFAULT_OG_IMAGE,
    ...(ogImage ? { imageWidth: 1200, imageHeight: 630 } : {}),
    type: "website",
    locale: locale === "de" ? "de_DE" : "en_US",
    htmlLang: locale,
    alternates,
  };
}

const PERSON_ID = `${SITE_ORIGIN}/#person`;
const WEBSITE_ID = `${SITE_ORIGIN}/#website`;

/** Person facts reuse existing site copy (src/data/copy.ts home dek). */
export const PERSON_COPY = {
  en: {
    jobTitle: "Journalist and advisor on autonomous systems",
    description:
      "Journalist and advisor on autonomous systems: AI, robotics, self-driving vehicles, and the Tesla and competitive ecosystem.",
  },
  de: {
    jobTitle: "Journalist und Berater für autonome Systeme",
    description:
      "Journalist und Berater für autonome Systeme: KI, Robotik, selbstfahrende Fahrzeuge und das Tesla-Ökosystem samt Wettbewerb.",
  },
};

let sitemapLastmods;
/** <lastmod> per URL path from public/sitemap.xml (dateModified source). */
export function sitemapLastmod(route) {
  if (!sitemapLastmods) {
    sitemapLastmods = new Map();
    const xml = readFileSync(join(repoRoot, "public/sitemap.xml"), "utf8");
    for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>\s*<lastmod>([^<]+)<\/lastmod>/g)) {
      sitemapLastmods.set(m[1].replace(SITE_ORIGIN, ""), m[2]);
    }
  }
  return sitemapLastmods.get(route);
}

export function structuredData(seo) {
  const personCopy = PERSON_COPY[seo.htmlLang === "de" ? "de" : "en"];
  const person = {
    "@type": "Person",
    "@id": PERSON_ID,
    name: "Tobias P. Goebel",
    alternateName: ["Tobias Goebel", "TeslaTobi", "Tesla Tobi", "TechTalkTobi", "tpgoebel"],
    url: `${SITE_ORIGIN}/en/about`,
    image: HEADSHOT_URL,
    jobTitle: personCopy.jobTitle,
    description: personCopy.description,
    sameAs: [
      "https://www.youtube.com/@TeslaTobi",
      "https://www.youtube.com/@TechTalk-Tobi",
      "https://x.com/tpgoebel",
    ],
  };
  const website = {
    "@type": "WebSite",
    "@id": WEBSITE_ID,
    name: "TechTalkTobi",
    url: `${SITE_ORIGIN}/`,
    inLanguage: ["en", "de"],
    publisher: { "@id": PERSON_ID },
  };
  const page = {
    "@type": seo.type === "article" ? "Article" : "WebPage",
    "@id": `${seo.canonical}#page`,
    url: seo.canonical,
    name: seo.title,
    description: seo.description,
    inLanguage: seo.htmlLang || "en",
    isPartOf: { "@id": WEBSITE_ID },
    image: seo.image,
  };
  if (seo.type === "article") {
    page.headline = seo.title.replace(/ · TechTalkTobi$/, "");
    page.author = { "@id": PERSON_ID };
    if (seo.datePublished) page.datePublished = seo.datePublished;
    if (seo.dateModified) page.dateModified = seo.dateModified;
    page.publisher = { "@id": PERSON_ID };
  }
  const json = JSON.stringify({ "@context": "https://schema.org", "@graph": [website, person, page] });
  return `<script type="application/ld+json">${json.replace(/</g, "\\u003c")}</script>`;
}

export function extraHeadTags(seo) {
  return [
    `<link rel="canonical" href="${escapeHtml(seo.canonical)}"/>`,
    ...seo.alternates.map(
      (alt) =>
        `<link rel="alternate" hreflang="${escapeHtml(alt.hreflang)}" href="${escapeHtml(alt.href)}"/>`,
    ),
    `<meta property="og:title" content="${escapeHtml(seo.title)}"/>`,
    `<meta property="og:description" content="${escapeHtml(seo.description)}"/>`,
    `<meta property="og:url" content="${escapeHtml(seo.ogUrl)}"/>`,
    `<meta property="og:type" content="${escapeHtml(seo.type)}"/>`,
    `<meta property="og:locale" content="${escapeHtml(seo.locale)}"/>`,
    `<meta property="og:image" content="${escapeHtml(seo.image)}"/>`,
    // Width/height and twitter:image only where a route sets its own card,
    // so every other route's head stays byte-identical.
    ...(seo.imageWidth && seo.imageHeight
      ? [
          `<meta property="og:image:width" content="${escapeHtml(String(seo.imageWidth))}"/>`,
          `<meta property="og:image:height" content="${escapeHtml(String(seo.imageHeight))}"/>`,
        ]
      : []),
    `<meta name="twitter:card" content="summary_large_image"/>`,
    ...(seo.imageWidth ? [`<meta name="twitter:image" content="${escapeHtml(seo.image)}"/>`] : []),
    ...(seo.robots
      ? [`<meta name="robots" content="${escapeHtml(seo.robots)}"/>`]
      : []),
    structuredData(seo),
  ].join("");
}

export function applyRouteHead(html, seo) {
  let out = mustReplace(
    html,
    /<title>[^<]*<\/title>/,
    `<title>${escapeHtml(seo.title)}</title>`,
    "title",
  );
  out = mustReplace(
    out,
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/,
    `<meta name="description" content="${escapeHtml(seo.description)}"/>`,
    "description",
  );
  if (seo.htmlLang) {
    out = mustReplace(
      out,
      /<html lang="[^"]*"/,
      `<html lang="${escapeHtml(seo.htmlLang)}"`,
      "html lang",
    );
  }
  out = mustReplace(out, /<\/head>/, `${extraHeadTags(seo)}</head>`, "</head>");
  return out;
}

function shellDest(root, route) {
  if (route === "/") return join(root, "index.html");
  return join(root, route.slice(1) + ".html");
}

/** Category slugs in index order (falls back to the pieces' own categories). */
export function researchTopicSlugs(pieces) {
  const declared = researchModule?.RESEARCH_CATEGORY_SLUGS;
  if (declared) return [...declared];
  return [...new Set(pieces.map((piece) => piece.category).filter(Boolean))];
}

/** Canonical HTML routes: `/` plus every `/en|de/...` page the snapshot ships. */
export function canonicalRoutes(pieces) {
  const routes = ["/"];
  for (const locale of locales) {
    for (const page of pages) {
      routes.push(page ? `/${locale}/${page}` : `/${locale}`);
    }
    for (const piece of pieces) {
      const published = researchModule?.researchPublishedLocales
        ? researchModule.researchPublishedLocales(piece)
        : piece.locales ?? locales;
      if (published.includes(locale)) {
        routes.push(`/${locale}/research/${piece.slug}`);
      }
    }
    for (const topic of researchTopicSlugs(pieces)) {
      routes.push(`/${locale}/research/topics/${topic}`);
    }
  }
  for (const page of Object.keys(DE_ONLY_PAGES)) routes.push(`/de/${page}`);
  routes.push(...Object.keys(TAD_WIKI_PAGES));
  routes.push(IMPRESSUM_PATHS.en, IMPRESSUM_PATHS.de);
  return routes;
}

/**
 * TanStack Start options for the GitHub Pages build: keep the SPA shell
 * (`_shell.html` / 404) and prerender every indexable locale route.
 * `/` is not prerendered; prepare writes an HTML bounce to `/en` instead.
 */
export async function githubPagesStartOptions() {
  const pieces = await loadResearchPieces();
  return {
    spa: { enabled: true },
    prerender: {
      enabled: true,
      crawlLinks: false,
      failOnError: true,
      autoStaticPathsDiscovery: false,
    },
    sitemap: { enabled: false },
    pages: [
      ...canonicalRoutes(pieces).filter((route) => route !== "/"),
      // Root /privacy and /tools are their own routes so the client router
      // does not bounce them to /en after hydration.
      "/privacy",
      "/tools",
    ].map((path) => ({ path })),
  };
}

function prerenderCandidates(root, route) {
  if (route === "/") {
    return [join(root, "en", "index.html"), join(root, "en.html")];
  }
  return [join(root, route.slice(1), "index.html"), join(root, route.slice(1) + ".html")];
}

export function readPrerenderedHtml(root, route) {
  for (const file of prerenderCandidates(root, route)) {
    if (existsSync(file)) return readFileSync(file, "utf8");
  }
  throw new Error(
    `prepare-github-pages: missing prerendered HTML for ${route} (expected ${prerenderCandidates(root, route)[0]})`,
  );
}

export function assertRenderableBody(html, route) {
  const start = html.search(/<body[\s>]/i);
  const end = html.search(/<\/body>/i);
  const body = start >= 0 && end > start ? html.slice(start, end) : "";
  if (!/<h1[\s>]/i.test(body) || !/<a\s/i.test(body)) {
    throw new Error(
      `prepare-github-pages: prerendered HTML for ${route} has no heading or links in <body>`,
    );
  }
}


/**
 * Google OAuth / Cloud Console needs a real policy page at /privacy (HTTP 200
 * with the policy body), not a bounce to /en/privacy. Reuse the prerendered
 * /en/privacy HTML and rewrite the head so the canonical is /privacy.
 * Trailing-slash /privacy/ bounces to /privacy like other canonical pages.
 * Do NOT list /privacy in LEGACY_PAGE_REDIRECTS.
 */
export function privacyRootSeo() {
  const title = PAGE_TITLES.privacy.en;
  const description = PAGE_DESCRIPTIONS.privacy.en;
  return {
    title,
    description,
    canonical: `${SITE_ORIGIN}/privacy`,
    ogUrl: `${SITE_ORIGIN}/privacy`,
    image: DEFAULT_OG_IMAGE,
    type: "website",
    locale: "en_US",
    htmlLang: "en",
    alternates: [
      { hreflang: "en", href: `${SITE_ORIGIN}/privacy` },
      { hreflang: "de", href: `${SITE_ORIGIN}/de/privacy` },
      { hreflang: "x-default", href: `${SITE_ORIGIN}/privacy` },
    ],
  };
}

/**
 * Prefer the prerendered root /privacy route (hydrates as /privacy). Fall back
 * to /en/privacy only when the build has no root route output (unit tests).
 */
export function rootPrivacyHtml(root, htmlByRoute) {
  try {
    return readPrerenderedHtml(root, "/privacy");
  } catch {
    return htmlByRoute.get("/en/privacy");
  }
}

export function publishRootPrivacyPage(root, prerenderedHtml) {
  if (!prerenderedHtml) {
    throw new Error("prepare-github-pages: missing prerendered HTML for /en/privacy");
  }
  assertRenderableBody(prerenderedHtml, "/privacy");
  const html = applyRouteHead(prerenderedHtml, privacyRootSeo());
  const fileHtml = join(root, "privacy.html");
  const dirIndex = join(root, "privacy", "index.html");
  mkdirSync(dirname(fileHtml), { recursive: true });
  mkdirSync(dirname(dirIndex), { recursive: true });
  writeFileSync(fileHtml, html);
  writeFileSync(dirIndex, legacyRedirectHtml("/privacy"));
  return ["/privacy"];
}


export function toolsRootSeo() {
  const title = "Tools · TechTalkTobi";
  const description =
    "Free browser-based image utilities and Tesla community tools, formerly hosted on ImageHero.";
  return {
    title,
    description,
    canonical: `${SITE_ORIGIN}/tools`,
    ogUrl: `${SITE_ORIGIN}/tools`,
    image: DEFAULT_OG_IMAGE,
    type: "website",
    locale: "en_US",
    htmlLang: "en",
    alternates: [],
  };
}

export function publishRootToolsPage(root) {
  let prerenderedHtml;
  try {
    prerenderedHtml = readPrerenderedHtml(root, "/tools");
  } catch {
    return [];
  }
  assertRenderableBody(prerenderedHtml, "/tools");
  const html = applyRouteHead(prerenderedHtml, toolsRootSeo());
  const fileHtml = join(root, "tools.html");
  const dirIndex = join(root, "tools", "index.html");
  mkdirSync(dirname(fileHtml), { recursive: true });
  mkdirSync(dirname(dirIndex), { recursive: true });
  writeFileSync(fileHtml, html);
  writeFileSync(dirIndex, legacyRedirectHtml("/tools"));
  return ["/tools"];
}

export async function prepare(root = "dist/client") {
  // Ship guard: unfilled legal placeholders block the gh-pages snapshot.
  await assertNoLegalPlaceholders();
  const shell = join(root, "_shell.html");
  accessSync(shell);
  const shellHtml = readFileSync(shell, "utf8");
  const pieces = await loadResearchPieces();
  const routes = canonicalRoutes(pieces);

  const htmlByRoute = new Map();
  for (const route of routes) {
    // `/` is an HTML bounce, not a prerendered shell.
    if (route === "/") continue;
    const html = readPrerenderedHtml(root, route);
    assertRenderableBody(html, route);
    if (GUARDED_ROUTES.includes(route) && htmlHasPlaceholder(html) && !allowPlaceholders()) {
      throw new Error(`prepare-github-pages: ${route} still shows a [placeholder]`);
    }
    htmlByRoute.set(route, html);
  }

  writeFileSync(join(root, "404.html"), shellHtml);

  for (const route of routes) {
    // Root `/` is a bounce to `/en` so GSC does not keep a soft-duplicate of the
    // English home (same HTML-refresh pattern as trailing-slash aliases).
    if (route === "/") {
      writeFileSync(join(root, "index.html"), legacyRedirectHtml("/en"));
      continue;
    }
    let html = applyRouteHead(htmlByRoute.get(route), seoForRoute(route, pieces));
    const file = shellDest(root, route);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, html);
    // GitHub Pages serves both /path (path.html) and /path/ (path/index.html).
    // Keep the full page on path.html; bounce the trailing-slash URL to the
    // no-slash canonical so Search Console does not split signals (e.g. /de/).
    const dirIndex = join(root, route.slice(1), "index.html");
    mkdirSync(dirname(dirIndex), { recursive: true });
    writeFileSync(dirIndex, legacyRedirectHtml(route));
  }

  console.log(`prepare-github-pages: media kit aliases ${publishMediaKit(root).join(", ")}`);
  const legacy = publishLegacyAliases(root);
  console.log(
    `prepare-github-pages: legacy page redirects ${legacy.pages.join(", ")}; file aliases ${legacy.files.join(", ")}`,
  );

  // Must run after legacy aliases so a future /privacy bounce cannot overwrite it.
  const rootPrivacy = publishRootPrivacyPage(root, rootPrivacyHtml(root, htmlByRoute));
  console.log(`prepare-github-pages: root privacy page ${rootPrivacy.join(", ")}`);
  const rootTools = publishRootToolsPage(root);
  if (rootTools.length) {
    console.log(`prepare-github-pages: root tools page ${rootTools.join(", ")}`);
  }

  console.log(`prepare-github-pages: web manifest ${publishWebManifest(root).join(", ")}`);
  writeFileSync(join(root, "CNAME"), "techtalktobi.com\n");
  writeFileSync(join(root, ".nojekyll"), "");
  writeFileSync(
    join(root, "vercel.json"),
    `${JSON.stringify(
      {
        $schema: "https://openapi.vercel.sh/vercel.json",
        git: { deploymentEnabled: false },
      },
      null,
      2,
    )}\n`,
  );

  console.log(`prepare-github-pages: wrote ${routes.length} route shells under ${root}`);
  return { routes, pieces };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await prepare(process.argv[2] || "dist/client");
}
