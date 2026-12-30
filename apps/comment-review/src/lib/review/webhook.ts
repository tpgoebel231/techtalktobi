const WEBHOOK_TIMEOUT_MS = 5000;
const HEADER_NAME_RE = /^[A-Za-z0-9!#$%&'*+\-.^_`|~]+$/;

export type WebhookConfig = {
  url: string;
  key: string;
  keyHeader: string;
};

export type WebhookResult = {
  configured: boolean;
  status?: number | null;
  error?: string;
};

type FetchLike = typeof fetch;

let fetchImpl: FetchLike = fetch;

export function setWebhookFetch(next: FetchLike | null): void {
  fetchImpl = next ?? fetch;
}

export function webhookConfigured(config: WebhookConfig | null): config is WebhookConfig {
  return Boolean(config?.url && config?.key);
}

function webhookHeaders(config: WebhookConfig): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const custom = config.keyHeader.trim();
  if (custom) {
    if (!HEADER_NAME_RE.test(custom)) {
      console.error("webhook bad custom header name");
      headers.Authorization = `Bearer ${config.key}`;
      headers["X-Webhook-Key"] = config.key;
      return headers;
    }
    headers[custom] = config.key;
    return headers;
  }
  headers.Authorization = `Bearer ${config.key}`;
  headers["X-Webhook-Key"] = config.key;
  return headers;
}

export async function postWebhook(config: WebhookConfig | null, payload: unknown): Promise<WebhookResult> {
  if (!webhookConfigured(config)) return { configured: false };
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), WEBHOOK_TIMEOUT_MS);
  try {
    const res = await fetchImpl(config.url, {
      method: "POST",
      headers: webhookHeaders(config),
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
  } catch (error) {
    const err = error as { name?: string; message?: string; cause?: { code?: string; message?: string } };
    const kind = err?.name === "AbortError" ? "timeout" : "error";
    const strip = (message: unknown) =>
      String(message || "")
        .split(config.url)
        .join("[url]")
        .split(config.key)
        .join("[key]")
        .slice(0, 200);
    const detail = `${err?.name || ""}: ${strip(err?.message)} | ${strip(err?.cause?.code)} ${strip(err?.cause?.message)}`;
    console.error("webhook", kind, detail);
    return { configured: true, status: null, error: `${kind} (${detail})` };
  } finally {
    clearTimeout(timer);
  }
}

export async function notifySubmitSaved(config: WebhookConfig | null, payload: unknown): Promise<void> {
  if (!webhookConfigured(config)) return;
  try {
    await postWebhook(config, payload);
  } catch {
    // already logged inside postWebhook
  }
}
