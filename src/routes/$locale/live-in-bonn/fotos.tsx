import { createFileRoute } from "@tanstack/react-router";
import { LiveInBonnFotosPage } from "@/pages/live-in-bonn-fotos";
import { bonnHead, requireDe } from "@/lib/bonn-route";

const TITLE = "Fotos vom Stammtisch · Live in Bonn";
const DESCRIPTION =
  "Fotogalerie zum TeslaTobi Stammtisch am 19.12.2026 in Bonn. Passwort erforderlich.";

// German-only, noindex, not in the site nav or sitemap.
export const Route = createFileRoute("/$locale/live-in-bonn/fotos")({
  beforeLoad: ({ params }) => requireDe(params.locale, "/$locale/live-in-bonn/fotos"),
  head: () => ({
    ...bonnHead(TITLE, DESCRIPTION, { robots: "noindex, nofollow" }),
  }),
  component: LiveInBonnFotosPage,
});
