import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/$locale/tad-wiki/bewerten")({
  beforeLoad: () => {
    throw redirect({ to: "/tad-wiki/bewerten" });
  },
});
