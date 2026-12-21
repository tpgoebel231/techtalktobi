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

Local preview:

```bash
cd apps/doodle
npm run import:polls -- scripts/fixtures/realistic-export.json
```

Published app: do not commit the export. Copy `DOODLE_IMPORT_TOKEN` from the Secrets card, then:

```bash
curl -sS -X POST "https://techtalktobi-doodle.grok.me/api/doodle/import" \
  -H "content-type: application/json" \
  -H "authorization: Bearer $DOODLE_IMPORT_TOKEN" \
  --data-binary @doodle-export.json
```

The route stays closed until that secret is set. Import is idempotent and keeps each poll id. After the counts match, remove the secret so the route closes again.

## Publish

Do not publish until the owner says so. When publishing, choose public visibility and a name such as `techtalktobi-doodle`.
