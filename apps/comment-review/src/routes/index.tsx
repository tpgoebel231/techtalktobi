import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  component: HomePage,
});

function HomePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center px-5 py-16">
      <p className="font-mono text-[11px] tracking-widest text-accent uppercase">TechTalkTobi</p>
      <h1 className="mt-3 font-display text-4xl text-fg">Comment review</h1>
      <p className="mt-4 text-muted">
        This application stores YouTube reply-draft batches and review decisions. The private review
        page stays at techtalktobi.com/internal.
      </p>
      <p className="mt-8">
        <a
          className="inline-flex h-11 items-center rounded-md bg-fg px-4 text-sm font-medium text-bg no-underline"
          href="https://techtalktobi.com/internal/"
        >
          Open the review page
        </a>
      </p>
    </main>
  );
}
