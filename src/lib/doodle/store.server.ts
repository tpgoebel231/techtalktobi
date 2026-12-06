/**
 * Poll persistence.
 *
 * Production: private Vercel Blob when `BLOB_READ_WRITE_TOKEN` is set
 * (the same token Helga recordings use). Objects live under `doodle/`
 * and are never exposed as public URLs.
 *
 * Local dev: `.data/doodle`, or `DOODLE_DATA_DIR`. Do not set that on Vercel.
 * On Vercel with no token the store is unavailable and the API returns 503.
 */

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { resolve as resolvePath, sep as pathSep } from "node:path";
import { POLL_ID_RE, TOKEN_RE, type PollOption, type VoteChoice } from "./model.ts";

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

function pollFile(id: string): string {
  return `polls/${assertPollId(id)}.json`;
}

function voteFile(pollId: string, voteId: string): string {
  return `votes/${assertPollId(pollId)}/${assertVoteId(voteId)}.json`;
}

type BytesKv = {
  getText(key: string): Promise<string | null>;
  putText(key: string, text: string): Promise<void>;
  delete(key: string): Promise<void>;
  list(prefix: string): Promise<string[]>;
};

function parsePoll(text: string): StoredPoll | null {
  try {
    const body = JSON.parse(text) as StoredPoll;
    if (!body || body.v !== 1 || !POLL_ID_RE.test(body.id)) return null;
    if (typeof body.adminTokenHash !== "string" || typeof body.title !== "string") return null;
    if (!Array.isArray(body.options)) return null;
    return body;
  } catch {
    return null;
  }
}

function parseVote(text: string): StoredVote | null {
  try {
    const body = JSON.parse(text) as StoredVote;
    if (!body || body.v !== 1 || !POLL_ID_RE.test(body.id)) return null;
    if (typeof body.editTokenHash !== "string" || typeof body.name !== "string") return null;
    if (!body.votes || typeof body.votes !== "object") return null;
    return body;
  } catch {
    return null;
  }
}

function createKvStore(kv: BytesKv): DoodleStore {
  return {
    async getPoll(id) {
      const text = await kv.getText(pollFile(id));
      return text ? parsePoll(text) : null;
    },
    async putPoll(poll) {
      await kv.putText(pollFile(poll.id), JSON.stringify(poll));
    },
    async listVotes(pollId) {
      const prefix = `votes/${assertPollId(pollId)}/`;
      const keys = await kv.list(prefix);
      const votes: StoredVote[] = [];
      for (const key of keys) {
        if (!key.endsWith(".json")) continue;
        const text = await kv.getText(key);
        if (!text) continue;
        const vote = parseVote(text);
        if (vote) votes.push(vote);
      }
      return votes;
    },
    async putVote(pollId, vote) {
      await kv.putText(voteFile(pollId, vote.id), JSON.stringify(vote));
    },
    async deletePoll(id) {
      const prefix = `votes/${assertPollId(id)}/`;
      const keys = await kv.list(prefix);
      for (const key of keys) await kv.delete(key);
      await kv.delete(pollFile(id));
    },
  };
}

export function createFsDoodleStore(root: string): DoodleStore {
  return createKvStore({
    async getText(key) {
      const { readFile } = await import("node:fs/promises");
      try {
        return await readFile(resolveKey(root, key), "utf8");
      } catch (error) {
        if (isEnoent(error)) return null;
        throw error;
      }
    },
    async putText(key, text) {
      const { mkdir, writeFile, rename } = await import("node:fs/promises");
      const { dirname } = await import("node:path");
      const file = resolveKey(root, key);
      await mkdir(dirname(file), { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      await writeFile(tmp, text);
      await rename(tmp, file);
    },
    async delete(key) {
      const { rm } = await import("node:fs/promises");
      await rm(resolveKey(root, key), { force: true });
    },
    async list(prefix) {
      const { readdir } = await import("node:fs/promises");
      const folder = prefix.endsWith("/") ? prefix.slice(0, -1) : prefix;
      try {
        const names = await readdir(resolveKey(root, folder));
        return names.map((name) => `${folder}/${name}`);
      } catch (error) {
        if (isEnoent(error)) return [];
        throw error;
      }
    },
  });
}

function resolveKey(root: string, key: string): string {
  if (!/^[A-Za-z0-9_./-]+$/.test(key) || key.includes("..")) throw new Error("invalid doodle key");
  const base = resolvePath(root);
  const resolved = resolvePath(base, ...key.split("/"));
  if (resolved !== base && !resolved.startsWith(base + pathSep))
    throw new Error("invalid doodle key");
  return resolved;
}

function isEnoent(error: unknown): boolean {
  return !!error && typeof error === "object" && "code" in error && error.code === "ENOENT";
}

async function readStream(stream: ReadableStream<Uint8Array>): Promise<string> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    chunks.push(value);
    total += value.byteLength;
    if (total > 200_000) throw new Error("doodle object too large");
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(out);
}

function blobPath(key: string): string {
  if (!/^[A-Za-z0-9_./-]+$/.test(key) || key.includes("..")) throw new Error("invalid doodle key");
  return `doodle/${key}`;
}

export function createBlobDoodleStore(token: string): DoodleStore {
  return createKvStore({
    async getText(key) {
      const { get } = await import("@vercel/blob");
      const result = await get(blobPath(key), { access: "private", token, useCache: false });
      if (!result || result.statusCode !== 200 || !result.stream) return null;
      return readStream(result.stream);
    },
    async putText(key, text) {
      const { put } = await import("@vercel/blob");
      await put(blobPath(key), text, {
        access: "private",
        token,
        contentType: "application/json",
        addRandomSuffix: false,
        allowOverwrite: true,
      });
    },
    async delete(key) {
      const { del } = await import("@vercel/blob");
      try {
        await del(blobPath(key), { token });
      } catch (error) {
        if (!isBlobMissing(error)) throw error;
      }
    },
    async list(prefix) {
      const { list } = await import("@vercel/blob");
      const keys: string[] = [];
      let cursor: string | undefined;
      for (let page = 0; page < 4; page += 1) {
        const result = await list({ token, prefix: blobPath(prefix), cursor, limit: 200 });
        for (const blob of result.blobs) {
          const pathname = blob.pathname.startsWith("doodle/")
            ? blob.pathname.slice("doodle/".length)
            : blob.pathname;
          if (pathname.startsWith(prefix)) keys.push(pathname);
        }
        if (!result.hasMore || !result.cursor) break;
        cursor = result.cursor;
      }
      return keys;
    },
  });
}

function isBlobMissing(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? String(error.code) : "";
  const message = "message" in error ? String(error.message) : "";
  return code === "BLOB_NOT_FOUND" || /not found/i.test(message);
}

export class DoodleUnavailable extends Error {
  constructor() {
    super("doodle store unavailable");
  }
}

export function doodleStoreFromEnv(
  env: Record<string, string | undefined> = process.env,
): DoodleStore {
  const token = env.BLOB_READ_WRITE_TOKEN?.trim();
  if (token) return createBlobDoodleStore(token);
  if (env.VERCEL) {
    return {
      async getPoll() {
        throw new DoodleUnavailable();
      },
      async putPoll() {
        throw new DoodleUnavailable();
      },
      async listVotes() {
        throw new DoodleUnavailable();
      },
      async putVote() {
        throw new DoodleUnavailable();
      },
      async deletePoll() {
        throw new DoodleUnavailable();
      },
    };
  }
  const dir = env.DOODLE_DATA_DIR?.trim() || `${process.cwd()}/.data/doodle`;
  return createFsDoodleStore(dir);
}
