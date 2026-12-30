import crypto from "node:crypto";
import { put, list, get, del } from "@vercel/blob";

const ALLOWED_ORIGINS = new Set(["https://techtalktobi.com", "https://www.techtalktobi.com"]);
const SESSION_TTL_SECONDS = 4 * 60 * 60;
const ACCESS = "private";

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function cors(req, res, methods) {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", methods + ", OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
    res.setHeader("Access-Control-Max-Age", "600");
  }
  if (req.method === "OPTIONS") {
    res.status(origin && ALLOWED_ORIGINS.has(origin) ? 204 : 403).end();
    return true;
  }
  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    res.status(403).json({ error: "origin not allowed" });
    return true;
  }
  return false;
}

function safeEqual(a, b) {
  const ha = crypto.createHash("sha256").update(String(a)).digest();
  const hb = crypto.createHash("sha256").update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

export function checkPassword(pw) {
  const expected = process.env.REVIEW_PASSWORD;
  if (!expected) throw new Error("server not configured");
  return typeof pw === "string" && safeEqual(pw, expected);
}

function sign(payload) {
  return crypto.createHmac("sha256", process.env.REVIEW_SESSION_SECRET).update(payload).digest("base64url");
}

export function issueToken() {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const payload = Buffer.from(JSON.stringify({ sub: "reviewer", exp })).toString("base64url");
  return { token: `${payload}.${sign(payload)}`, expires_at: new Date(exp * 1000).toISOString() };
}

function bearer(req) {
  const h = req.headers.authorization || "";
  const m = /^Bearer\s+(.+)$/i.exec(h);
  return m ? m[1].trim() : "";
}

export function requireSession(req, res) {
  const t = bearer(req);
  const [payload, sig] = t.split(".");
  if (!payload || !sig || !process.env.REVIEW_SESSION_SECRET || !safeEqual(sig, sign(payload))) {
    res.status(401).json({ error: "unauthorized" });
    return false;
  }
  try {
    const { exp } = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (typeof exp !== "number" || exp * 1000 < Date.now()) {
      res.status(401).json({ error: "session expired" });
      return false;
    }
  } catch {
    res.status(401).json({ error: "unauthorized" });
    return false;
  }
  return true;
}

export function requireAdmin(req, res) {
  const t = bearer(req);
  const key = process.env.REVIEW_ADMIN_KEY;
  if (!key || !t || !safeEqual(t, key)) {
    res.status(401).json({ error: "unauthorized" });
    return false;
  }
  return true;
}

export function clientIp(req) {
  const xf = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return xf || String(req.headers["x-real-ip"] || "unknown");
}

export function ipKey(ip) {
  return crypto.createHmac("sha256", process.env.REVIEW_SESSION_SECRET || "x").update(ip).digest("hex").slice(0, 24);
}

// ---- Blob helpers (private store; every write is a new timestamped object, latest wins) ----

const ID_RE = /^[A-Za-z0-9._-]{1,120}$/;
export const validId = (s) => typeof s === "string" && ID_RE.test(s);

const stamp = () => `${Date.now().toString().padStart(15, "0")}-${crypto.randomBytes(4).toString("hex")}`;

export async function putJson(pathname, data) {
  await put(pathname, JSON.stringify(data), {
    access: ACCESS,
    contentType: "application/json",
    addRandomSuffix: false,
    allowOverwrite: false,
  });
}

export async function putVersioned(prefix, data) {
  await putJson(`${prefix}/${stamp()}.json`, data);
}

export async function listAll(prefix) {
  const out = [];
  let cursor;
  do {
    const r = await list({ prefix, cursor, limit: 1000 });
    out.push(...r.blobs);
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor);
  return out;
}

export async function readJson(pathname) {
  const r = await get(pathname, { access: ACCESS, useCache: false });
  if (!r || r.statusCode !== 200) return null;
  return JSON.parse(await new Response(r.stream).text());
}

export async function deleteMany(blobs) {
  const urls = blobs.map((b) => b.url);
  for (let i = 0; i < urls.length; i += 500) await del(urls.slice(i, i + 500));
}

// Latest object per "group" (the path segment before the version file).
export function latestPerGroup(blobs) {
  const m = new Map();
  for (const b of blobs) {
    const group = b.pathname.slice(0, b.pathname.lastIndexOf("/"));
    const cur = m.get(group);
    if (!cur || b.pathname > cur.pathname) m.set(group, b);
  }
  return m;
}

export async function loadBatch(batchId) {
  const blobs = await listAll(`batches/${batchId}/`);
  if (!blobs.length) return null;
  blobs.sort((a, b) => (a.pathname < b.pathname ? 1 : -1));
  return readJson(blobs[0].pathname);
}

export async function listBatches() {
  const blobs = await listAll("batches/");
  const latest = latestPerGroup(blobs);
  const metas = [];
  for (const [group] of latest) {
    const id = group.split("/")[1];
    metas.push(id);
  }
  return metas;
}

export async function loadDecisions(batchId) {
  const blobs = await listAll(`decisions/${batchId}/`);
  const latest = latestPerGroup(blobs);
  const results = await Promise.all([...latest.values()].map((b) => readJson(b.pathname)));
  return results.filter(Boolean).sort((a, b) => String(a.comment_id).localeCompare(String(b.comment_id)));
}

export function validateBatch(b) {
  const errs = [];
  if (!b || typeof b !== "object") return ["body must be a JSON object"];
  if (!validId(b.batch_id)) errs.push("batch_id must match [A-Za-z0-9._-]{1,120}");
  if (!Array.isArray(b.videos) || !b.videos.length) errs.push("videos must be a non-empty array");
  const seen = new Set();
  (b.videos || []).forEach((v, i) => {
    if (!v || typeof v.title !== "string") errs.push(`videos[${i}].title required`);
    if (!Array.isArray(v?.comments)) errs.push(`videos[${i}].comments must be an array`);
    (v?.comments || []).forEach((c, j) => {
      if (!validId(c?.comment_id)) errs.push(`videos[${i}].comments[${j}].comment_id invalid`);
      else if (seen.has(c.comment_id)) errs.push(`duplicate comment_id ${c.comment_id}`);
      else seen.add(c.comment_id);
      if (typeof c?.text !== "string") errs.push(`videos[${i}].comments[${j}].text required`);
    });
  });
  return errs;
}

export function body(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") {
    try {
      return JSON.parse(req.body);
    } catch {
      return null;
    }
  }
  return null;
}
