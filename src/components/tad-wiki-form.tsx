import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  TAD_COMMENT_MAX,
  TAD_COUNTRIES,
  TAD_CRITERIA,
  TAD_GROUPS,
  TAD_REGIONS,
  TAD_ROADS,
  TAD_UNSUPERVISED_LABEL,
  emptyRatings,
  getOrCreateDeviceId,
  tadApiOrigin,
  type TadCountry,
  type TadRating,
  type TadRoad,
} from "@/lib/tad";
import { cn } from "@/lib/utils";

type Version = { id: string; labels: { DE: string; CH: string } };

function versionLabel(version: Version, country: TadCountry | ""): string {
  return country === "CH" ? version.labels.CH : version.labels.DE;
}

const selectClass =
  "mt-2 h-11 w-full rounded-md bg-surface px-3 text-fg shadow-[var(--shadow-border)] outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export function TadWikiForm() {
  const [versions, setVersions] = useState<Version[]>([
    { id: "tad-14.3.13", labels: { DE: "TAD 14.3.13", CH: "TAD 14.3.13" } },
  ]);
  const [versionId, setVersionId] = useState("tad-14.3.13");
  const [country, setCountry] = useState<TadCountry | "">("");
  const [region, setRegion] = useState("");
  const [road, setRoad] = useState<TadRoad | "">("");
  const [ratings, setRatings] = useState<Record<string, TadRating>>(emptyRatings);
  const [unsupervised, setUnsupervised] = useState<"ja" | "nein" | "">("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [missing, setMissing] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void fetch(`${tadApiOrigin()}/api/tad?op=config`)
      .then((response) => response.json())
      .then((config: { versions?: Version[] }) => {
        if (config.versions?.length) {
          setVersions(config.versions);
          setVersionId((current) =>
            config.versions!.some((item) => item.id === current) ? current : config.versions![0]!.id,
          );
        }
      })
      .catch(() => undefined);
  }, []);

  const regionOptions = country ? TAD_REGIONS[country] : [];
  const highlight = "rounded-md !outline-2 !outline-solid outline-offset-4 outline-danger";

  function scrollToField(id: string) {
    const target = document.getElementById(id);
    if (!target) return;
    const header = document.querySelector("header");
    const headerHeight = header ? header.getBoundingClientRect().height : 0;
    const top = target.getBoundingClientRect().top + window.scrollY - headerHeight - 24;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: Math.max(0, top), behavior: reduce ? "auto" : "smooth" });
    const focusable = target.matches("select, input, textarea, button")
      ? target
      : target.querySelector<HTMLElement>("select, button, input");
    focusable?.focus({ preventScroll: true });
  }

  function setScore(id: string, score: number | null) {
    setRatings((current) => ({ ...current, [id]: { ...current[id]!, score } }));
  }

  function setComment(id: string, comment: string) {
    setRatings((current) => ({
      ...current,
      [id]: { ...current[id]!, comment: comment.slice(0, TAD_COMMENT_MAX) },
    }));
  }

  async function submit() {
    setError("");
    setStatus("");
    const gaps: [string, boolean][] = [
      ["tad-country", !country],
      ["tad-region", !region],
      ["tad-road", !road],
      ["tad-unsupervised", unsupervised !== "ja" && unsupervised !== "nein"],
    ];
    const open = gaps.filter(([, gap]) => gap).map(([id]) => id);
    setMissing(open);
    if (open.length || !country || !road) {
      setError("Bitte Land, Region, überwiegend gefahrene Straßen und die Ja/Nein-Frage ausfüllen.");
      if (open[0]) scrollToField(open[0]);
      return;
    }
    setBusy(true);
    try {
      const response = await fetch(`${tadApiOrigin()}/api/tad`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          deviceId: getOrCreateDeviceId(),
          versionId,
          country,
          region,
          road,
          unsupervised,
          ratings,
        }),
      });
      const body = (await response.json().catch(() => ({}))) as { message?: string; updated?: boolean };
      if (!response.ok) throw new Error(body.message || "Die Stimme konnte nicht gespeichert werden.");
      setStatus(body.updated ? "Deine Stimme wurde aktualisiert." : "Danke, deine Stimme ist gespeichert.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Die Stimme konnte nicht gespeichert werden.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <section className="rounded-xl bg-surface p-5 shadow-[var(--shadow-border)]">
          <h2 className="font-display text-2xl text-fg">Version wählen</h2>
          <label className="mt-4 block text-sm text-muted" htmlFor="tad-version">
            TAD-Version
          </label>
          <select
            id="tad-version"
            className={selectClass}
            value={versionId}
            onChange={(event) => setVersionId(event.target.value)}
          >
            {versions.map((item) => (
              <option key={item.id} value={item.id}>
                {versionLabel(item, country)}
              </option>
            ))}
          </select>
      </section>

      <section className="rounded-xl bg-surface p-5 shadow-[var(--shadow-border)]">
          <h2 className="font-display text-2xl text-fg">Wo fährst du?</h2>
          <label className="mt-4 block text-sm text-muted" htmlFor="tad-country">
            Land
          </label>
          <select
            id="tad-country"
            aria-invalid={missing.includes("tad-country") || undefined}
            className={cn(selectClass, missing.includes("tad-country") && highlight)}
            value={country}
            onChange={(event) => {
              setCountry(event.target.value as TadCountry | "");
              setRegion("");
              setMissing((current) => current.filter((id) => id !== "tad-country" && id !== "tad-region"));
            }}
          >
            <option value="">Bitte wählen</option>
            {TAD_COUNTRIES.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
          <label className="mt-4 block text-sm text-muted" htmlFor="tad-region">
            {country === "CH" ? "Kanton" : "Bundesland"}
          </label>
          <select
            id="tad-region"
            aria-invalid={missing.includes("tad-region") || undefined}
            className={cn(selectClass, missing.includes("tad-region") && highlight)}
            value={region}
            disabled={!country}
            onChange={(event) => {
              setRegion(event.target.value);
              setMissing((current) => current.filter((id) => id !== "tad-region"));
            }}
          >
            <option value="">Bitte wählen</option>
            {regionOptions.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
          <fieldset
            id="tad-road"
            tabIndex={-1}
            aria-invalid={missing.includes("tad-road") || undefined}
            className={cn("mt-4 outline-none", missing.includes("tad-road") && highlight)}
          >
            <legend className="text-sm text-muted">Überwiegend fahre ich</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {TAD_ROADS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setRoad(item.id);
                    setMissing((current) => current.filter((id) => id !== "tad-road"));
                  }}
                  className={cn(
                    "inline-flex h-11 items-center rounded-md px-4 text-sm shadow-[var(--shadow-border)]",
                    road === item.id ? "bg-fg text-bg" : "bg-surface-2 text-fg",
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </fieldset>
      </section>

      <section className="flex scroll-mt-24 flex-col gap-8">
          <div>
            <h2 className="font-display text-2xl text-fg">Kriterien bewerten</h2>
            <p className="mt-2 text-sm text-muted">
              So sind die Bewertungen gedacht: 0 = vollständig unfähig, 8 = so gut wie ein Mensch, 9 = etwas
              besser als ein Mensch, 10 = deutlich besser als ein Mensch.
            </p>
            <p className="mt-2 text-sm text-muted">
              Was du zu selten erlebt hast, markierst du als "zu selten getestet".
            </p>
          </div>
          {TAD_GROUPS.map((group) => (
            <div key={group} className="border-t border-border pt-8">
              <div className="overflow-hidden rounded-xl bg-surface shadow-[var(--shadow-border)]">
              <h3 className="border-b border-border px-5 py-4 font-display text-2xl font-bold text-fg">{group}</h3>
              <ul className="divide-y divide-border">
                {TAD_CRITERIA.filter((item) => item.group === group).map((item) => {
                  const value = ratings[item.id] ?? { score: null, comment: "" };
                  return (
                    <li key={item.id} className="px-5 py-5">
                      <p className="font-medium text-fg">{item.text}</p>
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {Array.from({ length: 11 }, (_, score) => (
                          <button
                            key={score}
                            type="button"
                            onClick={() => setScore(item.id, score)}
                            className={cn(
                              "inline-flex size-9 items-center justify-center rounded-md font-mono text-xs tabular-nums shadow-[var(--shadow-border)]",
                              value.score === score ? "bg-accent text-accent-fg" : "bg-surface-2 text-fg",
                            )}
                            aria-pressed={value.score === score}
                            aria-label={`${item.text}: ${score}`}
                          >
                            {score}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => setScore(item.id, null)}
                          className={cn(
                            "inline-flex h-9 items-center rounded-md px-3 text-xs shadow-[var(--shadow-border)]",
                            value.score === null ? "bg-fg text-bg" : "bg-surface-2 text-muted",
                          )}
                        >
                          zu selten getestet
                        </button>
                      </div>
                      <label className="mt-3 block text-xs text-faint" htmlFor={`comment-${item.id}`}>
                        Kommentar (optional, höchstens {TAD_COMMENT_MAX} Zeichen)
                      </label>
                      <textarea
                        id={`comment-${item.id}`}
                        className="mt-1 min-h-20 w-full rounded-md bg-surface-2 px-3 py-2 text-sm text-fg shadow-[var(--shadow-border)]"
                        maxLength={TAD_COMMENT_MAX}
                        value={value.comment}
                        onChange={(event) => setComment(item.id, event.target.value)}
                      />
                    </li>
                  );
                })}
              </ul>
            </div>
            </div>
          ))}
          <div
            id="tad-unsupervised"
            tabIndex={-1}
            aria-invalid={missing.includes("tad-unsupervised") || undefined}
            className={cn(
              "rounded-xl bg-surface p-5 shadow-[var(--shadow-border)] outline-none",
              missing.includes("tad-unsupervised") && highlight,
            )}
          >
            <h3 className="font-display text-xl text-fg">{TAD_UNSUPERVISED_LABEL}</h3>
            <p className="mt-2 text-sm text-muted">
              Hältst du diese Version für bereit, ohne Aufsicht zu fahren? Das ist eine Ja/Nein-Frage,
              keine Note.
            </p>
            <div className="mt-4 flex gap-2">
              {(["ja", "nein"] as const).map((choice) => (
                <button
                  key={choice}
                  type="button"
                  onClick={() => {
                    setUnsupervised(choice);
                    setMissing((current) => current.filter((id) => id !== "tad-unsupervised"));
                  }}
                  className={cn(
                    "inline-flex h-11 min-w-20 items-center justify-center rounded-md px-4 text-sm shadow-[var(--shadow-border)]",
                    unsupervised === choice ? "bg-fg text-bg" : "bg-surface-2 text-fg",
                  )}
                >
                  {choice === "ja" ? "Ja" : "Nein"}
                </button>
              ))}
            </div>
          </div>
          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
          {status ? <p className="text-sm text-ok">{status}</p> : null}
          <div className="flex flex-wrap gap-3">
            <Button type="button" variant="accent" disabled={busy} onClick={() => void submit()}>
              Stimme speichern
            </Button>
          </div>
      </section>
    </div>
  );
}
