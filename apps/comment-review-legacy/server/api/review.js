import { cors, requireSession, listAll, latestPerGroup, loadBatch, loadDecisions, validId } from "../lib/common.js";

export async function batchIndex() {
  const latest = latestPerGroup(await listAll("batches/"));
  return [...latest.entries()]
    .map(([group, b]) => ({ batch_id: group.split("/")[1], uploaded_at: new Date(b.uploadedAt).toISOString() }))
    .sort((a, b) => (a.uploaded_at < b.uploaded_at ? 1 : -1));
}

export default async function handler(req, res) {
  if (cors(req, res, "GET")) return;
  if (req.method !== "GET") return res.status(405).json({ error: "method not allowed" });
  if (!requireSession(req, res)) return;
  try {
    const batches = await batchIndex();
    let id = req.query?.batch_id;
    if (id && !validId(id)) return res.status(400).json({ error: "bad batch_id" });
    if (!id) id = batches[0]?.batch_id;
    if (!id) return res.status(200).json({ batches: [], batch: null, decisions: [] });
    const batch = await loadBatch(id);
    if (!batch) return res.status(404).json({ error: "batch not found", batches });
    const decisions = await loadDecisions(id);
    return res.status(200).json({ batches: batches.slice(0, 60), batch, decisions });
  } catch (e) {
    console.error("review error", e?.message);
    return res.status(500).json({ error: "server error" });
  }
}
