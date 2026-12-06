import { createFileRoute } from "@tanstack/react-router";
import { handleDoodleRequest } from "@/lib/doodle/http.server";

function methodNotAllowed(): Response {
  return new Response(null, {
    status: 405,
    headers: { allow: "GET, POST, PUT, DELETE", "cache-control": "no-store" },
  });
}

export const Route = createFileRoute("/api/doodle")({
  server: {
    handlers: {
      GET: ({ request }) => handleDoodleRequest(request),
      POST: ({ request }) => handleDoodleRequest(request),
      PUT: ({ request }) => handleDoodleRequest(request),
      DELETE: ({ request }) => handleDoodleRequest(request),
      OPTIONS: () => methodNotAllowed(),
      PATCH: () => methodNotAllowed(),
      HEAD: () => methodNotAllowed(),
    },
  },
});
