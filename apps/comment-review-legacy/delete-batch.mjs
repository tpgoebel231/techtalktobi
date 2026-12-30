#!/usr/bin/env node
// Usage: node delete-batch.mjs <batch_id>   (deletes the batch and all its decisions)
import { api } from "./lib.mjs";
const id = process.argv[2];
if (!id) {
  console.error("usage: node delete-batch.mjs <batch_id>");
  process.exit(2);
}
const r = await api("DELETE", `/api/admin/batch?batch_id=${encodeURIComponent(id)}`);
console.log(`deleted batch ${id} (${r.deleted_objects} stored objects)`);
