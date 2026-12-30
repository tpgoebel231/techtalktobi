import { Link } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { ResearchCardEntry } from "@/data/research";
import { CARD_SIZES, imageSrcSet } from "@/lib/images";
import { useCopy, useLocale } from "@/lib/i18n";

export function ResearchCard({ piece }: { piece: ResearchCardEntry }) {
  const locale = useLocale();
  const copy = useCopy();
  const title = piece.cardTitle?.[locale] ?? piece.title[locale];
  const dek = piece.cardDek?.[locale] ?? piece.dek[locale];

  const className =
    "group flex flex-col overflow-hidden rounded-xl bg-surface no-underline shadow-[var(--shadow-border)] transition-[box-shadow] duration-150 hover:shadow-[var(--shadow-border-hover)]";
  const content = (
    <>
      <div className="aspect-3/2 overflow-hidden bg-surface-2">
        <img
          src={piece.image}
          srcSet={imageSrcSet(piece.image)}
          sizes={CARD_SIZES}
          width={1200}
          height={800}
          loading="lazy"
          decoding="async"
          alt=""
          className="size-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03]"
        />
      </div>
      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex items-center gap-2">
          <Badge>{copy.research.kinds[piece.kind]}</Badge>
          <span className="font-mono text-[11px] text-faint tabular-nums">{piece.date}</span>
        </div>
        <h3 className="font-display text-2xl leading-snug text-fg">{title}</h3>
        <p
          className={
            "externalUrl" in piece
              ? "flex-1 text-sm leading-relaxed text-muted"
              : "line-clamp-3 flex-1 text-sm leading-relaxed text-muted"
          }
        >
          {dek}
        </p>
        <span className="inline-flex items-center gap-1 text-sm text-accent">
          {"externalUrl" in piece
            ? new URL(piece.externalUrl[locale]).hostname.replace(/^www\./, "")
            : copy.research.read}
          <ArrowUpRight className="size-4" aria-hidden="true" />
        </span>
      </div>
    </>
  );

  if ("externalUrl" in piece) {
    return (
      <a href={piece.externalUrl[locale]} className={className}>
        {content}
      </a>
    );
  }

  return (
    <Link to="/$locale/research/$slug" params={{ locale, slug: piece.slug }} className={className}>
      {content}
    </Link>
  );
}
