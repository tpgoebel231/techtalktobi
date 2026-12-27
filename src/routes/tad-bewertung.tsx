import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/tad-bewertung")({
  beforeLoad: () => {
    throw redirect({ to: "/tad-wiki" });
  },
});
