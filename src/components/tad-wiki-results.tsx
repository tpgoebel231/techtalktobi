import { useEffect, useMemo, useRef, useState } from "react";
import {
  TAD_COUNTRIES,
  TAD_CRITERIA,
  TAD_GROUPS,
  TAD_REGIONS,
  TAD_ROADS,
  TAD_UNSUPERVISED_LABEL,
  tadApiOrigin,
  type TadCountry,
  type TadRoad,
} from "@/lib/tad";
import { cn } from "@/lib/utils";

type Version = { id: string; labels: { DE: string; CH: string } };
type Results = {
  voteCount: number;
  unsupervised: { ja: number; nein: number; total: number; jaPercent: number | null; hidden: boolean };
  criteria: { id: string; count: number; average: number | null; stdev: number | null }[];
};
type CommentItem = {
  id: string;
  comment: string;
  country: string;
  region: string;
  road: string;
  updatedAt: string;
};

const selectClass =
  "mt-2 h-11 w-full rounded-md bg-surface px-3 text-fg shadow-[var(--shadow-border)] outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

async function apiGet<T>(path: string): Promise<T> {
  const response = await fetch(`${tadApiOrigin()}${path}`);
  const body = (await response.json().catch(() => ({}))) as T & { message?: string };
  if (!response.ok) throw new Error(body.message || "Die Bewertung konnte nicht geladen werden.");
  return body;
}

function versionLabel(version: Version, country: TadCountry | ""): string {
  return country === "CH" ? version.labels.CH : version.labels.DE;
}

function barColor(mean: number): string {
  if (mean < 4) return "bg-danger";
  if (mean < 7) return "bg-accent";
  return "bg-ok";
}

