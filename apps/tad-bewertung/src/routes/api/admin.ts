import { createFileRoute } from "@tanstack/react-router";
import { handleAdminRequest } from "@/lib/tad/admin.server";

export const Route = createFileRoute("/api/admin")({
  server: {
    handlers: {
      GET: ({ request }) => handleAdminRequest(request),
      POST: ({ request }) => handleAdminRequest(request),
    },
  },
});
