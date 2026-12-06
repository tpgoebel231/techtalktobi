import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { TimeEditor } from "@/components/doodle/time-editor";
import {
  LIMITS,
  draftFromOptions,
  optionsFromDraft,
  scoreOptions,
  type DayDraft,
  type PollOption,
  type PublicPoll,
  type VoteChoice,
} from "@/lib/doodle/model";
import { formatInstant, formatRange, timeZoneCaption } from "@/lib/doodle/time";

const fieldClass =
  "h-11 w-full rounded-md bg-surface px-3 text-sm text-fg shadow-[var(--shadow-border)] outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

type SavedParticipant = { id: string; editToken: string; name: string };

function participantKey(id: string): string {
  return `doodle.participant.${id}`;
}

function adminKey(id: string): string {
  return `doodle.admin.${id}`;
}

async function readError(response: Response): Promise<string> {
  const data = (await response.json().catch(() => ({}))) as { message?: string };
  return data.message || "Something went wrong.";
}

export function PollBoard({ pollId, adminToken }: { pollId: string; adminToken: string | null }) {
  const [poll, setPoll] = useState<PublicPoll | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewerTz, setViewerTz] = useState<string | null>(null);
  const [origin, setOrigin] = useState("");
  const [saved, setSaved] = useState<SavedParticipant | null>(null);
  const [name, setName] = useState("");
  const [choices, setChoices] = useState<Record<string, VoteChoice>>({});
  const [saving, setSaving] = useState(false);
  const [savedNote, setSavedNote] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [hostTitle, setHostTitle] = useState("");
  const [hostMinutes, setHostMinutes] = useState(60);
  const [hostDays, setHostDays] = useState<DayDraft[]>([]);
  const [hostError, setHostError] = useState<string | null>(null);
  const [hostPending, setHostPending] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const seeded = useRef(false);

  useEffect(() => {
    setViewerTz(Intl.DateTimeFormat().resolvedOptions().timeZone);
    setOrigin(window.location.origin);
    try {
      const raw = localStorage.getItem(participantKey(pollId));
      if (raw) {
        const parsed = JSON.parse(raw) as SavedParticipant;
        if (parsed?.editToken && parsed.id) setSaved(parsed);
      }
    } catch {
      /* ignore a broken local value */
    }
  }, [pollId]);

  useEffect(() => {
    let cancel = false;
    setLoading(true);
    fetch(`/api/doodle?id=${encodeURIComponent(pollId)}`)
      .then(async (response) => {
        if (!response.ok) throw new Error(await readError(response));
        return (await response.json()) as { poll: PublicPoll };
      })
      .then((data) => {
        if (cancel) return;
        setPoll(data.poll);
        setHostTitle(data.poll.title);
        setHostMinutes(data.poll.slotMinutes);
        setHostDays(draftFromOptions(data.poll.options, data.poll.hostTimezone));
        setError(null);
      })
      .catch((reason: unknown) => {
        if (!cancel)
          setError(reason instanceof Error ? reason.message : "Could not load this poll.");
      })
      .finally(() => {
        if (!cancel) setLoading(false);
      });
    return () => {
      cancel = true;
    };
  }, [pollId]);

  useEffect(() => {
    if (!poll || !saved || seeded.current) return;
    const row = poll.participants.find((person) => person.id === saved.id);
    if (!row) return;
    seeded.current = true;
    setName(row.name);
    setChoices({ ...row.votes });
  }, [poll, saved]);

  const scores = useMemo(() => {
    if (!poll) return null;
    return scoreOptions(
      poll.participants,
      poll.options.map((option) => option.id),
    );
  }, [poll]);

  async function copy(label: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
    } catch {
      setCopied(null);
    }
  }

  async function saveResponse() {
    if (!poll) return;
    setSavedNote(null);
    setError(null);
    if (!name.trim()) {
      setError("Enter your name.");
      return;
    }
    setSaving(true);
    try {
      const votes = Object.entries(choices)
        .filter(
          (entry): entry is [string, VoteChoice] => entry[1] === "yes" || entry[1] === "maybe",
        )
        .map(([optionId, choice]) => ({ optionId, choice }));
      const response = await fetch(`/api/doodle?id=${encodeURIComponent(pollId)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name,
          votes,
          editToken: saved?.editToken,
        }),
      });
      if (response.status === 403 && saved) {
        localStorage.removeItem(participantKey(pollId));
        setSaved(null);
        seeded.current = false;
        setError(
          "Your earlier response on this device is no longer on the poll. Save again to add it.",
        );
        return;
      }
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      const data = (await response.json()) as {
        poll: PublicPoll;
        participantId: string;
        editToken: string;
      };
      const nextSaved = { id: data.participantId, editToken: data.editToken, name: name.trim() };
      try {
        localStorage.setItem(participantKey(pollId), JSON.stringify(nextSaved));
      } catch {
        /* the response is stored server-side even if this browser cannot remember it */
      }
      setSaved(nextSaved);
      setPoll(data.poll);
      setSavedNote(saved ? "Updated." : "Saved. You can change it later on this device.");
    } catch {
      setError("Could not save your response.");
    } finally {
      setSaving(false);
    }
  }

  function applyPoll(next: PublicPoll) {
    setPoll(next);
    setHostTitle(next.title);
    setHostMinutes(next.slotMinutes);
    setHostDays(draftFromOptions(next.options, next.hostTimezone));
    setChoices((current) => {
      const allowed = new Set(next.options.map((option) => option.id));
      return Object.fromEntries(Object.entries(current).filter(([id]) => allowed.has(id)));
    });
  }

  async function saveHost() {
    if (!poll || !adminToken) return;
    setHostError(null);
    const options = optionsFromDraft(hostDays, hostMinutes, poll.hostTimezone);
    if (!hostTitle.trim()) {
      setHostError("Give the poll a name.");
      return;
    }
    if (options.length === 0) {
      setHostError("Keep at least one time.");
      return;
    }
    setHostPending(true);
    try {
      const response = await fetch(`/api/doodle?id=${encodeURIComponent(pollId)}`, {
        method: "PUT",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          title: hostTitle,
          hostTimezone: poll.hostTimezone,
          slotMinutes: hostMinutes,
          options: options.map((option) => ({ startUtc: option.startUtc })),
        }),
      });
      if (response.status === 403) {
        try {
          localStorage.removeItem(adminKey(pollId));
        } catch {
          /* ignore */
        }
        setHostError("This browser is not allowed to edit the poll.");
        return;
      }
      if (!response.ok) {
        setHostError(await readError(response));
        return;
      }
      const data = (await response.json()) as { poll: PublicPoll };
      applyPoll(data.poll);
      setEditing(false);
    } catch {
      setHostError("Could not save the poll.");
    } finally {
      setHostPending(false);
    }
  }

  async function deletePoll() {
    if (!adminToken) return;
    setHostPending(true);
    setHostError(null);
    try {
      const response = await fetch(`/api/doodle?id=${encodeURIComponent(pollId)}`, {
        method: "DELETE",
        headers: { authorization: `Bearer ${adminToken}` },
      });
      if (!response.ok) {
        setHostError(await readError(response));
        return;
      }
      try {
        localStorage.removeItem(adminKey(pollId));
        localStorage.removeItem(participantKey(pollId));
      } catch {
        /* ignore */
      }
      window.location.assign("/doodle");
    } catch {
      setHostError("Could not delete the poll.");
    } finally {
      setHostPending(false);
    }
  }

  if (loading) return <p className="px-5 py-16 text-muted">Loading poll…</p>;
  if (!poll || !scores || !viewerTz) {
    return (
      <div className="mx-auto max-w-3xl px-5 py-16">
        <h1 className="font-display text-4xl">Poll unavailable</h1>
        <p className="mt-3 text-muted" role="alert">
          {error || "This poll does not exist."}
        </p>
      </div>
    );
  }

  const shareUrl = `${origin}/doodle/${poll.id}`;
  const adminUrl = adminToken ? `${origin}/doodle/${poll.id}?key=${adminToken}` : "";
  const best = new Set(scores.bestIds);
  const groups = groupOptions(poll.options, viewerTz);

  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-10 sm:px-8" data-testid="poll-board">
      <p className="font-mono text-[11px] tracking-widest text-accent uppercase">Schedule</p>
      <h1
        className="mt-3 font-display text-4xl tracking-tight sm:text-5xl"
        data-testid="poll-title"
      >
        {poll.title}
      </h1>
      <p className="mt-3 max-w-2xl text-sm text-muted">
        Times shown in your timezone, {timeZoneCaption(viewerTz)}.
        {viewerTz === poll.hostTimezone
          ? ""
          : ` The host set them in ${timeZoneCaption(poll.hostTimezone)}.`}
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <p className="break-all font-mono text-xs text-faint" data-testid="share-url">
          {shareUrl || poll.id}
        </p>
        <button
          type="button"
          className="h-9 rounded-md bg-surface px-3 text-xs shadow-[var(--shadow-border)]"
          onClick={() => copy("share", shareUrl)}
        >
          {copied === "share" ? "Copied" : "Copy share link"}
        </button>
      </div>

      {adminToken ? (
        <section className="mt-8 rounded-lg border border-accent/40 bg-accent/10 p-4 sm:p-5">
          <p className="font-mono text-[11px] tracking-widest text-accent uppercase">Host</p>
          <p className="mt-2 max-w-2xl text-sm">
            You can change the times or delete the poll. The private link below is the only edit
            link — the share link cannot change anything.
          </p>
          {adminUrl ? (
            <p className="mt-3 break-all font-mono text-xs" data-testid="admin-url">
              {adminUrl}
            </p>
          ) : null}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => copy("admin", adminUrl)}
            >
              {copied === "admin" ? "Copied" : "Copy private link"}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEditing((open) => !open)}
            >
              {editing ? "Close editor" : "Edit times"}
            </Button>
            {confirmDelete ? (
              <>
                <Button type="button" size="sm" onClick={deletePoll} disabled={hostPending}>
                  Delete poll
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setConfirmDelete(false)}
                >
                  Cancel
                </Button>
              </>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setConfirmDelete(true)}
              >
                Delete
              </Button>
            )}
          </div>
          {editing ? (
            <div className="mt-6 rounded-lg bg-bg p-4">
              <label className="block text-sm text-muted" htmlFor="host-title">
                Poll name
                <input
                  id="host-title"
                  value={hostTitle}
                  maxLength={LIMITS.title}
                  onChange={(event) => setHostTitle(event.target.value)}
                  className={`${fieldClass} mt-2`}
                />
              </label>
              <p className="mt-4 text-sm text-muted">
                Editing in the host timezone, {timeZoneCaption(poll.hostTimezone)}. Removing a time
                drops the votes on it.
              </p>
              <div className="mt-4">
                <TimeEditor
                  timeZone={poll.hostTimezone}
                  slotMinutes={hostMinutes}
                  days={hostDays}
                  onSlotMinutes={setHostMinutes}
                  onDays={setHostDays}
                />
              </div>
              <Button type="button" className="mt-6" onClick={saveHost} disabled={hostPending}>
                {hostPending ? "Saving…" : "Save times"}
              </Button>
            </div>
          ) : null}
          {hostError ? (
            <p className="mt-3 text-sm text-danger" role="alert">
              {hostError}
            </p>
          ) : null}
        </section>
      ) : null}

      <section className="mt-10 max-w-3xl">
        <h2 className="font-display text-2xl">Your response</h2>
        <p className="mt-1 text-sm text-muted">
          {saved
            ? "This device remembers you, so saving updates your row."
            : "Enter your name and mark the times that work. Yes is a real yes. If need be is a maybe."}
        </p>
        <label className="mt-4 block text-sm text-muted" htmlFor="your-name">
          Your name
          <input
            id="your-name"
            value={name}
            maxLength={LIMITS.name}
            autoComplete="name"
            onChange={(event) => setName(event.target.value)}
            className={`${fieldClass} mt-2`}
          />
        </label>
        <div className="mt-4">
          {groups.map((group) => (
            <div key={group.dayKey} className="mt-4">
              <h3 className="font-mono text-[11px] tracking-widest text-faint uppercase">
                {group.dayLabel}
              </h3>
              {group.options.map((option) => {
                const choice = choices[option.id];
                const range = formatRange(option.startUtc, option.endUtc, viewerTz);
                return (
                  <div key={option.id} className="border-b border-border py-3">
                    <p className="text-sm font-medium">{range}</p>
                    <div
                      className="mt-2 grid grid-cols-3 gap-1"
                      role="group"
                      aria-label={`${group.dayLabel} ${range}`}
                    >
                      <ChoiceButton
                        label="No"
                        pressed={!choice}
                        onClick={() =>
                          setChoices((current) => {
                            const next = { ...current };
                            delete next[option.id];
                            return next;
                          })
                        }
                      />
                      <ChoiceButton
                        label="Yes"
                        pressed={choice === "yes"}
                        tone="yes"
                        onClick={() =>
                          setChoices((current) => ({ ...current, [option.id]: "yes" }))
                        }
                      />
                      <ChoiceButton
                        label="If need be"
                        pressed={choice === "maybe"}
                        tone="maybe"
                        onClick={() =>
                          setChoices((current) => ({ ...current, [option.id]: "maybe" }))
                        }
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
        {error ? (
          <p className="mt-4 text-sm text-danger" role="alert">
            {error}
          </p>
        ) : null}
        {savedNote ? <p className="mt-4 text-sm text-ok">{savedNote}</p> : null}
        <Button type="button" className="mt-4" onClick={saveResponse} disabled={saving}>
          {saving ? "Saving…" : saved ? "Update your response" : "Save response"}
        </Button>
      </section>

      <section className="mt-12">
        <h2 className="font-display text-2xl">Everyone</h2>
        <p className="mt-1 text-sm text-muted">
          Highlighted times have the most yes votes
          {scores.bestIds.length > 1 ? " (tied)" : ""}. If need be is counted only to break a tie.
        </p>
        {poll.participants.length === 0 ? (
          <p className="mt-4 text-sm text-faint">No responses yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-lg shadow-[var(--shadow-border)]">
            <table className="w-full border-collapse text-sm">
              <caption className="sr-only">Responses for {poll.title}</caption>
              <thead>
                <tr className="bg-surface">
                  <th
                    className="sticky left-0 z-10 bg-surface px-3 py-3 text-left font-medium"
                    scope="col"
                  >
                    Name
                  </th>
                  {poll.options.map((option) => {
                    const when = formatInstant(option.startUtc, viewerTz);
                    const isBest = best.has(option.id);
                    const score = scores.scores[option.id];
                    return (
                      <th
                        key={option.id}
                        scope="col"
                        data-testid="option-col"
                        data-best={isBest ? "true" : "false"}
                        className={
                          isBest
                            ? "min-w-28 bg-accent/15 px-3 py-3 text-left align-bottom font-medium"
                            : "min-w-28 px-3 py-3 text-left align-bottom font-medium"
                        }
                      >
                        {isBest ? (
                          <span className="mb-1 inline-block rounded-sm bg-accent px-1.5 py-0.5 font-mono text-[10px] tracking-wide text-accent-fg uppercase">
                            Best
                          </span>
                        ) : null}
                        <span className="block text-xs text-muted">{when.dayLabel}</span>
                        <span className="block">
                          {formatRange(option.startUtc, option.endUtc, viewerTz)}
                        </span>
                        <span className="mt-1 block font-mono text-[11px] font-normal text-faint">
                          {score.yes} yes · {score.maybe} if need be
                        </span>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {poll.participants.map((person) => (
                  <tr key={person.id} className="border-t border-border">
                    <th
                      scope="row"
                      className="sticky left-0 z-10 max-w-40 truncate bg-bg px-3 py-3 text-left font-medium"
                    >
                      {person.name}
                      {person.id === saved?.id ? (
                        <span className="ml-2 font-mono text-[10px] tracking-wide text-accent uppercase">
                          You
                        </span>
                      ) : null}
                    </th>
                    {poll.options.map((option) => (
                      <td key={option.id} className="px-3 py-3">
                        <Mark choice={person.votes[option.id]} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function groupOptions(options: PollOption[], timeZone: string) {
  const groups: { dayKey: string; dayLabel: string; options: PollOption[] }[] = [];
  for (const option of options) {
    const when = formatInstant(option.startUtc, timeZone);
    const last = groups[groups.length - 1];
    if (!last || last.dayKey !== when.dayKey) {
      groups.push({ dayKey: when.dayKey, dayLabel: when.dayLabel, options: [option] });
    } else {
      last.options.push(option);
    }
  }
  return groups;
}

function ChoiceButton({
  label,
  pressed,
  onClick,
  tone,
}: {
  label: string;
  pressed: boolean;
  onClick: () => void;
  tone?: "yes" | "maybe";
}) {
  const on =
    tone === "yes"
      ? "bg-accent text-accent-fg"
      : tone === "maybe"
        ? "bg-warn text-bg"
        : "bg-surface-2 text-fg";
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={`h-11 rounded-md px-1 text-xs font-medium sm:text-sm ${pressed ? on : "bg-surface text-muted shadow-[var(--shadow-border)]"}`}
    >
      {label}
    </button>
  );
}

function Mark({ choice }: { choice?: VoteChoice }) {
  if (choice === "yes") {
    return (
      <span
        aria-label="Yes"
        className="inline-flex size-7 items-center justify-center rounded-full bg-accent text-sm font-semibold text-accent-fg"
      >
        ✓
      </span>
    );
  }
  if (choice === "maybe") {
    return (
      <span
        aria-label="If need be"
        className="inline-flex size-7 items-center justify-center rounded-full bg-warn/25 text-xs font-semibold text-warn"
      >
        ~
      </span>
    );
  }
  return (
    <span aria-label="No" className="text-faint">
      –
    </span>
  );
}