export function TadWikiResults() {
  const [versions, setVersions] = useState<Version[]>([
    { id: "tad-14.3.13", labels: { DE: "TAD 14.3.13", CH: "TAD 14.3.13" } },
  ]);
  const [filterVersion, setFilterVersion] = useState("tad-14.3.13");
  const [filterCountry, setFilterCountry] = useState<TadCountry | "">("");
  const [filterRegion, setFilterRegion] = useState("");
  const [filterRoad, setFilterRoad] = useState<TadRoad | "">("");
  const [results, setResults] = useState<Results | null>(null);
  const [resultsError, setResultsError] = useState("");

  useEffect(() => {
    void apiGet<{ versions: Version[] }>("/api/tad?op=config")
      .then((config) => {
        if (config.versions?.length) {
          setVersions(config.versions);
          setFilterVersion((current) =>
            config.versions.some((item) => item.id === current) ? current : config.versions[0]!.id,
          );
        }
      })
      .catch(() => undefined);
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

  return (
    <div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm text-muted">
          Version
          <select className={selectClass} value={filterVersion} onChange={(event) => setFilterVersion(event.target.value)}>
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
          {filterCountry === "DE" ? "Bundesland" : filterCountry === "CH" ? "Kanton" : "Bundesland / Kanton"}
          <select
            className={selectClass}
            value={filterRegion}
            onChange={(event) => {
              const region = event.target.value;
              setFilterRegion(region);
              if (!region) return;
              const country = (Object.keys(TAD_REGIONS) as TadCountry[]).find((id) =>
                TAD_REGIONS[id].includes(region),
              );
              if (country) setFilterCountry(country);
            }}
          >
            <option value="">Alle</option>
            {filterCountry ? (
              TAD_REGIONS[filterCountry].map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))
            ) : (
              <>
                <optgroup label="Deutschland">
                  {TAD_REGIONS.DE.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Schweiz">
                  {TAD_REGIONS.CH.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </optgroup>
              </>
            )}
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
            <h2 className="font-medium text-fg">{TAD_UNSUPERVISED_LABEL}</h2>
            {results.unsupervised.hidden ? (
              <p className="mt-2 text-sm text-muted">n = {results.unsupervised.total}, zu wenig Stimmen</p>
            ) : (
              <p className="mt-2 text-sm text-fg">
                Ja: {results.unsupervised.jaPercent} Prozent ({results.unsupervised.ja} von {results.unsupervised.total})
              </p>
            )}
          </div>
          {TAD_GROUPS.map((group) => (
            <div key={group} className="border-t border-border pt-8">
              <div className="overflow-hidden rounded-xl bg-surface shadow-[var(--shadow-border)]">
              <h2 className="border-b border-border px-4 py-4 font-display text-2xl font-bold text-fg sm:px-5">{group}</h2>
              <ul className="divide-y divide-border">
                {TAD_CRITERIA.filter((item) => item.group === group).map((item) => {
                  const stat = results.criteria.find((row) => row.id === item.id);
                  return (
                    <li key={item.id} className="px-4 py-5 sm:px-5">
                      <p className="font-medium text-fg">{item.text}</p>
                      {stat?.average == null ? (
                        <p className="mt-2 font-mono text-sm text-muted tabular-nums">
                          n = {stat?.count ?? 0}, zu wenig Stimmen
                        </p>
                      ) : (
                        <ScoreBar average={stat.average} stdev={stat.stdev ?? 0} count={stat.count} />
                      )}
                      <CommentsButton
                        criterionId={item.id}
                        title={item.text}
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
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function ScoreBar({ average, stdev, count }: { average: number; stdev: number; count: number }) {
  const left = Math.max(0, average - stdev);
  const right = Math.min(10, average + stdev);
  return (
    <div className="mt-3">
      <div className="relative h-3 rounded-full bg-surface-2">
        <div
          className={cn("absolute top-0 h-3 rounded-full opacity-40", barColor(average))}
          style={{ left: `${left * 10}%`, width: `${Math.max(2, (right - left) * 10)}%` }}
        />
        <div
          className={cn("absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full", barColor(average))}
          style={{ left: `${average * 10}%` }}
        />
      </div>
      <p className="mt-2 font-mono text-sm text-muted tabular-nums">
        {average.toFixed(1)} / 10 · SD {stdev.toFixed(1)} · n = {count}
      </p>
    </div>
  );
}

function CommentsButton({
  criterionId,
  title,
  version,
  country,
  region,
  road,
}: {
  criterionId: string;
  title: string;
  version: string;
  country: string;
  region: string;
  road: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-3">
      <button type="button" className="text-sm text-accent" onClick={() => setOpen(true)}>
        Kommentare
      </button>
      {open ? (
        <CommentsDialog
          criterionId={criterionId}
          title={title}
          version={version}
          country={country}
          region={region}
          road={road}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </div>
  );
}

function CommentsDialog({
  criterionId,
  title,
  version,
  country,
  region,
  road,
  onClose,
}: {
  criterionId: string;
  title: string;
  version: string;
  country: string;
  region: string;
  road: string;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const [items, setItems] = useState<CommentItem[] | null>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== "Tab" || !dialogRef.current) return;
      const focusable = [...dialogRef.current.querySelectorAll<HTMLElement>("button, [href], textarea, input, select")];
      if (focusable.length === 0) return;
      const first = focusable[0]!;
      const last = focusable[focusable.length - 1]!;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      previous?.focus();
    };
  }, [onClose]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const collected: CommentItem[] = [];
      let offset = 0;
      for (;;) {
        const params = new URLSearchParams({
          op: "comments",
          version,
          criterion: criterionId,
          offset: String(offset),
        });
        if (country) params.set("country", country);
        if (region) params.set("region", region);
        if (road) params.set("road", road);
        const page = await apiGet<{ items: CommentItem[]; nextOffset: number | null }>(`/api/tad?${params.toString()}`);
        collected.push(...page.items);
        if (page.nextOffset == null) break;
        offset = page.nextOffset;
      }
      if (!cancelled) setItems(collected);
    }
    void load().catch(() => {
      if (!cancelled) setItems([]);
    });
    return () => {
      cancelled = true;
    };
  }, [criterionId, version, country, region, road]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-3 sm:items-center">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tad-comments-title"
        className="max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-xl bg-surface p-5 shadow-[var(--shadow-border)]"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="tad-comments-title" className="font-display text-xl text-fg">
            Kommentare
          </h2>
          <button ref={closeRef} type="button" className="text-sm text-accent" onClick={onClose}>
            Schließen
          </button>
        </div>
        <p className="mt-2 text-sm text-muted">{title}</p>
        {items == null ? <p className="mt-4 text-sm text-muted">Kommentare werden geladen.</p> : null}
        {items && items.length === 0 ? <p className="mt-4 text-sm text-muted">Noch keine Kommentare.</p> : null}
        {items && items.length > 0 ? (
          <ul className="mt-4 flex flex-col gap-3">
            {items.map((item) => (
              <li key={item.id} className="rounded-md bg-surface-2 px-3 py-2">
                <p className="whitespace-pre-wrap text-sm text-fg">{item.comment}</p>
                <p className="mt-1 font-mono text-[11px] text-faint">
                  {item.region} · {item.road}
                </p>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
