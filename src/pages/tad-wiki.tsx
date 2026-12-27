import { Link } from "@tanstack/react-router";
import { Container } from "@/components/container";

const INTRO =
  "Nutzer und Nutzerinnen von Tesla TAD bewerten subjektiv die Reife des Systems in diversen Fahr- und Verkehrssituationen. Die Seite zeigt den Mittelwert aller eingereichten Bewertungen pro Land und Version.";

export function TadWikiLandingPage() {
  return (
    <Container className="py-10 sm:py-16">
      <p className="font-mono text-[11px] tracking-widest text-accent uppercase">Tesla Assisted Driving</p>
      <h1 className="mt-3 max-w-3xl font-display text-4xl leading-tight text-fg sm:text-6xl">TAD WIKI</h1>
      <p className="mt-4 max-w-2xl text-lg text-muted">{INTRO}</p>
      <p className="mt-4 max-w-2xl text-sm text-muted">
        TAD ist ein überwachtes Fahrerassistenzsystem der Stufe 2.
      </p>
      <div className="mt-10 flex flex-col gap-4 sm:flex-row">
        <Link
          to="/tad-wiki/bewerten"
          className="inline-flex min-h-14 flex-1 items-center justify-center rounded-xl bg-fg px-6 text-center text-base font-medium text-bg no-underline"
        >
          Subjektive Bewertung abgeben
        </Link>
        <Link
          to="/tad-wiki/bewertungen"
          className="inline-flex min-h-14 flex-1 items-center justify-center rounded-xl bg-surface px-6 text-center text-base font-medium text-fg no-underline shadow-[var(--shadow-border)]"
        >
          Bewertungen einsehen
        </Link>
      </div>
      <p className="mt-8">
        <a
          className="text-accent no-underline hover:underline"
          href="https://discord.gg/BXxCesG2d"
          target="_blank"
          rel="noopener noreferrer"
        >
          Zur Diskussion mit der Community
        </a>
      </p>
    </Container>
  );
}
