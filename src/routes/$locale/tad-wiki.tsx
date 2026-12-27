import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/$locale/tad-wiki")({
  beforeLoad: () => {
    throw redirect({ to: "/tad-wiki" });
  },
});
