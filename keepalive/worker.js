/**
 * cpg-keepalive — Cloudflare Worker cron (cron-only, no workers.dev route)
 * Keeps CPGChat + CPGMeet Render free-tier services warm during Iran office hours.
 *
 * Office hours (Asia/Tehran, UTC+3:30, no DST):
 *   Sat–Wed 07:00–18:00, Thu 07:00–14:00, Fri off.
 *
 * Cron triggers (UTC, coarse — the guard below trims to the exact Tehran window):
 *   "*\/10 3-14 * * SAT,SUN,MON,TUE,WED"   -> Tehran 06:30–18:20 Sat–Wed
 *   "*\/10 3-10 * * THU"                   -> Tehran 06:30–14:20 Thu
 * Effective pings: every 10 min, Sat–Wed 07:00–17:50, Thu 07:00–13:50 Tehran.
 *
 * Each service: GET custom-domain health; if it fails, fall back to *.onrender.com.
 */
const SERVICES = [
  {
    name: "cpgchat",
    urls: ["https://chat-api.cpg-pars.ir/api/health", "https://cpgchat-server.onrender.com/api/health"]
  },
  {
    name: "cpgmeet",
    urls: ["https://meet-api.cpg-pars.ir/api/health", "https://cpgmeet-server.onrender.com/api/health"]
  }
];

const TIMEOUT_MS = 25000;
const TEHRAN_OFFSET_MIN = 210; // UTC+3:30

// Returns true if `date` falls inside Tehran office hours.
export function inOfficeHours(date = new Date()) {
  const t = new Date(date.getTime() + TEHRAN_OFFSET_MIN * 60000);
  const day = t.getUTCDay(); // 0=Sun … 6=Sat (in Tehran local terms)
  const mins = t.getUTCHours() * 60 + t.getUTCMinutes();
  const start = 7 * 60;
  if (day === 5) return false; // Friday
  if (day === 4) return mins >= start && mins < 14 * 60; // Thursday
  return mins >= start && mins < 18 * 60; // Sat–Wed
}

async function hit(url) {
  const started = Date.now();
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json", "User-Agent": "cpg-keepalive/2" },
      redirect: "follow",
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    const body = await res.text().catch(() => "");
    return { url, ok: res.ok, status: res.status, ms: Date.now() - started, body: body.slice(0, 120) };
  } catch (err) {
    return { url, ok: false, status: 0, ms: Date.now() - started, error: String((err && err.message) || err) };
  }
}

async function pingService(svc) {
  const attempts = [];
  for (const url of svc.urls) {
    const r = await hit(url);
    attempts.push(r);
    if (r.ok) break;
  }
  const last = attempts[attempts.length - 1];
  return { service: svc.name, ok: last.ok, status: last.status, attempts };
}

async function pingAll(trigger) {
  const results = await Promise.all(SERVICES.map(pingService));
  console.log("keepalive", JSON.stringify({ trigger, at: new Date().toISOString(), results }));
  return results;
}

export default {
  async scheduled(controller, env, ctx) {
    const when = new Date(controller.scheduledTime);
    if (!inOfficeHours(when)) {
      console.log("keepalive skip (outside Tehran office hours)", controller.cron, when.toISOString());
      return;
    }
    ctx.waitUntil(pingAll(controller.cron));
  },
  async fetch(request) {
    const results = await pingAll("fetch");
    return Response.json({ ok: results.every((r) => r.ok), inOfficeHours: inOfficeHours(), results });
  }
};
