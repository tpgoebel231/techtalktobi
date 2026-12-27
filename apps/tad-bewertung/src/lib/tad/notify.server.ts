import { createHmac } from "node:crypto";
import { CRITERIA } from "./catalog.ts";
import { isDemoDevice } from "./outlier.ts";
import type { StoredVote } from "./store.server.ts";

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

/** Fire and forget. A missing URL, a demo vote, or a failed POST never affects the saved vote. */
export function notifyVote(vote: StoredVote, change: "new" | "update"): void {
  if (isDemoDevice(vote.deviceId)) return;
  const url = process.env.TAD_NOTIFY_URL?.trim() ?? "";
  if (!url) return;
  const body = JSON.stringify(voteNotice(vote, change));
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "x-tad-event": change === "update" ? "vote.updated" : "vote.created",
  };
  const secret = process.env.TAD_NOTIFY_SECRET?.trim() ?? "";
  if (secret) {
    headers["x-hub-signature-256"] = `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
  }
  void fetch(url, { method: "POST", headers, body }).catch(() => {
    console.error("[tad] notify failed");
  });
}
