import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Mark } from "@/components/mark";

export function DoodleShell({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-border">
        <div className="mx-auto flex h-16 max-w-6xl items-center px-5 sm:px-8">
          <Link
            to="/$locale"
            params={{ locale: "en" }}
            className="flex items-center gap-3 text-fg no-underline"
          >
            <Mark className="size-9" alt="" />
            <span className="leading-tight">
              <span className="block font-display text-[15px] tracking-tight">
                Tobias P. Goebel
              </span>
              <span className="font-mono text-[10px] tracking-widest text-muted uppercase">
                Schedule
              </span>
            </span>
          </Link>
        </div>
      </header>
      <main id="content" className="flex-1">
        {children}
      </main>
      <footer className="px-5 py-8 text-center font-mono text-[11px] tracking-wide text-faint">
        TechTalkTobi
      </footer>
    </div>
  );
}
