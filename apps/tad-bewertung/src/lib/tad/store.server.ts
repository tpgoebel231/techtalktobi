import { randomBytes } from "node:crypto";
import { sql } from "../db.ts";
import { COUNTRIES, CRITERION_IDS, LIMITS, VERSION_CATALOG, defaultVersionLabel, versionLabels, type CountryId } from "./catalog.ts";
import type { RatingValue, ResultFilters, VoteInput } from "./model.ts";

export type TadVersion = {
  id: string;
  labels: Record<CountryId, string>;
  releasedOn: string | null;
  sortOrder: number;
  current: boolean;
};

export type StoredVote = VoteInput & {
  id: string;
  createdAt: string;
  updatedAt: string;
  recoveryHash: string | null;
};

export type CriterionStat = {
  id: string;
  count: number;
  average: number | null;
  stdev: number | null;
};

export type ResultsPayload = {
  voteCount: number;
  unsupervised: {
    ja: number;
    nein: number;
    total: number;
    jaPercent: number | null;
    hidden: boolean;
  };
  criteria: CriterionStat[];
};

export type CommentItem = {
  id: string;
  comment: string;
  country: string;
  region: string;
  road: string;
  updatedAt: string;
};

export interface TadStore {
  listVersions(): Promise<TadVersion[]>;
  upsertVote(vote: VoteInput): Promise<{ updated: boolean; vote: StoredVote }>;
  findVoteByRecoveryHash(recoveryHash: string, versionId: string): Promise<StoredVote | null>;
  setRecoveryHash(voteId: string, recoveryHash: string): Promise<void>;
  votesForCountry(versionId: string, country: CountryId): Promise<StoredVote[]>;
  results(filters: ResultFilters): Promise<ResultsPayload>;
  commentCounts(filters: ResultFilters): Promise<{ counts: Record<string, number> }>;
  upsertSummaries(write: {
    version: string;
    lang: "de" | "en";
    model: string;
    generatedAt: string;
    items: { section: string; text: string; commentCount: number; inputHash: string }[];
  }): Promise<void>;
  listSummaries(versionId: string, lang: "de" | "en"): Promise<
    { section: string; text: string; commentCount: number; model: string; generatedAt: string }[]
  >;
  comments(
    filters: ResultFilters,
    criterionId: string,
    offset: number,
  ): Promise<{ items: CommentItem[]; nextOffset: number | null }>;
}

export type QueryFn = <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<T[]>;

function iso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  const text = String(value ?? "");
  const parsed = Date.parse(text);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : text;
}

function asJson<T>(value: unknown): T {
  if (typeof value === "string") return JSON.parse(value) as T;
  return value as T;
}

function newId(): string {
  return randomBytes(16).toString("base64url");
}

export function commentIdFor(voteId: string, criterionId: string): string {
  return `${voteId}:${criterionId}`;
}

function labelsFor(id: string, fallbackDe?: string, fallbackCh?: string): Record<CountryId, string> {
  const labels = versionLabels(id);
  const fallback = fallbackDe ?? fallbackCh ?? defaultVersionLabel(id);
  return Object.fromEntries(COUNTRIES.map((country) => [country.id, labels[country.id] ?? fallback]));
}

function filterSql(filters: ResultFilters, startIndex: number): { clause: string; params: unknown[] } {
  const params: unknown[] = [filters.versionId];
  const parts = [`version_id = $${startIndex}`];
  let i = startIndex + 1;
  if (filters.country) {
    parts.push(`country = $${i++}`);
    params.push(filters.country);
  }
  if (filters.region) {
    parts.push(`region = $${i++}`);
    params.push(filters.region);
  }
  if (filters.road) {
    parts.push(`road = $${i++}`);
    params.push(filters.road);
  }
  return { clause: parts.join(" and "), params };
}

