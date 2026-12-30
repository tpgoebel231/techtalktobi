import { requireAdmin } from "../../lib/common.js";
import { webhookConfigured, postWebhook } from "../../lib/webhook.js";

export default async function handler(req, res) {
  if (req.headers.origin) return res.status(403).json({ error: "admin endpoints are not for browsers" });
  if (!requireAdmin(req, res)) return;
  if (req.method !== "POST") return res.status(405).json({ error: "method not allowed" });
  try {
    if (!webhookConfigured()) return res.status(200).json({ status: "not configured" });
    const result = await postWebhook({
      batch_id: "test",
      submitted_at: new Date().toISOString(),
      count: 0,
      comment_ids: [],
      test: true,
    });
    return res.status(200).json({ status: result.status ?? result.error ?? "error" });
  } catch (e) {
    console.error("test-webhook error", e?.message);
    return res.status(500).json({ error: "server error" });
  }
}
