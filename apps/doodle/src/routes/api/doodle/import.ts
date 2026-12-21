import { createFileRoute } from "@tanstack/react-router";
import { handleDoodleImport } from "@/lib/doodle/import.server";

export const Route = createFileRoute("/api/doodle/import")({
  server: {
    handlers: {
      POST: ({ request }) => handleDoodleImport(request),
    },
  },
});
