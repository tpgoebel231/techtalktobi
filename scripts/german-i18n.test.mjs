import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";

const source = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

async function loadTs(rel, fileName) {
  const src = source(rel);
  const { outputText } = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
    fileName,
  });
  if (/\bfrom\s+['"](?!data:)/.test(outputText.replace(/import\s+type\s+.*?;/g, ""))) {
    // type-only imports are erased; remaining runtime imports would break data: import
  }
  const stripped = outputText.replace(/^import type .*?;\n/gm, "");
  return import(`data:text/javascript;base64,${Buffer.from(stripped).toString("base64")}`);
}

test("DE footer label is Datenschutz and links to /de/privacy", async () => {
  const { copy } = await loadTs("src/data/copy.ts", "copy.ts");
  const { privacyPath } = await loadTs("src/lib/locale.ts", "locale.ts");
  assert.equal(copy.de.nav.privacy, "Datenschutz");
  assert.equal(copy.en.nav.privacy, "Privacy");
  assert.match(source("src/components/site-footer.tsx"), /href=\{privacyPath\(locale\)\}/);
  assert.equal(privacyPath("de"), "/de/privacy");
  assert.equal(privacyPath("en"), "/privacy");
});

test("About copy matches Colleen's EN and DE verbatim", async () => {
  const { copy } = await loadTs("src/data/copy.ts", "copy.ts");
  assert.equal(
    copy.en.about.dek,
    "Content and advisory on autonomous driving systems (robotaxis, driver assistance), AI, and robotics.",
  );
  assert.equal(
    copy.de.about.dek,
    "Content und Beratung zu autonomen Fahrsystemen (Robotaxis, Fahrerassistenz), KI und Robotik.",
  );
  assert.equal(copy.en.about.body.length, 4);
  assert.equal(copy.de.about.body.length, 4);
  assert.equal(
    copy.en.about.body[0],
    "My path started where language meets code. I studied computational linguistics, computer science, and general linguistics in Bonn and Edinburgh, graduated in 2003, and then spent two decades in enterprise software. In 2010 I moved from Germany to the US.",
  );
  assert.equal(
    copy.de.about.body[0],
    "Angefangen hat alles dort, wo Sprache auf Code trifft. Ich habe in Bonn und Edinburgh Computerlinguistik, Informatik und Allgemeine Sprachwissenschaft studiert, 2003 meinen Abschluss gemacht und danach zwei Jahrzehnte in der Enterprise-Software gearbeitet. 2010 bin ich von Deutschland in die USA gezogen.",
  );
  assert.match(copy.en.about.body[1], /CogX Award for “Best Consumer Chatbot”/);
  assert.match(copy.de.about.body[1], /„Best Consumer Chatbot“/);
  assert.equal(copy.de.about.reach, "So erreichen Sie mich");
  assert.doesNotMatch(copy.de.about.body.join("\n"), /\u2014|\u2013/);
  assert.doesNotMatch(copy.en.about.body.join("\n"), /\u2014|\u2013/);
});

test("privacyEn and privacyDe include Colleen's analytics and consent sections", async () => {
  const { privacyEn } = await loadTs("src/data/privacy-en.ts", "privacy-en.ts");
  const deSrc = source("src/data/privacy-de.ts").replace(
    /import type \{ PrivacyPage \} from "@\/data\/privacy-en";\n/,
    "",
  );
  const { outputText } = ts.transpileModule(deSrc, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    fileName: "privacy-de.ts",
  });
  const { privacyDe } = await import(
    `data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`
  );
  const enHs = privacyEn.blocks.filter((b) => "h2" in b).map((b) => b.h2);
  const deHs = privacyDe.blocks.filter((b) => "h2" in b).map((b) => b.h2);
  assert.ok(enHs.includes("Website analytics and consent"));
  assert.ok(deHs.includes("Website-Analyse und Einwilligung"));
  assert.equal(enHs.filter((h) => h === "Website analytics").length, 0);
  const enText = privacyEn.blocks.filter((b) => "p" in b).map((b) => b.p).join("\n");
  const deText = privacyDe.blocks.filter((b) => "p" in b).map((b) => b.p).join("\n");
  assert.match(enText, /Google Analytics only runs after you click Accept/);
  assert.match(enText, /https:\/\/techtalktobi\.com\/de\/datenschutz/);
  assert.match(
    deText,
    /Rechtsgrundlage ist Ihre Einwilligung nach Art\. 6 Abs\. 1 lit\. a DSGVO und § 25 Abs\. 1 TDDDG/,
  );
  assert.match(deText, /https:\/\/techtalktobi\.com\/de\/datenschutz/);
  assert.match(deText, /Sie können Ihre Einwilligung/);
  const page = source("src/pages/privacy.tsx");
  assert.match(page, /useLocale\(\) === "de" \? privacyDe : privacyEn/);
  const root = source("src/routes/privacy.tsx");
  assert.match(root, /locale="en"/);
  assert.match(root, /<PrivacyPage \/>/);
});

