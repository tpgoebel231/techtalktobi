# TAD-Bewertung

Backend for the public Tesla Assisted Driving rating page at
https://tadtracker.org.

Anyone can vote. There is no sign-in and no password. Votes live in Postgres.
CORS allows https://techtalktobi.com and https://www.techtalktobi.com.
Comments are shown publicly.

TAD is a supervised Level 2 driver-assistance system. The driver remains
responsible.

## Newly approved countries

The catalog already lists every European country.
To add a newly approved country, set `approvedOn` in `catalog.ts`.
No database migration is required: `country` and `region` are plain text.
Only countries with `approvedOn` are accepted for votes and listed in `op=config`.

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
