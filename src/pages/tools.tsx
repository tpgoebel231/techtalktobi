import { ArrowRight } from "lucide-react";
import { Container } from "@/components/container";

type ToolEntry = {
  title: string;
  description: string;
  href: string;
  tag: string;
};

const IMAGE_TOOLS: ToolEntry[] = [
  {
    title: "PNG Transparency Pro",
    description:
      "Remove solid backgrounds, sample a target color, fine-tune tolerance, and download a transparent PNG locally in your browser.",
    href: "/tools/transparency/",
    tag: "Browser tool",
  },
  {
    title: "Precision Clone Stamp",
    description:
      "Heal images and remove unwanted artifacts with a local canvas clone stamp, adjustable brush size, and undo history.",
    href: "/tools/clone-stamp/",
    tag: "Browser tool",
  },
  {
    title: "Color Picker",
    description:
      "Inspect any image pixel by pixel, zoom in, sample colors, and copy HEX, RGB, and HSL values locally.",
    href: "/tools/color-picker/",
    tag: "Browser tool",
  },
];

const COMMUNITY_UTILITIES: ToolEntry[] = [
  {
    title: "Tesla FSD: Buy vs. Subscribe (EN)",
    description:
      "Interactive decision calculator comparing buying Tesla FSD outright versus subscribing monthly.",
    href: "/tools/misc/FSD-BuyOrSubscribe.html",
    tag: "Calculator · EN",
  },
  {
    title: "Tesla FSD: Kauf vs. Abo (DE)",
    description:
      "Interaktive Entscheidungshilfe auf Deutsch für den Vergleich von FSD-Kauf und Monatsabo.",
    href: "/tools/misc/FSD-Entscheidungshilfe.html",
    tag: "Rechner · DE",
  },
  {
    title: "Tesla Patent Explained",
    description:
      "Interactive visual walkthrough of Tesla's logarithmic neural-network compute patent.",
    href: "/tools/misc/tesla-patent-explained.html",
    tag: "Interactive",
  },
  {
    title: "SAE Level Comparison (PDF)",
    description:
      "Downloadable reference chart comparing SAE J3016 driving automation levels.",
    href: "/tools/tesla/sae-level-comparison.pdf",
    tag: "PDF",
  },
  {
    title: "Sounds",
    description:
      "Community audio clips including the FSD Song and Meep Meep sound effects.",
    href: "/tools/sounds/",
    tag: "Audio",
  },
];

function ToolCard({ tool }: { tool: ToolEntry }) {
  return (
    <a
      href={tool.href}
      className="group flex flex-col justify-between gap-4 rounded-xl bg-surface p-5 no-underline shadow-[var(--shadow-border)] transition-[box-shadow] duration-150 hover:shadow-[var(--shadow-border-hover)] sm:p-6"
    >
      <div>
        <span className="font-mono text-[11px] tracking-widest text-faint uppercase">
          {tool.tag}
        </span>
        <h3 className="mt-2 font-display text-2xl leading-tight text-fg">
          {tool.title}
        </h3>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          {tool.description}
        </p>
      </div>
      <span className="inline-flex items-center gap-1 text-sm text-accent">
        Open
        <ArrowRight
          className="size-4 transition-transform duration-150 group-hover:translate-x-0.5"
          aria-hidden="true"
        />
      </span>
    </a>
  );
}

export function ToolsPage() {
  return (
    <Container className="py-14 sm:py-20">
      <p className="font-mono text-[11px] tracking-widest text-accent uppercase">
        Tools · Formerly ImageHero
      </p>
      <h1 className="mt-3 max-w-3xl font-display text-4xl leading-tight text-fg sm:text-6xl">
        Browser Tools &amp; Utilities
      </h1>
      <p className="mt-4 max-w-2xl text-muted">
        Free image utilities and Tesla community tools, formerly hosted on
        ImageHero. Every image tool runs directly in your browser with no file
        uploads.
      </p>

      <section className="mt-12" aria-labelledby="image-tools-heading">
        <h2
          id="image-tools-heading"
          className="font-mono text-xs tracking-widest text-faint uppercase"
        >
          Image Tools
        </h2>
        <div className="mt-4 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {IMAGE_TOOLS.map((tool) => (
            <ToolCard key={tool.href} tool={tool} />
          ))}
        </div>
      </section>

      <section className="mt-14" aria-labelledby="community-tools-heading">
        <h2
          id="community-tools-heading"
          className="font-mono text-xs tracking-widest text-faint uppercase"
        >
          Tesla &amp; Community Utilities
        </h2>
        <div className="mt-4 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {COMMUNITY_UTILITIES.map((tool) => (
            <ToolCard key={tool.href} tool={tool} />
          ))}
        </div>
      </section>
    </Container>
  );
}