test("language switcher maps /privacy to /de/privacy", async () => {
  const { switchLocalePath } = await loadTs("src/lib/locale.ts", "locale.ts");
  assert.equal(switchLocalePath("/privacy", "de"), "/de/privacy");
  assert.equal(switchLocalePath("/en/privacy", "de"), "/de/privacy");
  assert.equal(switchLocalePath("/de/privacy", "en"), "/privacy");
  assert.equal(switchLocalePath("/privacy?utm=1", "de"), "/de/privacy?utm=1");
  assert.equal(switchLocalePath("/en/about", "de"), "/de/about");
  assert.equal(
    switchLocalePath("/de/research/tuev-adac-ev-tests", "en"),
    "/en/research/tuev-adac-ev-tests",
  );
});

test("DE media document title is Medien", () => {
  assert.match(source("src/routes/$locale/media/index.tsx"), /Medien · TechTalkTobi/);
});

test("German privacy page has the approved TAD-Bewertung section and bilingual AI summary disclosure", async () => {
  const deSrc = source("src/data/privacy-de.ts").replace(
    /import type \{ PrivacyPage \} from "@\/data\/privacy-en";\n/,
    "",
  );
  const { outputText } = ts.transpileModule(deSrc, {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    fileName: "privacy-de.ts",
  });
  const { privacyDe } = await import(
    `data:text/javascript;base64,${Buffer.from(outputText).toString("base64")}`
  );
  const i = privacyDe.blocks.findIndex((b) => "h2" in b && b.h2 === "TAD-Bewertung");
  assert.ok(i >= 0, "TAD-Bewertung heading missing");
  assert.deepEqual(privacyDe.blocks[i + 1], {
    p: "Für TAD Tracker (tadtracker.org) gilt eine eigene Datenschutzerklärung:",
    link: { label: "tadtracker.org/datenschutz/", href: "https://tadtracker.org/datenschutz/" },
  });
  assert.doesNotMatch(privacyDe.blocks[i + 1].p, /[\u2013\u2014]/);
  assert.equal(privacyDe.blocks[i + 2].p, "Die TAD-Bewertung speichert eine zufällige Gerätekennung im lokalen Speicher des Browsers sowie die abgegebene Stimme: Version, Land, Bundesland oder Kanton, Straßentyp, Noten, optionale Kommentare und die Ja/Nein-Antwort. Durchschnittswerte und Kommentare werden auf der Seite öffentlich angezeigt. Die IP-Adresse wird nur kurz im Arbeitsspeicher für die Begrenzung von Anfragen genutzt und nicht dauerhaft gespeichert. Die Stimmen bleiben gespeichert, bis sie gelöscht oder durch eine neue Stimme desselben Geräts für dieselbe Version ersetzt werden.");
  assert.equal(privacyDe.blocks[i + 3].p, "Nach dem Speichern einer Stimme übermittelt der Server die Gerätekennung, Version, Land, Region, Straßentyp, die Ja/Nein-Antwort sowie Noten und Kommentare an eine Tabelle in Google Drive (Anbieter: Google) und per E-Mail an den Betreiber. Die IP-Adresse wird dabei nicht übermittelt.");
  assert.doesNotMatch(privacyDe.blocks[i + 2].p + privacyDe.blocks[i + 3].p, /\u2014|\u2013/);
  const ga = privacyDe.blocks[i + 4].p;
  assert.match(ga, /Google Analytics 4/);
  assert.match(ga, /Google Ireland Limited/);
  assert.match(ga, /Consent Mode v2/);
  assert.match(ga, /Cookie-Einstellungen/);
  assert.match(ga, /localStorage/);
  assert.match(ga, /https:\/\/policies\.google\.com\/privacy/);
  assert.doesNotMatch(ga, /\u2014|\u2013/);
  const aiDe = "Öffentliche Kommentare zu den Bewertungen werden einmal täglich ohne Gerätekennung, Region oder andere Angaben an Google (Gemini API) übermittelt, um daraus eine Zusammenfassung pro Bereich zu erstellen, die auf tadtracker.org angezeigt wird.";
  const aiEn = "Public rating comments are sent once a day, without device ID, region or other details, to Google (Gemini API) to create a summary per section that is shown on tadtracker.org.";
  assert.equal(privacyDe.blocks[i + 5].p, aiDe);
  assert.equal(privacyDe.blocks[i + 6].h2, "Newsletter und Update-Mails (TAD Tracker)");
  assert.equal(privacyDe.blocks[i + 7].p, "Wenn Sie sich auf tadtracker.org für Mails anmelden (neue TAD-Version bewertbar und/oder wöchentlicher Community-Newsletter), verarbeiten wir Ihre E-Mail-Adresse, die gewählten Themen, den Zeitpunkt von Anmeldung und Bestätigung sowie die IP-Adresse bei der Anmeldung als Nachweis Ihrer Einwilligung. Rechtsgrundlage ist Ihre Einwilligung (Art. 6 Abs. 1 lit. a DSGVO), die Sie jederzeit über den Abmeldelink in jeder Mail widerrufen können. Die Anmeldung läuft per Double Opt-in. Versand und Speicherung übernimmt Brevo (Brevo GmbH, Köpenicker Str. 126, 10179 Berlin) als Auftragsverarbeiter auf Grundlage eines Auftragsverarbeitungsvertrags. Wir speichern die Daten bis zu Ihrer Abmeldung. Öffnungs- und Klickraten werten wir nicht aus.");
  assert.equal(privacyDe.blocks[i + 8].h2, "Kontakt");
  assert.doesNotMatch(privacyDe.blocks[i + 6].h2 + " " + privacyDe.blocks[i + 7].p, /(?<!\p{L})(du|dich|dir|dein|deine|deinem|deinen|deiner|deines|anmeldest|kannst)(?!\p{L})/iu);
  assert.doesNotMatch(privacyDe.blocks[i + 6].h2 + privacyDe.blocks[i + 7].p, /[\u2013\u2014]/);
  const { privacyEn } = await loadTs("src/data/privacy-en.ts", "privacy-en.ts");
  assert.ok(!privacyEn.blocks.some((b) => "h2" in b && b.h2 === "TAD-Bewertung"));
  const j = privacyEn.blocks.findIndex((b) => "h2" in b && b.h2 === "TAD Tracker");
  assert.ok(j >= 0, "TAD Tracker heading missing");
  assert.deepEqual(privacyEn.blocks[j + 1], {
    p: "TAD Tracker (tadtracker.org) has its own privacy policy:",
    link: { label: "tadtracker.org/en/privacy/", href: "https://tadtracker.org/en/privacy/" },
  });
  assert.doesNotMatch(privacyEn.blocks[j + 1].p, /[\u2013\u2014]/);
  assert.equal(privacyEn.blocks[j + 2].p, aiEn);
  assert.equal(privacyEn.blocks[j + 3].h2, "Newsletter and update emails (TAD Tracker)");
  assert.equal(privacyEn.blocks[j + 4].p, "When you sign up on tadtracker.org for emails (new TAD version ready to rate and/or the weekly community newsletter), we process your email address, the topics you chose, the time of signup and confirmation, and your IP address at signup as proof of consent. The legal basis is your consent (Art. 6(1)(a) GDPR), which you can withdraw at any time via the unsubscribe link in every email. Signup uses double opt-in. Brevo (Brevo GmbH, Köpenicker Str. 126, 10179 Berlin) sends and stores the emails as our processor under a data processing agreement. We keep the data until you unsubscribe. We don't analyze opens or clicks.");
  assert.equal(privacyEn.blocks[j + 5].h2, "Contact");
  assert.doesNotMatch(privacyEn.blocks[j + 3].h2 + privacyEn.blocks[j + 4].p, /[\u2013\u2014]/);
  assert.doesNotMatch(aiDe + aiEn, /\u2014|\u2013/);
  assert.equal(privacyDe.blocks[0].p, "Stand: 29. Dezember 2026");
  assert.equal(privacyEn.blocks[0].p, "Last updated: December 29, 2026");
  const privacyPage = source("src/pages/privacy.tsx");
  assert.match(privacyPage, /href=\{block\.link\.href\}/);
  assert.match(privacyPage, /\{block\.link\.label\}/);
});
