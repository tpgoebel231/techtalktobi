import { createFileRoute } from "@tanstack/react-router";
import { SiteShell } from "@/components/site-shell";
import { LocaleProvider } from "@/lib/i18n";
import { ToolsPage } from "@/pages/tools";

const TITLE = "Tools · TechTalkTobi";
const DESCRIPTION =
  "Free browser-based image utilities and Tesla community tools, formerly hosted on ImageHero.";

export const Route = createFileRoute("/tools")({
  component: RootToolsPage,
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
    ],
  }),
});

function RootToolsPage() {
  return (
    <LocaleProvider locale="en">
      <SiteShell>
        <ToolsPage />
      </SiteShell>
    </LocaleProvider>
  );
}
