#!/usr/bin/env node
/**
 * Download every Doodle poll and vote from Vercel Blob.
 *
 *   BLOB_READ_WRITE_TOKEN=... node scripts/export-blobs.mjs --out doodle-export.json
 *
 * Reads BLOB_READ_WRITE_TOKEN from the environment. Does not print the token.
 */
import { writeFile } from "node:fs/promises";
import { get, list } from "@vercel/blob";

const token = process.env.BLOB_READ_WRITE_TOKEN?.trim() ?? "";
if (!token) {
  console.error("BLOB_READ_WRITE_TOKEN is not set");
  process.exit(1);
}

const outFlag = process.argv.indexOf("--out");
const outPath = outFlag >= 0 ? process.argv[outFlag + 1] : "doodle-export.json";
if (!outPath) {
  console.error("usage: node scripts/export-blobs.mjs --out doodle-export.json");
  process.exit(1);
}

async function readStream(stream) {
  const reader = stream.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    chunks.push(value);
    total += value.byteLength;
    if (total > 200_000) throw new Error("doodle object too large");
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(out);
}

async function listAll(prefix) {
  const blobs = [];
  let cursor;
  for (;;) {
    const result = await list({ token, prefix, cursor, limit: 1000 });
    blobs.push(...result.blobs);
    if (!result.hasMore || !result.cursor) break;
    cursor = result.cursor;
  }
  return blobs;
}

async function readJson(pathname) {
  const result = await get(pathname, { access: "private", token, useCache: false });
  if (!result || result.statusCode !== 200 || !result.stream) {
    throw new Error(`could not read ${pathname}`);
  }
  return JSON.parse(await readStream(result.stream));
}

const blobs = await listAll("doodle/");
const polls = new Map();
const votesByPoll = new Map();

for (const blob of blobs) {
  const pathname = blob.pathname;
  const pollMatch = /^doodle\/polls\/([A-Za-z0-9_-]{22})\.json$/.exec(pathname);
  if (pollMatch) {
    polls.set(pollMatch[1], await readJson(pathname));
    continue;
  }
  const voteMatch = /^doodle\/votes\/([A-Za-z0-9_-]{22})\/([A-Za-z0-9_-]{22})\.json$/.exec(pathname);
  if (voteMatch) {
    const pollId = voteMatch[1];
    const listForPoll = votesByPoll.get(pollId) ?? [];
    listForPoll.push(await readJson(pathname));
    votesByPoll.set(pollId, listForPoll);
  }
}

const items = [...polls.entries()]
  .sort(([a], [b]) => (a < b ? -1 : 1))
  .map(([id, poll]) => ({
    poll,
    votes: (votesByPoll.get(id) ?? []).sort((a, b) => (a.id < b.id ? -1 : 1)),
  }));

const orphanVotes = [...votesByPoll.keys()].filter((id) => !polls.has(id));
const payload = {
  v: 1,
  exportedAt: new Date().toISOString(),
  items,
};

await writeFile(outPath, `${JSON.stringify(payload, null, 2)}\n`);
console.log(
  `exported ${items.length} poll(s), ${items.reduce((sum, item) => sum + item.votes.length, 0)} vote(s) to ${outPath}`,
);
if (orphanVotes.length) {
  console.error(`warning: ${orphanVotes.length} vote folder(s) had no matching poll`);
}
