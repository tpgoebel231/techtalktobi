import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  component: HomePage,
});

function HomePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-5 py-16">
      <p className="font-mono text-[11px] tracking-widest text-accent uppercase">TechTalkTobi</p>
      <h1 className="mt-3 font-display text-4xl leading-tight text-fg">TAD-Bewertung</h1>
      <p className="mt-4 text-muted">
        Hier läuft nur das Backend für die öffentliche Bewertung von Tesla Assisted Driving.
        Abstimmen und Ergebnisse lesen geht auf der Website.
      </p>
      <p className="mt-6">
        <a
          href="https://techtalktobi.com/de/tad-bewertung"
          className="inline-flex h-11 items-center rounded-md bg-fg px-4 text-sm font-medium text-bg no-underline"
        >
          Zur TAD-Bewertung
        </a>
      </p>
    </main>
  );
}
