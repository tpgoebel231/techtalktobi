import { Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { Container } from "@/components/container";
import { ResearchCard } from "@/components/research-card";
import { Button } from "@/components/ui/button";
import {
  RESEARCH_CATEGORIES,
  getResearchCategory,
  researchInCategory,
  type ResearchCategorySlug,
} from "@/data/research";
import { useCopy, useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function ResearchCategoryPage({ slug }: { slug: ResearchCategorySlug }) {
  const locale = useLocale();
  const copy = useCopy();
  const category = getResearchCategory(slug)!;
  const pieces = researchInCategory(slug, locale);
  const count = `${pieces.length} ${pieces.length === 1 ? copy.research.pieceSingular : copy.research.piecePlural}`;

  return (
    <Container className="py-10 sm:py-16">
      <nav aria-label="Breadcrumb">
        <ol className="flex flex-wrap items-center gap-1 text-sm text-muted">
          <li>
            <Link
              to="/$locale/research"
              params={{ locale }}
              className="inline-flex h-11 items-center no-underline hover:text-fg"
            >
              {copy.research.title}
            </Link>
          </li>
          <li aria-hidden="true">
            <ChevronRight className="size-4 text-faint" />
          </li>
          <li aria-current="page" className="text-fg">
            {category.label[locale]}
          </li>
        </ol>
      </nav>
      <p className="mt-6 font-mono text-[11px] tracking-widest text-accent uppercase tabular-nums">
        {count}
      </p>
      <h1 className="mt-3 max-w-3xl font-display text-4xl leading-tight text-fg sm:text-6xl">
        {category.label[locale]}
      </h1>
      <nav aria-label={copy.research.topicsLabel} className="mt-6">
        <ul className="flex flex-wrap gap-2">
          {RESEARCH_CATEGORIES.map((item) => {
            const active = item.slug === slug;
            return (
              <li key={item.slug}>
                <Link
                  to="/$locale/research/topics/$topic"
                  params={{ locale, topic: item.slug }}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "inline-flex h-9 items-center rounded-full px-4 text-sm no-underline shadow-[var(--shadow-border)] transition-colors",
                    active
                      ? "bg-fg text-bg"
                      : "bg-surface text-muted hover:text-fg",
                  )}
                >
                  {item.label[locale]}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      {slug === "autonomous-driving" ? (
        <div className="mt-8 rounded-xl bg-surface p-5 shadow-[var(--shadow-border)] sm:p-6">
          <p className="font-mono text-[11px] tracking-widest text-accent uppercase">
            Tesla Assisted Driving
          </p>
          <h2 className="mt-2 font-display text-2xl text-fg">
            {locale === "de" ? "TAD-Bewertung" : "TAD rating"}
          </h2>
          <p className="mt-2 max-w-2xl text-sm text-muted">
            {locale === "de"
              ? "Öffentliche Bewertung von Tesla Assisted Driving durch Fahrerinnen und Fahrer in Deutschland und der Schweiz. TAD ist ein überwachtes Fahrerassistenzsystem der Stufe 2."
              : "Public rating of Tesla Assisted Driving by drivers in Germany and Switzerland. The page is in German. TAD is a supervised Level 2 driver-assistance system."}
          </p>
          <Button asChild className="mt-4">
            <Link to="/$locale/tad-bewertung" params={{ locale: "de" }}>
              {locale === "de" ? "Zur TAD-Bewertung" : "Open the German TAD rating"}
            </Link>
          </Button>
        </div>
      ) : null}
      <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {pieces.map((piece) => (
          <ResearchCard key={piece.slug} piece={piece} />
        ))}
      </div>
    </Container>
  );
}
