import { validId } from "./config.ts";
import type { ReviewStore } from "./store.server.ts";
import { validateBatch, type BatchPayload } from "./validate.ts";
import type { NormalizedDecision } from "./decision.ts";

export type LegacyFile = {
  pathname: string;
  json?: unknown;
  content?: unknown;
  uploadedAt?: string;
  uploaded_at?: string;
};

export type ImportResult = {
  ok: true;
  files: number;
  batches: number;
  decisions: number;
  skipped: number;
  ignored: string[];
};

type Versioned = {
  pathname: string;
  stamp: string;
  uploadedAt: string;
  data: unknown;
};

function stampFromPath(pathname: string): string {
  const base = pathname.slice(pathname.lastIndexOf("/") + 1).replace(/\.json$/i, "");
  return base;
}

function uploadedAtOf(file: LegacyFile, stamp: string): string {
  const raw = file.uploadedAt || file.uploaded_at;
  if (typeof raw === "string" && !Number.isNaN(Date.parse(raw))) return new Date(raw).toISOString();
  const ms = Number(stamp.slice(0, 15));
  if (Number.isFinite(ms) && ms > 0) return new Date(ms).toISOString();
  return new Date().toISOString();
}

function parseData(file: LegacyFile): unknown {
  if (file.json !== undefined) return file.json;
  if (typeof file.content === "string") {
    try {
      return JSON.parse(file.content);
    } catch {
      return null;
    }
  }
  if (file.content !== undefined) return file.content;
  return null;
}

function normalizePath(pathname: string): string {
  return pathname.replace(/^\/+/, "").replace(/\\/g, "/");
}

export function collectLegacyFiles(body: unknown): LegacyFile[] | null {
  if (!body || typeof body !== "object") return null;
  if (Array.isArray(body)) return body as LegacyFile[];
  const record = body as Record<string, unknown>;
  if (Array.isArray(record.files)) return record.files as LegacyFile[];
  if (typeof record.pathname === "string") return [record as LegacyFile];
  return null;
}

function latestByGroup(files: Versioned[]): Map<string, Versioned> {
  const latest = new Map<string, Versioned>();
  for (const file of files) {
    const group = file.pathname.slice(0, file.pathname.lastIndexOf("/"));
    const current = latest.get(group);
    if (!current || file.pathname > current.pathname) latest.set(group, file);
  }
  return latest;
}

export async function importLegacyFiles(store: ReviewStore, files: LegacyFile[]): Promise<ImportResult> {
  const ignored: string[] = [];
  const batches: Versioned[] = [];
  const decisions: Versioned[] = [];
  let skipped = 0;

  for (const file of files) {
    if (!file || typeof file.pathname !== "string") {
      skipped += 1;
      continue;
    }
    const pathname = normalizePath(file.pathname);
    const data = parseData(file);
    if (data == null) {
      skipped += 1;
      ignored.push(pathname);
      continue;
    }
    const stamp = stampFromPath(pathname);
    const uploadedAt = uploadedAtOf(file, stamp);
    if (pathname.startsWith("batches/") && pathname.endsWith(".json")) {
      batches.push({ pathname, stamp, uploadedAt, data });
      continue;
    }
    if (pathname.startsWith("decisions/") && pathname.endsWith(".json")) {
      decisions.push({ pathname, stamp, uploadedAt, data });
      continue;
    }
    skipped += 1;
    if (!pathname.startsWith("ratelimit/")) ignored.push(pathname);
  }

  let importedBatches = 0;
  for (const file of latestByGroup(batches).values()) {
    const parts = file.pathname.split("/");
    const batchId = parts[1] ?? "";
    const payload = file.data && typeof file.data === "object" ? ({ ...(file.data as object) } as BatchPayload) : null;
    if (!payload || !validId(batchId)) {
      skipped += 1;
      ignored.push(file.pathname);
      continue;
    }
    if (!payload.batch_id) payload.batch_id = batchId;
    const errs = validateBatch(payload);
    if (errs.length) {
      skipped += 1;
      ignored.push(file.pathname);
      continue;
    }
    await store.saveBatch(payload, file.uploadedAt);
    importedBatches += 1;
  }

  const latestDecisions = new Map<string, Versioned>();
  for (const file of decisions) {
    const parts = file.pathname.split("/");
    const batchId = parts[1] ?? "";
    const commentId = parts[2] ?? "";
    if (!validId(batchId) || !validId(commentId)) {
      skipped += 1;
      ignored.push(file.pathname);
      continue;
    }
    const key = `${batchId}/${commentId}`;
    const current = latestDecisions.get(key);
    if (!current || file.pathname > current.pathname) latestDecisions.set(key, file);
  }

  let importedDecisions = 0;
  const byBatch = new Map<string, NormalizedDecision[]>();
  for (const file of latestDecisions.values()) {
    const parts = file.pathname.split("/");
    const batchId = parts[1] ?? "";
    const data = file.data && typeof file.data === "object" ? (file.data as Record<string, unknown>) : null;
    if (!data) {
      skipped += 1;
      ignored.push(file.pathname);
      continue;
    }
    const decision: NormalizedDecision = {
      batch_id: typeof data.batch_id === "string" ? data.batch_id : batchId,
      comment_id: typeof data.comment_id === "string" ? data.comment_id : parts[2],
      action: typeof data.action === "string" ? data.action : "",
      reply_text: typeof data.reply_text === "string" ? data.reply_text : "",
      instructions: typeof data.instructions === "string" ? data.instructions : "",
      like: data.like === true,
      heart: data.heart === true,
      decided_at:
        typeof data.decided_at === "string" && !Number.isNaN(Date.parse(data.decided_at))
          ? new Date(data.decided_at).toISOString()
          : file.uploadedAt,
    };
    const list = byBatch.get(batchId) ?? [];
    list.push(decision);
    byBatch.set(batchId, list);
    importedDecisions += 1;
  }
  for (const [batchId, list] of byBatch) {
    await store.saveDecisions(batchId, list);
  }

  return {
    ok: true,
    files: files.length,
    batches: importedBatches,
    decisions: importedDecisions,
    skipped,
    ignored: ignored.slice(0, 50),
  };
}