function summarize(votes: StoredVote[]): ResultsPayload {
  const voteCount = votes.length;
  let ja = 0;
  let nein = 0;
  for (const vote of votes) {
    if (vote.unsupervised === "ja") ja += 1;
    else nein += 1;
  }
  const total = ja + nein;
  const hiddenUnsup = total < LIMITS.minVotesForAverage;
  const criteria = CRITERION_IDS.map((id) => {
    const scores = votes
      .map((vote) => vote.ratings[id]?.score)
      .filter((score): score is number => typeof score === "number");
    const count = scores.length;
    const hidden = count < LIMITS.minVotesForAverage;
    const mean = count === 0 ? null : scores.reduce((a, b) => a + b, 0) / count;
    const average = hidden || mean == null ? null : Math.round(mean * 10) / 10;
    let stdev: number | null = null;
    if (!hidden && mean != null && count >= 2) {
      const variance = scores.reduce((sum, score) => sum + (score - mean) ** 2, 0) / (count - 1);
      stdev = Math.round(Math.sqrt(variance) * 10) / 10;
    }
    return { id, count, average, stdev };
  });
  return {
    voteCount,
    unsupervised: {
      ja: hiddenUnsup ? 0 : ja,
      nein: hiddenUnsup ? 0 : nein,
      total,
      jaPercent: hiddenUnsup || total === 0 ? null : Math.round((ja / total) * 1000) / 10,
      hidden: hiddenUnsup,
    },
    criteria,
  };
}

function countComments(votes: StoredVote[]): { counts: Record<string, number> } {
  const counts: Record<string, number> = { general: 0 };
  for (const id of CRITERION_IDS) counts[id] = 0;
  for (const vote of votes) {
    if (vote.generalComment) counts.general += 1;
    for (const id of CRITERION_IDS) {
      if (vote.ratings[id]?.comment) counts[id] += 1;
    }
  }
  return { counts };
}

function commentsFromVotes(votes: StoredVote[], criterionId: string): CommentItem[] {
  const items: CommentItem[] = [];
  for (const vote of votes) {
    const comment = criterionId === "general" ? vote.generalComment : (vote.ratings[criterionId]?.comment ?? "");
    if (!comment) continue;
    items.push({
      id: commentIdFor(vote.id, criterionId),
      comment,
      country: vote.country,
      region: vote.region,
      road: vote.road,
      updatedAt: vote.updatedAt,
    });
  }
  return items.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0));
}

function catalogVersions(): TadVersion[] {
  return VERSION_CATALOG.map((item) => ({
    id: item.id,
    labels: labelsFor(item.id),
    releasedOn: item.releasedOn,
    sortOrder: item.sortOrder,
    current: item.current,
  }));
}

