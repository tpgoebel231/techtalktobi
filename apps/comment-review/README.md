# Comment review

Backend for the private YouTube reply-draft page at
https://techtalktobi.com/internal.

The review page stays on GitHub Pages. This app keeps the same HTTP API the
page and the box scripts already call. Batches, comments, decisions, and
submissions live in Postgres. There is no Vercel Blob store.

CORS allows `https://techtalktobi.com` and `https://www.techtalktobi.com`.
The login password and admin key are stored only as scrypt hashes. The session
signing secret is generated on first start and kept in Postgres. Tobias does
not enter App Secrets.

Failed logins lock one client IP after 8 failures in 15 minutes, with a growing
delay after each failure. The client address is the right-most `X-Forwarded-For`
hop appended by Grok Build. A global ceiling of 200 failures in 15 minutes still
caps a distributed attack. `POST /api/admin/unlock` clears the counters.

## Local

```bash
cd apps/comment-review
npm install
npm test
npm run typecheck
npm run dev
```

Without `DATABASE_URL`, the app uses PGlite in `.pglite/`.

## First-time setup (signed)

`COMMENT_REVIEW_ADMIN_PUBKEY` is the same Ed25519 public key used for TAD
summary uploads. Sign the exact raw UTF-8 request body with the matching
private key. Put the signature in `X-Comment-Review-Signature` as standard
base64 (not base64url). `issued_at` must be an ISO timestamp within 15 minutes.

```
POST /api/admin/config
Content-Type: application/json
X-Comment-Review-Signature: <base64 Ed25519 signature of the raw body>
```

Set the login password:

```json
{"op":"set-password","issued_at":"2026-12-30T23:00:00.000Z","password":"..."}
```

Set the admin key used by the box scripts:

```json
{"op":"set-admin-key","issued_at":"2026-12-30T23:00:00.000Z","admin_key":"..."}
```

Set or clear the submit webhook (`url` and `key` empty clears it):

```json
{"op":"set-webhook","issued_at":"2026-12-30T23:00:00.000Z","url":"https://...","key":"...","key_header":""}
```

Rotate the session signing secret (existing page sessions stop working):

```json
{"op":"rotate-session-secret","issued_at":"2026-12-30T23:00:00.000Z"}
```

Node example for the bytes to sign:

```js
import { sign } from "node:crypto";
import { readFileSync } from "node:fs";

const body = JSON.stringify({
  op: "set-password",
  issued_at: new Date().toISOString(),
  password: process.env.REVIEW_PASSWORD,
});
const signature = sign(null, Buffer.from(body, "utf8"), readFileSync("comment-review-admin.pem")).toString("base64");
```

Send `body` unchanged. A pretty-printed body is a different message.

## Import a Blob backup

After the admin key is set:

```
POST /api/admin/import
Authorization: Bearer <admin key>
Content-Type: application/json
```

```json
{
  "files": [
    { "pathname": "batches/2026-11-16/0001731700000000-abcd.json", "json": { "batch_id": "2026-11-16", "videos": [] } },
    { "pathname": "decisions/2026-11-16/Ugx.../0001731700001000-ef01.json", "json": { "comment_id": "Ugx...", "action": "skip" } }
  ]
}
```

`pathname` is the Blob path. `json` is the parsed object, or `content` may be
the file text. Latest timestamped file per batch or comment wins. Rate-limit
files are skipped. The op is idempotent, so a 149-file backup can be sent in
chunks.

## Publish

When publishing, choose public visibility and the name `comment-review`.
The review page password is checked by this API. Visitors do not need a Grok
Bot account.
