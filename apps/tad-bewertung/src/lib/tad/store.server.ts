import { randomBytes } from "node:crypto";
import { sql } from "../db.ts";
import { CRITERION_IDS, LIMITS, VERSION_LABELS, type CountryId } from "./catalog.ts";
import type { RatingValue, ResultFilters, VoteInput } from "./model.ts";

export type TadVersion = {
  id: string;
  labels: Record<CountryId, string>;
};

export type StoredVote = VoteInput & {
  id: string;
  createdAt: string;
  updatedAt: string;
};

export type CriterionStat = {
  id: string;
  count: number;
  average: number | null;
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

export type AdminComment = CommentItem & {
  criterionId: string;
  versionId: string;
  hidden: boolean;
  deleted: boolean;
  reportCount: number;
};

export type CommentState = {
  hidden: boolean;
  deleted: boolean;
  reportCount: number;
};

export interface TadStore {
  listVersions(): Promise<TadVersion[]>;
  upsertVote(vote: VoteInput): Promise<{ updated: boolean }>;
  results(filters: ResultFilters): Promise<ResultsPayload>;
  comments(
    filters: ResultFilters,
    criterionId: string,
    offset: number,
  ): Promise<{ items: CommentItem[]; nextOffset: number | null }>;
  findPublicComment(commentId: string): Promise<CommentItem | null>;
  reportComment(
    commentId: string,
    deviceId: string,
    ip: string,
  ): Promise<{ reportCount: number; hidden: boolean }>;
  listAdminComments(): Promise<AdminComment[]>;
  setCommentHidden(commentId: string, hidden: boolean): Promise<boolean>;
  deleteComment(commentId: string): Promise<boolean>;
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

function parseCommentId(commentId: string): { voteId: string; criterionId: string } | null {
  const split = commentId.lastIndexOf(":");
  if (split < 1) return null;
  return { voteId: commentId.slice(0, split), criterionId: commentId.slice(split + 1) };
}

function labelsFor(id: string, fallbackDe?: string, fallbackCh?: string): Record<CountryId, string> {
  const configured = VERSION_LABELS[id];
  return {
    DE: configured?.DE ?? fallbackDe ?? id,
    CH: configured?.CH ?? fallbackCh ?? id,
  };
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
    const average = hidden ? null : Math.round((scores.reduce((a, b) => a + b, 0) / count) * 10) / 10;
    return { id, count, average };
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

function commentsFromVotes(
  votes: StoredVote[],
  criterionId: string,
  states: Map<string, CommentState>,
  includeHidden: boolean,
): AdminComment[] {
  const items: AdminComment[] = [];
  for (const vote of votes) {
    const comment = vote.ratings[criterionId]?.comment ?? "";
    if (!comment) continue;
    const id = commentIdFor(vote.id, criterionId);
    const state = states.get(id) ?? { hidden: false, deleted: false, reportCount: 0 };
    if (state.deleted) continue;
    if (!includeHidden && state.hidden) continue;
    items.push({
      id,
      comment,
      country: vote.country,
      region: vote.region,
      road: vote.road,
      updatedAt: vote.updatedAt,
      criterionId,
      versionId: vote.versionId,
      hidden: state.hidden,
      deleted: state.deleted,
      reportCount: state.reportCount,
    });
  }
  return items.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0));
}

const AUTO_HIDE_REPORTS = 3;

/** Per-comment reporter networks. Process memory only; never written to the database or logs. */
const reportNetworks = new Map<string, Set<string>>();

function rememberReportNetwork(commentId: string, ip: string): number {
  if (reportNetworks.size > 5000 && !reportNetworks.has(commentId)) reportNetworks.clear();
  const networks = reportNetworks.get(commentId) ?? new Set<string>();
  networks.add(ip);
  reportNetworks.set(commentId, networks);
  return networks.size;
}

export function createMemoryTadStore(
  versions: TadVersion[] = [{ id: "tad-14.3.13", labels: labelsFor("tad-14.3.13") }],
): TadStore {
  const votes = new Map<string, StoredVote>();
  const states = new Map<string, CommentState>();
  const reports = new Map<string, Set<string>>();
  const keyOf = (deviceId: string, versionId: string) => `${deviceId}::${versionId}`;
  const matching = (filters: ResultFilters) =>
    [...votes.values()].filter((vote) => {
      if (vote.versionId !== filters.versionId) return false;
      if (filters.country && vote.country !== filters.country) return false;
      if (filters.region && vote.region !== filters.region) return false;
      if (filters.road && vote.road !== filters.road) return false;
      return true;
    });

  const allComments = (includeHidden: boolean) => {
    const items: AdminComment[] = [];
    for (const criterionId of CRITERION_IDS) {
      items.push(...commentsFromVotes([...votes.values()], criterionId, states, includeHidden));
    }
    return items.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0));
  };

  return {
    async listVersions() {
      return versions;
    },
    async upsertVote(vote) {
      const key = keyOf(vote.deviceId, vote.versionId);
      const existing = votes.get(key);
      const now = new Date().toISOString();
      votes.set(key, {
        ...vote,
        id: existing?.id ?? newId(),
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      });
      return { updated: Boolean(existing) };
    },
    async results(filters) {
      return summarize(matching(filters));
    },
    async comments(filters, criterionId, offset) {
      const items = commentsFromVotes(matching(filters), criterionId, states, false).map(
        ({ id, comment, country, region, road, updatedAt }) => ({
          id,
          comment,
          country,
          region,
          road,
          updatedAt,
        }),
      );
      const slice = items.slice(offset, offset + LIMITS.commentsPage);
      const next = offset + slice.length < items.length ? offset + slice.length : null;
      return { items: slice, nextOffset: next };
    },
    async findPublicComment(commentId) {
      return allComments(false).find((item) => item.id === commentId) ?? null;
    },
    async reportComment(commentId, deviceId, ip) {
      const found = allComments(true).find((item) => item.id === commentId && !item.deleted);
      if (!found) throw Object.assign(new Error("missing"), { status: 404 });
      const bucket = reports.get(commentId) ?? new Set<string>();
      bucket.add(deviceId);
      reports.set(commentId, bucket);
      const networkCount = rememberReportNetwork(commentId, ip);
      const reportCount = bucket.size;
      const prev = states.get(commentId) ?? { hidden: false, deleted: false, reportCount: 0 };
      const hidden = prev.hidden || (reportCount >= AUTO_HIDE_REPORTS && networkCount >= AUTO_HIDE_REPORTS);
      states.set(commentId, { ...prev, hidden, reportCount });
      return { reportCount, hidden };
    },
    async listAdminComments() {
      return allComments(true).filter((item) => item.reportCount > 0 || item.hidden).concat(
        allComments(true).filter((item) => item.reportCount === 0 && !item.hidden).slice(0, 40),
      );
    },
    async setCommentHidden(commentId, hidden) {
      const found = allComments(true).find((item) => item.id === commentId);
      if (!found) return false;
      const prev = states.get(commentId) ?? { hidden: false, deleted: false, reportCount: 0 };
      states.set(commentId, { ...prev, hidden });
      return true;
    },
    async deleteComment(commentId) {
      const parsed = parseCommentId(commentId);
      if (!parsed) return false;
      const vote = [...votes.values()].find((item) => item.id === parsed.voteId);
      if (!vote?.ratings[parsed.criterionId]?.comment) return false;
      vote.ratings[parsed.criterionId] = { ...vote.ratings[parsed.criterionId]!, comment: "" };
      const prev = states.get(commentId) ?? { hidden: false, deleted: false, reportCount: 0 };
      states.set(commentId, { ...prev, deleted: true, hidden: true });
      return true;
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
    drivesSelf: true,
    ratings: asJson<Record<string, RatingValue>>(row.ratings),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}

export function createSqlTadStore(query: QueryFn): TadStore {
  async function loadVotes(filters: ResultFilters): Promise<StoredVote[]> {
    const { clause, params } = filterSql(filters, 1);
    const rows = await query<VoteRow>(
      `select id, device_id, version_id, country, region, road, unsupervised, ratings, created_at, updated_at
       from tad_votes where ${clause}`,
      params,
    );
    return rows.map(rowToVote);
  }

  async function loadAllVotes(): Promise<StoredVote[]> {
    const rows = await query<VoteRow>(
      `select id, device_id, version_id, country, region, road, unsupervised, ratings, created_at, updated_at
       from tad_votes`,
    );
    return rows.map(rowToVote);
  }

  async function loadStates(): Promise<Map<string, CommentState>> {
    const rows = await query<{
      comment_id: string;
      hidden: boolean;
      deleted: boolean;
      report_count: number;
    }>(`select comment_id, hidden, deleted, report_count from tad_comment_state`);
    return new Map(
      rows.map((row) => [
        row.comment_id,
        { hidden: Boolean(row.hidden), deleted: Boolean(row.deleted), reportCount: Number(row.report_count) },
      ]),
    );
  }

  async function writeState(commentId: string, state: CommentState): Promise<void> {
    await query(
      `insert into tad_comment_state (comment_id, hidden, deleted, report_count, updated_at)
       values ($1, $2, $3, $4, $5::timestamptz)
       on conflict (comment_id) do update set
         hidden = excluded.hidden,
         deleted = excluded.deleted,
         report_count = excluded.report_count,
         updated_at = excluded.updated_at`,
      [commentId, state.hidden, state.deleted, state.reportCount, new Date().toISOString()],
    );
  }

  async function collect(includeHidden: boolean): Promise<AdminComment[]> {
    const votes = await loadAllVotes();
    const states = await loadStates();
    const items: AdminComment[] = [];
    for (const criterionId of CRITERION_IDS) {
      items.push(...commentsFromVotes(votes, criterionId, states, includeHidden));
    }
    return items.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0));
  }

  return {
    async listVersions() {
      const rows = await query<{ id: string; label: string; label_de: string | null; label_ch: string | null }>(
        `select id, label, label_de, label_ch from tad_versions where active = true order by sort_order, id`,
      );
      return rows.map((row) => ({
        id: row.id,
        labels: labelsFor(row.id, row.label_de ?? row.label, row.label_ch ?? row.label),
      }));
    },
    async upsertVote(vote) {
      const existing = await query<{ id: string }>(
        `select id from tad_votes where device_id = $1 and version_id = $2`,
        [vote.deviceId, vote.versionId],
      );
      const now = new Date().toISOString();
      if (existing[0]) {
        await query(
          `update tad_votes set
             country = $3, region = $4, road = $5, unsupervised = $6, ratings = $7::jsonb, updated_at = $8::timestamptz
           where device_id = $1 and version_id = $2`,
          [
            vote.deviceId,
            vote.versionId,
            vote.country,
            vote.region,
            vote.road,
            vote.unsupervised,
            JSON.stringify(vote.ratings),
            now,
          ],
        );
        return { updated: true };
      }
      await query(
        `insert into tad_votes
           (id, device_id, version_id, country, region, road, unsupervised, ratings, created_at, updated_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::timestamptz, $10::timestamptz)`,
        [
          newId(),
          vote.deviceId,
          vote.versionId,
          vote.country,
          vote.region,
          vote.road,
          vote.unsupervised,
          JSON.stringify(vote.ratings),
          now,
          now,
        ],
      );
      return { updated: false };
    },
    async results(filters) {
      return summarize(await loadVotes(filters));
    },
    async comments(filters, criterionId, offset) {
      const votes = await loadVotes(filters);
      const states = await loadStates();
      const items = commentsFromVotes(votes, criterionId, states, false).map(
        ({ id, comment, country, region, road, updatedAt }) => ({
          id,
          comment,
          country,
          region,
          road,
          updatedAt,
        }),
      );
      const slice = items.slice(offset, offset + LIMITS.commentsPage);
      const next = offset + slice.length < items.length ? offset + slice.length : null;
      return { items: slice, nextOffset: next };
    },
    async findPublicComment(commentId) {
      return (await collect(false)).find((item) => item.id === commentId) ?? null;
    },
    async reportComment(commentId, deviceId, ip) {
      const found = (await collect(true)).find((item) => item.id === commentId && !item.deleted);
      if (!found) throw Object.assign(new Error("missing"), { status: 404 });
      await query(
        `insert into tad_comment_reports (comment_id, device_id, created_at)
         values ($1, $2, $3::timestamptz)
         on conflict (comment_id, device_id) do nothing`,
        [commentId, deviceId, new Date().toISOString()],
      );
      const countRows = await query<{ n: number }>(
        `select count(*)::int as n from tad_comment_reports where comment_id = $1`,
        [commentId],
      );
      const reportCount = Number(countRows[0]?.n ?? 0);
      const networkCount = rememberReportNetwork(commentId, ip);
      const states = await loadStates();
      const prev = states.get(commentId) ?? { hidden: false, deleted: false, reportCount: 0 };
      const hidden = prev.hidden || (reportCount >= AUTO_HIDE_REPORTS && networkCount >= AUTO_HIDE_REPORTS);
      await writeState(commentId, { hidden, deleted: prev.deleted, reportCount });
      return { reportCount, hidden };
    },
    async listAdminComments() {
      const all = await collect(true);
      const flagged = all.filter((item) => item.reportCount > 0 || item.hidden);
      const recent = all.filter((item) => item.reportCount === 0 && !item.hidden).slice(0, 40);
      return [...flagged, ...recent];
    },
    async setCommentHidden(commentId, hidden) {
      const found = (await collect(true)).find((item) => item.id === commentId);
      if (!found) return false;
      const states = await loadStates();
      const prev = states.get(commentId) ?? { hidden: false, deleted: false, reportCount: 0 };
      await writeState(commentId, { ...prev, hidden });
      return true;
    },
    async deleteComment(commentId) {
      const parsed = parseCommentId(commentId);
      if (!parsed) return false;
      const rows = await query<VoteRow>(
        `select id, device_id, version_id, country, region, road, unsupervised, ratings, created_at, updated_at
         from tad_votes where id = $1`,
        [parsed.voteId],
      );
      const vote = rows[0] ? rowToVote(rows[0]) : null;
      if (!vote?.ratings[parsed.criterionId]?.comment) return false;
      vote.ratings[parsed.criterionId] = { ...vote.ratings[parsed.criterionId]!, comment: "" };
      await query(`update tad_votes set ratings = $2::jsonb, updated_at = $3::timestamptz where id = $1`, [
        vote.id,
        JSON.stringify(vote.ratings),
        new Date().toISOString(),
      ]);
      const states = await loadStates();
      const prev = states.get(commentId) ?? { hidden: false, deleted: false, reportCount: 0 };
      await writeState(commentId, { ...prev, deleted: true, hidden: true });
      return true;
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
