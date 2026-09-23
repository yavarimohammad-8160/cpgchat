/**
 * cpg-keepalive — Cloudflare Worker cron
 * Pings CPGChat + CPGMeet Render APIs every 5 minutes so free-tier dynos stay warm.
 *
 * Health targets:
 *   https://chat-api.cpg-pars.ir/api/health
 *   https://meet-api.cpg-pars.ir/api/health
 *
 * Cron: */5 * * * * (UTC)
 */
const TARGETS = [
  "https://chat-api.cpg-pars.ir/api/health",
  "https://meet-api.cpg-pars.ir/api/health"
];

async function pingAll() {
  const results = await Promise.all(
    TARGETS.map(async (url) => {
      const started = Date.now();
      try {
        const res = await fetch(url, {
          method: "GET",
          headers: { Accept: "application/json", "User-Agent": "cpg-keepalive/1" },
          redirect: "follow"
        });
        const ms = Date.now() - started;
        const body = await res.text().catch(() => "");
        return { url, ok: res.ok, status: res.status, ms, body: body.slice(0, 200) };
      } catch (err) {
        return { url, ok: false, status: 0, ms: Date.now() - started, error: String(err && err.message || err) };
      }
    })
  );
  console.log("keepalive", JSON.stringify(results));
  return results;
}

export default {
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(pingAll());
  },
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/run" || url.pathname === "/") {
      const results = await pingAll();
      return Response.json({ ok: results.every((r) => r.ok), results, cron: "*/5 * * * *" });
    }
    return new Response("cpg-keepalive — GET / or /run to ping now", { status: 200 });
  }
};
