import { createFileRoute } from "@tanstack/react-router";
import { TadWikiForm } from "@/components/tad-wiki-form";
import { Container } from "@/components/container";
import { TadWikiBackLink } from "@/components/tad-wiki-back-link";

export const Route = createFileRoute("/tad-wiki/bewerten")({
  component: BewertenPage,
  head: () => ({
    meta: [
      { title: "TAD WIKI bewerten · TechTalkTobi" },
      {
        name: "description",
        content:
          "Subjektive Bewertung von Tesla Assisted Driving. TAD ist ein überwachtes Fahrerassistenzsystem der Stufe 2.",
      },
    ],
  }),
});

function BewertenPage() {
  return (
    <Container className="py-10 sm:py-16">
      <div>
        <TadWikiBackLink />
      </div>
      <p className="mt-4 font-mono text-[11px] tracking-widest text-accent uppercase">TAD WIKI</p>
      <h1 className="mt-3 font-display text-4xl text-fg">Subjektive Bewertung abgeben</h1>
      <p className="mt-3 max-w-2xl text-muted">
        TAD ist ein überwachtes Fahrerassistenzsystem der Stufe 2.
      </p>
      <div className="mt-8">
        <TadWikiForm />
      </div>
      <div className="mt-10 border-t border-border pt-4">
        <TadWikiBackLink />
      </div>
    </Container>
  );
}
