import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  TAD_COMMENT_MAX,
  TAD_COUNTRIES,
  TAD_CRITERIA,
  TAD_GROUPS,
  TAD_RARE_FOOTNOTE,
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

type Results = {
  voteCount: number;
  unsupervised: {
    ja: number;
    nein: number;
    total: number;
    jaPercent: number | null;
    hidden: boolean;
  };
  criteria: { id: string; count: number; average: number | null }[];
};

type CommentPage = {
  items: { id: string; comment: string; country: string; region: string; road: string; updatedAt: string }[];
  nextOffset: number | null;
};

const selectClass =
  "mt-2 h-11 w-full rounded-md bg-surface px-3 text-fg shadow-[var(--shadow-border)] outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

async function apiGet<T>(path: string): Promise<T> {
  const response = await fetch(`${tadApiOrigin()}${path}`);
  const body = (await response.json().catch(() => ({}))) as T & { message?: string };
  if (!response.ok) throw new Error(body.message || "Die Bewertung konnte nicht geladen werden.");
  return body;
}

export function TadBewertung() {
  const [step, setStep] = useState(1);
  const [versions, setVersions] = useState<Version[]>([
    { id: "tad-14.3.13", labels: { DE: "TAD 14.3.13", CH: "TAD 14.3.13" } },
  ]);
  const [versionId, setVersionId] = useState("tad-14.3.13");
  const [country, setCountry] = useState<TadCountry | "">("");
  const [region, setRegion] = useState("");
  const [road, setRoad] = useState<TadRoad | "">("");
  const [ratings, setRatings] = useState<Record<string, TadRating>>(emptyRatings);
  const [unsupervised, setUnsupervised] = useState<"ja" | "nein" | "">("");
  const [drivesSelf, setDrivesSelf] = useState(false);
  const [status, setStatus] = useState<string>("");
  const [error, setError] = useState<string>("");
  const [busy, setBusy] = useState(false);

  const [filterVersion, setFilterVersion] = useState("tad-14.3.13");
  const [filterCountry, setFilterCountry] = useState<TadCountry | "">("");
  const [filterRegion, setFilterRegion] = useState("");
  const [filterRoad, setFilterRoad] = useState<TadRoad | "">("");
  const [results, setResults] = useState<Results | null>(null);
  const [resultsError, setResultsError] = useState("");
  const ratingRef = useRef<HTMLElement>(null);
  const prevStep = useRef(step);

  // When the rating (step 3) starts, bring the first criterion into view below the sticky header.
  useEffect(() => {
    const previous = prevStep.current;
    prevStep.current = step;
    if (step !== 3 || previous === 3) return;
    const frame = requestAnimationFrame(() => {
      const target = ratingRef.current;
      if (!target) return;
      const header = document.querySelector("header");
      const headerHeight = header ? header.getBoundingClientRect().height : 0;
      const top = target.getBoundingClientRect().top + window.scrollY - headerHeight - 16;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.scrollTo({ top: Math.max(0, top), behavior: reduce ? "auto" : "smooth" });
    });
    return () => cancelAnimationFrame(frame);
  }, [step]);

  useEffect(() => {
    void apiGet<{ versions: Version[] }>("/api/tad?op=config")
      .then((config) => {
        if (config.versions?.length) {
          setVersions(config.versions);
          setVersionId((current) =>
            config.versions.some((item) => item.id === current) ? current : config.versions[0]!.id,
          );
          setFilterVersion((current) =>
            config.versions.some((item) => item.id === current) ? current : config.versions[0]!.id,
          );
        }
      })
      .catch(() => {
        /* The form still works with the built-in first version. */
      });
  }, []);

  const resultQuery = useMemo(() => {
    const params = new URLSearchParams({ op: "results", version: filterVersion });
    if (filterCountry) params.set("country", filterCountry);
    if (filterRegion) params.set("region", filterRegion);
    if (filterRoad) params.set("road", filterRoad);
    return `/api/tad?${params.toString()}`;
  }, [filterVersion, filterCountry, filterRegion, filterRoad]);

  useEffect(() => {
    let cancelled = false;
    setResultsError("");
    void apiGet<Results>(resultQuery)
      .then((data) => {
        if (!cancelled) setResults(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setResults(null);
          setResultsError(err instanceof Error ? err.message : "Ergebnisse nicht verfügbar.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [resultQuery]);

  const regionOptions = country ? TAD_REGIONS[country] : [];
  const filterRegions = filterCountry ? TAD_REGIONS[filterCountry] : [];
  const canStep2 = Boolean(versionId);
  const canStep3 = Boolean(country && region && road);
  const canSubmit = canStep3 && (unsupervised === "ja" || unsupervised === "nein") && drivesSelf;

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
    if (!canSubmit || !country || !road) {
      setError("Bitte Version, Ort und die Ja/Nein-Frage ausfüllen.");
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
          drivesSelf: true,
          ratings,
        }),
      });
      const body = (await response.json().catch(() => ({}))) as { message?: string; updated?: boolean };
      if (!response.ok) throw new Error(body.message || "Die Stimme konnte nicht gespeichert werden.");
      setStatus(body.updated ? "Deine Stimme wurde aktualisiert." : "Danke, deine Stimme ist gespeichert.");
      const fresh = await apiGet<Results>(resultQuery);
      setResults(fresh);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Die Stimme konnte nicht gespeichert werden.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-12">
      <ol className="flex flex-wrap gap-2 text-sm">
        {[
          [1, "Version"],
          [2, "Wo du fährst"],
          [3, "Bewertung"],
        ].map(([n, label]) => (
          <li key={n}>
            <button
              type="button"
              onClick={() => setStep(Number(n))}
              className={cn(
                "inline-flex h-9 items-center rounded-full px-4 shadow-[var(--shadow-border)]",
                step === n ? "bg-fg text-bg" : "bg-surface text-muted",
              )}
            >
              {n}. {label}
            </button>
          </li>
        ))}
      </ol>

      {step === 1 ? (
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
          <div className="mt-6">
            <Button type="button" disabled={!canStep2} onClick={() => setStep(2)}>
              Weiter
            </Button>
          </div>
        </section>
      ) : null}

      {step === 2 ? (
        <section className="rounded-xl bg-surface p-5 shadow-[var(--shadow-border)]">
          <h2 className="font-display text-2xl text-fg">Wo fährst du?</h2>
          <label className="mt-4 block text-sm text-muted" htmlFor="tad-country">
            Land
          </label>
          <select
            id="tad-country"
            className={selectClass}
            value={country}
            onChange={(event) => {
              setCountry(event.target.value as TadCountry | "");
              setRegion("");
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
            className={selectClass}
            value={region}
            disabled={!country}
            onChange={(event) => setRegion(event.target.value)}
          >
            <option value="">Bitte wählen</option>
            {regionOptions.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
          <fieldset className="mt-4">
            <legend className="text-sm text-muted">Überwiegend fahre ich</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {TAD_ROADS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setRoad(item.id)}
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
          <div className="mt-6 flex flex-wrap gap-3">
            <Button type="button" variant="outline" onClick={() => setStep(1)}>
              Zurück
            </Button>
            <Button type="button" disabled={!canStep3} onClick={() => setStep(3)}>
              Weiter
            </Button>
          </div>
        </section>
      ) : null}

      {step === 3 ? (
        <section ref={ratingRef} className="flex scroll-mt-24 flex-col gap-8">
          <div>
            <h2 className="font-display text-2xl text-fg">Kriterien bewerten</h2>
            <p className="mt-2 text-sm text-muted">
              Skala 0 bis 10. 0 heißt sehr schwach, 10 heißt sehr gut. Was du nicht erlebt hast,
              markierst du als nicht getestet.
            </p>
          </div>
          {TAD_GROUPS.map((group) => (
            <div key={group} className="overflow-hidden rounded-xl bg-surface shadow-[var(--shadow-border)]">
              <h3 className="border-b border-border px-5 py-4 font-display text-xl text-fg">{group}</h3>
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
                          nicht getestet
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
          ))}
          <p className="text-sm text-muted">{TAD_RARE_FOOTNOTE}</p>
          <div className="rounded-xl bg-surface p-5 shadow-[var(--shadow-border)]">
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
                  onClick={() => setUnsupervised(choice)}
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
          <label className="flex items-start gap-3 rounded-xl bg-surface p-4 text-sm text-fg shadow-[var(--shadow-border)]">
            <input
              type="checkbox"
              className="mt-1 size-4 accent-accent"
              checked={drivesSelf}
              onChange={(event) => setDrivesSelf(event.target.checked)}
            />
            <span>Ich fahre diese Version selbst.</span>
          </label>
          {error ? <p className="text-sm text-danger">{error}</p> : null}
          {status ? <p className="text-sm text-ok">{status}</p> : null}
          <div className="flex flex-wrap gap-3">
            <Button type="button" variant="outline" onClick={() => setStep(2)}>
              Zurück
            </Button>
            <Button type="button" variant="accent" disabled={!canSubmit || busy} onClick={() => void submit()}>
              Stimme speichern
            </Button>
          </div>
        </section>
      ) : null}

      <section>
        <h2 className="font-display text-2xl text-fg">Ergebnisse</h2>
        <p className="mt-2 text-sm text-muted">
          Durchschnitte erscheinen erst ab drei Stimmen. Kommentare sind öffentlich und ungeprüft.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="text-sm text-muted">
            Version
            <select
              className={selectClass}
              value={filterVersion}
              onChange={(event) => setFilterVersion(event.target.value)}
            >
              {versions.map((item) => (
                <option key={item.id} value={item.id}>
                  {versionLabel(item, filterCountry)}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm text-muted">
            Land
            <select
              className={selectClass}
              value={filterCountry}
              onChange={(event) => {
                setFilterCountry(event.target.value as TadCountry | "");
                setFilterRegion("");
              }}
            >
              <option value="">Alle</option>
              {TAD_COUNTRIES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm text-muted">
            {filterCountry === "CH" ? "Kanton" : "Bundesland / Kanton"}
            <select
              className={selectClass}
              value={filterRegion}
              disabled={!filterCountry}
              onChange={(event) => setFilterRegion(event.target.value)}
            >
              <option value="">Alle</option>
              {filterRegions.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm text-muted">
            Überwiegend fahre ich
            <select
              className={selectClass}
              value={filterRoad}
              onChange={(event) => setFilterRoad(event.target.value as TadRoad | "")}
            >
              <option value="">Alle</option>
              {TAD_ROADS.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {resultsError ? <p className="mt-4 text-sm text-danger">{resultsError}</p> : null}
        {results ? (
          <div className="mt-6 flex flex-col gap-6">
            <p className="text-sm text-muted">
              {results.voteCount} {results.voteCount === 1 ? "Stimme" : "Stimmen"} in dieser Auswahl.
            </p>
            <div className="rounded-xl bg-surface p-5 shadow-[var(--shadow-border)]">
              <h3 className="font-medium text-fg">{TAD_UNSUPERVISED_LABEL}</h3>
              {results.unsupervised.hidden ? (
                <p className="mt-2 text-sm text-muted">
                  n = {results.unsupervised.total}, zu wenig Stimmen
                </p>
              ) : (
                <p className="mt-2 text-sm text-fg">
                  Ja: {results.unsupervised.jaPercent} Prozent ({results.unsupervised.ja} von{" "}
                  {results.unsupervised.total})
                </p>
              )}
            </div>
            {TAD_GROUPS.map((group) => (
              <div key={group} className="overflow-hidden rounded-xl bg-surface shadow-[var(--shadow-border)]">
                <h3 className="border-b border-border px-5 py-4 font-display text-xl text-fg">{group}</h3>
                <ul className="divide-y divide-border">
                  {TAD_CRITERIA.filter((item) => item.group === group).map((item) => {
                    const stat = results.criteria.find((row) => row.id === item.id);
                    return (
                      <li key={item.id} className="px-5 py-5">
                        <p className="font-medium text-fg">{item.text}</p>
                        <p className="mt-2 font-mono text-sm text-muted tabular-nums">
                          {stat?.average == null
                            ? `n = ${stat?.count ?? 0}, zu wenig Stimmen`
                            : `${stat.average.toFixed(1)} / 10 · n = ${stat.count}`}
                        </p>
                        <CriterionComments
                          criterionId={item.id}
                          version={filterVersion}
                          country={filterCountry}
                          region={filterRegion}
                          road={filterRoad}
                        />
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
            <p className="text-sm text-muted">{TAD_RARE_FOOTNOTE}</p>
          </div>
        ) : null}
      </section>
    </div>
  );
}

function CriterionComments({
  criterionId,
  version,
  country,
  region,
  road,
}: {
  criterionId: string;
  version: string;
  country: string;
  region: string;
  road: string;
}) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState<CommentPage | null>(null);
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    setPage(null);
    setOffset(0);
    setOpen(false);
  }, [criterionId, version, country, region, road]);

  useEffect(() => {
    if (!open) return;
    const params = new URLSearchParams({
      op: "comments",
      version,
      criterion: criterionId,
      offset: String(offset),
    });
    if (country) params.set("country", country);
    if (region) params.set("region", region);
    if (road) params.set("road", road);
    void apiGet<CommentPage>(`/api/tad?${params.toString()}`)
      .then((data) => {
        setPage((current) =>
          offset === 0 || !current
            ? data
            : { items: [...current.items, ...data.items], nextOffset: data.nextOffset },
        );
      })
      .catch(() => setPage({ items: [], nextOffset: null }));
  }, [open, offset, criterionId, version, country, region, road]);

  return (
    <div className="mt-3">
      <button
        type="button"
        className="text-sm text-accent"
        onClick={() => setOpen((value) => !value)}
      >
        {open ? "Kommentare ausblenden" : "Kommentare zeigen"}
      </button>
      {open && page ? (
        <ul className="mt-3 flex flex-col gap-3">
          {page.items.length === 0 ? (
            <li className="text-sm text-muted">Noch keine Kommentare.</li>
          ) : (
            page.items.map((item) => (
              <li key={item.id} className="rounded-md bg-surface-2 px-3 py-2">
                <p className="whitespace-pre-wrap text-sm text-fg">{item.comment}</p>
                <p className="mt-1 font-mono text-[11px] text-faint">
                  {item.region} · {item.road}
                </p>
              </li>
            ))
          )}
          {page.nextOffset != null ? (
            <li>
              <button
                type="button"
                className="text-sm text-accent"
                onClick={() => setOffset(page.nextOffset ?? 0)}
              >
                Weitere Kommentare
              </button>
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}
