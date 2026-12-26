import { randomBytes } from "node:crypto";
import { sql } from "../db.ts";
import {
  COMMENT_PAGE_SIZE,
  CRITERIA,
  DEFAULT_VERSION,
  MIN_VOTES_FOR_AVERAGE,
  type Country,
  type RoadType,
  type Unsupervised,
} from "./catalog.ts";
import type { RatingInput, ResultFilters, VoteInput } from "./validate.ts";

export class TadUnavailable extends Error {
  constructor() {
    super("tad unavailable");
  }
}

export type VersionRow = { id: string; label: string };

export type StoredVote = {
  id: string;
  deviceId: string;
  versionId: string;
  country: Country;
  region: string;
  roadType: RoadType;
  unsupervised: Unsupervised | null;
  createdAt: string;
  updatedAt: string;
  ratings: RatingInput[];
};

export type CriterionResult = {
  id: string;
  count: number;
  average: number | null;
  distribution: number[];
  comments: { text: string; createdAt: string }[];
  commentCount: number;
};

export type ResultsPayload = {
  n: number;
  unsupervised: {
    n: number;
    ja: number;
    nein: number;
    jaPercent: number | null;
    neinPercent: number | null;
  };
  criteria: CriterionResult[];
};

export interface TadStore {
  listVersions(): Promise<VersionRow[]>;
  hasVersion(id: string): Promise<boolean>;
  upsertVote(input: VoteInput): Promise<{ updated: boolean }>;
  results(filters: ResultFilters): Promise<ResultsPayload>;
  comments(
    filters: ResultFilters,
    criterionId: string,
    offset: number,
  ): Promise<{ comments: { text: string; createdAt: string }[]; total: number }>;
}

function iso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  const text = String(value ?? "");
  const parsed = Date.parse(text);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : text;
}

function newId(): string {
  return randomBytes(16).toString("hex");
}

