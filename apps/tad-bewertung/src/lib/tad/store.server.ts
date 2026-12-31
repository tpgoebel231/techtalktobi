import { randomBytes } from "node:crypto";
import { sql, sqlTransaction } from "../db.ts";
import { COUNTRIES, CRITERION_IDS, LIMITS, VERSION_CATALOG, defaultVersionLabel, versionLabels, type CountryId } from "./catalog.ts";
import {
  commentSourceHash,
  matchingTranslation,
  type StoredTranslation,
  type UntranslatedComment,
} from "./translations.ts";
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
  recoveryCodeEnc?: string | null;
};

export type PendingCode = {
  deviceId: string;
  versionId: string;
  recoveryHash: string;
  recoveryCodeEnc: string;
  createdAt: string;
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
  lang?: string;
  tr?: { de: string; en: string; nl?: string };
};

export interface TadStore {
  listVersions(): Promise<TadVersion[]>;
  upsertVote(vote: VoteInput): Promise<{ updated: boolean; vote: StoredVote }>;
  findVote(deviceId: string, versionId: string): Promise<StoredVote | null>;
  findVoteByRecoveryHash(recoveryHash: string, versionId: string): Promise<StoredVote | null>;
  setRecoveryHash(voteId: string, recoveryHash: string, recoveryCodeEnc?: string | null): Promise<string | null>;
  findRecoveryCodes(deviceId: string): Promise<{ versionId: string; updatedAt: string; recoveryCodeEnc: string | null }[]>;
  findPendingCode(deviceId: string, versionId: string): Promise<PendingCode | null>;
  findPendingCodeByHash(recoveryHash: string, versionId: string): Promise<PendingCode | null>;
  insertPendingCode(row: PendingCode): Promise<PendingCode>;
  deletePendingCode(deviceId: string, versionId: string): Promise<void>;
  deleteExpiredPendingCodes(beforeIso: string): Promise<void>;
  votesForCountry(versionId: string, country: CountryId): Promise<StoredVote[]>;
  results(filters: ResultFilters): Promise<ResultsPayload>;
  commentCounts(filters: ResultFilters): Promise<{ counts: Record<string, number> }>;
  upsertSummaries(write: {
    version: string;
    lang: "de" | "en" | "nl";
    model: string;
    generatedAt: string;
    items: { section: string; text: string; commentCount: number; inputHash: string }[];
  }): Promise<void>;
  listSummaries(versionId: string, lang: "de" | "en" | "nl"): Promise<
    { section: string; text: string; commentCount: number; model: string; generatedAt: string }[]
  >;
  comments(
    filters: ResultFilters,
    criterionId: string,
    offset: number,
  ): Promise<{ items: CommentItem[]; nextOffset: number | null }>;
  commentText(voteId: string, criterionId: string): Promise<string | null>;
  upsertTranslations(items: StoredTranslation[]): Promise<void>;
  translationsFor(keys: { voteId: string; criterion: string }[]): Promise<StoredTranslation[]>;
  untranslated(limit: number, missing?: "nl"): Promise<UntranslatedComment[]>;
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

function commentTextOf(vote: StoredVote, criterionId: string): string {
  return criterionId === "general" ? vote.generalComment : (vote.ratings[criterionId]?.comment ?? "");
}

function commentsFromVotes(votes: StoredVote[], criterionId: string): CommentItem[] {
  const items: CommentItem[] = [];
  for (const vote of votes) {
    const comment = commentTextOf(vote, criterionId);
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

function translationKey(voteId: string, criterion: string): string {
  return `${voteId}:${criterion}`;
}

function withTranslations(items: CommentItem[], rows: StoredTranslation[]): CommentItem[] {
  const byKey = new Map(rows.map((row) => [translationKey(row.voteId, row.criterion), row]));
  return items.map((item) => {
    const split = item.id.lastIndexOf(":");
    const voteId = item.id.slice(0, split);
    const criterion = item.id.slice(split + 1);
    const match = matchingTranslation(item.comment, byKey.get(translationKey(voteId, criterion)));
    return match ? { ...item, lang: match.lang, tr: match.tr } : item;
  });
}

function untranslatedFromVotes(
  votes: StoredVote[],
  rows: StoredTranslation[],
  limit: number,
  missing?: "nl",
): UntranslatedComment[] {
  const byKey = new Map(rows.map((row) => [translationKey(row.voteId, row.criterion), row]));
  const items: (UntranslatedComment & { updatedAt: string })[] = [];
  for (const vote of votes) {
    const criteria = ["general", ...CRITERION_IDS];
    for (const criterion of criteria) {
      const text = commentTextOf(vote, criterion);
      if (!text) continue;
      const row = byKey.get(translationKey(vote.id, criterion));
      const hashMatches = Boolean(row && row.sourceHash === commentSourceHash(text));
      if (missing === "nl") {
        if (hashMatches && row?.nl) continue;
      } else if (hashMatches) {
        continue;
      }
      items.push({ voteId: vote.id, criterion, text, version: vote.versionId, updatedAt: vote.updatedAt });
    }
  }
  items.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0));
  return items.slice(0, limit).map(({ updatedAt: _updatedAt, ...item }) => item);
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
  const pending = new Map<string, PendingCode>();
  const summaries = new Map<string, { section: string; text: string; commentCount: number; model: string; generatedAt: string }>();
  const translations = new Map<string, StoredTranslation>();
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
        recoveryCodeEnc: existing?.recoveryCodeEnc ?? null,
      };
      votes.set(key, stored);
      return { updated: Boolean(existing), vote: stored };
    },
    async votesForCountry(versionId, country) {
      return [...votes.values()].filter((vote) => vote.versionId === versionId && vote.country === country);
    },
    async findVote(deviceId, versionId) {
      return votes.get(keyOf(deviceId, versionId)) ?? null;
    },
    async findVoteByRecoveryHash(recoveryHash, versionId) {
      return (
        [...votes.values()].find((vote) => vote.recoveryHash === recoveryHash && vote.versionId === versionId) ?? null
      );
    },
    async setRecoveryHash(voteId, recoveryHash, recoveryCodeEnc = null) {
      for (const [key, vote] of votes) {
        if (vote.id !== voteId) continue;
        if (vote.recoveryHash && vote.recoveryHash !== recoveryHash) return vote.recoveryHash;
        votes.set(key, { ...vote, recoveryHash, recoveryCodeEnc });
        return recoveryHash;
      }
      return null;
    },
    async findRecoveryCodes(deviceId) {
      return [...votes.values()]
        .filter((vote) => vote.deviceId === deviceId)
        .map((vote) => ({
          versionId: vote.versionId,
          updatedAt: vote.updatedAt,
          recoveryCodeEnc: vote.recoveryCodeEnc ?? null,
        }));
    },
    async findPendingCode(deviceId, versionId) {
      return pending.get(keyOf(deviceId, versionId)) ?? null;
    },
    async findPendingCodeByHash(recoveryHash, versionId) {
      return (
        [...pending.values()].find((row) => row.recoveryHash === recoveryHash && row.versionId === versionId) ?? null
      );
    },
    async insertPendingCode(row) {
      const key = keyOf(row.deviceId, row.versionId);
      const existing = pending.get(key);
      if (existing) return existing;
      pending.set(key, row);
      return row;
    },
    async deletePendingCode(deviceId, versionId) {
      pending.delete(keyOf(deviceId, versionId));
    },
    async deleteExpiredPendingCodes(beforeIso) {
      for (const [key, row] of pending) {
        if (row.createdAt < beforeIso) pending.delete(key);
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
      const keys = slice.map((item) => {
        const split = item.id.lastIndexOf(":");
        return { voteId: item.id.slice(0, split), criterion: item.id.slice(split + 1) };
      });
      const rows = keys.flatMap((key) => {
        const row = translations.get(translationKey(key.voteId, key.criterion));
        return row ? [row] : [];
      });
      return { items: withTranslations(slice, rows), nextOffset: next };
    },
    async commentText(voteId, criterionId) {
      const vote = [...votes.values()].find((item) => item.id === voteId);
      if (!vote) return null;
      const text = commentTextOf(vote, criterionId);
      return text || null;
    },
    async upsertTranslations(items) {
      for (const item of items) translations.set(translationKey(item.voteId, item.criterion), item);
    },
    async translationsFor(keys) {
      return keys.flatMap((key) => {
        const row = translations.get(translationKey(key.voteId, key.criterion));
        return row ? [row] : [];
      });
    },
    async untranslated(limit, missing) {
      return untranslatedFromVotes([...votes.values()], [...translations.values()], limit, missing);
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
  recovery_code_enc?: string | null;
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
    recoveryCodeEnc: row.recovery_code_enc ?? null,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}

export function createSqlTadStore(
  query: QueryFn,
  transaction?: <T>(fn: (query: QueryFn) => Promise<T>) => Promise<T>,
): TadStore {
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
    async findVote(deviceId, versionId) {
      const rows = await query<VoteRow>(
        `select id, device_id, version_id, country, region, road, unsupervised, ratings, general_comment, recovery_hash, recovery_code_enc, created_at, updated_at
         from tad_votes where device_id = $1 and version_id = $2`,
        [deviceId, versionId],
      );
      return rows[0] ? rowToVote(rows[0]) : null;
    },
    async findVoteByRecoveryHash(recoveryHash, versionId) {
      const rows = await query<VoteRow>(
        `select id, device_id, version_id, country, region, road, unsupervised, ratings, general_comment, recovery_hash, created_at, updated_at
         from tad_votes where recovery_hash = $1 and version_id = $2`,
        [recoveryHash, versionId],
      );
      return rows[0] ? rowToVote(rows[0]) : null;
    },
    async setRecoveryHash(voteId, recoveryHash, recoveryCodeEnc = null) {
      const updated = await query<{ recovery_hash: string }>(
        `update tad_votes set recovery_hash = $2, recovery_code_enc = $3
         where id = $1 and (recovery_hash is null or recovery_hash = $2)
         returning recovery_hash`,
        [voteId, recoveryHash, recoveryCodeEnc],
      );
      if (updated[0]?.recovery_hash) return updated[0].recovery_hash;
      const rows = await query<{ recovery_hash: string | null }>(
        `select recovery_hash from tad_votes where id = $1`,
        [voteId],
      );
      return rows[0]?.recovery_hash ?? null;
    },
    async findRecoveryCodes(deviceId) {
      const rows = await query<{ version_id: string; updated_at: unknown; recovery_code_enc: string | null }>(
        `select version_id, updated_at, recovery_code_enc from tad_votes where device_id = $1`,
        [deviceId],
      );
      return rows.map((row) => ({
        versionId: row.version_id,
        updatedAt: iso(row.updated_at),
        recoveryCodeEnc: row.recovery_code_enc ?? null,
      }));
    },
    async findPendingCode(deviceId, versionId) {
      const rows = await query<{
        device_id: string;
        version_id: string;
        recovery_hash: string;
        recovery_code_enc: string;
        created_at: unknown;
      }>(
        `select device_id, version_id, recovery_hash, recovery_code_enc, created_at
         from tad_pending_codes where device_id = $1 and version_id = $2`,
        [deviceId, versionId],
      );
      const row = rows[0];
      if (!row) return null;
      return {
        deviceId: row.device_id,
        versionId: row.version_id,
        recoveryHash: row.recovery_hash,
        recoveryCodeEnc: row.recovery_code_enc,
        createdAt: iso(row.created_at),
      };
    },
    async findPendingCodeByHash(recoveryHash, versionId) {
      const rows = await query<{
        device_id: string;
        version_id: string;
        recovery_hash: string;
        recovery_code_enc: string;
        created_at: unknown;
      }>(
        `select device_id, version_id, recovery_hash, recovery_code_enc, created_at
         from tad_pending_codes where recovery_hash = $1 and version_id = $2`,
        [recoveryHash, versionId],
      );
      const row = rows[0];
      if (!row) return null;
      return {
        deviceId: row.device_id,
        versionId: row.version_id,
        recoveryHash: row.recovery_hash,
        recoveryCodeEnc: row.recovery_code_enc,
        createdAt: iso(row.created_at),
      };
    },
    async insertPendingCode(row) {
      await query(
        `insert into tad_pending_codes (device_id, version_id, recovery_hash, recovery_code_enc, created_at)
         values ($1, $2, $3, $4, $5::timestamptz)
         on conflict (device_id, version_id) do nothing`,
        [row.deviceId, row.versionId, row.recoveryHash, row.recoveryCodeEnc, row.createdAt],
      );
      return (await this.findPendingCode(row.deviceId, row.versionId)) ?? row;
    },
    async deletePendingCode(deviceId, versionId) {
      await query(`delete from tad_pending_codes where device_id = $1 and version_id = $2`, [deviceId, versionId]);
    },
    async deleteExpiredPendingCodes(beforeIso) {
      await query(`delete from tad_pending_codes where created_at < $1::timestamptz`, [beforeIso]);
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
      const keys = slice.map((item) => {
        const split = item.id.lastIndexOf(":");
        return { voteId: item.id.slice(0, split), criterion: item.id.slice(split + 1) };
      });
      const rows =
        keys.length === 0
          ? []
          : await query<{
              vote_id: string;
              criterion_id: string;
              src_lang: string;
              de: string;
              en: string;
              nl: string | null;
              source_hash: string;
            }>(
              `select vote_id, criterion_id, src_lang, de, en, nl, source_hash
               from tad_comment_translations
               where (vote_id, criterion_id) in (${keys.map((_, index) => `($${index * 2 + 1}, $${index * 2 + 2})`).join(", ")})`,
              keys.flatMap((key) => [key.voteId, key.criterion]),
            );
      return {
        items: withTranslations(
          slice,
          rows.map((row) => ({
            voteId: row.vote_id,
            criterion: row.criterion_id,
            srcLang: row.src_lang,
            de: row.de,
            en: row.en,
            ...(row.nl ? { nl: row.nl } : {}),
            sourceHash: row.source_hash,
          })),
        ),
        nextOffset: next,
      };
    },
    async commentText(voteId, criterionId) {
      const rows = await query<{ general_comment: string | null; ratings: unknown }>(
        `select general_comment, ratings from tad_votes where id = $1`,
        [voteId],
      );
      const row = rows[0];
      if (!row) return null;
      if (criterionId === "general") return row.general_comment || null;
      const ratings = asJson<Record<string, { comment?: string }>>(row.ratings);
      const text = ratings[criterionId]?.comment ?? "";
      return text || null;
    },
    async upsertTranslations(items) {
      const write = async (run: QueryFn) => {
        for (const item of items) {
          await run(
            `insert into tad_comment_translations (vote_id, criterion_id, src_lang, de, en, nl, source_hash)
             values ($1, $2, $3, $4, $5, $6, $7)
             on conflict (vote_id, criterion_id) do update set
               src_lang = excluded.src_lang,
               de = excluded.de,
               en = excluded.en,
               nl = excluded.nl,
               source_hash = excluded.source_hash`,
            [item.voteId, item.criterion, item.srcLang, item.de, item.en, item.nl ?? null, item.sourceHash],
          );
        }
      };
      if (transaction) await transaction(write);
      else await write(query);
    },
    async translationsFor(keys) {
      if (keys.length === 0) return [];
      const rows = await query<{
        vote_id: string;
        criterion_id: string;
        src_lang: string;
        de: string;
        en: string;
        nl: string | null;
        source_hash: string;
      }>(
        `select vote_id, criterion_id, src_lang, de, en, nl, source_hash
         from tad_comment_translations
         where (vote_id, criterion_id) in (${keys.map((_, index) => `($${index * 2 + 1}, $${index * 2 + 2})`).join(", ")})`,
        keys.flatMap((key) => [key.voteId, key.criterion]),
      );
      return rows.map((row) => ({
        voteId: row.vote_id,
        criterion: row.criterion_id,
        srcLang: row.src_lang,
        de: row.de,
        en: row.en,
        ...(row.nl ? { nl: row.nl } : {}),
        sourceHash: row.source_hash,
      }));
    },
    async untranslated(limit, missing) {
      const votes = await query<VoteRow>(
        `select id, device_id, version_id, country, region, road, unsupervised, ratings, general_comment, recovery_hash, created_at, updated_at
         from tad_votes`,
      );
      const rows = await query<{
        vote_id: string;
        criterion_id: string;
        src_lang: string;
        de: string;
        en: string;
        nl: string | null;
        source_hash: string;
      }>(`select vote_id, criterion_id, src_lang, de, en, nl, source_hash from tad_comment_translations`);
      return untranslatedFromVotes(
        votes.map(rowToVote),
        rows.map((row) => ({
          voteId: row.vote_id,
          criterion: row.criterion_id,
          srcLang: row.src_lang,
          de: row.de,
          en: row.en,
          ...(row.nl ? { nl: row.nl } : {}),
          sourceHash: row.source_hash,
        })),
        limit,
        missing,
      );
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
  sqlStore ??= createSqlTadStore((text, params) => sql(text, params), sqlTransaction);
  return sqlStore;
}
