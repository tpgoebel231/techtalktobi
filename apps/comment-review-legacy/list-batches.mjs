#!/usr/bin/env node
// Usage: node list-batches.mjs
import { api } from "./lib.mjs";
const r = await api("GET", "/api/admin/batch");
for (const b of r.batches) console.log(`${b.batch_id}  uploaded ${b.uploaded_at}`);
if (!r.batches.length) console.log("no batches");
