import { createFileRoute } from "@tanstack/react-router";
import { handleTadRequest } from "@/lib/tad/http.server";

export const Route = createFileRoute("/api/tad")({
  server: {
    handlers: {
      GET: ({ request }) => handleTadRequest(request),
      POST: ({ request }) => handleTadRequest(request),
      OPTIONS: ({ request }) => handleTadRequest(request),
    },
  },
});
