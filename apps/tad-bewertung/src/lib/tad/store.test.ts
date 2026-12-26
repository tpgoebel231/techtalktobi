import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { applyMigrations } from "../db.ts";
import { CRITERION_IDS } from "./catalog.ts";
import { createSqlTadStore } from "./store.server.ts";

describe("postgres TAD store", () => {
  const db = new PGlite();

  after(async () => {
    await db.close();
  });

  it("lists the seeded version and upserts a vote", async () => {
    await applyMigrations(db);
    const store = createSqlTadStore(async (text, params = []) => {
      const result = await db.query(text, params);
      return result.rows as never;
    });
    const versions = await store.listVersions();
    assert.deepEqual(versions, [
      { id: "tad-14.3.13", labels: { DE: "TAD 14.3.13", CH: "TAD 14.3.13" } },
    ]);
    const ratings = Object.fromEntries(CRITERION_IDS.map((id) => [id, { score: 8, comment: "" }]));
    const first = await store.upsertVote({
      deviceId: "device_aaaaaaaaaaaa",
      versionId: "tad-14.3.13",
      country: "CH",
      region: "Zürich",
      road: "stadt",
      unsupervised: "nein",
      drivesSelf: true,
      ratings,
    });
    assert.equal(first.updated, false);
    const second = await store.upsertVote({
      deviceId: "device_aaaaaaaaaaaa",
      versionId: "tad-14.3.13",
      country: "CH",
      region: "Bern",
      road: "land",
      unsupervised: "ja",
      drivesSelf: true,
      ratings,
    });
    assert.equal(second.updated, true);
    const results = await store.results({
      versionId: "tad-14.3.13",
      country: "CH",
      region: "Bern",
      road: "land",
    });
    assert.equal(results.voteCount, 1);
    const count = await db.query<{ n: number }>("select count(*)::int as n from tad_votes");
    assert.equal(count.rows[0]?.n, 1);
  });
});
