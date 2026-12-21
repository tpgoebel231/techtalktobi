/**
 * Poll shape, validation, and editor math. Safe to import from the browser.
 * Tokens and hashes stay on the server.
 */

import {
  addIsoDays,
  isSlotMinutes,
  isValidTimeZone,
  todayIsoInZone,
  zonedMinutesToUtc,
  utcToZonedMinutes,
} from "./time.ts";

export const POLL_ID_RE = /^[A-Za-z0-9_-]{22}$/;
export const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export const LIMITS = {
  title: 80,
  name: 40,
  options: 48,
  days: 21,
  participants: 80,
  bodyBytes: 48_000,
  pastSlackMs: 36 * 60 * 60 * 1000,
  horizonMs: 180 * 24 * 60 * 60 * 1000,
} as const;

export type VoteChoice = "yes" | "maybe";

export type PollOption = {
  id: string;
  startUtc: string;
  endUtc: string;
};

export type PublicParticipant = {
  id: string;
  name: string;
  votes: Record<string, VoteChoice>;
  createdAt: string;
  updatedAt: string;
};

export type PublicPoll = {
  id: string;
  title: string;
  hostTimezone: string;
  slotMinutes: number;
  options: PollOption[];
  participants: PublicParticipant[];
  createdAt: string;
  updatedAt: string;
};

export type DayDraft = {
  date: string;
  starts: number[];
};

export function cleanText(value: unknown, maxChars: number): string | null {
  if (typeof value !== "string") return null;
  let stripped = "";
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (code <= 31 || code === 127) continue;
    stripped += char;
  }
  const cleaned = stripped.replace(/\s+/g, " ").trim();
  if (!cleaned) return null;
  const chars = Array.from(cleaned);
  if (chars.length > maxChars) return null;
  return chars.join("");
}

export function isVoteChoice(value: unknown): value is VoteChoice {
  return value === "yes" || value === "maybe";
}

function isIsoMinute(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 40) return false;
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return false;
  const date = new Date(parsed);
  if (date.getUTCSeconds() !== 0 || date.getUTCMilliseconds() !== 0) return false;
  return date.toISOString() === new Date(parsed).toISOString();
}

export function normalizeOptions(
  raw: unknown,
  slotMinutes: number,
  now: number,
  keepIds?: ReadonlySet<string>,
): { ok: true; options: PollOption[] } | { ok: false; message: string } {
  if (!Array.isArray(raw) || raw.length === 0) {
    return { ok: false, message: "Pick at least one time." };
  }
  if (raw.length > LIMITS.options) {
    return { ok: false, message: `Too many times (${LIMITS.options} max).` };
  }
  const options: PollOption[] = [];
  const seen = new Set<string>();
  for (const entry of raw) {
    const startRaw =
      entry && typeof entry === "object" && "startUtc" in entry
        ? (entry as { startUtc?: unknown }).startUtc
        : null;
    if (!isIsoMinute(startRaw)) {
      return { ok: false, message: "One of the times is not a valid slot." };
    }
    const startMs = Date.parse(startRaw);
    const startUtc = new Date(startMs).toISOString();
    if (seen.has(startUtc)) {
      return { ok: false, message: "The same time was added twice." };
    }
    seen.add(startUtc);
    const kept = keepIds?.has(startUtc) ?? false;
    if (!kept && (startMs < now - LIMITS.pastSlackMs || startMs > now + LIMITS.horizonMs)) {
      return { ok: false, message: "Times have to be between yesterday and the next six months." };
    }
    options.push({
      id: startUtc,
      startUtc,
      endUtc: new Date(startMs + slotMinutes * 60_000).toISOString(),
    });
  }
  options.sort((a, b) => (a.startUtc < b.startUtc ? -1 : a.startUtc > b.startUtc ? 1 : 0));
  return { ok: true, options };
}

export type CreateInput = {
  title: string;
  hostTimezone: string;
  slotMinutes: number;
  options: PollOption[];
};

export function parseCreateBody(
  body: unknown,
  now = Date.now(),
  keepIds?: ReadonlySet<string>,
): { ok: true; value: CreateInput } | { ok: false; message: string } {
  if (!body || typeof body !== "object")
    return { ok: false, message: "Check the poll details and try again." };
  const record = body as Record<string, unknown>;
  const title = cleanText(record.title, LIMITS.title);
  if (!title) return { ok: false, message: "Give the poll a name (80 characters max)." };
  if (typeof record.hostTimezone !== "string" || !isValidTimeZone(record.hostTimezone)) {
    return { ok: false, message: "Pick a valid timezone." };
  }
  if (!isSlotMinutes(record.slotMinutes)) {
    return {
      ok: false,
      message: "Slot length has to be a half-hour step, from 30 minutes to 6 hours.",
    };
  }
  const options = normalizeOptions(record.options, record.slotMinutes, now, keepIds);
  if (!options.ok) return options;
  return {
    ok: true,
    value: {
      title,
      hostTimezone: record.hostTimezone,
      slotMinutes: record.slotMinutes,
      options: options.options,
    },
  };
}

