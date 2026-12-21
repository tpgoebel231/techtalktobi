/**
 * Poll persistence for the Grok Build Doodle app.
 * Postgres when DATABASE_URL is set, otherwise local PGlite.
 */

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { POLL_ID_RE, TOKEN_RE, type PollOption, type VoteChoice } from "./model.ts";
import { sql } from "../db.ts";

export type StoredPoll = {
  v: 1;
  id: string;
  title: string;
  hostTimezone: string;
  slotMinutes: number;
  options: PollOption[];
  adminTokenHash: string;
  createdAt: string;
  updatedAt: string;
};

export type StoredVote = {
  v: 1;
  id: string;
  name: string;
  votes: Record<string, VoteChoice>;
  editTokenHash: string;
  createdAt: string;
  updatedAt: string;
};

export interface DoodleStore {
  getPoll(id: string): Promise<StoredPoll | null>;
  putPoll(poll: StoredPoll): Promise<void>;
  listVotes(pollId: string): Promise<StoredVote[]>;
  putVote(pollId: string, vote: StoredVote): Promise<void>;
  deletePoll(id: string): Promise<void>;
}

export type QueryFn = <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<T[]>;

export function newPollId(): string {
  return randomBytes(16).toString("base64url");
}

export function newToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function tokenMatches(token: string, hash: string): boolean {
  if (!TOKEN_RE.test(token) || !/^[a-f0-9]{64}$/.test(hash)) return false;
  const actual = Buffer.from(hashToken(token), "hex");
  const expected = Buffer.from(hash, "hex");
  return timingSafeEqual(actual, expected);
}

export function assertPollId(id: string): string {
  if (!POLL_ID_RE.test(id)) throw new Error("invalid poll id");
  return id;
}

function assertVoteId(id: string): string {
  if (!POLL_ID_RE.test(id)) throw new Error("invalid vote id");
  return id;
}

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

type PollRow = {
  id: string;
  title: string;
  host_timezone: string;
  slot_minutes: number;
  options: unknown;
  admin_token_hash: string;
  created_at: unknown;
  updated_at: unknown;
};

type VoteRow = {
  id: string;
  name: string;
  votes: unknown;
  edit_token_hash: string;
  created_at: unknown;
  updated_at: unknown;
};

