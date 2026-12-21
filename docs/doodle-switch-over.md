# Doodle switch-over forwards

This note belongs to the draft that prepares old-link forwarding. Do not merge it, and do not deploy it, until the owner has published the Grok Build Doodle app and given an explicit OK.

## What this draft changes

`vercel.json` sends these paths on `techtalktobi.vercel.app` to the same path on the new app:

- `/doodle`
- `/doodle/:id`
- `/api/doodle`

The redirects are temporary (`permanent: false`, HTTP 307), so the method and body stay intact for API calls. Vercel keeps the query string, including `?key=` and `?id=`. Browsers keep the URL hash.

If the published app name is not `techtalktobi-doodle`, replace `https://techtalktobi-doodle.grok.me` with the real public URL before merging.

## Site links

The repo has no `techtalktobi.com` links that point at `techtalktobi.vercel.app/doodle`. GitHub Pages currently returns 404 for `/doodle`. Shared poll links are the Vercel URLs.

## Keeping the old host alive

The forwards work only while some Vercel project still serves `techtalktobi.vercel.app`. The leanest way to keep just the redirects:

1. Leave the existing Vercel project and its `techtalktobi.vercel.app` hostname in place.
2. After the new app is verified, deploy this redirect-only `vercel.json` on that same project.
3. Do not delete the project, and do not move the hostname, or the old links stop resolving.

A separate tiny Vercel project cannot keep `techtalktobi.vercel.app` unless that hostname is reassigned, which is more moving parts than leaving the current project in place.
