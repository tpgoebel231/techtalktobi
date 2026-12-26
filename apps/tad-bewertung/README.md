# TAD-Bewertung

Backend for the public Tesla Assisted Driving rating page at
https://techtalktobi.com/de/tad-bewertung.

Anyone can vote. There is no sign-in and no password. Votes live in Postgres.
CORS allows https://techtalktobi.com and https://www.techtalktobi.com.
Moderation at `/admin` is limited to the app owner.

TAD is a supervised Level 2 driver-assistance system. The driver remains
responsible.

## Local

```bash
cd apps/tad-bewertung
npm install
npm test
npm run typecheck
npm run dev
```

Without `DATABASE_URL`, the app uses PGlite in `.pglite/`.

The editorial site talks to this API. For local work, run this app on port
8090 and point the site at `http://127.0.0.1:8090`.

## Publish

When publishing, choose public visibility and the name `tad-bewertung`.
Voters do not have Grok Bot accounts.
