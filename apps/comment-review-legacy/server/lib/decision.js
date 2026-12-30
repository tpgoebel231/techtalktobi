const ACTIONS = new Set(["post", "skip", "instructions"]);

export function boolFlag(v) {
  return v === true;
}

// Normalize one submitted decision. Pushes validation messages into errs.
// like/heart are always stored as booleans. action may be "" when only a
// reaction is set, so a comment can be liked or hearted without a reply.
export function normalizeDecision(d, batchId, ids, i, errs, decidedAt = new Date().toISOString()) {
  if (!d || !ids.has(d.comment_id)) errs.push(`decisions[${i}]: unknown comment_id`);
  const hasAction = ACTIONS.has(d?.action);
  if (d?.action && !hasAction) errs.push(`decisions[${i}]: action must be post, skip or instructions`);
  const like = boolFlag(d?.like);
  const heart = boolFlag(d?.heart);
  if (!hasAction && !like && !heart) {
    errs.push(`decisions[${i}]: action must be post, skip or instructions, or like/heart must be set`);
  }
  const reply = typeof d?.reply_text === "string" ? d.reply_text.slice(0, 10000) : "";
  const instr = typeof d?.instructions === "string" ? d.instructions.slice(0, 10000) : "";
  if (d?.action === "post" && !reply.trim()) errs.push(`decisions[${i}]: reply_text is empty`);
  if (d?.action === "instructions" && !instr.trim()) errs.push(`decisions[${i}]: instructions are empty`);
  return {
    batch_id: batchId,
    comment_id: d?.comment_id,
    action: hasAction ? d.action : "",
    reply_text: reply,
    instructions: d?.action === "instructions" ? instr : "",
    like,
    heart,
    decided_at: decidedAt,
  };
}
