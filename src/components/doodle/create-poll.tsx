import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { TimeEditor } from "@/components/doodle/time-editor";
import { LIMITS, optionsFromDraft, type DayDraft } from "@/lib/doodle/model";
import { timeZoneCaption } from "@/lib/doodle/time";

const fieldClass =
  "h-11 w-full rounded-md bg-surface px-3 text-sm text-fg shadow-[var(--shadow-border)] outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

type Created = {
  id: string;
  adminToken: string;
  sharePath: string;
  adminPath: string;
};

function adminStorageKey(id: string): string {
  return `doodle.admin.${id}`;
}

export function CreatePoll() {
  const [timeZone, setTimeZone] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [slotMinutes, setSlotMinutes] = useState(60);
  const [days, setDays] = useState<DayDraft[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [created, setCreated] = useState<Created | null>(null);
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState<"share" | "admin" | null>(null);

  useEffect(() => {
    setTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
    setOrigin(window.location.origin);
  }, []);

  async function copy(kind: "share" | "admin", value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(kind);
    } catch {
      setCopied(null);
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!timeZone) return;
    setError(null);
    const options = optionsFromDraft(days, slotMinutes, timeZone);
    if (!title.trim()) {
      setError("Give the poll a name.");
      return;
    }
    if (options.length === 0) {
      setError("Add at least one time.");
      return;
    }
    setPending(true);
    try {
      const response = await fetch("/api/doodle", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          title,
          hostTimezone: timeZone,
          slotMinutes,
          options: options.map((option) => ({ startUtc: option.startUtc })),
        }),
      });
      const data = (await response.json().catch(() => ({}))) as Created & { message?: string };
      if (!response.ok) {
        setError(data.message || "Could not create the poll.");
        return;
      }
      try {
        localStorage.setItem(adminStorageKey(data.id), data.adminToken);
      } catch {
        /* private mode still has the link on this page */
      }
      setCreated(data);
    } catch {
      setError("Could not create the poll.");
    } finally {
      setPending(false);
    }
  }

  if (!timeZone) {
    return <p className="px-5 py-16 text-muted">Loading…</p>;
  }

  if (created) {
    const shareUrl = `${origin}${created.sharePath}`;
    const adminUrl = `${origin}${created.adminPath}`;
    return (
      <div className="mx-auto w-full max-w-3xl px-5 py-12 sm:px-8">
        <p className="font-mono text-[11px] tracking-widest text-accent uppercase">Ready</p>
        <h1 className="mt-3 font-display text-4xl tracking-tight">Share the poll</h1>
        <p className="mt-3 max-w-xl text-muted">
          Send the share link to everyone. Keep the private link for yourself — it is the only way
          to change or delete the poll.
        </p>
        <div className="mt-8 space-y-4">
          <LinkCard
            label="Share link"
            url={shareUrl}
            testId="share-url"
            copied={copied === "share"}
            onCopy={() => copy("share", shareUrl)}
          />
          <LinkCard
            label="Private edit link"
            url={adminUrl}
            testId="admin-url"
            copied={copied === "admin"}
            onCopy={() => copy("admin", adminUrl)}
          />
        </div>
        <div className="mt-8">
          <Button asChild>
            <a href={created.adminPath}>Open the poll</a>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={onSubmit}
      className="mx-auto w-full max-w-3xl px-5 py-12 sm:px-8"
      data-testid="create-form"
    >
      <p className="font-mono text-[11px] tracking-widest text-accent uppercase">Schedule</p>
      <h1 className="mt-3 font-display text-4xl tracking-tight sm:text-5xl">Find a time</h1>
      <p className="mt-3 max-w-xl text-base text-muted">
        Name the poll, pick days, and add the hours that could work. Everyone else gets one link and
        marks what suits them.
      </p>
      <p className="mt-2 font-mono text-xs text-faint">
        Times are saved in UTC from your timezone, {timeZoneCaption(timeZone)}.
      </p>

      <label className="mt-8 block text-sm text-muted" htmlFor="poll-name">
        Poll name
        <input
          id="poll-name"
          value={title}
          maxLength={LIMITS.title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Thursday planning call"
          className={`${fieldClass} mt-2`}
          required
        />
      </label>

      <div className="mt-8">
        <TimeEditor
          timeZone={timeZone}
          slotMinutes={slotMinutes}
          days={days}
          onSlotMinutes={setSlotMinutes}
          onDays={setDays}
        />
      </div>

      {error ? (
        <p className="mt-6 text-sm text-danger" role="alert">
          {error}
        </p>
      ) : null}

      <div className="sticky bottom-0 z-10 -mx-5 mt-8 border-t border-border bg-bg/95 px-5 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:px-0 sm:py-0">
        <Button type="submit" disabled={pending} className="w-full sm:w-auto">
          {pending ? "Creating…" : "Create poll"}
        </Button>
      </div>
    </form>
  );
}

function LinkCard({
  label,
  url,
  testId,
  copied,
  onCopy,
}: {
  label: string;
  url: string;
  testId: string;
  copied: boolean;
  onCopy: () => void;
}) {
  return (
    <div className="rounded-lg bg-surface p-4 shadow-[var(--shadow-border)]">
      <p className="font-mono text-[11px] tracking-widest text-muted uppercase">{label}</p>
      <p className="mt-2 break-all font-mono text-sm text-fg" data-testid={testId}>
        {url}
      </p>
      <button
        type="button"
        onClick={onCopy}
        className="mt-3 h-10 rounded-md bg-fg px-3 text-sm font-medium text-bg"
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}
