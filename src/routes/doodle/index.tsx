import { createFileRoute } from "@tanstack/react-router";
import { CreatePoll } from "@/components/doodle/create-poll";
import { DoodleShell } from "@/components/doodle/shell";

export const Route = createFileRoute("/doodle/")({
  head: () => ({
    meta: [
      { title: "Find a time · TechTalkTobi" },
      {
        name: "description",
        content: "Pick a few days and times, share one link, and see what works for everyone.",
      },
      { name: "robots", content: "noindex, nofollow" },
      { name: "googlebot", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: DoodleCreatePage,
});

function DoodleCreatePage() {
  return (
    <DoodleShell>
      <CreatePoll />
    </DoodleShell>
  );
}
