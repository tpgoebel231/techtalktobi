import { requireAdmin, validateBatch, putVersioned, listAll, deleteMany, validId, body } from "../../lib/common.js";
import { batchIndex } from "../review.js";

export default async function handler(req, res) {
  if (req.headers.origin) return res.status(403).json({ error: "admin endpoints are not for browsers" });
  if (!requireAdmin(req, res)) return;
  try {
    if (req.method === "GET") return res.status(200).json({ batches: await batchIndex() });
    if (req.method === "POST") {
      const b = body(req);
      const errs = validateBatch(b);
      if (errs.length) return res.status(400).json({ error: errs.join("; ") });
      if (!b.generated_at) b.generated_at = new Date().toISOString();
      await putVersioned(`batches/${b.batch_id}`, b);
      const comments = b.videos.reduce((n, v) => n + v.comments.length, 0);
      return res.status(200).json({ ok: true, batch_id: b.batch_id, videos: b.videos.length, comments });
    }
    if (req.method === "DELETE") {
      const id = req.query?.batch_id;
      if (!validId(id)) return res.status(400).json({ error: "batch_id required" });
      const blobs = [...(await listAll(`batches/${id}/`)), ...(await listAll(`decisions/${id}/`))];
      if (blobs.length) await deleteMany(blobs);
      return res.status(200).json({ ok: true, deleted_objects: blobs.length });
    }
    return res.status(405).json({ error: "method not allowed" });
  } catch (e) {
    console.error("admin batch error", e?.message);
    return res.status(500).json({ error: "server error" });
  }
}
