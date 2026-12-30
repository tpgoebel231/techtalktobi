# TechTalkTobi comment review

Private review page for YouTube reply drafts: https://techtalktobi.com/internal
(password checked server-side; never write the password or the admin key into files, chats or logs).

## Pieces

| Piece | Where |
|---|---|
| Review page (static, no data, no secrets) | `public/internal/index.html` in tpgoebel231/techtalktobi, published on gh-pages |
| Backend (Vercel functions) | `server/` here, Vercel project `t3-mc/techtalktobi-review`, https://techtalktobi-review.vercel.app |
| Storage | private Vercel Blob store `techtalktobi-review-blob` (connected only to techtalktobi-review) |
| Admin key | `/home/box/agent-data/secrets/techtalktobi/comment-review-admin.key` (chmod 600, read by the scripts) |
| Config | `config.json` (API base URL, key path, decisions dir) |

Server env vars (Production and Preview, sensitive): `REVIEW_PASSWORD`, `REVIEW_SESSION_SECRET`, `REVIEW_ADMIN_KEY`, `BLOB_READ_WRITE_TOKEN`. Optional submit webhook (never put these in page code, the repo, or logs): `REVIEW_WEBHOOK_URL`, `REVIEW_WEBHOOK_KEY`, and `REVIEW_WEBHOOK_KEY_HEADER` (a custom header name; if unset the key is sent as both `Authorization: Bearer` and `X-Webhook-Key`). If the URL or key is unset, Submit skips the webhook silently.
Redeploy the backend with `cd server && vercel deploy --prod --yes`.

To set the webhook later (from `server/`):

```
vercel env add REVIEW_WEBHOOK_URL production
vercel env add REVIEW_WEBHOOK_KEY production
# optional, only if a single custom header should replace the two defaults:
vercel env add REVIEW_WEBHOOK_KEY_HEADER production
vercel deploy --prod --yes
```

After a successful Submit is saved to Blob, the server POSTs `{batch_id, submitted_at, count, comment_ids}` to the webhook URL (Content-Type application/json). The POST is fire-and-forget with a 5 second timeout; a webhook failure never changes the submit response.

## Scripts (run on the box with Node 18+)

```
node push-batch.mjs <batch.json>       # upload a batch (re-pushing the same batch_id replaces it; decisions stay)
node pull-decisions.mjs <batch_id>     # writes /workspace/comment-review/decisions/<batch_id>.json and prints a summary
node list-batches.mjs                  # list batches, newest first (the page shows the newest by default)
node delete-batch.mjs <batch_id>       # delete a batch and all of its decisions
node unlock-login.mjs                  # clear login lockouts (rate limit) if Tobias gets "too many attempts"
node test-webhook.mjs                  # send one test POST; prints the webhook HTTP status, or "not configured"
```

## Input batch JSON

```json
{
  "batch_id": "2026-11-16",
  "generated_at": "2026-11-16T11:00:00Z",
  "videos": [
    {
      "video_id": "abc123",
      "title": "Video title",
      "url": "https://www.youtube.com/watch?v=abc123",
      "thumb": "https://i.ytimg.com/vi/abc123/mqdefault.jpg",
      "comments": [
        {
          "comment_id": "Ugx...",
          "author": "@handle",
          "text": "Comment text",
          "published_at": "2026-11-15T10:00:00Z",
          "like_count": 12,
          "proposed_reply": "Draft reply",
          "suggest_like": false,
          "suggest_heart": true,
          "category": "praise",
          "reason": "short reason",
          "channel": "TeslaTobi",
          "link": "https://www.youtube.com/watch?v=abc123&lc=Ugx...",
          "parent_id": "UgxParent...",
          "needs_tobias": false
        }
      ]
    }
  ]
}
```

Rules: `batch_id` and every `comment_id` must match `[A-Za-z0-9._-]{1,120}` (YouTube comment ids do); comment ids unique within a batch; `title` and `text` required; `url`/`thumb` must be https to be shown. Optional `suggest_like` and `suggest_heart` booleans pre-check the Like and Heart toggles; older batches without the fields still render, with both toggles unchecked. Comments may also include optional `category`, `reason`, `channel`, `link`, `parent_id` and `needs_tobias`; these are stored and ignored by validation and by the review page. `proposed_reply` may be an empty string (for example on praise comments that only need a Like or Heart). Max request size about 4 MB.

## Output decisions JSON (`pull-decisions.mjs`)

```json
[
  {
    "batch_id": "2026-11-16",
    "comment_id": "Ugx...",
    "action": "post",
    "reply_text": "Final reply text as edited by Tobias",
    "instructions": "",
    "like": true,
    "heart": false,
    "decided_at": "2026-11-16T14:03:11.123Z"
  }
]
```

`action` is `post`, `skip` or `instructions`, or an empty string when only a Like or Heart was saved (no reply). `like` and `heart` are booleans on every saved decision (false when omitted). For `instructions`, `instructions` holds Tobias's note and the comment should come back in a later batch. Latest decision per comment wins. Comments without a decision are simply absent (the summary shows how many are open).

## How auth works

1. Page posts the password to `POST /api/login`. The server compares it to `REVIEW_PASSWORD` (constant-time). Failed attempts are rate limited: 8 per IP and 20 overall per 15 minutes, plus a 0.8 s delay.
2. On success it returns an HMAC-SHA256-signed token (secret `REVIEW_SESSION_SECRET`) valid 4 hours. The page keeps it in sessionStorage (cleared when the tab closes) and sends `Authorization: Bearer <token>`. No cookies.
3. `GET /api/review[?batch_id=]` returns batch list, batch and saved decisions; `POST /api/decisions` saves up to 10 decisions. Browser endpoints allow only the origins https://techtalktobi.com and https://www.techtalktobi.com.
4. Admin endpoints (`/api/admin/batch` GET/POST/DELETE, `/api/admin/decisions` GET, `/api/admin/unlock` POST, `/api/admin/test-webhook` POST) need `Authorization: Bearer <admin key>` and refuse browser requests.

The site never posts to YouTube.

## Tests

`test/e2e.mjs` (Playwright): `CHROME=/home/box/.cache/ms-playwright/chromium-1254/chrome-linux64/chrome REVIEW_PW=... node test/e2e.mjs` against a pushed `sample-batch.test.json`. `LOCAL=1` serves the repo page under the real origin for pre-merge checks. Delete the test batch afterwards.
