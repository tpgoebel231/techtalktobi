#!/usr/bin/env node
// Usage: node push-batch.mjs <batch.json>
import { readFileSync } from "node:fs";
import { api } from "./lib.mjs";

const file = process.argv[2];
if (!file) {
  console.error("usage: node push-batch.mjs <batch.json>");
  process.exit(2);
}
const batch = JSON.parse(readFileSync(file, "utf8"));
const r = await api("POST", "/api/admin/batch", batch);
console.log(`pushed batch ${r.batch_id}: ${r.videos} videos, ${r.comments} comments`);
console.log("review page: https://techtalktobi.com/internal");
