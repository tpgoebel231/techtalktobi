import { useMemo, useState } from "react";
import { LIMITS, addRangeToDays, horizonIso, type DayDraft } from "@/lib/doodle/model";
import {
  DAY_END_MIN,
  DAY_START_MIN,
  WEEKDAY_LABELS,
  civilLabel,
  formatMinutes,
  monthMatrix,
  slotChoiceLabel,
  slotChoices,
  slotsInRange,
} from "@/lib/doodle/time";

const fieldClass =
  "h-11 rounded-md bg-surface px-3 text-sm text-fg shadow-[var(--shadow-border)] outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

function timeChoices(includeEnd: boolean): number[] {
  const choices: number[] = [];
  for (let minute = DAY_START_MIN; minute <= DAY_END_MIN; minute += 30) choices.push(minute);
  if (includeEnd) choices.push(24 * 60);
  return choices;
}

export function TimeEditor({
  timeZone,
  slotMinutes,
  days,
  onSlotMinutes,
  onDays,
}: {
  timeZone: string;
  slotMinutes: number;
  days: DayDraft[];
  onSlotMinutes: (minutes: number) => void;
  onDays: (days: DayDraft[]) => void;
}) {
  const { today, last } = useMemo(() => horizonIso(timeZone), [timeZone]);
  const initial = days[0]?.date ?? today;
  const [cursor, setCursor] = useState(() => {
    const [year, month] = initial.split("-").map(Number);
    return { year, month };
  });
  const [startMin, setStartMin] = useState(9 * 60);
  const [endMin, setEndMin] = useState(12 * 60);
  const [notice, setNotice] = useState<string | null>(null);

  const monthLabel = new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }).format(new Date(Date.UTC(cursor.year, cursor.month - 1, 1)));
  const cells = monthMatrix(cursor.year, cursor.month);
  const cursorKey = cursor.year * 12 + cursor.month;
  const [todayYear, todayMonth] = today.split("-").map(Number);
  const [lastYear, lastMonth] = last.split("-").map(Number);
  const selected = new Set(days.map((day) => day.date));
  const slotCount = days.reduce((sum, day) => sum + day.starts.length, 0);
  const previewCount = slotsInRange(startMin, endMin, slotMinutes);

  function shiftMonth(delta: number) {
    const next = cursor.year * 12 + (cursor.month - 1) + delta;
    setCursor({ year: Math.floor(next / 12), month: (next % 12) + 1 });
  }

  function toggleDay(date: string) {
    setNotice(null);
    if (selected.has(date)) {
      onDays(days.filter((day) => day.date !== date));
      return;
    }
    if (days.length >= LIMITS.days) {
      setNotice(`You can offer up to ${LIMITS.days} days.`);
      return;
    }
    onDays([...days, { date, starts: [] }].sort((a, b) => (a.date < b.date ? -1 : 1)));
  }

  function addRange(rangeStart: number, rangeEnd: number) {
    setNotice(null);
    if (days.length === 0) {
      setNotice("Select one or more days first.");
      return;
    }
    if (slotsInRange(rangeStart, rangeEnd, slotMinutes) === 0) {
      setNotice("That range is shorter than one slot.");
      return;
    }
    const next = addRangeToDays(days, rangeStart, rangeEnd, slotMinutes);
    const total = next.reduce((sum, day) => sum + day.starts.length, 0);
    if (total > LIMITS.options) {
      setNotice(`Too many times (${LIMITS.options} max). Shorten the range or remove a day.`);
      return;
    }
    onDays(next);
  }

  function chooseLength(next: number) {
    setNotice(null);
    const trimmed = days.map((day) => {
      const starts = [...day.starts].sort((a, b) => a - b);
      const kept: number[] = [];
      let lastEnd = -1;
      for (const start of starts) {
        if (start < lastEnd) continue;
        kept.push(start);
        lastEnd = start + next;
      }
      return { ...day, starts: kept };
    });
    onSlotMinutes(next);
    onDays(trimmed);
  }

  function removeStart(date: string, start: number) {
    onDays(
      days.map((day) =>
        day.date === date ? { ...day, starts: day.starts.filter((value) => value !== start) } : day,
      ),
    );
  }

  return (
    <div className="space-y-8">
      <fieldset>
        <legend className="font-mono text-[11px] tracking-widest text-accent uppercase">
          Slot length
        </legend>
        <div className="mt-3 flex flex-wrap gap-2">
          {slotChoices().map((choice) => {
            const on = choice === slotMinutes;
            return (
              <button
                key={choice}
                type="button"
                aria-pressed={on}
                onClick={() => chooseLength(choice)}
                className={
                  on
                    ? "h-11 rounded-md bg-accent px-3 text-sm font-medium text-accent-fg"
                    : "h-11 rounded-md bg-surface px-3 text-sm text-fg shadow-[var(--shadow-border)]"
                }
              >
                {slotChoiceLabel(choice)}
              </button>
            );
          })}
        </div>
      </fieldset>

      <div>
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-display text-xl">Days</h2>
          <p className="font-mono text-[11px] text-faint">{slotCount} times</p>
        </div>
        <p className="mt-1 text-sm text-muted">
          Tap the days you want to offer. Starts from today.
        </p>
        <div className="mt-4 rounded-lg bg-surface p-3 shadow-[var(--shadow-border)] sm:p-4">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              className="h-11 px-2 text-sm text-muted disabled:opacity-40"
              onClick={() => shiftMonth(-1)}
              disabled={cursorKey <= todayYear * 12 + todayMonth}
            >
              Previous
            </button>
            <p className="font-medium">{monthLabel}</p>
            <button
              type="button"
              className="h-11 px-2 text-sm text-muted disabled:opacity-40"
              onClick={() => shiftMonth(1)}
              disabled={cursorKey >= lastYear * 12 + lastMonth}
            >
              Next
            </button>
          </div>
          <div className="mt-3 grid grid-cols-7 gap-1 text-center font-mono text-[10px] tracking-wide text-faint uppercase">
            {WEEKDAY_LABELS.map((label) => (
              <div key={label} className="py-1">
                {label}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {cells.map((date, index) => {
              if (!date) return <div key={`empty-${index}`} />;
              const disabled = date < today || date > last;
              const on = selected.has(date);
              return (
                <button
                  key={date}
                  type="button"
                  disabled={disabled}
                  aria-pressed={on}
                  aria-label={civilLabel(date, "long")}
                  onClick={() => toggleDay(date)}
                  className={
                    on
                      ? "h-11 rounded-md bg-accent text-sm font-medium text-accent-fg"
                      : disabled
                        ? "h-11 rounded-md text-sm text-faint/40"
                        : date === today
                          ? "h-11 rounded-md text-sm text-fg ring-1 ring-accent/70"
                          : "h-11 rounded-md text-sm text-fg hover:bg-surface-2"
                  }
                >
                  {Number(date.slice(8))}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div>
        <h2 className="font-display text-xl">Times</h2>
        <p className="mt-1 text-sm text-muted">
          Add a range. It is split into {slotChoiceLabel(slotMinutes).toLowerCase()} slots on every
          selected day. Remove any slot you don’t want.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {[
            { label: "Morning", start: 9 * 60, end: 12 * 60 },
            { label: "Afternoon", start: 13 * 60, end: 17 * 60 },
            { label: "Evening", start: 17 * 60, end: 21 * 60 },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              className="h-11 rounded-md bg-surface px-3 text-sm shadow-[var(--shadow-border)]"
              onClick={() => {
                setStartMin(preset.start);
                setEndMin(preset.end);
                addRange(preset.start, preset.end);
              }}
            >
              {preset.label}
            </button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="text-sm text-muted">
            From
            <select
              className={`${fieldClass} mt-1 block`}
              value={startMin}
              onChange={(event) => setStartMin(Number(event.target.value))}
            >
              {timeChoices(false).map((minute) => (
                <option key={minute} value={minute}>
                  {formatMinutes(minute)}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm text-muted">
            To
            <select
              className={`${fieldClass} mt-1 block`}
              value={endMin}
              onChange={(event) => setEndMin(Number(event.target.value))}
            >
              {timeChoices(true).map((minute) => (
                <option key={minute} value={minute}>
                  {formatMinutes(minute)}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="h-11 rounded-md bg-fg px-4 text-sm font-medium text-bg"
            onClick={() => addRange(startMin, endMin)}
          >
            Add these times
          </button>
        </div>
        <p className="mt-2 text-sm text-faint">
          {previewCount === 0
            ? "That range does not fit a full slot."
            : `Adds ${previewCount} ${previewCount === 1 ? "time" : "times"} on each selected day.`}
        </p>
        {notice ? (
          <p className="mt-2 text-sm text-danger" role="alert">
            {notice}
          </p>
        ) : null}

        <div className="mt-4 space-y-4">
          {days.map((day) => (
            <div key={day.date}>
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-medium">{civilLabel(day.date, "short")}</h3>
                <button
                  type="button"
                  className="h-9 px-1 text-xs text-muted underline-offset-2 hover:underline"
                  onClick={() => onDays(days.filter((item) => item.date !== day.date))}
                >
                  Remove day
                </button>
              </div>
              {day.starts.length === 0 ? (
                <p className="mt-1 text-sm text-faint">No times yet.</p>
              ) : (
                <ul className="mt-2 flex flex-wrap gap-2">
                  {day.starts.map((start) => (
                    <li key={start}>
                      <button
                        type="button"
                        className="inline-flex h-10 items-center gap-2 rounded-md bg-surface-2 px-3 text-sm"
                        aria-label={`Remove ${civilLabel(day.date, "long")} ${formatMinutes(start)}`}
                        onClick={() => removeStart(day.date, start)}
                      >
                        {formatMinutes(start)}–{formatMinutes(start + slotMinutes)}
                        <span aria-hidden className="text-muted">
                          ×
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