export function createMemoryTadStore(versions: TadVersion[] = catalogVersions()): TadStore {
  const votes = new Map<string, StoredVote>();
  const summaries = new Map<string, { section: string; text: string; commentCount: number; model: string; generatedAt: string }>();
  const keyOf = (deviceId: string, versionId: string) => `${deviceId}::${versionId}`;
  const matching = (filters: ResultFilters) =>
    [...votes.values()].filter((vote) => {
      if (vote.versionId !== filters.versionId) return false;
      if (filters.country && vote.country !== filters.country) return false;
      if (filters.region && vote.region !== filters.region) return false;
      if (filters.road && vote.road !== filters.road) return false;
      return true;
    });

  return {
    async listVersions() {
      return versions;
    },
    async upsertVote(vote) {
      const key = keyOf(vote.deviceId, vote.versionId);
      const existing = votes.get(key);
      const now = new Date().toISOString();
      const stored = {
        ...vote,
        id: existing?.id ?? newId(),
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
        recoveryHash: existing?.recoveryHash ?? null,
      };
      votes.set(key, stored);
      return { updated: Boolean(existing), vote: stored };
    },
    async votesForCountry(versionId, country) {
      return [...votes.values()].filter((vote) => vote.versionId === versionId && vote.country === country);
    },
    async findVoteByRecoveryHash(recoveryHash, versionId) {
      return (
        [...votes.values()].find((vote) => vote.recoveryHash === recoveryHash && vote.versionId === versionId) ?? null
      );
    },
    async setRecoveryHash(voteId, recoveryHash) {
      for (const [key, vote] of votes) {
        if (vote.id === voteId) votes.set(key, { ...vote, recoveryHash });
      }
    },
    async results(filters) {
      return summarize(matching(filters));
    },
    async commentCounts(filters) {
      return countComments(matching(filters));
    },
    async upsertSummaries(write) {
      for (const item of write.items) {
        summaries.set(`${write.version}::${write.lang}::${item.section}`, {
          section: item.section,
          text: item.text,
          commentCount: item.commentCount,
          model: write.model,
          generatedAt: write.generatedAt,
        });
      }
    },
    async listSummaries(versionId, lang) {
      return [...summaries.entries()]
        .filter(([key]) => key.startsWith(`${versionId}::${lang}::`))
        .map(([, row]) => row);
    },
    async comments(filters, criterionId, offset) {
      const items = commentsFromVotes(matching(filters), criterionId);
      const slice = items.slice(offset, offset + LIMITS.commentsPage);
      const next = offset + slice.length < items.length ? offset + slice.length : null;
      return { items: slice, nextOffset: next };
    },
  };
}

type VoteRow = {
  id: string;
  device_id: string;
  version_id: string;
  country: string;
  region: string;
  road: string;
  unsupervised: string;
  ratings: unknown;
  general_comment: string | null;
  recovery_hash: string | null;
  created_at: unknown;
  updated_at: unknown;
};

