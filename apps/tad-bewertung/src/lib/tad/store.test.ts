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
    assert.deepEqual(
      versions.map((item) => item.id),
      ["tad-14.2.2.5", "tad-14.2.2.6", "tad-14.2.2.7", "tad-14.3.13"],
    );
    assert.equal(versions[0]?.labels.DE, "FSD (Supervised) 14.2.2.5");
    assert.equal(versions[3]?.labels.DE, "TAD 14.3.13");
    assert.equal(versions[3]?.labels.IT, "TAD 14.3.13");
    assert.equal(versions[3]?.current, true);
    assert.equal(Object.keys(versions[3]?.labels ?? {}).length, 14);
    const ratings = Object.fromEntries(CRITERION_IDS.map((id) => [id, { score: 8, comment: "" }]));
    const first = await store.upsertVote({
      deviceId: "device_aaaaaaaaaaaa",
      versionId: "tad-14.3.13",
      country: "CH",
      region: "Zürich",
      road: "stadt",
      unsupervised: "nein",
      generalComment: "",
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
      generalComment: "",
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
    const count = await db.query<{ n: number }>(
      "select count(*)::int as n from tad_votes where device_id = 'device_aaaaaaaaaaaa'",
    );
    assert.equal(count.rows[0]?.n, 1);
    const demo = await db.query<{ n: number }>(
      "select count(*)::int as n from tad_votes where device_id in ('demo-1', 'demo-2', 'demo-3')",
    );
    assert.equal(demo.rows[0]?.n, 0);
  });

  it("lists comments publicly and drops the report table", async () => {
    await applyMigrations(db);
    const tables = await db.query<{ table_name: string }>(
      `select table_name from information_schema.tables
       where table_name = 'tad_comment_reports'`,
    );
    assert.equal(tables.rows.length, 0);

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
      generalComment: "",
      ratings,
    });
    const page = await store.comments(
      { versionId: "tad-14.3.13", country: "DE", region: "Bayern", road: "autobahn" },
      "c5",
      0,
    );
    assert.equal(page.items.some((item) => item.comment === "Bitte prüfen."), true);
  });

  it("deletes only the second end-to-end test vote", async () => {
    await applyMigrations(db);
    const ratings = Object.fromEntries(CRITERION_IDS.map((id) => [id, { score: 6, comment: "" }]));
    const store = createSqlTadStore(async (text, params = []) => {
      const result = await db.query(text, params);
      return result.rows as never;
    });
    await store.upsertVote({
      deviceId: "test-stefan-e2e-0002",
      versionId: "tad-14.3.13",
      country: "DE",
      region: "Nordrhein-Westfalen",
      road: "stadt",
      unsupervised: "nein",
      generalComment: "",
      ratings,
    });
    await db.query("delete from tad_votes where device_id = 'test-stefan-e2e-0002'");
    const left = await db.query<{ n: number }>(
      "select count(*)::int as n from tad_votes where device_id = 'test-stefan-e2e-0002'",
    );
    const demo = await db.query<{ n: number }>(
      "select count(*)::int as n from tad_votes where device_id in ('demo-1', 'demo-2', 'demo-3')",
    );
    assert.equal(left.rows[0]?.n, 0);
    assert.equal(demo.rows[0]?.n, 0);
  });

  it("shows a single score without a spread", async () => {
    await applyMigrations(db);
    const store = createSqlTadStore(async (text, params = []) => {
      const result = await db.query(text, params);
      return result.rows as never;
    });
    const ratings = Object.fromEntries(CRITERION_IDS.map((id) => [id, { score: 8, comment: "" }]));
    await store.upsertVote({
      deviceId: "device_dddddddddddd",
      versionId: "tad-14.3.13",
      country: "DE",
      region: "Hessen",
      road: "land",
      unsupervised: "nein",
      generalComment: "",
      ratings,
    });
    const results = await store.results({
      versionId: "tad-14.3.13",
      country: "DE",
      region: "Hessen",
      road: "land",
    });
    assert.equal(results.voteCount, 1);
    assert.equal(results.criteria[0]?.average, 8);
    assert.equal(results.criteria[0]?.stdev, null);
    assert.equal(Number.isNaN(results.criteria[0]?.stdev), false);
    assert.equal(results.unsupervised.hidden, false);
  });

  it("stores and overwrites a general comment", async () => {
    await applyMigrations(db);
    const store = createSqlTadStore(async (text, params = []) => {
      const result = await db.query(text, params);
      return result.rows as never;
    });
    const ratings = Object.fromEntries(CRITERION_IDS.map((id) => [id, { score: 7, comment: "" }]));
    await store.upsertVote({
      deviceId: "device_eeeeeeeeeeee",
      versionId: "tad-14.3.13",
      country: "IT",
      region: "Lombardy",
      road: "stadt",
      unsupervised: "nein",
      generalComment: "Erste Fassung.",
      ratings,
    });
    await store.upsertVote({
      deviceId: "device_eeeeeeeeeeee",
      versionId: "tad-14.3.13",
      country: "IT",
      region: "Lombardy",
      road: "stadt",
      unsupervised: "ja",
      generalComment: "Zweite Fassung.",
      ratings,
    });
    const page = await store.comments(
      { versionId: "tad-14.3.13", country: "IT", region: "Lombardy", road: "stadt" },
      "general",
      0,
    );
    assert.equal(page.items.length, 1);
    assert.equal(page.items[0]?.comment, "Zweite Fassung.");
    const column = await db.query<{ general_comment: string }>(
      "select general_comment from tad_votes where device_id = 'device_eeeeeeeeeeee'",
    );
    assert.equal(column.rows[0]?.general_comment, "Zweite Fassung.");
  });

  it("upserts section summaries", async () => {
    await applyMigrations(db);
    const store = createSqlTadStore(async (text, params = []) => {
      const result = await db.query(text, params);
      return result.rows as never;
    });
    await store.upsertSummaries({
      version: "tad-14.3.13",
      lang: "en",
      model: "summary-model",
      generatedAt: "2026-12-29T10:00:00.000Z",
      items: [{ section: "general", text: "First summary.", commentCount: 1, inputHash: "one" }],
    });
    await store.upsertSummaries({
      version: "tad-14.3.13",
      lang: "en",
      model: "summary-model",
      generatedAt: "2026-12-29T10:05:00.000Z",
      items: [{ section: "general", text: "Updated summary.", commentCount: 2, inputHash: "two" }],
    });
    const rows = await store.listSummaries("tad-14.3.13", "en");
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.text, "Updated summary.");
    assert.equal(rows[0]?.commentCount, 2);
  });

  it("keeps de and en when a Dutch translation is added", async () => {
    await applyMigrations(db);
    const store = createSqlTadStore(async (text, params = []) => {
      const result = await db.query(text, params);
      return result.rows as never;
    });
    await store.upsertTranslations([
      {
        voteId: "vote-nl",
        criterion: "c5",
        srcLang: "de",
        de: "Bitte prüfen.",
        en: "Please check.",
        sourceHash: "a".repeat(64),
      },
    ]);
    await store.upsertTranslations([
      {
        voteId: "vote-nl",
        criterion: "c5",
        srcLang: "de",
        de: "Bitte prüfen.",
        en: "Please check.",
        nl: "Graag controleren.",
        sourceHash: "a".repeat(64),
      },
    ]);
    const rows = await store.translationsFor([{ voteId: "vote-nl", criterion: "c5" }]);
    assert.deepEqual(rows[0], {
      voteId: "vote-nl",
      criterion: "c5",
      srcLang: "de",
      de: "Bitte prüfen.",
      en: "Please check.",
      nl: "Graag controleren.",
      sourceHash: "a".repeat(64),
    });
  });

  it("keeps the first recovery hash when two saves race", async () => {
    await applyMigrations(db);
    const store = createSqlTadStore(async (text, params = []) => {
      const result = await db.query(text, params);
      return result.rows as never;
    });
    const ratings = Object.fromEntries(CRITERION_IDS.map((id) => [id, { score: 8, comment: "" }]));
    const saved = await store.upsertVote({
      deviceId: "device_racehash0001",
      versionId: "tad-14.3.13",
      country: "DE",
      region: "Bayern",
      road: "autobahn",
      unsupervised: "nein",
      generalComment: "",
      ratings,
    });
    const [first, second] = await Promise.all([
      store.setRecoveryHash(saved.vote.id, "hash-one"),
      store.setRecoveryHash(saved.vote.id, "hash-two"),
    ]);
    assert.equal(first, second);
    assert.equal(first === "hash-one" || first === "hash-two", true);
    const stored = await store.findVote("device_racehash0001", "tad-14.3.13");
    assert.equal(stored?.recoveryHash, first);
  });

  it("stores an encrypted recovery code beside the hash", async () => {
    await applyMigrations(db);
    const store = createSqlTadStore(async (text, params = []) => {
      const result = await db.query(text, params);
      return result.rows as never;
    });
    const ratings = Object.fromEntries(CRITERION_IDS.map((id) => [id, { score: 8, comment: "" }]));
    const saved = await store.upsertVote({
      deviceId: "device_enccodecode01",
      versionId: "tad-14.3.13",
      country: "DE",
      region: "Bayern",
      road: "autobahn",
      unsupervised: "nein",
      generalComment: "",
      ratings,
    });
    await store.setRecoveryHash(saved.vote.id, "hash-one", "encrypted-code");
    const rows = await store.findRecoveryCodes("device_enccodecode01");
    assert.equal(rows[0]?.recoveryCodeEnc, "encrypted-code");
    const column = await db.query<{ recovery_hash: string; recovery_code_enc: string }>(
      "select recovery_hash, recovery_code_enc from tad_votes where device_id = 'device_enccodecode01'",
    );
    assert.equal(column.rows[0]?.recovery_hash, "hash-one");
    assert.equal(column.rows[0]?.recovery_code_enc, "encrypted-code");
  });

  it("drops the temporary recovery-code export table", async () => {
    await applyMigrations(db);
    const tables = await db.query<{ table_name: string }>(
      `select table_name from information_schema.tables
       where table_name = 'tad_codeexport'`,
    );
    assert.equal(tables.rows.length, 0);
  });
});
