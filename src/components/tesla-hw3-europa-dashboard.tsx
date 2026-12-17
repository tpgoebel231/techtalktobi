import type { Locale } from "@/lib/locale";
import { DECK_FRAME_CLASS, DeckOpenButton, DeckOpenLink } from "@/components/deck-open";
import { useLocale } from "@/lib/i18n";

/*
 * Interactive Slides' standalone "Tesla HW3 in Europa: Die Lösungsoptionen" /
 * "Tesla HW3 in Europe: The Solution Options" deck (December 2026), shipped
 * under public/research/embed/ and framed here so its own styles and scripts
 * never touch the site's. German file: the original, with the robots tag
 * changed (noindex -> noindex, follow), a canonical to the research page,
 * Google Fonts swapped for the self-hosted Inter files already used by the
 * other decks, and typographic en dashes replaced with colons, semicolons,
 * commas, or hyphens. English file: translation of the same deck data and
 * code with English date and number formats; layout, scripts, facts, and (the
 * absence of) source URLs are identical. The deck is a 16:9 viewport
 * slideshow, so the frame uses aspect-ratio instead of the auto-height fit
 * used for the Grünheide dashboard.
 */
export const TESLA_HW3_EUROPA_EMBED_SRC: Record<Locale, string> = {
  de: "/research/embed/tesla-hw3-europa.de.html",
  en: "/research/embed/tesla-hw3-europa.en.html",
};

const FRAME_TITLE: Record<Locale, string> = {
  de: "Interaktives Dashboard: Tesla HW3 in Europa: Die Lösungsoptionen",
  en: "Interactive dashboard: Tesla HW3 in Europe: The Solution Options",
};

export function TeslaHw3EuropaDashboard() {
  const locale = useLocale();
  const src = TESLA_HW3_EUROPA_EMBED_SRC[locale];

  return (
    <div className="flex flex-col gap-3">
      <DeckOpenButton href={src} />
      <div className="overflow-hidden rounded-xl bg-[#15181d] shadow-[var(--shadow-border)]">
        <iframe key={src} src={src} title={FRAME_TITLE[locale]} className={DECK_FRAME_CLASS} />
      </div>
      <DeckOpenLink href={src} />
    </div>
  );
}
