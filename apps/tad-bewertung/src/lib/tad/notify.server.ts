import { createHash, createHmac } from "node:crypto";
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
    criteria: CRITERIA.map((item) => ({
      id: item.id,
      label: item.text,
      score: vote.ratings[item.id]?.score ?? null,
      comment: vote.ratings[item.id]?.comment ?? "",
    })),
  };
}

function notifyUrl(): string {
  return process.env.TAD_NOTIFY_URL?.trim() ?? "";
}

function notifySecret(): string {
  return process.env.TAD_NOTIFY_SECRET?.trim() ?? "";
}

function notifyKey(): string {
  return process.env.TAD_NOTIFY_KEY?.trim() ?? "";
}

function signingSecret(): { name: "TAD_NOTIFY_KEY" | "TAD_NOTIFY_SECRET"; value: string } {
  const key = notifyKey();
  if (key) return { name: "TAD_NOTIFY_KEY", value: key };
  return { name: "TAD_NOTIFY_SECRET", value: notifySecret() };
}

function sha256First12(value: string): string {
  return value ? createHash("sha256").update(value).digest("hex").slice(0, 12) : "";
}

/** Temporary diagnostic. Never returns the secret or the full webhook URL. */
export function notifyCheck(): {
  urlSet: boolean;
  secretSet: boolean;
  keySet: boolean;
  urlHost: string;
  secretSha256First12: string;
  keySha256First12: string;
  signingWith: "TAD_NOTIFY_KEY" | "TAD_NOTIFY_SECRET";
} {
  const url = notifyUrl();
  const secret = notifySecret();
  const key = notifyKey();
  let urlHost = "";
  if (url) {
    try {
      urlHost = new URL(url).host;
    } catch {
      urlHost = "";
    }
  }
  return {
    urlSet: url !== "",
    secretSet: secret !== "",
    keySet: key !== "",
    urlHost,
    secretSha256First12: sha256First12(secret),
    keySha256First12: sha256First12(key),
    signingWith: signingSecret().name,
  };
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
    "x-tad-event": change === "update" ? "vote.updated" : "vote.created",
  };
  const secret = signingSecret().value;
  if (secret) {
    headers["x-hub-signature-256"] = `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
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
