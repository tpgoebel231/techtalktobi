import { sql, type SqlQuery } from "../db.ts";
import { hashSecret, newSessionSecret, verifySecret } from "./crypto.ts";
import type { BatchPayload } from "./validate.ts";
import type { NormalizedDecision } from "./decision.ts";
import type { WebhookConfig } from "./webhook.ts";

export type BatchMeta = { batch_id: string; uploaded_at: string };

export type ReviewStore = {
  ensureSessionSecret: () => Promise<string>;
  rotateSessionSecret: () => Promise<void>;
  getPasswordHash: () => Promise<string | null>;
  setPassword: (password: string) => Promise<void>;
  checkPassword: (password: string) => Promise<boolean>;
  getAdminKeyHash: () => Promise<string | null>;
  setAdminKey: (adminKey: string) => Promise<void>;
  checkAdminKey: (adminKey: string) => Promise<boolean>;
  getWebhook: () => Promise<WebhookConfig | null>;
  setWebhook: (config: { url: string; key: string; keyHeader: string } | null) => Promise<void>;
  rememberConfigSignature: (signatureHash: string) => Promise<boolean>;
  listBatches: () => Promise<BatchMeta[]>;
  loadBatch: (batchId: string) => Promise<BatchPayload | null>;
  saveBatch: (batch: BatchPayload, uploadedAt?: string) => Promise<void>;
  deleteBatch: (batchId: string) => Promise<number>;
  loadDecisions: (batchId: string) => Promise<NormalizedDecision[]>;
  saveDecisions: (batchId: string, decisions: NormalizedDecision[]) => Promise<void>;
  saveSubmission: (batchId: string, submittedAt: string, commentIds: unknown[]) => Promise<void>;
  countRecentFailures: (ipHash: string, sinceIso: string) => Promise<{ ip: number; global: number }>;
  recordLoginFailure: (ipHash: string) => Promise<void>;
  clearLoginFailures: () => Promise<number>;
  pruneLoginFailures: (beforeIso: string) => Promise<void>;
};

const SETTING = {
  sessionSecret: "session_secret",
  passwordHash: "password_hash",
  adminKeyHash: "admin_key_hash",
  webhookUrl: "webhook_url",
  webhookKey: "webhook_key",
  webhookKeyHeader: "webhook_key_header",
} as const;

function asIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toISOString();
}

function asPayload<T>(value: unknown): T {
  if (typeof value === "string") return JSON.parse(value) as T;
  return value as T;
}

