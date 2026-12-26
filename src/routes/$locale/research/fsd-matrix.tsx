import { createFileRoute, redirect } from "@tanstack/react-router";

/** Old simplified FSD matrix URLs now open the public TAD rating page. */
export const Route = createFileRoute("/$locale/research/fsd-matrix")({
  beforeLoad: () => {
    throw redirect({ to: "/$locale/tad-bewertung", params: { locale: "de" } });
  },
  component: () => null,
});
