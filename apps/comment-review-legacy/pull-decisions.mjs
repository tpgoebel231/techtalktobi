#!/usr/bin/env node
// Usage: node pull-decisions.mjs <batch_id>
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { api, config } from "./lib.mjs";

const id = process.argv[2];
if (!id) {
  console.error("usage: node pull-decisions.mjs <batch_id>");
  process.exit(2);
}
const r = await api("GET", `/api/admin/decisions?batch_id=${encodeURIComponent(id)}`);
mkdirSync(config.decisions_dir, { recursive: true });
const out = join(config.decisions_dir, `${id}.json`);
writeFileSync(out, JSON.stringify(r.decisions, null, 2) + "\n");
const count = (a) => r.decisions.filter((d) => d.action === a).length;
const likes = r.decisions.filter((d) => d.like).length;
const hearts = r.decisions.filter((d) => d.heart).length;
console.log(
  `batch ${id}: ${r.decisions.length}/${r.total_comments} decided (post ${count("post")}, skip ${count("skip")}, instructions ${count("instructions")}, like ${likes}, heart ${hearts}), ${r.total_comments - r.decisions.length} open`,
);
console.log(`wrote ${out}`);
