import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { PollBoard } from "@/components/doodle/poll-board";
import { DoodleShell } from "@/components/doodle/shell";
import { TOKEN_RE } from "@/lib/doodle/model";

function adminStorageKey(id: string): string {
  return `doodle.admin.${id}`;
}

export const Route = createFileRoute("/doodle/$pollId")({
  validateSearch: (search: Record<string, unknown>): { key?: string } => ({
    key: typeof search.key === "string" && TOKEN_RE.test(search.key) ? search.key : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Pick a time · TechTalkTobi" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "googlebot", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: DoodlePollPage,
});

function DoodlePollPage() {
  const { pollId } = Route.useParams();
  const { key } = Route.useSearch();
  const navigate = useNavigate();
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let token: string | null = null;
    try {
      token = localStorage.getItem(adminStorageKey(pollId));
    } catch {
      token = null;
    }
    if (key) {
      token = key;
      try {
        localStorage.setItem(adminStorageKey(pollId), key);
      } catch {
        /* the private link still works for this view */
      }
    }
    setAdminToken(token);
    setReady(true);
    if (key) {
      void navigate({
        to: "/doodle/$pollId",
        params: { pollId },
        search: {},
        replace: true,
      });
    }
  }, [pollId, key, navigate]);

  return (
    <DoodleShell>
      {ready ? (
        <PollBoard pollId={pollId} adminToken={adminToken} />
      ) : (
        <p className="px-5 py-16 text-muted">Loading…</p>
      )}
    </DoodleShell>
  );
}
