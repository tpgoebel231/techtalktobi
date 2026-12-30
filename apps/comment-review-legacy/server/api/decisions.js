import { cors, requireSession, loadBatch, putVersioned, validId, body } from "../lib/common.js";
import { notifySubmitSaved } from "../lib/webhook.js";
import { normalizeDecision } from "../lib/decision.js";

export default async function handler(req, res) {
  if (cors(req, res, "POST")) return;
  if (req.method !== "POST") return res.status(405).json({ error: "method not allowed" });
  if (!requireSession(req, res)) return;
  try {
    const b = body(req);
    if (!b || !validId(b.batch_id) || !Array.isArray(b.decisions) || !b.decisions.length || b.decisions.length > 10) {
      return res.status(400).json({ error: "expected {batch_id, decisions:[1..10]}" });
    }
    const batch = await loadBatch(b.batch_id);
    if (!batch) return res.status(404).json({ error: "batch not found" });
    const ids = new Set(batch.videos.flatMap((v) => v.comments.map((c) => c.comment_id)));
    const errs = [];
    const clean = b.decisions.map((d, i) => normalizeDecision(d, b.batch_id, ids, i, errs));
    if (errs.length) return res.status(400).json({ error: errs.join("; ") });
    for (const d of clean) await putVersioned(`decisions/${b.batch_id}/${d.comment_id}`, d);
    await notifySubmitSaved({
      batch_id: b.batch_id,
      submitted_at: new Date().toISOString(),
      count: clean.length,
      comment_ids: clean.map((d) => d.comment_id),
    });
    return res.status(200).json({ saved: clean.length, decisions: clean });
  } catch (e) {
    console.error("decisions error", e?.message);
    return res.status(500).json({ error: "server error" });
  }
}
