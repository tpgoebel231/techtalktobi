import { createHmac } from "node:crypto";
import { CRITERIA } from "./catalog.ts";
import { isDemoDevice } from "./outlier.ts";
import type { StoredVote } from "./store.server.ts";

const NOTIFY_TIMEOUT_MS = 5000;

export type VoteNotice = {
  voteId: string;
  deviceId: string;
  createdAt: string;
  updatedAt: string;
  change: "new" | "update";
  version: string;
  country: string;
  region: string;
  road: string;
  unsupervised: string;
  generalComment: string;
  criteria: { id: string; label: string; score: number | null; comment: string }[];
};

export function voteNotice(vote: StoredVote, change: "new" | "update"): VoteNotice {
  return {
    voteId: vote.id,
    deviceId: vote.deviceId,
    createdAt: vote.createdAt,
    updatedAt: vote.updatedAt,
    change,
    version: vote.versionId,
    country: vote.country,
    region: vote.region,
    road: vote.road,
    unsupervised: vote.unsupervised,
    generalComment: vote.generalComment,
    criteria: CRITERIA.map((item) => ({
      id: item.id,
      label: item.text,
      score: vote.ratings[item.id]?.score ?? null,
      comment: vote.ratings[item.id]?.comment ?? "",
    })),
  };
}

/** Current vote-notification webhook. The previous routine URL is replaced even if the bound secret still holds it. */
const NOTIFY_URL = "https://api2.cursor.sh/automations/webhook/17112194-75ab-5ea8-8057-f1ba68ce6dd6";
const PREVIOUS_NOTIFY_URL = "https://api2.cursor.sh/automations/webhook/3ae065d1-a52a-5225-aa25-eaa9bed95dde";

function notifyUrl(): string {
  const configured = process.env.TAD_NOTIFY_URL?.trim() ?? "";
  if (!configured) return "";
  if (configured === PREVIOUS_NOTIFY_URL) return NOTIFY_URL;
  return configured;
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
