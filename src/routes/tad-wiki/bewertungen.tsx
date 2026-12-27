import { createFileRoute } from "@tanstack/react-router";
import { TadWikiResults } from "@/components/tad-wiki-results";
import { Container } from "@/components/container";

export const Route = createFileRoute("/tad-wiki/bewertungen")({
  component: BewertungenPage,
  head: () => ({
    meta: [
      { title: "TAD WIKI Bewertungen · TechTalkTobi" },
      {
        name: "description",
        content:
          "Mittelwerte der eingereichten TAD Bewertungen pro Land und Version. TAD ist ein überwachtes Fahrerassistenzsystem der Stufe 2.",
      },
    ],
  }),
});

function BewertungenPage() {
  return (
    <Container className="py-10 sm:py-16">
      <p className="font-mono text-[11px] tracking-widest text-accent uppercase">TAD WIKI</p>
      <h1 className="mt-3 font-display text-4xl text-fg">Bewertungen einsehen</h1>
      <p className="mt-3 max-w-2xl text-muted">
        Mittelwert und Streuung erscheinen ab drei Stimmen. TAD ist ein überwachtes Fahrerassistenzsystem der Stufe 2.
      </p>
      <div className="mt-8">
        <TadWikiResults />
      </div>
    </Container>
  );
}
