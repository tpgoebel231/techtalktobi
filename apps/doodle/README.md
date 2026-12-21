# TechTalkTobi Doodle

Standalone scheduling polls for TechTalkTobi. Same pages as the Vercel app: `/doodle` to create, `/doodle/<id>` to vote. Data lives in Postgres. Access stays the secret poll link plus the hashed admin token. No Grok Build sign-in.

This folder is the Grok Build app. The editorial site in the repo root is unchanged. The new app starts empty. Old Vercel Blob polls are not imported.

## Local

```bash
cd apps/doodle
npm install
npm test
npm run dev
```

Without `DATABASE_URL`, the app uses PGlite in `.pglite/`.

## Publish

When publishing, choose public visibility and the name `techtalktobi-doodle`. Voters do not have Grok Bot accounts.
