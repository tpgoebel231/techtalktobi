import { PGlite } from "@electric-sql/pglite";
import { applyMigrations } from "../db.ts";
import { createSqlReviewStore, type ReviewStore } from "./store.server.ts";

export async function freshStore(): Promise<{ db: PGlite; store: ReviewStore }> {
  const db = new PGlite();
  await applyMigrations(db);
  const store = createSqlReviewStore(async (text, params = []) => {
    const result = await db.query(text, params);
    return result.rows as never;
  });
  await store.ensureSessionSecret();
  return { db, store };
}

export const sampleBatch = {
  batch_id: "test-2026-11-15",
  generated_at: "2026-11-15T23:30:00Z",
  videos: [
    {
      video_id: "TEST_VIDEO_A",
      title: "[TEST] Fake video A",
      url: "https://www.youtube.com/@TeslaTobi",
      thumb: "https://techtalktobi.com/og.jpg",
      comments: [
        {
          comment_id: "test-c1",
          author: "@test_user_one",
          text: "TEST COMMENT 1",
          published_at: "2026-11-15T10:00:00Z",
          like_count: 12,
          proposed_reply: "TEST REPLY 1",
        },
        {
          comment_id: "test-c2",
          author: "@test_user_two",
          text: "TEST COMMENT 2",
          proposed_reply: "TEST REPLY 2",
        },
      ],
    },
  ],
};
