import assert from "node:assert/strict";
import { after, beforeEach, describe, it } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { applyMigrations } from "../db.ts";
import {
  allowRateLimit,
  memoryRateLimitKeys,
  memoryRateLimitSize,
  rateLimitBucketKey,
  retryAfterSeconds,
  resetMemoryRateLimit,
  setRateLimitQuery,
} from "./rate-limit.ts";

describe("TAD rate limiter", () => {
  const db = new PGlite();

  beforeEach(async () => {
    process.env.TAD_NOTIFY_SECRET = "test-secret";
    await applyMigrations(db);
    await db.query("delete from tad_rate_limits");
    resetMemoryRateLimit();
    setRateLimitQuery(async (text, params = []) => {
      const result = await db.query(text, params);
      return result.rows as never;
    });
  });

  after(async () => {
    setRateLimitQuery(null);
    await db.close();
  });

  it("allows requests under the limit and stores only a keyed hash", async () => {
    const ip = "203.0.113.44";
    assert.equal(await allowRateLimit("vote", ip, 2, 60_000, 1_000), true);
    assert.equal(await allowRateLimit("vote", ip, 2, 60_000, 1_100), true);
    const rows = await db.query<{ bucket_key: string; count: number }>(
      "select bucket_key, count from tad_rate_limits",
    );
    assert.equal(rows.rows.length, 1);
    assert.equal(rows.rows[0]?.bucket_key, rateLimitBucketKey("vote", ip));
    assert.equal(rows.rows[0]?.bucket_key.includes(ip), false);
    assert.equal(Number(rows.rows[0]?.count), 2);
  });

  it("blocks the request that exceeds the limit", async () => {
    assert.equal(await allowRateLimit("recover", "203.0.113.45", 2, 60_000, 2_000), true);
    assert.equal(await allowRateLimit("recover", "203.0.113.45", 2, 60_000, 2_100), true);
    assert.equal(await allowRateLimit("recover", "203.0.113.45", 2, 60_000, 2_200), false);
    assert.equal(await allowRateLimit("recover", "203.0.113.45", 2, 60_000, 2_300), false);
    const rows = await db.query<{ count: number }>(
      "select count from tad_rate_limits where bucket_key = $1",
      [rateLimitBucketKey("recover", "203.0.113.45")],
    );
    assert.equal(Number(rows.rows[0]?.count), 2);
  });

  it("starts a new count when the fixed window rolls over", async () => {
    const windowMs = 60_000;
    assert.equal(await allowRateLimit("vote", "203.0.113.46", 1, windowMs, 0), true);
    assert.equal(await allowRateLimit("vote", "203.0.113.46", 1, windowMs, 10), false);
    assert.equal(await allowRateLimit("vote", "203.0.113.46", 1, windowMs, windowMs), true);
  });

  it("deletes rows older than 24 hours", async () => {
    const now = Date.parse("2026-12-29T12:00:00.000Z");
    await db.query(
      `insert into tad_rate_limits (bucket_key, window_start, count)
       values ('old', $1::timestamptz, 4)`,
      [new Date(now - 25 * 60 * 60 * 1000).toISOString()],
    );
    assert.equal(await allowRateLimit("read", "203.0.113.47", 600, 60_000, now), true);
    const old = await db.query("select bucket_key from tad_rate_limits where bucket_key = 'old'");
    assert.equal(old.rows.length, 0);
  });

  it("falls back to the memory limiter when the database query fails", async () => {
    setRateLimitQuery(async () => {
      throw new Error("db down");
    });
    assert.equal(await allowRateLimit("vote", "203.0.113.48", 1, 60_000, 5_000), true);
    assert.equal(await allowRateLimit("vote", "203.0.113.48", 1, 60_000, 5_100), false);
  });

  it("evicts the oldest memory bucket instead of clearing every bucket", async () => {
    setRateLimitQuery(async () => {
      throw new Error("db down");
    });
    for (let i = 0; i < 5000; i++) {
      assert.equal(await allowRateLimit("read", `198.51.100.${i}`, 1, 60_000, 8_000), true);
    }
    assert.equal(memoryRateLimitSize(), 5000);
    assert.equal(await allowRateLimit("read", "203.0.113.49", 1, 60_000, 8_100), true);
    assert.equal(memoryRateLimitSize(), 5000);
    assert.equal(await allowRateLimit("read", "198.51.100.0", 1, 60_000, 8_200), true);
    assert.equal(await allowRateLimit("read", "198.51.100.4999", 1, 60_000, 8_300), false);
  });

  it("hashes memory keys and refuses requests when the secret is missing", async () => {
    setRateLimitQuery(async () => {
      throw new Error("db down");
    });
    assert.equal(await allowRateLimit("vote", "203.0.113.48", 1, 60_000, 5_000), true);
    assert.equal(memoryRateLimitKeys().some((key) => key.includes("203.0.113.48")), false);
    const previous = process.env.TAD_NOTIFY_SECRET;
    delete process.env.TAD_NOTIFY_SECRET;
    try {
      assert.equal(await allowRateLimit("vote", "203.0.113.48", 5, 60_000, 5_200), false);
    } finally {
      process.env.TAD_NOTIFY_SECRET = previous;
    }
  });

  it("reports seconds until the fixed window ends", () => {
    assert.equal(retryAfterSeconds(60_000, 10_000), 50);
    assert.equal(retryAfterSeconds(60_000, 59_100), 1);
  });
});
