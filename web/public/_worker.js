/**
 * Cloudflare Pages advanced-mode worker.
 * Irancell / Zitel / Pishgaman block Render's 216.24.57.0/24, while
 * chat.cpg-pars.ir (Cloudflare) loads. Proxy /api and Socket.IO from this
 * host so the phone never opens a connection to Render.
 */
const ORIGIN_HOST = "chat-api.cpg-pars.ir";

function isProxied(pathname) {
  return (
    pathname === "/api" ||
    pathname.startsWith("/api/") ||
    pathname === "/socket.io" ||
    pathname.startsWith("/socket.io/")
  );
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (isProxied(url.pathname)) {
      const target = new URL(request.url);
      target.hostname = ORIGIN_HOST;
      target.protocol = "https:";
      const upgrade = (request.headers.get("Upgrade") || "").toLowerCase();
      if (upgrade === "websocket") return fetch(target, request);
      const headers = new Headers(request.headers);
      headers.delete("host");
      headers.delete("content-length");
      const method = request.method;
      const body = method === "GET" || method === "HEAD" ? undefined : await request.arrayBuffer();
      return fetch(target, { method, headers, body, redirect: "manual" });
    }

    if (!env.ASSETS) return new Response("assets binding missing", { status: 500 });
    const asset = await env.ASSETS.fetch(request);
    if (asset.status !== 404 || request.method !== "GET") return asset;
    const accept = request.headers.get("accept") || "";
    if (!accept.includes("text/html") || url.pathname.includes(".")) return asset;
    const indexUrl = new URL("/index.html", url.origin);
    return env.ASSETS.fetch(new Request(indexUrl, request));
  }
};
