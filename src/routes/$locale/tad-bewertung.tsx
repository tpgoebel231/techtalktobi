import { createFileRoute, redirect } from "@tanstack/react-router";
import { TadBewertungPage } from "@/pages/tad-bewertung";

export const Route = createFileRoute("/$locale/tad-bewertung")({
  beforeLoad: ({ params }) => {
    if (params.locale !== "de") {
      throw redirect({ to: "/$locale/tad-bewertung", params: { locale: "de" } });
    }
  },
  head: () => ({
    meta: [
      { title: "TAD-Bewertung · TechTalkTobi" },
      {
        name: "description",
        content:
          "Öffentliche Bewertung von Tesla Assisted Driving durch Fahrerinnen und Fahrer in Deutschland und der Schweiz. TAD ist ein überwachtes Fahrerassistenzsystem der Stufe 2.",
      },
    ],
  }),
  component: TadBewertungPage,
});
