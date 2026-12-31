import { createHmac } from "node:crypto";
import { CRITERION_IDS } from "./catalog.ts";
import { isDemoDevice } from "./outlier.ts";
import type { StoredVote } from "./store.server.ts";

const NOTIFY_TIMEOUT_MS = 5000;

export type VoteNotice = {
  generalComment: string;
  change: "new" | "update";
  version: string;
  country: string;
  region: string;
  road: string;
  unsupervised: string;
  voteId: string;
  deviceId: string;
  createdAt: string;
  updatedAt: string;
  criteria: { id: string; score: number | null; comment?: string }[];
};

export function voteNotice(vote: StoredVote, change: "new" | "update"): VoteNotice {
  return {
    generalComment: vote.generalComment,
    change,
    version: vote.versionId,
    country: vote.country,
    region: vote.region,
    road: vote.road,
    unsupervised: vote.unsupervised,
    voteId: vote.id,
    deviceId: vote.deviceId,
    createdAt: vote.createdAt,
    updatedAt: vote.updatedAt,
    criteria: CRITERION_IDS.map((id) => {
      const comment = vote.ratings[id]?.comment ?? "";
      return {
        id,
        score: vote.ratings[id]?.score ?? null,
        ...(comment ? { comment } : {}),
      };
    }),
  };
}

function notifyUrl(): string {
  return process.env.TAD_NOTIFY_URL?.trim() ?? "";
}

/** Exact stored secret bytes. Signing uses this value. */
function notifySecretExact(): string {
  return process.env.TAD_NOTIFY_SECRET ?? "";
}

/**
 * Await the webhook with a short timeout so a serverless host cannot freeze
 * the request before the POST finishes. A missing URL, a demo vote, or a
 * failed POST never affects the saved vote.
 */
export type EmailCodeNotice = {
  type: "emailcode";
  email: string;
  lang: "de" | "en" | "nl";
  code: string;
  optInVersion: boolean;
  optInWeekly: boolean;
  requestedAt: string;
};

async function postSigned(body: string, event: string): Promise<void> {
  const url = notifyUrl();
  if (!url) {
    console.info("[tad] notify skipped no-url");
    return;
  }
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "x-tad-event": event,
  };
  const secret = notifySecretExact();
  if (secret) {
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
    headers["X-Tad-Signature"] = `t=${timestamp},v1=${signature}`;
  } else {
    console.info("[tad] notify unsigned");
  }
  try {
    const response = await fetch(url, {
      method: "POST",
      headers,
      body,
      signal: AbortSignal.timeout(NOTIFY_TIMEOUT_MS),
    });
    console.info("[tad] notify status", response.status);
  } catch (error) {
    const reason = error instanceof Error && error.name === "TimeoutError" ? "timeout" : "error";
    console.error("[tad] notify failed", reason);
  }
}

/** Forwards an email-code request. Does not change vote notification payloads. */
export async function notifyEmailCode(notice: EmailCodeNotice): Promise<boolean> {
  const url = notifyUrl();
  if (!url) {
    console.error("[tad] emailcode notify missing url");
    return false;
  }
  const body = JSON.stringify(notice);
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "x-tad-event": "emailcode",
  };
  const secret = notifySecretExact();
  if (secret) {
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
    headers["X-Tad-Signature"] = `t=${timestamp},v1=${signature}`;
  } else {
    console.error("[tad] emailcode notify unsigned");
    return false;
  }
  try {
    const response = await fetch(url, {
      method: "POST",
      headers,
      body,
      signal: AbortSignal.timeout(NOTIFY_TIMEOUT_MS),
    });
    console.info("[tad] notify status", response.status);
    return response.ok;
  } catch (error) {
    const reason = error instanceof Error && error.name === "TimeoutError" ? "timeout" : "error";
    console.error("[tad] notify failed", reason);
    return false;
  }
}

export async function notifyVote(vote: StoredVote, change: "new" | "update"): Promise<void> {
  if (isDemoDevice(vote.deviceId)) {
    console.info("[tad] notify skipped demo");
    return;
  }
  const url = notifyUrl();
  if (!url) {
    console.info("[tad] notify skipped no-url");
    return;
  }
  const body = JSON.stringify(voteNotice(vote, change));
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "x-tad-event": "vote.saved",
  };
  const secret = notifySecretExact();
  if (secret) {
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
    headers["X-Tad-Signature"] = `t=${timestamp},v1=${signature}`;
  } else {
    console.info("[tad] notify unsigned");
  }
  try {
    const response = await fetch(url, {
      method: "POST",
      headers,
      body,
      signal: AbortSignal.timeout(NOTIFY_TIMEOUT_MS),
    });
    console.info("[tad] notify status", response.status);
  } catch (error) {
    const reason = error instanceof Error && error.name === "TimeoutError" ? "timeout" : "error";
    console.error("[tad] notify failed", reason);
  }
}
