import { requireAdmin, loadBatch, loadDecisions, validId } from "../../lib/common.js";

export default async function handler(req, res) {
  if (req.headers.origin) return res.status(403).json({ error: "admin endpoints are not for browsers" });
  if (!requireAdmin(req, res)) return;
  if (req.method !== "GET") return res.status(405).json({ error: "method not allowed" });
  try {
    const id = req.query?.batch_id;
    if (!validId(id)) return res.status(400).json({ error: "batch_id required" });
    const batch = await loadBatch(id);
    if (!batch) return res.status(404).json({ error: "batch not found" });
    const decisions = await loadDecisions(id);
    const total = batch.videos.reduce((n, v) => n + v.comments.length, 0);
    return res.status(200).json({ batch_id: id, total_comments: total, decisions });
  } catch (e) {
    console.error("admin decisions error", e?.message);
    return res.status(500).json({ error: "server error" });
  }
}
