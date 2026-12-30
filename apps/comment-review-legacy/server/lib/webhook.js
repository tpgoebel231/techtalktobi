const WEBHOOK_TIMEOUT_MS = 5000;
const HEADER_NAME_RE = /^[A-Za-z0-9!#$%&'*+\-.^_`|~]+$/;

export function webhookConfigured() {
  return Boolean(process.env.REVIEW_WEBHOOK_URL && process.env.REVIEW_WEBHOOK_KEY);
}

function webhookHeaders() {
  const key = process.env.REVIEW_WEBHOOK_KEY;
  const custom = String(process.env.REVIEW_WEBHOOK_KEY_HEADER || "").trim();
  const headers = { "Content-Type": "application/json" };
  if (custom) {
    if (!HEADER_NAME_RE.test(custom)) {
      console.error("webhook bad custom header name");
      headers.Authorization = `Bearer ${key}`;
      headers["X-Webhook-Key"] = key;
      return headers;
    }
    headers[custom] = key;
    return headers;
  }
  headers.Authorization = `Bearer ${key}`;
  headers["X-Webhook-Key"] = key;
  return headers;
}

// POST the payload. Never log the URL or key (fetch error messages can include the URL).
export async function postWebhook(payload) {
  const url = process.env.REVIEW_WEBHOOK_URL;
  const key = process.env.REVIEW_WEBHOOK_KEY;
  if (!url || !key) return { configured: false };
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), WEBHOOK_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: webhookHeaders(),
      body: JSON.stringify(payload),
      signal: ac.signal,
    });
    try {
      await res.arrayBuffer();
    } catch {
      // ignore body read errors
    }
    console.log("webhook status", res.status);
    return { configured: true, status: res.status };
  } catch (e) {
    const kind = e?.name === "AbortError" ? "timeout" : "error";
    const strip = (m) => String(m || "").split(url).join("[url]").split(key).join("[key]").slice(0, 200);
    const detail = `${e?.name || ""}: ${strip(e?.message)} | ${strip(e?.cause?.code)} ${strip(e?.cause?.message)}`;
    console.error("webhook", kind, detail);
    return { configured: true, status: null, error: `${kind} (${detail})` };
  } finally {
    clearTimeout(timer);
  }
}

// After a successful Blob write: fire-and-forget. Prefer waitUntil so the
// response can return immediately while the POST still finishes on Vercel.
// If waitUntil is unavailable, await with the 5 s timeout. Errors never throw.
export async function notifySubmitSaved(payload) {
  if (!webhookConfigured()) return;
  const run = postWebhook(payload);
  try {
    const mod = await import("@vercel/functions");
    if (typeof mod.waitUntil === "function") {
      mod.waitUntil(run.catch(() => {}));
      return;
    }
  } catch {
    // package or runtime missing; fall through and await
  }
  try {
    await run;
  } catch {
    // already logged inside postWebhook
  }
}
