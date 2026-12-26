import { createFileRoute } from "@tanstack/react-router";
import { TadBewertungPage } from "@/pages/tad-bewertung";
import { requireDeTad } from "@/lib/tad-route";

export const Route = createFileRoute("/$locale/tad-bewertung")({
  beforeLoad: ({ params }) => requireDeTad(params.locale),
  head: () => ({
    meta: [
      { title: "TAD-Bewertung · TechTalkTobi" },
      {
        name: "description",
        content:
          "Öffentliche Bewertung von Tesla Assisted Driving durch Fahrerinnen und Fahrer in Deutschland und der Schweiz.",
      },
    ],
  }),
  component: TadBewertungPage,
});
