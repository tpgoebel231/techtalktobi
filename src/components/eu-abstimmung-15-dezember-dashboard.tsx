import type { Locale } from "@/lib/locale";
import { DECK_FRAME_CLASS, DeckOpenButton, DeckOpenLink } from "@/components/deck-open";
import { useLocale } from "@/lib/i18n";

/*
 * Interactive Slides' standalone "EU-Abstimmung am 15. Dezember" /
 * "EU Vote on December 15" deck (as of December 5, 2026), shipped
 * under public/research/embed/ and framed here so its own styles and scripts
 * never touch the site's. German file: the original, with the robots tag
 * changed (noindex -> noindex, follow), a canonical to the research page,
 * Google Fonts swapped for the self-hosted Inter files already used by the
 * other decks, and typographic en dashes replaced with colons, semicolons,
 * or hyphens. English file: translation of the same deck data and code with
 * English date and number formats; layout, scripts, facts, and (the absence
 * of) source URLs are identical. The deck is a 16:9 viewport slideshow, so
 * the frame uses aspect-ratio instead of the auto-height fit used for the
 * Grünheide dashboard.
 */
export const EU_ABSTIMMUNG_15_DEZEMBER_EMBED_SRC: Record<Locale, string> = {
  de: "/research/embed/eu-abstimmung-15-dezember.de.html",
  en: "/research/embed/eu-abstimmung-15-dezember.en.html",
};

const FRAME_TITLE: Record<Locale, string> = {
  de: "Interaktives Dashboard: EU-Abstimmung am 15. Dezember",
  en: "Interactive dashboard: EU Vote on December 15",
};

export function EuAbstimmung15DezemberDashboard() {
  const locale = useLocale();
  const src = EU_ABSTIMMUNG_15_DEZEMBER_EMBED_SRC[locale];

  return (
    <div className="flex flex-col gap-3">
      <DeckOpenButton href={src} />
      <div className="overflow-hidden rounded-xl bg-[#15181d] shadow-[var(--shadow-border)]">
        <iframe
          key={src}
          src={src}
          title={FRAME_TITLE[locale]}
          className={DECK_FRAME_CLASS}
        />
      </div>
      <DeckOpenLink href={src} />
    </div>
  );
}
