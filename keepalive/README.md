# Keep-alive for CPGChat / CPGMeet (Render free tier)

Render free dynos sleep after ~15 minutes idle. Cold starts cause browser
`Failed to fetch` and the Persian UI string
«سرویس API در دسترس نیست…».

## Active method: GitHub Actions (primary)

| | |
|---|---|
| **Workflow** | `.github/workflows/keepalive.yml` |
| **Schedule** | `*/5 * * * *` (UTC) |
| **Targets** | `https://chat-api.cpg-pars.ir/api/health`, `https://meet-api.cpg-pars.ir/api/health` |

Manual run: Actions → keepalive → Run workflow.

## Preferred durable method: Cloudflare Worker `cpg-keepalive`

Script: `keepalive/worker.js` (cron `*/5 * * * *`).

Requires a Cloudflare API token with **Workers Scripts:Edit** (+ Schedules).
The D1/Pages token in `cf.env` may only have read/D1 — deploy with a
Workers-capable token:

```bash
ACCOUNT=3e0697292f46d823720bd98cc1070005
curl -X PUT "https://api.cloudflare.com/client/v4/accounts/$ACCOUNT/workers/scripts/cpg-keepalive" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  -F 'metadata={"main_module":"worker.js","compatibility_date":"2024-11-01"};type=application/json' \
  -F "worker.js=@keepalive/worker.js;type=application/javascript+module"

curl -X PUT "https://api.cloudflare.com/client/v4/accounts/$ACCOUNT/workers/scripts/cpg-keepalive/schedules" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  -H "Content-Type: application/json" \
  --data '[{"cron":"*/5 * * * *"}]'
```

Worker name: **`cpg-keepalive`**.

## Client-side resilience (also required)

Even with keep-alive, first request after deploy can be slow. The web app
uses `apiFetch` (60s timeout, 3 retries with 1s/3s/8s backoff) and
`wakeApi()` on Login/App mount.