function rowToVote(row: VoteRow): StoredVote {
  return {
    id: row.id,
    deviceId: row.device_id,
    versionId: row.version_id,
    country: row.country as StoredVote["country"],
    region: row.region,
    road: row.road as StoredVote["road"],
    unsupervised: row.unsupervised as StoredVote["unsupervised"],
    ratings: asJson<Record<string, RatingValue>>(row.ratings),
    generalComment: row.general_comment ?? "",
    recoveryHash: row.recovery_hash ?? null,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}

export function createSqlTadStore(query: QueryFn): TadStore {
  async function loadVotes(filters: ResultFilters): Promise<StoredVote[]> {
    const { clause, params } = filterSql(filters, 1);
    const rows = await query<VoteRow>(
      `select id, device_id, version_id, country, region, road, unsupervised, ratings, general_comment, recovery_hash, created_at, updated_at
       from tad_votes where ${clause}`,
      params,
    );
    return rows.map(rowToVote);
  }

  return {
    async listVersions() {
      const rows = await query<{
        id: string;
        label: string;
        label_de: string | null;
        label_ch: string | null;
        released_on: unknown;
        sort_order: number;
        is_current: boolean;
      }>(
        `select id, label, label_de, label_ch, released_on, sort_order, is_current
         from tad_versions where active = true order by sort_order, id`,
      );
      return rows.map((row) => ({
        id: row.id,
        labels: labelsFor(row.id, row.label_de ?? row.label, row.label_ch ?? row.label),
        releasedOn: row.released_on == null ? null : iso(row.released_on).slice(0, 10),
        sortOrder: Number(row.sort_order),
        current: Boolean(row.is_current),
      }));
    },
    async upsertVote(vote) {
      const existing = await query<VoteRow>(
        `select id, device_id, version_id, country, region, road, unsupervised, ratings, general_comment, recovery_hash, created_at, updated_at
         from tad_votes where device_id = $1 and version_id = $2`,
        [vote.deviceId, vote.versionId],
      );
      const now = new Date().toISOString();
      if (existing[0]) {
        await query(
          `update tad_votes set
             country = $3, region = $4, road = $5, unsupervised = $6, ratings = $7::jsonb,
             general_comment = $8, updated_at = $9::timestamptz
           where device_id = $1 and version_id = $2`,
          [
            vote.deviceId,
            vote.versionId,
            vote.country,
            vote.region,
            vote.road,
            vote.unsupervised,
            JSON.stringify(vote.ratings),
            vote.generalComment,
            now,
          ],
        );
        const previous = rowToVote(existing[0]);
        return {
          updated: true,
          vote: {
            ...vote,
            id: previous.id,
            createdAt: previous.createdAt,
            updatedAt: now,
            recoveryHash: previous.recoveryHash,
          },
        };
      }
      const id = newId();
      await query(
        `insert into tad_votes
           (id, device_id, version_id, country, region, road, unsupervised, ratings, general_comment, created_at, updated_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9, $10::timestamptz, $11::timestamptz)`,
        [
          id,
          vote.deviceId,
          vote.versionId,
          vote.country,
          vote.region,
          vote.road,
          vote.unsupervised,
          JSON.stringify(vote.ratings),
          vote.generalComment,
          now,
          now,
        ],
      );
      return { updated: false, vote: { ...vote, id, createdAt: now, updatedAt: now, recoveryHash: null } };
    },
    async votesForCountry(versionId, country) {
      return loadVotes({ versionId, country, region: null, road: null });
    },
    async findVoteByRecoveryHash(recoveryHash, versionId) {
      const rows = await query<VoteRow>(
        `select id, device_id, version_id, country, region, road, unsupervised, ratings, general_comment, recovery_hash, created_at, updated_at
         from tad_votes where recovery_hash = $1 and version_id = $2`,
        [recoveryHash, versionId],
      );
      return rows[0] ? rowToVote(rows[0]) : null;
    },
    async setRecoveryHash(voteId, recoveryHash) {
      await query(`update tad_votes set recovery_hash = $2 where id = $1 and recovery_hash is null`, [
        voteId,
        recoveryHash,
      ]);
    },
    async results(filters) {
      return summarize(await loadVotes(filters));
    },
    async commentCounts(filters) {
      return countComments(await loadVotes(filters));
    },
    async upsertSummaries(write) {
      for (const item of write.items) {
        await query(
          `insert into tad_summaries
             (version_id, lang, section_id, text, comment_count, model, input_hash, generated_at)
           values ($1, $2, $3, $4, $5, $6, $7, $8::timestamptz)
           on conflict (version_id, lang, section_id) do update set
             text = excluded.text,
             comment_count = excluded.comment_count,
             model = excluded.model,
             input_hash = excluded.input_hash,
             generated_at = excluded.generated_at`,
          [
            write.version,
            write.lang,
            item.section,
            item.text,
            item.commentCount,
            write.model,
            item.inputHash,
            write.generatedAt,
          ],
        );
      }
    },
    async listSummaries(versionId, lang) {
      const rows = await query<{
        section_id: string;
        text: string;
        comment_count: number;
        model: string;
        generated_at: unknown;
      }>(
        `select section_id, text, comment_count, model, generated_at
         from tad_summaries where version_id = $1 and lang = $2`,
        [versionId, lang],
      );
      return rows.map((row) => ({
        section: row.section_id,
        text: row.text,
        commentCount: Number(row.comment_count),
        model: row.model,
        generatedAt: iso(row.generated_at),
      }));
    },
    async comments(filters, criterionId, offset) {
      const items = commentsFromVotes(await loadVotes(filters), criterionId);
      const slice = items.slice(offset, offset + LIMITS.commentsPage);
      const next = offset + slice.length < items.length ? offset + slice.length : null;
      return { items: slice, nextOffset: next };
    },
  };
}

export class TadUnavailable extends Error {
  constructor() {
    super("tad store unavailable");
  }
}

let sqlStore: TadStore | null = null;

export function tadStoreFromEnv(): TadStore {
  sqlStore ??= createSqlTadStore((text, params) => sql(text, params));
  return sqlStore;
}
