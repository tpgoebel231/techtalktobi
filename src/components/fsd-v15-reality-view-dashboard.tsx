import type { Locale } from "@/lib/locale";
import { DECK_FRAME_CLASS, DeckOpenButton, DeckOpenLink } from "@/components/deck-open";
import { useLocale } from "@/lib/i18n";

/*
 * Interactive Slides' standalone "FSD v15 Reality View" deck (Elon Musk's
 * explanation), shipped under public/research/embed/ and framed here so its
 * own styles and scripts never touch the site's. German file: the original,
 * with the robots tag changed (noindex -> noindex, follow), a canonical to
 * the research page, Google Fonts swapped for the self-hosted Inter files
 * already used by the other decks, and typographic en dashes replaced with
 * colons or semicolons. English file: translation of the same deck data and
 * code with English number formats; layout, scripts, and facts are identical.
 * The deck is a 16:9 viewport slideshow, so the frame uses aspect-ratio
 * instead of the auto-height fit used for the Grünheide dashboard.
 */
export const FSD_V15_REALITY_VIEW_EMBED_SRC: Record<Locale, string> = {
  de: "/research/embed/fsd-v15-reality-view.de.html",
  en: "/research/embed/fsd-v15-reality-view.en.html",
};

const FRAME_TITLE: Record<Locale, string> = {
  de: "Interaktives Dashboard: FSD v15 Reality View: Elon Musks Erklärung",
  en: "Interactive dashboard: FSD v15 Reality View: Elon Musk's Explanation",
};

export function FsdV15RealityViewDashboard() {
  const locale = useLocale();
  const src = FSD_V15_REALITY_VIEW_EMBED_SRC[locale];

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
