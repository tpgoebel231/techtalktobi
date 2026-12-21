#!/usr/bin/env node
/**
 * Insert a Blob export into Postgres (or local PGlite). Idempotent: the same
 * poll id, admin token hash, options, and votes are upserted.
 *
 *   node --experimental-strip-types scripts/import-polls.mjs doodle-export.json
 *
 * Uses DATABASE_URL when set. Otherwise writes the local .pglite folder.
 * Stop the dev server first if it is using .pglite.
 */
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const file = process.argv[2];
if (!file) {
  console.error("usage: node --experimental-strip-types scripts/import-polls.mjs <export.json>");
  process.exit(1);
}

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(root);

const { sql, closeDb } = await import(pathToFileURL(join(root, "src/lib/db.ts")).href);
const { createSqlDoodleStore, importDoodleExport } = await import(
  pathToFileURL(join(root, "src/lib/doodle/store.server.ts")).href
);

const raw = JSON.parse(await readFile(file, "utf8"));
const store = createSqlDoodleStore((text, params) => sql(text, params));
const result = await importDoodleExport(store, raw);
const pollCount = await sql("select count(*)::int as n from doodle_polls");
const voteCount = await sql("select count(*)::int as n from doodle_votes");
console.log(
  `imported ${result.polls} poll(s) and ${result.votes} vote(s); database now has ${pollCount[0]?.n ?? "?"} poll(s) and ${voteCount[0]?.n ?? "?"} vote(s)`,
);
await closeDb();
