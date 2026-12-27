import { createFileRoute } from "@tanstack/react-router";
import { TadWikiResults } from "@/components/tad-wiki-results";
import { Container } from "@/components/container";
import { TadWikiBackLink } from "@/components/tad-wiki-back-link";

export const Route = createFileRoute("/tad-wiki/bewertungen")({
  component: BewertungenPage,
  head: () => ({
    meta: [
      { title: "TAD WIKI Bewertungen · TechTalkTobi" },
      {
        name: "description",
        content:
          "Mittelwerte der eingereichten TAD Bewertungen pro Land und Version.",
      },
    ],
  }),
});

function BewertungenPage() {
  return (
    <Container className="py-10 sm:py-16">
      <div>
        <TadWikiBackLink />
      </div>
      <p className="mt-4 font-mono text-[11px] tracking-widest text-accent uppercase">TAD WIKI</p>
      <h1 className="mt-3 font-display text-4xl text-fg">Bewertungen einsehen</h1>
      <p className="mt-3 max-w-2xl text-muted">
        Wie gut meistert TAD bereits diverse Fahr- und Verkehrssituationen?
      </p>
      <p className="mt-3 max-w-2xl text-muted">
        So sind die Bewertungen gedacht: 0 = vollständig unfähig, 8 = so gut wie ein Mensch, 9 = etwas besser
        als ein Mensch, 10 = deutlich besser als ein Mensch.
      </p>
      <div className="mt-8">
        <TadWikiResults />
      </div>
      <div className="mt-10 border-t border-border pt-4">
        <TadWikiBackLink />
      </div>
    </Container>
  );
}
