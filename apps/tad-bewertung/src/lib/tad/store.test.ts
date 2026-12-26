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

  it("auto-hides only after three devices and three networks, without storing an IP", async () => {
    await applyMigrations(db);
    const columns = await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns
       where table_name = 'tad_comment_reports'`,
    );
    assert.equal(
      columns.rows.some((row) => row.column_name === "ip_hash"),
      false,
    );

    const store = createSqlTadStore(async (text, params = []) => {
      const result = await db.query(text, params);
      return result.rows as never;
    });
    const ratings = Object.fromEntries(
      CRITERION_IDS.map((id) => [id, { score: 7, comment: id === "c5" ? "Bitte prüfen." : "" }]),
    );
    await store.upsertVote({
      deviceId: "device_bbbbbbbbbbbb",
      versionId: "tad-14.3.13",
      country: "DE",
      region: "Bayern",
      road: "autobahn",
      unsupervised: "nein",
      drivesSelf: true,
      ratings,
    });
    const page = await store.comments(
      { versionId: "tad-14.3.13", country: "DE", region: "Bayern", road: "autobahn" },
      "c5",
      0,
    );
    const commentId = page.items[0]!.id;

    for (const device of ["reporter_aaaaaaaa", "reporter_bbbbbbbb", "reporter_cccccccc"]) {
      const result = await store.reportComment(commentId, device, "203.0.113.10");
      assert.equal(result.hidden, false);
    }
    const still = await store.comments(
      { versionId: "tad-14.3.13", country: "DE", region: "Bayern", road: "autobahn" },
      "c5",
      0,
    );
    assert.equal(still.items.length, 1);

    await store.reportComment(commentId, "reporter_dddddddd", "203.0.113.11");
    const hidden = await store.reportComment(commentId, "reporter_eeeeeeee", "203.0.113.12");
    assert.equal(hidden.hidden, true);
    const gone = await store.comments(
      { versionId: "tad-14.3.13", country: "DE", region: "Bayern", road: "autobahn" },
      "c5",
      0,
    );
    assert.equal(gone.items.length, 0);

    const stored = await db.query("select * from tad_comment_reports where comment_id = $1", [commentId]);
    assert.equal(stored.rows.length, 5);
    assert.equal(
      stored.rows.every((row) => !Object.keys(row as object).includes("ip_hash")),
      true,
    );
  });
});
