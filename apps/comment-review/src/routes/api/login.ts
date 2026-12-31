import { createFileRoute } from "@tanstack/react-router";
import { handleReviewRequest } from "@/lib/review/http.server";

const handle = ({ request }: { request: Request }) => handleReviewRequest(request);

export const Route = createFileRoute("/api/login")({
  server: {
    handlers: {
      POST: handle,
      OPTIONS: handle,
      GET: handle,
    },
  },
});
