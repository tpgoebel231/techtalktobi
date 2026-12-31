import assert from "node:assert/strict";
import { after, beforeEach, describe, it } from "node:test";
import type { PGlite } from "@electric-sql/pglite";
import { handleReviewRequest, setReviewSleep } from "./http.server.ts";
import { importLegacyFiles } from "./import.ts";
import { freshStore, sampleBatch } from "./test-helpers.ts";
import type { ReviewStore } from "./store.server.ts";

const ADMIN = "admin-key-16chars";

describe("legacy Blob import", () => {
  let db: PGlite;
  let store: ReviewStore;

  beforeEach(async () => {
    if (db) await db.close();
    ({ db, store } = await freshStore());
    await store.setAdminKey(ADMIN);
    setReviewSleep(async () => undefined);
  });

  after(async () => {
    if (db) await db.close();
  });

  it("loads timestamped Blob JSON files and keeps the latest version of each object", async () => {
    const older = { ...sampleBatch, videos: [{ ...sampleBatch.videos[0], title: "old title" }] };
    const newer = { ...sampleBatch, videos: [{ ...sampleBatch.videos[0], title: "new title" }] };
    const result = await importLegacyFiles(store, [
      {
        pathname: "batches/test-2026-11-15/0001731700000000-aaaa.json",
        json: older,
      },
      {
        pathname: "batches/test-2026-11-15/0001731700001000-bbbb.json",
        json: newer,
      },
      {
        pathname: "decisions/test-2026-11-15/test-c1/0001731700002000-cccc.json",
        json: {
          batch_id: "test-2026-11-15",
          comment_id: "test-c1",
          action: "skip",
          reply_text: "first",
          instructions: "",
          like: false,
          heart: false,
          decided_at: "2026-11-16T10:00:00.000Z",
        },
      },
      {
        pathname: "decisions/test-2026-11-15/test-c1/0001731700003000-dddd.json",
        json: {
          batch_id: "test-2026-11-15",
          comment_id: "test-c1",
          action: "post",
          reply_text: "latest reply",
          instructions: "",
          like: true,
          heart: false,
          decided_at: "2026-11-16T11:00:00.000Z",
        },
      },
      {
        pathname: "ratelimit/ip-abc/0001731700004000-eeee.json",
        json: { at: "2026-11-16T11:00:00.000Z" },
      },
    ]);
    assert.equal(result.ok, true);
    assert.equal(result.batches, 1);
    assert.equal(result.decisions, 1);
    const batch = await store.loadBatch("test-2026-11-15");
    assert.equal(batch?.videos[0]?.title, "new title");
    const decisions = await store.loadDecisions("test-2026-11-15");
    assert.equal(decisions.length, 1);
    assert.equal(decisions[0]?.reply_text, "latest reply");
    assert.equal(decisions[0]?.like, true);
  });

  it("imports through the admin HTTP op and rejects a missing admin key", async () => {
    const denied = await handleReviewRequest(
      new Request("http://localhost/api/admin/import", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ files: [] }),
      }),
      store,
    );
    assert.equal(denied.status, 401);

    const imported = await handleReviewRequest(
      new Request("http://localhost/api/admin/import", {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${ADMIN}` },
        body: JSON.stringify({
          files: [
            {
              pathname: "batches/test-2026-11-15/0001731700001000-bbbb.json",
              content: JSON.stringify(sampleBatch),
            },
          ],
        }),
      }),
      store,
    );
    assert.equal(imported.status, 200);
    const body = (await imported.json()) as { ok: boolean; batches: number };
    assert.equal(body.ok, true);
    assert.equal(body.batches, 1);
    assert.equal((await store.loadBatch("test-2026-11-15"))?.batch_id, "test-2026-11-15");
  });
});
