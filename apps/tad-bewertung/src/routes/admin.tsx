import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";

export const Route = createFileRoute("/admin")({
  component: AdminPage,
});

type AdminComment = {
  id: string;
  comment: string;
  region: string;
  road: string;
  hidden: boolean;
  reportCount: number;
  criterionId: string;
};

function AdminPage() {
  const [comments, setComments] = useState<AdminComment[] | null>(null);
  const [error, setError] = useState("");

  async function load() {
    const response = await fetch("/api/admin");
    const body = (await response.json().catch(() => ({}))) as { comments?: AdminComment[]; message?: string };
    if (!response.ok) throw new Error(body.message || "Die Moderation ist nicht verfügbar.");
    setComments(body.comments ?? []);
  }

  useEffect(() => {
    void load().catch((err: unknown) => {
      setError(err instanceof Error ? err.message : "Die Moderation ist nicht verfügbar.");
    });
  }, []);

  async function act(commentId: string, action: "hide" | "show" | "delete") {
    setError("");
    const response = await fetch("/api/admin", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ commentId, action }),
    });
    if (!response.ok) {
      const body = (await response.json().catch(() => ({}))) as { message?: string };
      setError(body.message || "Die Aktion ist fehlgeschlagen.");
      return;
    }
    await load();
  }

  return (
    <main className="mx-auto max-w-3xl px-5 py-12">
      <p className="font-mono text-[11px] tracking-widest text-accent uppercase">Nur für den Inhaber</p>
      <h1 className="mt-3 font-display text-4xl text-fg">Kommentarmoderation</h1>
      <p className="mt-3 text-sm text-muted">
        Gemeldete und neue Kommentare. Ausblenden nimmt einen Kommentar aus der öffentlichen Liste.
      </p>
      {error ? <p className="mt-4 text-sm text-danger">{error}</p> : null}
      <ul className="mt-8 flex flex-col gap-4">
        {(comments ?? []).map((item) => (
          <li key={item.id} className="rounded-xl bg-surface p-4 shadow-[var(--shadow-border)]">
            <p className="whitespace-pre-wrap text-sm text-fg">{item.comment}</p>
            <p className="mt-2 font-mono text-[11px] text-faint">
              {item.region} · {item.road} · {item.criterionId} · Meldungen: {item.reportCount}
              {item.hidden ? " · ausgeblendet" : ""}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {item.hidden ? (
                <button type="button" className="text-sm text-accent" onClick={() => void act(item.id, "show")}>
                  Wieder einblenden
                </button>
              ) : (
                <button type="button" className="text-sm text-accent" onClick={() => void act(item.id, "hide")}>
                  Ausblenden
                </button>
              )}
              <button type="button" className="text-sm text-danger" onClick={() => void act(item.id, "delete")}>
                Löschen
              </button>
            </div>
          </li>
        ))}
      </ul>
      {comments && comments.length === 0 ? <p className="mt-6 text-sm text-muted">Keine Kommentare.</p> : null}
    </main>
  );
}
