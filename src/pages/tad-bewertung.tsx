import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Container } from "@/components/container";
import { Button } from "@/components/ui/button";
import {
  TAD_COMMENT_MAX,
  TAD_COUNTRIES,
  TAD_CRITERIA,
  TAD_DEFAULT_VERSION,
  TAD_FOOTNOTE_RARE,
  TAD_GROUPS,
  TAD_MIN_VOTES,
  TAD_REGIONS,
  TAD_ROAD_TYPES,
  type TadCountry,
  type TadRoadType,
} from "@/data/tad-catalog";
import {
  fetchTadComments,
  fetchTadConfig,
  fetchTadResults,
  submitTadVote,
  tadDeviceId,
  type TadResults,
  type TadVersion,
} from "@/lib/tad-api";
import { cn } from "@/lib/utils";

type RatingDraft = { score: number | null; skipped: boolean; comment: string };

const selectClass =
  "mt-2 h-11 w-full rounded-md bg-surface px-3 text-sm text-fg shadow-[var(--shadow-border)] outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

function emptyRatings(): Record<string, RatingDraft> {
  return Object.fromEntries(
    TAD_CRITERIA.map((item) => [item.id, { score: null, skipped: false, comment: "" }]),
  );
}

export function TadBewertungPage() {
  const [tab, setTab] = useState<"vote" | "results">("vote");
  const [step, setStep] = useState(1);
  const [versions, setVersions] = useState<TadVersion[]>([TAD_DEFAULT_VERSION]);
  const [versionId, setVersionId] = useState(TAD_DEFAULT_VERSION.id);
  const [country, setCountry] = useState<TadCountry | "">("");
  const [region, setRegion] = useState("");
  const [roadType, setRoadType] = useState<TadRoadType | "">("");
  const [ratings, setRatings] = useState<Record<string, RatingDraft>>(emptyRatings);
  const [unsupervised, setUnsupervised] = useState<"ja" | "nein" | "">("");
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [filterCountry, setFilterCountry] = useState("");
  const [filterRegion, setFilterRegion] = useState("");
  const [filterRoad, setFilterRoad] = useState("");
  const [results, setResults] = useState<TadResults | null>(null);
  const [resultsError, setResultsError] = useState<string | null>(null);

  useEffect(() => {
    void fetchTadConfig()
      .then((config) => {
        setVersions(config.versions);
        setVersionId((current) =>
          config.versions.some((item) => item.id === current) ? current : config.versions[0]!.id,
        );
      })
      .catch(() => {
        /* The default version stays visible if the API is briefly unreachable. */
      });
  }, []);

  useEffect(() => {
    if (tab !== "results") return;
    setResultsError(null);
    void fetchTadResults({
      version: versionId,
      country: filterCountry || undefined,
      region: filterRegion || undefined,
      road: filterRoad || undefined,
    })
      .then(setResults)
      .catch((err: unknown) => {
        setResults(null);
        setResultsError(err instanceof Error ? err.message : "Ergebnisse konnten nicht geladen werden.");
      });
  }, [tab, versionId, filterCountry, filterRegion, filterRoad]);

  const regions = country ? TAD_REGIONS[country] : [];
  const filterRegions =
    filterCountry === "DE" || filterCountry === "CH" ? TAD_REGIONS[filterCountry] : [];

  async function submit() {
    setError(null);
    setStatus(null);
    if (!country || !region || !roadType) {
      setError("Bitte zuerst Land, Region und Straßenart wählen.");
      setStep(2);
      return;
    }
    setSaving(true);
    try {
      const result = await submitTadVote({
        deviceId: tadDeviceId(),
        versionId,
        country,
        region,
        roadType,
        unsupervised: unsupervised || null,
        ratings: TAD_CRITERIA.map((item) => {
          const row = ratings[item.id]!;
          return {
            criterionId: item.id,
            score: row.skipped ? null : row.score,
            skipped: row.skipped || row.score == null,
            comment: row.comment,
          };
        }),
      });
      setStatus(
        result.updated
          ? "Deine Bewertung für diese Version wurde aktualisiert."
          : "Danke. Deine Bewertung ist gespeichert.",
      );
      setTab("results");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Speichern hat nicht geklappt.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <article>
      <Container className="py-10 sm:py-16">
        <p className="font-mono text-[11px] tracking-widest text-accent uppercase">
          Tesla Assisted Driving
        </p>
        <h1 className="mt-3 max-w-3xl font-display text-4xl leading-tight text-fg sm:text-6xl">
          TAD-Bewertung
        </h1>
        <p className="mt-4 max-w-2xl text-lg text-muted">
          Wie gut meistert Tesla Assisted Driving typische Fahrsituationen? Diese Seite ist für
          Fahrerinnen und Fahrer in Deutschland und der Schweiz. TAD ist ein überwachtes
          Fahrerassistenzsystem der Stufe 2. Du bleibst Fahrer.
        </p>
        <p className="mt-3 max-w-2xl text-sm text-muted">
          Eine Stimme pro Gerät und Softwareversion. Du kannst deine Angaben später auf demselben
          Gerät ändern. Es gibt kein Konto.
        </p>
        <div className="mt-8 flex flex-wrap gap-2">
          <TabButton active={tab === "vote"} onClick={() => setTab("vote")}>
            Bewerten
          </TabButton>
          <TabButton active={tab === "results"} onClick={() => setTab("results")}>
            Ergebnisse
          </TabButton>
        </div>
      </Container>

      {status ? (
        <Container className="pb-4">
          <p className="rounded-xl bg-surface px-4 py-3 text-sm text-ok shadow-[var(--shadow-border)]">
            {status}
          </p>
        </Container>
      ) : null}

      {tab === "vote" ? (
        <Container className="pb-16">
          <ol className="mb-8 flex flex-wrap gap-2 text-sm text-muted">
            {[1, 2, 3].map((n) => (
              <li key={n}>
                <button
                  type="button"
                  onClick={() => setStep(n)}
                  className={cn(
                    "inline-flex h-9 items-center rounded-full px-4 shadow-[var(--shadow-border)]",
                    step === n ? "bg-fg text-bg" : "bg-surface text-muted",
                  )}
                >
                  Schritt {n}
                </button>
              </li>
            ))}
          </ol>

          {step === 1 ? (
            <section className="rounded-xl bg-surface p-5 shadow-[var(--shadow-border)] sm:p-6">
              <h2 className="font-display text-2xl text-fg">Softwareversion</h2>
              <label className="mt-4 block text-sm text-muted" htmlFor="tad-version">
                Welche Version fährst du?
              </label>
              <select
                id="tad-version"
                className={selectClass}
                value={versionId}
                onChange={(event) => setVersionId(event.target.value)}
              >
                {versions.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
              <div className="mt-6">
                <Button type="button" onClick={() => setStep(2)}>
                  Weiter
                </Button>
              </div>
            </section>
          ) : null}

          {step === 2 ? (
            <section className="rounded-xl bg-surface p-5 shadow-[var(--shadow-border)] sm:p-6">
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
                {regions.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
              <fieldset className="mt-4">
                <legend className="text-sm text-muted">Wo fährst du hauptsächlich?</legend>
                <div className="mt-2 flex flex-wrap gap-2">
                  {TAD_ROAD_TYPES.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setRoadType(item.id)}
                      className={cn(
                        "inline-flex h-11 items-center rounded-md px-4 text-sm shadow-[var(--shadow-border)]",
                        roadType === item.id ? "bg-fg text-bg" : "bg-surface-2 text-fg",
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
                <Button
                  type="button"
                  onClick={() => setStep(3)}
                  disabled={!country || !region || !roadType}
                >
                  Weiter
                </Button>
              </div>
            </section>
          ) : null}

          {step === 3 ? (
            <section>
              <h2 className="font-display text-2xl text-fg">Kriterien</h2>
              <p className="mt-2 text-sm text-muted">
                Skala 0 bis 10. 0 heißt schlecht, 10 heißt sehr gut. Was du nicht gefahren bist,
                kannst du überspringen.
              </p>
              {TAD_GROUPS.map((group) => (
                <div key={group} className="mt-8">
                  <h3 className="font-display text-xl text-fg">{group}</h3>
                  <ul className="mt-4 divide-y divide-border overflow-hidden rounded-xl bg-surface shadow-[var(--shadow-border)]">
                    {TAD_CRITERIA.filter((item) => item.group === group).map((item) => {
                      const row = ratings[item.id]!;
                      return (
                        <li key={item.id} className="px-4 py-5 sm:px-5">
                          <p className="font-medium text-fg">{item.label}</p>
                          <div className="mt-3 flex flex-wrap gap-1.5">
                            {Array.from({ length: 11 }, (_, score) => (
                              <button
                                key={score}
                                type="button"
                                aria-pressed={!row.skipped && row.score === score}
                                onClick={() =>
                                  setRatings((current) => ({
                                    ...current,
                                    [item.id]: { ...current[item.id]!, score, skipped: false },
                                  }))
                                }
                                className={cn(
                                  "inline-flex size-9 items-center justify-center rounded-md font-mono text-xs tabular-nums shadow-[var(--shadow-border)]",
                                  !row.skipped && row.score === score
                                    ? "bg-accent text-accent-fg"
                                    : "bg-surface-2 text-fg",
                                )}
                              >
                                {score}
                              </button>
                            ))}
                            <button
                              type="button"
                              aria-pressed={row.skipped}
                              onClick={() =>
                                setRatings((current) => ({
                                  ...current,
                                  [item.id]: { ...current[item.id]!, score: null, skipped: true },
                                }))
                              }
                              className={cn(
                                "inline-flex h-9 items-center rounded-md px-3 text-xs shadow-[var(--shadow-border)]",
                                row.skipped ? "bg-fg text-bg" : "bg-surface-2 text-muted",
                              )}
                            >
                              nicht getestet
                            </button>
                          </div>
                          <label className="mt-3 block text-xs text-faint" htmlFor={`c-${item.id}`}>
                            Kommentar, optional, höchstens {TAD_COMMENT_MAX} Zeichen
                          </label>
                          <textarea
                            id={`c-${item.id}`}
                            maxLength={TAD_COMMENT_MAX}
                            rows={2}
                            value={row.comment}
                            onChange={(event) =>
                              setRatings((current) => ({
                                ...current,
                                [item.id]: { ...current[item.id]!, comment: event.target.value },
                              }))
                            }
                            className="mt-1 w-full rounded-md bg-surface-2 px-3 py-2 text-sm text-fg shadow-[var(--shadow-border)] outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                          />
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
              <p className="mt-4 text-sm text-muted">{TAD_FOOTNOTE_RARE}</p>

              <div className="mt-8 rounded-xl bg-surface p-5 shadow-[var(--shadow-border)]">
                <h3 className="font-display text-xl text-fg">READY FOR UNSUPERVISED?</h3>
                <p className="mt-2 text-sm text-muted">
                  Hältst du diese Version für Fahrten ohne ständige Überwachung bereit? Das ist eine
                  persönliche Einschätzung, keine Freigabe.
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {(["ja", "nein"] as const).map((value) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setUnsupervised(value)}
                      className={cn(
                        "inline-flex h-11 min-w-20 items-center justify-center rounded-md px-4 text-sm shadow-[var(--shadow-border)]",
                        unsupervised === value ? "bg-fg text-bg" : "bg-surface-2 text-fg",
                      )}
                    >
                      {value === "ja" ? "Ja" : "Nein"}
                    </button>
                  ))}
                </div>
              </div>

              {error ? <p className="mt-4 text-sm text-danger">{error}</p> : null}

              <div className="mt-6 flex flex-wrap gap-3">
                <Button type="button" variant="outline" onClick={() => setStep(2)}>
                  Zurück
                </Button>
                <Button type="button" variant="accent" onClick={() => void submit()} disabled={saving}>
                  {saving ? "Speichern…" : "Bewertung senden"}
                </Button>
              </div>
            </section>
          ) : null}
        </Container>
      ) : (
        <ResultsPanel
          versions={versions}
          versionId={versionId}
          onVersion={setVersionId}
          country={filterCountry}
          region={filterRegion}
          road={filterRoad}
          regions={filterRegions}
          onCountry={(value) => {
            setFilterCountry(value);
            setFilterRegion("");
          }}
          onRegion={setFilterRegion}
          onRoad={setFilterRoad}
          results={results}
          error={resultsError}
        />
      )}

      <Container className="border-t border-border py-10">
        <p className="text-sm text-muted">
          Zurück zur Übersicht{" "}
          <Link
            to="/$locale/research/topics/$topic"
            params={{ locale: "de", topic: "autonomous-driving" }}
            className="text-accent no-underline hover:underline"
          >
            Autonomes Fahren
          </Link>
          .
        </p>
      </Container>
    </article>
  );
}

function voteCountLabel(n: number) {
  return n === 1 ? "1 Stimme" : `${n} Stimmen`;
}

function ratingCountLabel(n: number) {
  return n === 1 ? "1 Bewertung" : `${n} Bewertungen`;
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex h-11 items-center rounded-full px-5 text-sm shadow-[var(--shadow-border)]",
        active ? "bg-fg text-bg" : "bg-surface text-muted",
      )}
    >
      {children}
    </button>
  );
}

function ResultsPanel({
  versions,
  versionId,
  onVersion,
  country,
  region,
  road,
  regions,
  onCountry,
  onRegion,
  onRoad,
  results,
  error,
}: {
  versions: TadVersion[];
  versionId: string;
  onVersion: (value: string) => void;
  country: string;
  region: string;
  road: string;
  regions: readonly string[];
  onCountry: (value: string) => void;
  onRegion: (value: string) => void;
  onRoad: (value: string) => void;
  results: TadResults | null;
  error: string | null;
}) {
  const byId = useMemo(() => {
    const map = new Map(results?.criteria.map((item) => [item.id, item]) ?? []);
    return map;
  }, [results]);

  return (
    <Container className="pb-16">
      <section className="rounded-xl bg-surface p-5 shadow-[var(--shadow-border)] sm:p-6">
        <h2 className="font-display text-2xl text-fg">Ergebnisse filtern</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="block text-sm text-muted">
            Version
            <select className={selectClass} value={versionId} onChange={(e) => onVersion(e.target.value)}>
              {versions.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm text-muted">
            Land
            <select className={selectClass} value={country} onChange={(e) => onCountry(e.target.value)}>
              <option value="">Alle</option>
              {TAD_COUNTRIES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm text-muted">
            {country === "CH" ? "Kanton" : "Bundesland oder Kanton"}
            <select
              className={selectClass}
              value={region}
              disabled={!country}
              onChange={(e) => onRegion(e.target.value)}
            >
              <option value="">Alle</option>
              {regions.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm text-muted">
            Straßenart
            <select className={selectClass} value={road} onChange={(e) => onRoad(e.target.value)}>
              <option value="">Alle</option>
              {TAD_ROAD_TYPES.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <p className="mt-4 font-mono text-xs text-faint tabular-nums">
          {results ? voteCountLabel(results.n) : "Lade Ergebnisse"}
        </p>
        {results && results.n < TAD_MIN_VOTES ? (
          <p className="mt-2 text-sm text-muted">
            Durchschnitte erscheinen ab {TAD_MIN_VOTES} Stimmen, damit einzelne Werte nicht verzerren.
          </p>
        ) : null}
      </section>

      {error ? <p className="mt-6 text-sm text-danger">{error}</p> : null}

      {results ? (
        <>
          <section className="mt-8 rounded-xl bg-surface p-5 shadow-[var(--shadow-border)]">
            <h2 className="font-display text-2xl text-fg">READY FOR UNSUPERVISED?</h2>
            <p className="mt-2 font-mono text-xs text-faint tabular-nums">
              {results.unsupervised.n === 1 ? "1 Antwort" : `${results.unsupervised.n} Antworten`}
            </p>
            {results.unsupervised.jaPercent == null ? (
              <p className="mt-3 text-sm text-muted">Noch zu wenige Antworten für Prozentwerte.</p>
            ) : (
              <p className="mt-3 text-fg">
                Ja {results.unsupervised.jaPercent} Prozent ({results.unsupervised.ja}), Nein{" "}
                {results.unsupervised.neinPercent} Prozent ({results.unsupervised.nein})
              </p>
            )}
          </section>

          {TAD_GROUPS.map((group) => (
            <section key={group} className="mt-8">
              <h2 className="font-display text-2xl text-fg">{group}</h2>
              <ul className="mt-4 divide-y divide-border overflow-hidden rounded-xl bg-surface shadow-[var(--shadow-border)]">
                {TAD_CRITERIA.filter((item) => item.group === group).map((item) => {
                  const row = byId.get(item.id);
                  return (
                    <li key={item.id} className="px-4 py-5 sm:px-5">
                      <p className="font-medium text-fg">{item.label}</p>
                      <p className="mt-2 font-mono text-xs text-faint tabular-nums">
                        {row ? ratingCountLabel(row.count) : "0 Bewertungen"}
                        {row?.average != null ? ` · Schnitt ${row.average}` : ""}
                      </p>
                      {row && row.count >= TAD_MIN_VOTES ? <Distribution values={row.distribution} /> : null}
                      {row && row.comments.length > 0 ? (
                        <CommentList
                          criterionId={item.id}
                          versionId={versionId}
                          country={country}
                          region={region}
                          road={road}
                          initial={row.comments}
                          total={row.commentCount}
                        />
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          <p className="mt-4 text-sm text-muted">{TAD_FOOTNOTE_RARE}</p>
        </>
      ) : null}
    </Container>
  );
}

function Distribution({ values }: { values: number[] }) {
  const max = Math.max(1, ...values);
  return (
    <div className="mt-3 flex h-12 items-end gap-1" aria-hidden="true">
      {values.map((count, score) => (
        <div key={score} className="flex flex-1 flex-col items-center gap-1">
          <div
            className="w-full rounded-sm bg-accent/80"
            style={{ height: `${Math.max(8, (count / max) * 36)}px` }}
          />
          <span className="font-mono text-[10px] text-faint">{score}</span>
        </div>
      ))}
    </div>
  );
}

function CommentList({
  criterionId,
  versionId,
  country,
  region,
  road,
  initial,
  total,
}: {
  criterionId: string;
  versionId: string;
  country: string;
  region: string;
  road: string;
  initial: { text: string; createdAt: string }[];
  total: number;
}) {
  const [comments, setComments] = useState(initial);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setComments(initial);
  }, [initial]);

  async function more() {
    setLoading(true);
    try {
      const page = await fetchTadComments({
        version: versionId,
        criterion: criterionId,
        offset: comments.length,
        country: country || undefined,
        region: region || undefined,
        road: road || undefined,
      });
      setComments((current) => [...current, ...page.comments]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mt-4">
      <p className="text-xs text-faint">Neueste Kommentare</p>
      <ul className="mt-2 space-y-2">
        {comments.map((comment, index) => (
          <li key={`${comment.createdAt}-${index}`} className="rounded-md bg-surface-2 px-3 py-2 text-sm text-fg">
            {comment.text}
          </li>
        ))}
      </ul>
      {comments.length < total ? (
        <button
          type="button"
          onClick={() => void more()}
          disabled={loading}
          className="mt-2 text-sm text-accent"
        >
          Weitere Kommentare
        </button>
      ) : null}
    </div>
  );
}
