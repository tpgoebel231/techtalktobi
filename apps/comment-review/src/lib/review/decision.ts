const ACTIONS = new Set(["post", "skip", "instructions"]);

export function boolFlag(value: unknown): boolean {
  return value === true;
}

export type NormalizedDecision = {
  batch_id: string;
  comment_id: unknown;
  action: string;
  reply_text: string;
  instructions: string;
  like: boolean;
  heart: boolean;
  decided_at: string;
};

export function normalizeDecision(
  decision: unknown,
  batchId: string,
  ids: Set<string>,
  index: number,
  errs: string[],
  decidedAt = new Date().toISOString(),
): NormalizedDecision {
  const d = decision && typeof decision === "object" ? (decision as Record<string, unknown>) : null;
  if (!d || typeof d.comment_id !== "string" || !ids.has(d.comment_id)) {
    errs.push(`decisions[${index}]: unknown comment_id`);
  }
  const hasAction = typeof d?.action === "string" && ACTIONS.has(d.action);
  if (d?.action && !hasAction) errs.push(`decisions[${index}]: action must be post, skip or instructions`);
  const like = boolFlag(d?.like);
  const heart = boolFlag(d?.heart);
  if (!hasAction && !like && !heart) {
    errs.push(`decisions[${index}]: action must be post, skip or instructions, or like/heart must be set`);
  }
  const reply = typeof d?.reply_text === "string" ? d.reply_text.slice(0, 10000) : "";
  const instr = typeof d?.instructions === "string" ? d.instructions.slice(0, 10000) : "";
  if (d?.action === "post" && !reply.trim()) errs.push(`decisions[${index}]: reply_text is empty`);
  if (d?.action === "instructions" && !instr.trim()) errs.push(`decisions[${index}]: instructions are empty`);
  return {
    batch_id: batchId,
    comment_id: d?.comment_id,
    action: hasAction ? String(d?.action) : "",
    reply_text: reply,
    instructions: d?.action === "instructions" ? instr : "",
    like,
    heart,
    decided_at: decidedAt,
  };
}
