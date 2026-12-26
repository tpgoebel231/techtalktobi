import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  component: HomePage,
});

function HomePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-5 py-16">
      <p className="font-mono text-[11px] tracking-widest text-accent uppercase">TechTalkTobi</p>
      <h1 className="mt-3 font-display text-4xl text-fg">TAD-Bewertung</h1>
      <p className="mt-4 text-muted">
        Diese Anwendung speichert die Stimmen für die öffentliche Bewertung von Tesla Assisted
        Driving. Die Seite zum Abstimmen liegt auf techtalktobi.com.
      </p>
      <p className="mt-4 text-muted">
        TAD ist ein überwachtes Fahrerassistenzsystem der Stufe 2. Du bleibst Fahrer.
      </p>
      <p className="mt-8 flex flex-wrap gap-3">
        <a
          className="inline-flex h-11 items-center rounded-md bg-fg px-4 text-sm font-medium text-bg no-underline"
          href="https://techtalktobi.com/de/tad-bewertung"
        >
          Zur TAD-Bewertung
        </a>
        <a className="inline-flex h-11 items-center text-sm text-accent no-underline" href="/admin">
          Moderation
        </a>
      </p>
    </main>
  );
}
