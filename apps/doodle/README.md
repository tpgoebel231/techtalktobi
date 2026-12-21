# TechTalkTobi Doodle

Standalone scheduling polls for TechTalkTobi. Same pages as the Vercel app: `/doodle` to create, `/doodle/<id>` to vote. Data lives in Postgres instead of Vercel Blob. Access stays the secret poll link plus the hashed admin token. No Grok Build sign-in.

This folder is the Grok Build app. The editorial site in the repo root is unchanged.

## Local

```bash
cd apps/doodle
npm install
npm test
npm run dev
```

Without `DATABASE_URL`, the app uses PGlite in `.pglite/`.

## Export from Vercel Blob

Run this on a machine that has the live Blob token. The token is read from the environment and is never printed.

```bash
cd apps/doodle
BLOB_READ_WRITE_TOKEN=... npm run export:blobs -- --out doodle-export.json
```

## Import into Postgres

```bash
cd apps/doodle
# local preview database
npm run import:polls -- scripts/fixtures/realistic-export.json

# published database, once DATABASE_URL is available
DATABASE_URL=... npm run import:polls -- doodle-export.json
```

Import is idempotent and keeps each poll id, so old `/doodle/<id>` paths still resolve.

## Publish

Do not publish until the owner says so. When publishing, choose public visibility and a name such as `techtalktobi-doodle`.
