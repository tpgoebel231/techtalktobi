# TechTalkTobi

Editorial site for [TechTalkTobi](https://techtalktobi.com) — tracking the Autonomy Revolution: AI, robotics, autonomous vehicles, and the Tesla / competitive ecosystem.

Bilingual **English** and **German**. German includes a paid consulting page on autonomous-driving technology and regulation.

## Stack

TanStack Start, Vite, Tailwind CSS v4. The live site is GitHub Pages. Scheduling polls at `/doodle` need the optional Vercel server deploy (see below).

## GitHub Actions

| Workflow                               | When                               | What                         |
| -------------------------------------- | ---------------------------------- | ---------------------------- |
| [CI](.github/workflows/ci.yml)         | Pull requests and `main`           | Typecheck + production build |
| [Deploy](.github/workflows/deploy.yml) | PRs → preview; `main` → production | Prebuilt deploy to Vercel    |

Create a **new** Vercel project for this repo (do not reuse the project behind the current live site until you are ready to cut over). Then add these repository secrets:

- `VERCEL_TOKEN`
- `VERCEL_ORG_ID`
- `VERCEL_PROJECT_ID`

Vercel Git deploys are enabled in `vercel.json` for the connected Hobby project `techtalktobi` (team T3MC). `.github/workflows/deploy.yml` stays an optional backup and still skips when its secrets are unset.

## Local

```bash
npm ci
npm run dev
```

Auth is off (`VITE_AUTH_ENABLED=false`).

## Scheduling polls (`/doodle`)

Group scheduling lives at `/doodle` (share links are `/doodle/<id>`). It is not in the nav or the sitemap, and the pages send `noindex`. Polls and votes are private JSON in a Vercel Blob store, under a `doodle/` prefix. The browser never receives a blob URL.

On the Vercel project, connect a Blob store if one is not connected yet (Storage → Blob → connect to this project). That sets `BLOB_READ_WRITE_TOKEN` for Production and Preview. Redeploy `main` after the token exists. There is no database migration.

`npm run dev` writes polls to `.data/doodle` when `BLOB_READ_WRITE_TOKEN` is unset. `DOODLE_DATA_DIR` overrides that directory for local use only. Do not set it on Vercel. With `VERCEL` set and no Blob token, the API returns 503.

The API runs only on the TanStack server (the Vercel project). A static GitHub Pages snapshot has no `/api/doodle`.

A later switch-over can forward `/doodle` and `/api/doodle` to the Grok Build app. That change is prepared separately and is not live. See `docs/doodle-switch-over.md`.

## Media kit updates

Old media kit URLs stay indexed by Google, so they must keep serving the latest kit.
When a new kit is ready:

1. Copy the PDF into `public/` (for example `public/TeslaTobi_MediaKit_Nov_2026.pdf`).
2. Run `node scripts/media-kit.mjs new TeslaTobi_MediaKit_Nov_2026.pdf`. This retires the previous kit to the `old` list in `scripts/media-kit.json`, removes its PDF from `public/`, updates `src/data/media.ts` and the Vercel redirects.
3. Update the `mediaKitCta` month labels in `src/data/copy.ts`.
4. Build and publish as usual. `prepare-github-pages.mjs` copies the current kit onto every old path and onto `/media-kit.pdf` (GitHub Pages has no redirects).

## Private comment review page (`/internal`)

`public/internal/index.html` is a standalone static page (not a TanStack route) for reviewing YouTube reply drafts. It contains no data and no password. After sign-in it talks to the separate Vercel project `t3-mc/techtalktobi-review` (`https://techtalktobi-review.vercel.app`), which checks the password server-side, issues a short-lived signed session token and stores batches and decisions in a private Blob store. `/internal` is `noindex`, disallowed in `robots.txt`, not in the sitemap and not linked from anywhere. The backend code and the box scripts live outside this repo, in `/workspace/web/comment-review/` on the box.
