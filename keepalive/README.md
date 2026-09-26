# Keep-alive for CPGChat / CPGMeet (Render free tier)

Render free dynos sleep after ~15 minutes idle. Cold starts cause browser
`Failed to fetch` and the Persian UI string
«سرویس API در دسترس نیست…».

## Active method: Cloudflare Worker `cpg-keepalive` (cron-only)

| | |
|---|---|
| **Script** | `keepalive/worker.js` (config: `keepalive/wrangler.toml`, `workers_dev = false`) |
| **Cron (UTC)** | `*/10 3-14 * * SAT,SUN,MON,TUE,WED` and `*/10 3-10 * * THU` |
| **Effective window** | every 10 min, Sat–Wed 07:00–17:50, Thu 07:00–13:50 Tehran (Fri off); `inOfficeHours()` guard trims cron edges |
| **Targets** | `chat-api.cpg-pars.ir/api/health`, `meet-api.cpg-pars.ir/api/health`, falling back to `cpgchat-server` / `cpgmeet-server.onrender.com` |

Budget: ~11.1 h/day Sat–Wed + ~7.1 h Thu per service ≈ 543 instance-hours/month
for both services (Render free limit 750/month per workspace).

Deploy (token needs Account › Workers Scripts › Edit):

```bash
ACCOUNT=3e0697292f46d823720bd98cc1070005
B="https://api.cloudflare.com/client/v4/accounts/$ACCOUNT/workers/scripts/cpg-keepalive"
curl -X PUT "$B" -H "Authorization: Bearer $CLOUDFLARE_WORKERS_TOKEN" \
  -F 'metadata={"main_module":"worker.js","compatibility_date":"2024-11-01","observability":{"enabled":true}};type=application/json' \
  -F "worker.js=@keepalive/worker.js;type=application/javascript+module"
curl -X PUT "$B/schedules" -H "Authorization: Bearer $CLOUDFLARE_WORKERS_TOKEN" \
  -H "Content-Type: application/json" \
  --data '[{"cron":"*/10 3-14 * * SAT,SUN,MON,TUE,WED"},{"cron":"*/10 3-10 * * THU"}]'
```

## Manual fallback: GitHub Actions

`.github/workflows/keepalive.yml` is now `workflow_dispatch` only (no schedule).
Manual run: Actions → keepalive → Run workflow.

## Client-side resilience (also required)

Even with keep-alive, first request after deploy can be slow. The web app
uses `apiFetch` (60s timeout, 3 retries with 1s/3s/8s backoff) and
`wakeApi()` on Login/App mount.