function emptyDistribution(): number[] {
  return [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
}

function summarize(
  votes: StoredVote[],
  filters: ResultFilters,
): { filtered: StoredVote[]; payload: ResultsPayload } {
  const filtered = votes.filter((vote) => {
    if (vote.versionId !== filters.versionId) return false;
    if (filters.country && vote.country !== filters.country) return false;
    if (filters.region && vote.region !== filters.region) return false;
    if (filters.roadType && vote.roadType !== filters.roadType) return false;
    return true;
  });
  const unsupervisedVotes = filtered.filter((vote) => vote.unsupervised);
  const ja = unsupervisedVotes.filter((vote) => vote.unsupervised === "ja").length;
  const nein = unsupervisedVotes.filter((vote) => vote.unsupervised === "nein").length;
  const un = unsupervisedVotes.length;
  const showUn = un >= MIN_VOTES_FOR_AVERAGE;
  const criteria = CRITERIA.map((criterion) => {
    const rows = filtered
      .map((vote) => ({
        vote,
        rating: vote.ratings.find((item) => item.criterionId === criterion.id),
      }))
      .filter((row) => row.rating && !row.rating.skipped && row.rating.score != null);
    const distribution = emptyDistribution();
    let sum = 0;
    for (const row of rows) {
      const score = row.rating!.score!;
      distribution[score] += 1;
      sum += score;
    }
    const comments = filtered
      .flatMap((vote) => {
        const rating = vote.ratings.find((item) => item.criterionId === criterion.id);
        if (!rating?.comment) return [];
        return [{ text: rating.comment, createdAt: vote.updatedAt }];
      })
      .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
    return {
      id: criterion.id,
      count: rows.length,
      average: rows.length >= MIN_VOTES_FOR_AVERAGE ? Math.round((sum / rows.length) * 10) / 10 : null,
      distribution,
      comments: comments.slice(0, COMMENT_PAGE_SIZE),
      commentCount: comments.length,
    };
  });
  return {
    filtered,
    payload: {
      n: filtered.length,
      unsupervised: {
        n: un,
        ja,
        nein,
        jaPercent: showUn ? Math.round((ja / un) * 1000) / 10 : null,
        neinPercent: showUn ? Math.round((nein / un) * 1000) / 10 : null,
      },
      criteria,
    },
  };
}

export function createMemoryTadStore(): TadStore {
  const versions: VersionRow[] = [{ ...DEFAULT_VERSION }];
  const votes = new Map<string, StoredVote>();

  function key(deviceId: string, versionId: string) {
    return `${deviceId}::${versionId}`;
  }

  return {
    async listVersions() {
      return versions.map((row) => ({ ...row }));
    },
    async hasVersion(id) {
      return versions.some((row) => row.id === id);
    },
    async upsertVote(input) {
      const existing = votes.get(key(input.deviceId, input.versionId));
      const now = new Date().toISOString();
      votes.set(key(input.deviceId, input.versionId), {
        id: existing?.id ?? newId(),
        deviceId: input.deviceId,
        versionId: input.versionId,
        country: input.country,
        region: input.region,
        roadType: input.roadType,
        unsupervised: input.unsupervised,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
        ratings: input.ratings,
      });
      return { updated: Boolean(existing) };
    },
    async results(filters) {
      return summarize([...votes.values()], filters).payload;
    },
    async comments(filters, criterionId, offset) {
      const { filtered } = summarize([...votes.values()], filters);
      const comments = filtered
        .flatMap((vote) => {
          const rating = vote.ratings.find((item) => item.criterionId === criterionId);
          if (!rating?.comment) return [];
          return [{ text: rating.comment, createdAt: vote.updatedAt }];
        })
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
      return {
        comments: comments.slice(offset, offset + COMMENT_PAGE_SIZE),
        total: comments.length,
      };
    },
  };
}

type QueryFn = <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<T[]>;

export function createSqlTadStore(query: QueryFn = sql): TadStore {
  return {
    async listVersions() {
      const rows = await query<{ id: string; label: string }>(
        "select id, label from tad_versions where active = true order by sort_order, label",
      );
      return rows;
    },
    async hasVersion(id) {
      const rows = await query<{ id: string }>(
        "select id from tad_versions where id = $1 and active = true",
        [id],
      );
      return rows.length > 0;
    },
    async upsertVote(input) {
      const existing = await query<{ id: string; created_at: unknown }>(
        "select id, created_at from tad_votes where device_id = $1 and version_id = $2",
        [input.deviceId, input.versionId],
      );
      const now = new Date().toISOString();
      const id = existing[0]?.id ?? newId();
      const createdAt = existing[0] ? iso(existing[0].created_at) : now;
      if (existing[0]) {
        await query(
          `update tad_votes
           set country = $2, region = $3, road_type = $4, unsupervised = $5, updated_at = $6
           where id = $1`,
          [id, input.country, input.region, input.roadType, input.unsupervised, now],
        );
        await query("delete from tad_ratings where vote_id = $1", [id]);
      } else {
        await query(
          `insert into tad_votes
            (id, device_id, version_id, country, region, road_type, unsupervised, created_at, updated_at)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
          [
            id,
            input.deviceId,
            input.versionId,
            input.country,
            input.region,
            input.roadType,
            input.unsupervised,
            createdAt,
            now,
          ],
        );
      }
      for (const rating of input.ratings) {
        await query(
          `insert into tad_ratings (vote_id, criterion_id, score, skipped, comment)
           values ($1, $2, $3, $4, $5)`,
          [id, rating.criterionId, rating.score, rating.skipped, rating.comment],
        );
      }
      return { updated: Boolean(existing[0]) };
    },
    async results(filters) {
      const votes = await loadVotes(query, filters);
      return summarize(votes, filters).payload;
    },
    async comments(filters, criterionId, offset) {
      const votes = await loadVotes(query, filters);
      const comments = votes
        .flatMap((vote) => {
          const rating = vote.ratings.find((item) => item.criterionId === criterionId);
          if (!rating?.comment) return [];
          return [{ text: rating.comment, createdAt: vote.updatedAt }];
        })
        .sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
      return {
        comments: comments.slice(offset, offset + COMMENT_PAGE_SIZE),
        total: comments.length,
      };
    },
  };
}

async function loadVotes(query: QueryFn, filters: ResultFilters): Promise<StoredVote[]> {
  const params: unknown[] = [filters.versionId];
  let voteWhere = "version_id = $1";
  let joinWhere = "v.version_id = $1";
  if (filters.country) {
    params.push(filters.country);
    voteWhere += ` and country = $${params.length}`;
    joinWhere += ` and v.country = $${params.length}`;
  }
  if (filters.region) {
    params.push(filters.region);
    voteWhere += ` and region = $${params.length}`;
    joinWhere += ` and v.region = $${params.length}`;
  }
  if (filters.roadType) {
    params.push(filters.roadType);
    voteWhere += ` and road_type = $${params.length}`;
    joinWhere += ` and v.road_type = $${params.length}`;
  }
  const voteRows = await query<{
    id: string;
    device_id: string;
    version_id: string;
    country: Country;
    region: string;
    road_type: RoadType;
    unsupervised: Unsupervised | null;
    created_at: unknown;
    updated_at: unknown;
  }>(
    `select id, device_id, version_id, country, region, road_type, unsupervised, created_at, updated_at
     from tad_votes where ${voteWhere}`,
    params,
  );
  if (voteRows.length === 0) return [];
  const ratingRows = await query<{
    vote_id: string;
    criterion_id: string;
    score: number | null;
    skipped: boolean;
    comment: string | null;
  }>(
    `select r.vote_id, r.criterion_id, r.score, r.skipped, r.comment
     from tad_ratings r
     join tad_votes v on v.id = r.vote_id
     where ${joinWhere}`,
    params,
  );
  const byVote = new Map<string, RatingInput[]>();
  for (const row of ratingRows) {
    const list = byVote.get(row.vote_id) ?? [];
    list.push({
      criterionId: row.criterion_id,
      score: row.score == null ? null : Number(row.score),
      skipped: Boolean(row.skipped),
      comment: row.comment,
    });
    byVote.set(row.vote_id, list);
  }
  return voteRows.map((row) => ({
    id: row.id,
    deviceId: row.device_id,
    versionId: row.version_id,
    country: row.country,
    region: row.region,
    roadType: row.road_type,
    unsupervised: row.unsupervised,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    ratings: byVote.get(row.id) ?? [],
  }));
}

let storeFromEnv: TadStore | undefined;

export function tadStoreFromEnv(): TadStore {
  storeFromEnv ??= createSqlTadStore();
  return storeFromEnv;
}