export function createSqlReviewStore(query: SqlQuery = sql): ReviewStore {
  async function getSetting(key: string): Promise<string | null> {
    const rows = await query<{ value: string }>("select value from review_settings where key = $1", [key]);
    return rows[0]?.value ?? null;
  }

  async function setSetting(key: string, value: string): Promise<void> {
    await query(
      `insert into review_settings (key, value, updated_at)
       values ($1, $2, now())
       on conflict (key) do update set value = excluded.value, updated_at = now()`,
      [key, value],
    );
  }

  async function deleteSetting(key: string): Promise<void> {
    await query("delete from review_settings where key = $1", [key]);
  }

  return {
    async ensureSessionSecret() {
      const existing = await getSetting(SETTING.sessionSecret);
      if (existing) return existing;
      const created = newSessionSecret();
      await query(
        `insert into review_settings (key, value) values ($1, $2)
         on conflict (key) do nothing`,
        [SETTING.sessionSecret, created],
      );
      return (await getSetting(SETTING.sessionSecret)) ?? created;
    },

    async rotateSessionSecret() {
      await setSetting(SETTING.sessionSecret, newSessionSecret());
    },

    async getPasswordHash() {
      return getSetting(SETTING.passwordHash);
    },

    async setPassword(password: string) {
      await setSetting(SETTING.passwordHash, await hashSecret(password));
    },

    async checkPassword(password: string) {
      const stored = await getSetting(SETTING.passwordHash);
      if (!stored) throw new Error("server not configured");
      return typeof password === "string" && (await verifySecret(password, stored));
    },

    async getAdminKeyHash() {
      return getSetting(SETTING.adminKeyHash);
    },

    async setAdminKey(adminKey: string) {
      await setSetting(SETTING.adminKeyHash, await hashSecret(adminKey));
    },

    async checkAdminKey(adminKey: string) {
      const stored = await getSetting(SETTING.adminKeyHash);
      if (!stored || !adminKey) return false;
      return verifySecret(adminKey, stored);
    },

    async getWebhook() {
      const url = (await getSetting(SETTING.webhookUrl)) ?? "";
      const key = (await getSetting(SETTING.webhookKey)) ?? "";
      const keyHeader = (await getSetting(SETTING.webhookKeyHeader)) ?? "";
      if (!url || !key) return null;
      return { url, key, keyHeader };
    },

    async setWebhook(config) {
      if (!config) {
        await deleteSetting(SETTING.webhookUrl);
        await deleteSetting(SETTING.webhookKey);
        await deleteSetting(SETTING.webhookKeyHeader);
        return;
      }
      await setSetting(SETTING.webhookUrl, config.url);
      await setSetting(SETTING.webhookKey, config.key);
      if (config.keyHeader) await setSetting(SETTING.webhookKeyHeader, config.keyHeader);
      else await deleteSetting(SETTING.webhookKeyHeader);
    },

    async rememberConfigSignature(signatureHash: string) {
      await query("delete from review_config_nonces where used_at < now() - interval '1 day'");
      const rows = await query<{ signature_hash: string }>(
        `insert into review_config_nonces (signature_hash) values ($1)
         on conflict (signature_hash) do nothing
         returning signature_hash`,
        [signatureHash],
      );
      return rows.length > 0;
    },

    async listBatches() {
      const rows = await query<{ batch_id: string; uploaded_at: unknown }>(
        "select batch_id, uploaded_at from review_batches order by uploaded_at desc, batch_id desc",
      );
      return rows.map((row) => ({ batch_id: row.batch_id, uploaded_at: asIso(row.uploaded_at) }));
    },

    async loadBatch(batchId: string) {
      const rows = await query<{ payload: unknown }>("select payload from review_batches where batch_id = $1", [batchId]);
      return rows[0] ? asPayload<BatchPayload>(rows[0].payload) : null;
    },

    async saveBatch(batch: BatchPayload, uploadedAt = new Date().toISOString()) {
      const generated = typeof batch.generated_at === "string" ? batch.generated_at : null;
      await query(
        `insert into review_batches (batch_id, generated_at, uploaded_at, payload)
         values ($1, $2::timestamptz, $3::timestamptz, $4::jsonb)
         on conflict (batch_id) do update set
           generated_at = excluded.generated_at,
           uploaded_at = excluded.uploaded_at,
           payload = excluded.payload`,
        [batch.batch_id, generated, uploadedAt, JSON.stringify(batch)],
      );
      await query("delete from review_comments where batch_id = $1", [batch.batch_id]);
      for (const video of batch.videos) {
        for (const comment of video.comments) {
          await query(
            `insert into review_comments (batch_id, comment_id, video_id, payload)
             values ($1, $2, $3, $4::jsonb)`,
            [batch.batch_id, String(comment.comment_id), video.video_id ?? null, JSON.stringify(comment)],
          );
        }
      }
    },

    async deleteBatch(batchId: string) {
      const decisions = await query<{ n: number | string }>(
        "select count(*)::int as n from review_decisions where batch_id = $1",
        [batchId],
      );
      const batches = await query<{ n: number | string }>(
        "select count(*)::int as n from review_batches where batch_id = $1",
        [batchId],
      );
      await query("delete from review_decisions where batch_id = $1", [batchId]);
      await query("delete from review_batches where batch_id = $1", [batchId]);
      return Number(decisions[0]?.n ?? 0) + Number(batches[0]?.n ?? 0);
    },

    async loadDecisions(batchId: string) {
      const rows = await query<{ payload: unknown }>(
        "select payload from review_decisions where batch_id = $1 order by comment_id",
        [batchId],
      );
      return rows.map((row) => asPayload<NormalizedDecision>(row.payload));
    },

    async saveDecisions(batchId: string, decisions: NormalizedDecision[]) {
      for (const decision of decisions) {
        await query(
          `insert into review_decisions (batch_id, comment_id, payload, decided_at)
           values ($1, $2, $3::jsonb, $4::timestamptz)
           on conflict (batch_id, comment_id) do update set
             payload = excluded.payload,
             decided_at = excluded.decided_at`,
          [batchId, String(decision.comment_id), JSON.stringify(decision), decision.decided_at],
        );
      }
    },

    async saveSubmission(batchId: string, submittedAt: string, commentIds: unknown[]) {
      await query(
        `insert into review_submissions (batch_id, submitted_at, comment_ids, count)
         values ($1, $2::timestamptz, $3::jsonb, $4)`,
        [batchId, submittedAt, JSON.stringify(commentIds), commentIds.length],
      );
    },

    async countRecentFailures(ipHash: string, sinceIso: string) {
      const ipRows = await query<{ n: number | string }>(
        "select count(*)::int as n from review_login_failures where ip_hash = $1 and failed_at >= $2::timestamptz",
        [ipHash, sinceIso],
      );
      const globalRows = await query<{ n: number | string }>(
        "select count(*)::int as n from review_login_failures where failed_at >= $1::timestamptz",
        [sinceIso],
      );
      return { ip: Number(ipRows[0]?.n ?? 0), global: Number(globalRows[0]?.n ?? 0) };
    },

    async recordLoginFailure(ipHash: string) {
      await query("insert into review_login_failures (ip_hash) values ($1)", [ipHash]);
    },

    async clearLoginFailures() {
      const rows = await query<{ n: number | string }>("select count(*)::int as n from review_login_failures");
      await query("delete from review_login_failures");
      return Number(rows[0]?.n ?? 0);
    },

    async pruneLoginFailures(beforeIso: string) {
      await query("delete from review_login_failures where failed_at < $1::timestamptz", [beforeIso]);
    },
  };
}

let defaultStore: ReviewStore | null = null;

export function reviewStoreFromEnv(): ReviewStore {
  defaultStore ??= createSqlReviewStore();
  return defaultStore;
}
