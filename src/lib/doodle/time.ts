/** Civil-time helpers shared by the poll editor and the server. No Node APIs. */

export const SLOT_MINUTES_MIN = 30;
export const SLOT_MINUTES_MAX = 360;

export const DAY_START_MIN = 6 * 60;
export const DAY_END_MIN = 22 * 60;

export const WEEKDAY_LABELS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"] as const;

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isSlotMinutes(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= SLOT_MINUTES_MIN &&
    value <= SLOT_MINUTES_MAX &&
    value % 30 === 0
  );
}

export function isValidTimeZone(timeZone: string): boolean {
  if (!timeZone || timeZone.length > 80) return false;
  try {
    Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

export function todayIsoInZone(timeZone: string, now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function addIsoDays(iso: string, days: number): string {
  const match = DATE_RE.exec(iso);
  if (!match) throw new Error("bad date");
  const utc = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + days));
  return utc.toISOString().slice(0, 10);
}

type ZonedParts = { year: number; month: number; day: number; hour: number; minute: number };

export function zonedParts(date: Date, timeZone: string): ZonedParts {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  const bag: Record<string, string> = {};
  for (const part of dtf.formatToParts(date)) {
    if (part.type !== "literal") bag[part.type] = part.value;
  }
  // Some ICU builds report midnight as hour 24.
  const hour = Number(bag.hour) % 24;
  return {
    year: Number(bag.year),
    month: Number(bag.month),
    day: Number(bag.day),
    hour,
    minute: Number(bag.minute),
  };
}

function offsetMs(utc: Date, timeZone: string): number {
  const parts = zonedParts(utc, timeZone);
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, 0);
  return asUtc - utc.getTime();
}

/** Civil date + minutes-from-midnight in `timeZone` → UTC. Two passes settle DST. */
export function zonedMinutesToUtc(isoDate: string, minutes: number, timeZone: string): Date {
  const match = DATE_RE.exec(isoDate);
  if (!match) throw new Error("bad date");
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  const civil = Date.UTC(year, month - 1, day, hour, minute, 0);
  const first = new Date(civil - offsetMs(new Date(civil), timeZone));
  return new Date(civil - offsetMs(first, timeZone));
}

export function utcToZonedMinutes(
  iso: string,
  timeZone: string,
): { date: string; minutes: number } {
  const parts = zonedParts(new Date(iso), timeZone);
  const date = `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
  return { date, minutes: parts.hour * 60 + parts.minute };
}

export function formatMinutes(minutes: number): string {
  if (minutes === 24 * 60) return "24:00";
  const normalized = ((minutes % (24 * 60)) + 24 * 60) % (24 * 60);
  const hour = Math.floor(normalized / 60);
  const minute = normalized % 60;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

export function slotsInRange(startMin: number, endMin: number, slotMinutes: number): number {
  if (endMin <= startMin || slotMinutes <= 0) return 0;
  let count = 0;
  for (let cursor = startMin; cursor + slotMinutes <= endMin; cursor += slotMinutes) count += 1;
  return count;
}

export function monthMatrix(year: number, month: number): (string | null)[] {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const lead = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells: (string | null)[] = [];
  for (let i = 0; i < lead; i += 1) cells.push(null);
  for (let day = 1; day <= days; day += 1) {
    cells.push(`${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`);
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export function civilLabel(isoDate: string, style: "long" | "short"): string {
  const match = DATE_RE.exec(isoDate);
  if (!match) return isoDate;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    weekday: style === "long" ? "long" : "short",
    month: style === "long" ? "long" : "short",
    day: "numeric",
    year: style === "long" ? "numeric" : undefined,
  }).format(date);
}

export function formatInstant(
  iso: string,
  timeZone: string,
): { dayKey: string; dayLabel: string; timeLabel: string } {
  const start = new Date(iso);
  const dayKey = todayIsoInZone(timeZone, start);
  const dayLabel = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(start);
  const timeLabel = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  }).format(start);
  return { dayKey, dayLabel, timeLabel };
}

export function formatRange(startIso: string, endIso: string, timeZone: string): string {
  const time = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  });
  return `${time.format(new Date(startIso))}–${time.format(new Date(endIso))}`;
}

export function timeZoneCaption(timeZone: string, now = new Date()): string {
  const short = new Intl.DateTimeFormat("en-US", { timeZone, timeZoneName: "short" })
    .formatToParts(now)
    .find((part) => part.type === "timeZoneName")?.value;
  const name = timeZone.replace(/_/g, " ");
  return short ? `${name} (${short})` : name;
}

export function slotChoices(): number[] {
  const choices: number[] = [];
  for (let minutes = SLOT_MINUTES_MIN; minutes <= 240; minutes += 30) choices.push(minutes);
  choices.push(300, 360);
  return choices;
}

export function slotChoiceLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = minutes / 60;
  if (Number.isInteger(hours)) return hours === 1 ? "1 hour" : `${hours} hours`;
  return `${hours} hours`;
}
