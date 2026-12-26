# TAD-Bewertung API

Backend for the public Tesla Assisted Driving rating page on techtalktobi.com (`/de/tad-bewertung`). Anyone can vote. There is no sign-in.

The editorial site stays on GitHub Pages. This folder is the Grok Build app with Postgres.

## Local

```bash
cd apps/tad-bewertung
npm install
npm test
npm run dev
```

The API listens on port 8090. Without `DATABASE_URL`, the app uses PGlite in `.pglite/`.

CORS allows `https://techtalktobi.com` and `https://www.techtalktobi.com`. Local Vite origins are allowed only when the app is not published.

## Publish

When publishing, choose public visibility and the name `tad-bewertung`. Voters do not have Grok Bot accounts.