function rowToPoll(row: PollRow): StoredPoll {
  return {
    v: 1,
    id: row.id,
    title: row.title,
    hostTimezone: row.host_timezone,
    slotMinutes: Number(row.slot_minutes),
    options: asJson<PollOption[]>(row.options),
    adminTokenHash: row.admin_token_hash,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}

function rowToVote(row: VoteRow): StoredVote {
  return {
    v: 1,
    id: row.id,
    name: row.name,
    votes: asJson<Record<string, VoteChoice>>(row.votes),
    editTokenHash: row.edit_token_hash,
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}

export function createSqlDoodleStore(query: QueryFn): DoodleStore {
  return {
    async getPoll(id) {
      const rows = await query<PollRow>(
        `select id, title, host_timezone, slot_minutes, options, admin_token_hash, created_at, updated_at
         from doodle_polls where id = $1`,
        [assertPollId(id)],
      );
      return rows[0] ? rowToPoll(rows[0]) : null;
    },
    async putPoll(poll) {
      assertPollId(poll.id);
      await query(
        `insert into doodle_polls
           (id, title, host_timezone, slot_minutes, options, admin_token_hash, created_at, updated_at)
         values ($1, $2, $3, $4, $5::jsonb, $6, $7::timestamptz, $8::timestamptz)
         on conflict (id) do update set
           title = excluded.title,
           host_timezone = excluded.host_timezone,
           slot_minutes = excluded.slot_minutes,
           options = excluded.options,
           admin_token_hash = excluded.admin_token_hash,
           updated_at = excluded.updated_at`,
        [
          poll.id,
          poll.title,
          poll.hostTimezone,
          poll.slotMinutes,
          JSON.stringify(poll.options),
          poll.adminTokenHash,
          poll.createdAt,
          poll.updatedAt,
        ],
      );
    },
    async listVotes(pollId) {
      const rows = await query<VoteRow>(
        `select id, name, votes, edit_token_hash, created_at, updated_at
         from doodle_votes where poll_id = $1
         order by created_at, id`,
        [assertPollId(pollId)],
      );
      return rows.map(rowToVote);
    },
    async putVote(pollId, vote) {
      const key = assertPollId(pollId);
      assertVoteId(vote.id);
      await query(
        `insert into doodle_votes
           (poll_id, id, name, votes, edit_token_hash, created_at, updated_at)
         values ($1, $2, $3, $4::jsonb, $5, $6::timestamptz, $7::timestamptz)
         on conflict (poll_id, id) do update set
           name = excluded.name,
           votes = excluded.votes,
           edit_token_hash = excluded.edit_token_hash,
           updated_at = excluded.updated_at`,
        [
          key,
          vote.id,
          vote.name,
          JSON.stringify(vote.votes),
          vote.editTokenHash,
          vote.createdAt,
          vote.updatedAt,
        ],
      );
    },
    async deletePoll(id) {
      await query(`delete from doodle_polls where id = $1`, [assertPollId(id)]);
    },
  };
}

export function createMemoryDoodleStore(): DoodleStore {
  const polls = new Map<string, StoredPoll>();
  const votes = new Map<string, Map<string, StoredVote>>();
  return {
    async getPoll(id) {
      return polls.get(assertPollId(id)) ?? null;
    },
    async putPoll(poll) {
      polls.set(assertPollId(poll.id), poll);
    },
    async listVotes(pollId) {
      const bucket = votes.get(assertPollId(pollId));
      return bucket ? [...bucket.values()] : [];
    },
    async putVote(pollId, vote) {
      const key = assertPollId(pollId);
      assertVoteId(vote.id);
      const bucket = votes.get(key) ?? new Map<string, StoredVote>();
      bucket.set(vote.id, vote);
      votes.set(key, bucket);
    },
    async deletePoll(id) {
      const key = assertPollId(id);
      polls.delete(key);
      votes.delete(key);
    },
  };
}

export class DoodleUnavailable extends Error {
  constructor() {
    super("doodle store unavailable");
  }
}

let sqlStore: DoodleStore | null = null;

export function doodleStoreFromEnv(): DoodleStore {
  sqlStore ??= createSqlDoodleStore((text, params) => sql(text, params));
  return sqlStore;
}

export type ExportItem = {
  poll: StoredPoll;
  votes: StoredVote[];
};

export type DoodleExport = {
  v: 1;
  exportedAt: string;
  items: ExportItem[];
};

function isStoredPoll(value: unknown): value is StoredPoll {
  if (!value || typeof value !== "object") return false;
  const poll = value as StoredPoll;
  return (
    poll.v === 1 &&
    POLL_ID_RE.test(poll.id) &&
    typeof poll.title === "string" &&
    typeof poll.hostTimezone === "string" &&
    typeof poll.slotMinutes === "number" &&
    Array.isArray(poll.options) &&
    typeof poll.adminTokenHash === "string" &&
    /^[a-f0-9]{64}$/.test(poll.adminTokenHash) &&
    typeof poll.createdAt === "string" &&
    typeof poll.updatedAt === "string"
  );
}

function isStoredVote(value: unknown): value is StoredVote {
  if (!value || typeof value !== "object") return false;
  const vote = value as StoredVote;
  return (
    vote.v === 1 &&
    POLL_ID_RE.test(vote.id) &&
    typeof vote.name === "string" &&
    !!vote.votes &&
    typeof vote.votes === "object" &&
    typeof vote.editTokenHash === "string" &&
    /^[a-f0-9]{64}$/.test(vote.editTokenHash) &&
    typeof vote.createdAt === "string" &&
    typeof vote.updatedAt === "string"
  );
}

export function parseDoodleExport(raw: unknown): DoodleExport {
  if (!raw || typeof raw !== "object") throw new Error("export must be a JSON object");
  const body = raw as { v?: unknown; exportedAt?: unknown; items?: unknown; polls?: unknown };
  const itemsRaw = Array.isArray(body.items)
    ? body.items
    : Array.isArray(body.polls)
      ? body.polls
      : null;
  if (!itemsRaw) throw new Error("export is missing items");
  const items: ExportItem[] = [];
  for (const entry of itemsRaw) {
    if (!entry || typeof entry !== "object") throw new Error("export item is invalid");
    const record = entry as { poll?: unknown; votes?: unknown } & Partial<StoredPoll>;
    const poll = isStoredPoll(record.poll) ? record.poll : isStoredPoll(record) ? (record as StoredPoll) : null;
    if (!poll) throw new Error("export poll is invalid");
    const votesRaw = Array.isArray(record.votes) ? record.votes : [];
    const votes: StoredVote[] = [];
    for (const vote of votesRaw) {
      if (!isStoredVote(vote)) throw new Error(`export vote is invalid for poll ${poll.id}`);
      votes.push(vote);
    }
    items.push({ poll, votes });
  }
  return {
    v: 1,
    exportedAt: typeof body.exportedAt === "string" ? body.exportedAt : new Date().toISOString(),
    items,
  };
}

export async function importDoodleExport(
  store: DoodleStore,
  raw: unknown,
): Promise<{ polls: number; votes: number }> {
  const data = parseDoodleExport(raw);
  let votes = 0;
  for (const item of data.items) {
    await store.putPoll(item.poll);
    for (const vote of item.votes) {
      await store.putVote(item.poll.id, vote);
      votes += 1;
    }
  }
  return { polls: data.items.length, votes };
}
