import { createFileRoute } from "@tanstack/react-router";
import { handleReviewRequest } from "@/lib/review/http.server";

const handle = ({ request }: { request: Request }) => handleReviewRequest(request);

export const Route = createFileRoute("/api/health")({
  server: {
    handlers: {
      GET: handle,
      HEAD: handle,
      OPTIONS: handle,
    },
  },
});
