import { createFileRoute, Outlet, useRouterState } from "@tanstack/react-router";
import { SiteShell } from "@/components/site-shell";
import { LocaleProvider } from "@/lib/i18n";
import { TadWikiLandingPage } from "@/pages/tad-wiki";

export const Route = createFileRoute("/tad-wiki")({
  component: TadWikiLayout,
  head: () => ({
    meta: [
      { title: "TAD WIKI · TechTalkTobi" },
      {
        name: "description",
        content:
          "Nutzer und Nutzerinnen von Tesla TAD bewerten subjektiv die Reife des Systems in diversen Fahr- und Verkehrssituationen. TAD ist ein überwachtes Fahrerassistenzsystem der Stufe 2.",
      },
    ],
  }),
});

function TadWikiLayout() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const landing = pathname === "/tad-wiki" || pathname === "/tad-wiki/";
  return (
    <LocaleProvider locale="de">
      <SiteShell>{landing ? <TadWikiLandingPage /> : <Outlet />}</SiteShell>
    </LocaleProvider>
  );
}
