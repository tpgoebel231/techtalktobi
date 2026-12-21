import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { applyMigrations } from "../db.ts";
import {
  createSqlDoodleStore,
  hashToken,
  importDoodleExport,
  type StoredPoll,
  type StoredVote,
} from "./store.server.ts";

const poll: StoredPoll = {
  v: 1,
  id: "oldBlobPollIdAAAAAAA01",
  title: "Thursday sync",
  hostTimezone: "Europe/Berlin",
  slotMinutes: 60,
  options: [
    {
      id: "2026-12-08T08:00:00.000Z",
      startUtc: "2026-12-08T08:00:00.000Z",
      endUtc: "2026-12-08T09:00:00.000Z",
    },
  ],
  adminTokenHash: hashToken("A".repeat(43)),
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
};

const vote: StoredVote = {
  v: 1,
  id: "oldBlobVoteIdAAAAAAA01",
  name: "Ada",
  votes: { "2026-12-08T08:00:00.000Z": "yes" },
  editTokenHash: hashToken("B".repeat(43)),
  createdAt: "2026-12-01T11:00:00.000Z",
  updatedAt: "2026-12-01T11:00:00.000Z",
};

describe("postgres doodle store", () => {
  const db = new PGlite();

  after(async () => {
    await db.close();
  });

  it("round-trips a poll and its votes, then deletes both", async () => {
    await applyMigrations(db);
    const store = createSqlDoodleStore(async (text, params = []) => {
      const result = await db.query(text, params);
      return result.rows as never;
    });

    await store.putPoll(poll);
    await store.putVote(poll.id, vote);
    const loaded = await store.getPoll(poll.id);
    assert.equal(loaded?.title, "Thursday sync");
    assert.equal(loaded?.adminTokenHash, poll.adminTokenHash);
    assert.deepEqual(loaded?.options, poll.options);
    const votes = await store.listVotes(poll.id);
    assert.equal(votes.length, 1);
    assert.equal(votes[0]?.name, "Ada");
    assert.deepEqual(votes[0]?.votes, vote.votes);

    await store.putPoll({ ...poll, title: "Friday sync", updatedAt: "2026-12-02T10:00:00.000Z" });
    assert.equal((await store.getPoll(poll.id))?.title, "Friday sync");

    await store.deletePoll(poll.id);
    assert.equal(await store.getPoll(poll.id), null);
    assert.deepEqual(await store.listVotes(poll.id), []);
  });
});

describe("blob export import", () => {
  const db = new PGlite();

  after(async () => {
    await db.close();
  });

  it("inserts fixture polls idempotently and keeps ids and hashes", async () => {
    await applyMigrations(db);
    const store = createSqlDoodleStore(async (text, params = []) => {
      const result = await db.query(text, params);
      return result.rows as never;
    });
    const fixture = {
      v: 1,
      exportedAt: "2026-12-21T00:00:00.000Z",
      items: [{ poll, votes: [vote] }],
    };
    const first = await importDoodleExport(store, fixture);
    const second = await importDoodleExport(store, fixture);
    assert.deepEqual(first, { polls: 1, votes: 1 });
    assert.deepEqual(second, { polls: 1, votes: 1 });
    const loaded = await store.getPoll(poll.id);
    assert.equal(loaded?.id, poll.id);
    assert.equal(loaded?.adminTokenHash, poll.adminTokenHash);
    const votes = await store.listVotes(poll.id);
    assert.equal(votes.length, 1);
    assert.equal(votes[0]?.editTokenHash, vote.editTokenHash);
    const count = await db.query<{ n: number }>("select count(*)::int as n from doodle_polls");
    assert.equal(count.rows[0]?.n, 1);
  });
});
