import { validId } from "./config.ts";

export type BatchPayload = {
  batch_id: string;
  generated_at?: string;
  videos: {
    video_id?: string;
    title: string;
    url?: string;
    thumb?: string;
    comments: Record<string, unknown>[];
  }[];
  [key: string]: unknown;
};

export function validateBatch(body: unknown): string[] {
  const errs: string[] = [];
  if (!body || typeof body !== "object" || Array.isArray(body)) return ["body must be a JSON object"];
  const batch = body as Record<string, unknown>;
  if (!validId(batch.batch_id)) errs.push("batch_id must match [A-Za-z0-9._-]{1,120}");
  if (!Array.isArray(batch.videos) || !batch.videos.length) errs.push("videos must be a non-empty array");
  const seen = new Set<string>();
  (Array.isArray(batch.videos) ? batch.videos : []).forEach((video, i) => {
    const v = video && typeof video === "object" ? (video as Record<string, unknown>) : null;
    if (!v || typeof v.title !== "string") errs.push(`videos[${i}].title required`);
    if (!Array.isArray(v?.comments)) errs.push(`videos[${i}].comments must be an array`);
    (Array.isArray(v?.comments) ? v.comments : []).forEach((comment, j) => {
      const c = comment && typeof comment === "object" ? (comment as Record<string, unknown>) : null;
      if (!validId(c?.comment_id)) errs.push(`videos[${i}].comments[${j}].comment_id invalid`);
      else if (seen.has(c.comment_id)) errs.push(`duplicate comment_id ${c.comment_id}`);
      else seen.add(c.comment_id);
      if (typeof c?.text !== "string") errs.push(`videos[${i}].comments[${j}].text required`);
    });
  });
  return errs;
}

export function commentIds(batch: BatchPayload): Set<string> {
  return new Set(batch.videos.flatMap((video) => video.comments.map((comment) => String(comment.comment_id))));
}

export function commentCount(batch: BatchPayload): number {
  return batch.videos.reduce((n, video) => n + video.comments.length, 0);
}
