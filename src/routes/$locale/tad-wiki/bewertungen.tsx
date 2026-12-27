import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/$locale/tad-wiki/bewertungen")({
  beforeLoad: () => {
    throw redirect({ to: "/tad-wiki/bewertungen" });
  },
});