export function parseVoteBody(
  body: unknown,
  optionIds: ReadonlySet<string>,
):
  | { ok: true; name: string; editToken: string | null; votes: Record<string, VoteChoice> }
  | { ok: false; message: string } {
  if (!body || typeof body !== "object")
    return { ok: false, message: "Check your response and try again." };
  const record = body as Record<string, unknown>;
  const name = cleanText(record.name, LIMITS.name);
  if (!name) return { ok: false, message: "Enter your name (40 characters max)." };
  let editToken: string | null = null;
  if (record.editToken !== undefined && record.editToken !== null && record.editToken !== "") {
    if (typeof record.editToken !== "string" || !TOKEN_RE.test(record.editToken)) {
      return { ok: false, message: "This browser’s saved response could not be matched." };
    }
    editToken = record.editToken;
  }
  if (!Array.isArray(record.votes)) return { ok: false, message: "Pick the times that work." };
  if (record.votes.length > LIMITS.options) {
    return { ok: false, message: "Too many selections." };
  }
  const votes: Record<string, VoteChoice> = {};
  for (const entry of record.votes) {
    if (!entry || typeof entry !== "object")
      return { ok: false, message: "One of the selections is invalid." };
    const optionId = (entry as { optionId?: unknown }).optionId;
    const choice = (entry as { choice?: unknown }).choice;
    if (typeof optionId !== "string" || !optionIds.has(optionId)) {
      return { ok: false, message: "One of those times is no longer on the poll." };
    }
    if (!isVoteChoice(choice)) return { ok: false, message: "Each time is yes or if-need-be." };
    if (votes[optionId]) return { ok: false, message: "The same time was selected twice." };
    votes[optionId] = choice;
  }
  return { ok: true, name, editToken, votes };
}

export function addRangeToDays(
  days: DayDraft[],
  startMin: number,
  endMin: number,
  slotMinutes: number,
): DayDraft[] {
  return days.map((day) => {
    const next = new Set(day.starts);
    for (let cursor = startMin; cursor + slotMinutes <= endMin; cursor += slotMinutes) {
      next.add(cursor);
    }
    return { ...day, starts: [...next].sort((a, b) => a - b) };
  });
}

export function optionsFromDraft(
  days: DayDraft[],
  slotMinutes: number,
  timeZone: string,
): PollOption[] {
  const options: PollOption[] = [];
  const seen = new Set<string>();
  const ordered = [...days].sort((a, b) => (a.date < b.date ? -1 : 1));
  for (const day of ordered) {
    const starts = [...day.starts].sort((a, b) => a - b);
    let lastEnd = -1;
    for (const startMin of starts) {
      if (startMin < lastEnd) continue;
      const start = zonedMinutesToUtc(day.date, startMin, timeZone);
      const startUtc = start.toISOString();
      if (seen.has(startUtc)) continue;
      seen.add(startUtc);
      lastEnd = startMin + slotMinutes;
      options.push({
        id: startUtc,
        startUtc,
        endUtc: new Date(start.getTime() + slotMinutes * 60_000).toISOString(),
      });
    }
  }
  return options;
}

export function draftFromOptions(options: PollOption[], timeZone: string): DayDraft[] {
  const byDate = new Map<string, number[]>();
  for (const option of options) {
    const zoned = utcToZonedMinutes(option.startUtc, timeZone);
    const list = byDate.get(zoned.date) ?? [];
    list.push(zoned.minutes);
    byDate.set(zoned.date, list);
  }
  return [...byDate.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .map(([date, starts]) => ({ date, starts: [...new Set(starts)].sort((a, b) => a - b) }));
}

export function horizonIso(timeZone: string, now = new Date()): { today: string; last: string } {
  const today = todayIsoInZone(timeZone, now);
  return { today, last: addIsoDays(today, 180) };
}

export type OptionScore = { yes: number; maybe: number };

export function scoreOptions(
  participants: { votes: Record<string, VoteChoice> }[],
  optionIds: string[],
): { scores: Record<string, OptionScore>; bestIds: string[] } {
  const scores: Record<string, OptionScore> = {};
  for (const id of optionIds) scores[id] = { yes: 0, maybe: 0 };
  for (const participant of participants) {
    for (const [id, choice] of Object.entries(participant.votes)) {
      const row = scores[id];
      if (!row) continue;
      if (choice === "yes") row.yes += 1;
      else if (choice === "maybe") row.maybe += 1;
    }
  }
  let bestYes = -1;
  let bestMaybe = -1;
  for (const id of optionIds) {
    const row = scores[id];
    if (row.yes > bestYes || (row.yes === bestYes && row.maybe > bestMaybe)) {
      bestYes = row.yes;
      bestMaybe = row.maybe;
    }
  }
  const bestIds =
    bestYes <= 0 && bestMaybe <= 0
      ? []
      : optionIds.filter((id) => scores[id].yes === bestYes && scores[id].maybe === bestMaybe);
  return { scores, bestIds };
}
