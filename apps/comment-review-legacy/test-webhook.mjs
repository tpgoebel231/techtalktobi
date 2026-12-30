#!/usr/bin/env node
// Usage: node test-webhook.mjs
// Calls the admin test-webhook endpoint. Prints the webhook HTTP status, or "not configured".
import { api } from "./lib.mjs";
const r = await api("POST", "/api/admin/test-webhook");
console.log(r.status);
