#!/usr/bin/env node
// Usage: node unlock-login.mjs   (clears login rate-limit lockouts)
import { api } from "./lib.mjs";
const r = await api("POST", "/api/admin/unlock");
console.log(`login rate limits cleared (${r.cleared} counters)`);
