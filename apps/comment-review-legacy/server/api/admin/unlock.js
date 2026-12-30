import { requireAdmin, listAll, deleteMany } from "../../lib/common.js";

// POST /api/admin/unlock: clears all login rate-limit counters (use after a lockout).
export default async function handler(req, res) {
  if (req.headers.origin) return res.status(403).json({ error: "admin endpoints are not for browsers" });
  if (!requireAdmin(req, res)) return;
  if (req.method !== "POST") return res.status(405).json({ error: "method not allowed" });
  try {
    const blobs = await listAll("ratelimit/");
    if (blobs.length) await deleteMany(blobs);
    return res.status(200).json({ ok: true, cleared: blobs.length });
  } catch (e) {
    console.error("unlock error", e?.message);
    return res.status(500).json({ error: "server error" });
  }
}
