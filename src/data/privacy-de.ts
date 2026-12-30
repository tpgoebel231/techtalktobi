import type { PrivacyPage } from "@/data/privacy-en";

/**
 * German privacy notes for Google OAuth / YouTube Data API access,
 * plus website analytics and consent. Live at /de/privacy.
 * Copy from Colleen (privacy-de.md and privacy-ga-section-de.md), used verbatim.
 */
export const privacyDe: PrivacyPage = {
  title: "Datenschutzhinweise zur Google- und YouTube-API",
  description:
    "Wie Tobias Goebel den Zugriff auf die Google- und YouTube-API über TechTalkTobi nutzt, um seine eigenen YouTube-Kanäle zu verwalten.",
  blocks: [
    { p: "Stand: 29. Dezember 2026" },

    { h2: "Wer das betreibt" },
    {
      p: "Die Website TechTalkTobi (techtalktobi.com) und ihr Google-API-Client werden von Tobias Goebel betrieben.",
    },

    { h2: "Zugriff auf die Google- und YouTube-API" },
    {
      p: "Der Zugriff auf die YouTube Data API v3 (Scopes youtube.upload, youtube und youtube.force-ssl) wird ausschließlich von Tobias selbst genutzt, um Videos auf seinen eigenen YouTube-Kanälen TeslaTobi und TechTalk-Tobi hochzuladen und zu verwalten.",
    },
    {
      p: "Über diesen Zugriff werden keine Daten anderer Nutzer erhoben, gespeichert, verkauft oder weitergegeben.",
    },
    {
      p: "OAuth-Tokens werden privat auf seinen eigenen Computern aufbewahrt und niemals weitergegeben.",
    },

    { h2: "Richtlinien von Google und YouTube" },
    {
      p: "Für die Nutzung der Google- und YouTube-APIs gelten zusätzlich die Datenschutzerklärung von Google (https://policies.google.com/privacy) und die Nutzungsbedingungen von YouTube (https://www.youtube.com/t/terms).",
    },

    { h2: "Website-Analyse und Einwilligung" },
    {
      p: "Ich nutze Google Analytics 4, um zu sehen, wie diese Website genutzt wird: welche Seiten aufgerufen werden, wie Besucher hierher kommen (zum Beispiel über eine Suchmaschine oder einen Link) und grob, mit welchem Gerät, Browser und aus welcher Region. So weiß ich, worüber es sich lohnt, mehr zu schreiben. Ich nutze das nicht, um Sie zu identifizieren, und es hat nichts mit dem oben beschriebenen Zugriff auf die YouTube-API zu tun.",
    },
    {
      p: "Google Analytics läuft erst, nachdem Sie im Einwilligungsbanner auf Akzeptieren geklickt haben. Bis dahin wird nichts von Google Analytics geladen und es werden keine Analyse-Cookies gesetzt. Wenn Sie ablehnen, bleibt es dabei. Ihre Entscheidung wird nur in Ihrem eigenen Browser (localStorage) gespeichert, damit das Banner nicht auf jeder Seite erneut fragt.",
    },
    {
      p: "Rechtsgrundlage ist Ihre Einwilligung nach Art. 6 Abs. 1 lit. a DSGVO und § 25 Abs. 1 TDDDG.",
    },
    {
      p: "Sie können Ihre Einwilligung jederzeit mit Wirkung für die Zukunft widerrufen: Klicken Sie unten auf jeder Seite auf Cookie-Einstellungen und ändern Sie dort Ihre Auswahl.",
    },
    {
      p: "Wenn Sie zustimmen, gehen die Nutzungsdaten an Google (Google Ireland Limited, mit Verarbeitung durch Google LLC in den USA). Eine Übermittlung in die USA ist damit möglich. Wie Google mit diesen Daten umgeht, steht in der Datenschutzerklärung von Google (https://policies.google.com/privacy).",
    },
    {
      p: "Die Schriften dieser Website liegen auf dem eigenen Server. Beim Laden einer Seite werden deshalb keine Anfragen an Google Fonts gesendet.",
    },
    {
      p: "Für die deutschen Seiten zu Live in Bonn gilt die eigene Datenschutzerklärung unter https://techtalktobi.com/de/datenschutz.",
    },

    { h2: "TAD-Bewertung" },
    {
      p: "Für TAD Tracker (tadtracker.org) gilt eine eigene Datenschutzerklärung:",
      link: { label: "tadtracker.org/datenschutz/", href: "https://tadtracker.org/datenschutz/" },
    },
    {
      p: "Die TAD-Bewertung speichert eine zufällige Gerätekennung im lokalen Speicher des Browsers sowie die abgegebene Stimme: Version, Land, Bundesland oder Kanton, Straßentyp, Noten, optionale Kommentare und die Ja/Nein-Antwort. Durchschnittswerte und Kommentare werden auf der Seite öffentlich angezeigt. Die IP-Adresse wird nur kurz im Arbeitsspeicher für die Begrenzung von Anfragen genutzt und nicht dauerhaft gespeichert. Die Stimmen bleiben gespeichert, bis sie gelöscht oder durch eine neue Stimme desselben Geräts für dieselbe Version ersetzt werden.",
    },
    {
      p: "Nach dem Speichern einer Stimme übermittelt der Server die Gerätekennung, Version, Land, Region, Straßentyp, die Ja/Nein-Antwort sowie Noten und Kommentare an eine Tabelle in Google Drive (Anbieter: Google) und per E-Mail an den Betreiber. Die IP-Adresse wird dabei nicht übermittelt.",
    },
    {
      p: "Auf tadtracker.org wird außerdem Google Analytics 4 eingesetzt, ein Webanalysedienst der Google Ireland Limited, Gordon House, Barrow Street, Dublin 4, Irland. Google Analytics ist dort mit dem Google Consent Mode v2 eingebunden: Standardmäßig sind alle Speicher abgelehnt. Erst wenn Sie im Cookie-Banner auf Akzeptieren klicken, wird analytics_storage erlaubt und Google Analytics setzt Cookies, um die Nutzung der Seite zu messen, etwa Seitenaufrufe und abgegebene Bewertungen. Inhalte von Kommentaren und andere persönliche Angaben werden dabei nicht an Google Analytics übermittelt. Google Analytics 4 speichert und protokolliert keine IP-Adressen. Sie können Ihre Einwilligung jederzeit mit Wirkung für die Zukunft widerrufen, indem Sie im Seitenfuß auf Cookie-Einstellungen klicken und dort Ablehnen wählen. Ihre Auswahl wird nur in Ihrem Browser (localStorage) gespeichert. Wie Google mit diesen Daten umgeht, steht in der Datenschutzerklärung von Google (https://policies.google.com/privacy).",
    },

    {
      p: "Öffentliche Kommentare zu den Bewertungen werden einmal täglich ohne Gerätekennung, Region oder andere Angaben an Google (Gemini API) übermittelt, um daraus eine Zusammenfassung pro Bereich zu erstellen, die auf tadtracker.org angezeigt wird.",
    },

    { h2: "Newsletter und Update-Mails (TAD Tracker)" },
    {
      p: "Wenn Sie sich auf tadtracker.org für Mails anmelden (neue TAD-Version bewertbar und/oder wöchentlicher Community-Newsletter), verarbeiten wir Ihre E-Mail-Adresse, die gewählten Themen, den Zeitpunkt von Anmeldung und Bestätigung sowie die IP-Adresse bei der Anmeldung als Nachweis Ihrer Einwilligung. Rechtsgrundlage ist Ihre Einwilligung (Art. 6 Abs. 1 lit. a DSGVO), die Sie jederzeit über den Abmeldelink in jeder Mail widerrufen können. Die Anmeldung läuft per Double Opt-in. Versand und Speicherung übernimmt Brevo (Brevo GmbH, Köpenicker Str. 126, 10179 Berlin) als Auftragsverarbeiter auf Grundlage eines Auftragsverarbeitungsvertrags. Wir speichern die Daten bis zu Ihrer Abmeldung. Öffnungs- und Klickraten werten wir nicht aus.",
    },

    { h2: "Kontakt" },
    {
      p: "Fragen zu diesen Hinweisen: info@techtalktobi.com.",
    },
  ],
};
