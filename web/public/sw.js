/* CPGChat service worker — app-shell cache; network-first for /api and socket; Web Push */
const CACHE = "cpgchat-shell-v30";
const PRECACHE = ["/", "/index.html", "/manifest.webmanifest", "/favicon.ico", "/apple-touch-icon.png", "/apple-touch-icon-precomposed.png", "/apple-touch-icon-180x180.png", "/apple-touch-icon-180x180-precomposed.png", "/icons/icon-180.png", "/icons/icon-192.png", "/icons/icon-512.png", "/icons/icon-256.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE).catch(() => {})).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

function isApiOrSocket(url) {
  return url.pathname.startsWith("/api") || url.pathname.startsWith("/socket.io");
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Never cache API or Socket.IO — network only (do not cache failures)
  if (isApiOrSocket(url)) {
    event.respondWith(fetch(req).catch(() => Response.error()));
    return;
  }

  // Navigations / app shell: network-first, fall back to cache
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put("/index.html", copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match("/index.html"))
    );
    return;
  }

  // Build assets: stale-while-revalidate / cache-first for hashed assets
  event.respondWith(
    caches.match(req).then((cached) => {
      const net = fetch(req)
        .then((res) => {
          if (res && res.ok && (url.pathname.startsWith("/assets/") || url.pathname.match(/\.(js|css|png|svg|woff2?)$/))) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => cached);
      return cached || net;
    })
  );
});

self.addEventListener("message", (event) => {
  const data = event.data || {};
  if (data.type !== "notify") return;
  event.waitUntil(
    self.registration.showNotification(data.title || "CPGChat", {
      body: data.body || "",
      tag: data.tag || "cpgchat",
      renotify: true,
      data: { conversationId: data.conversationId }
    })
  );
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    try {
      const text = event.data ? event.data.text() : "";
      data = text ? JSON.parse(text) : {};
    } catch {
      data = {};
    }
  }
  const title = data.title || "CPGChat";
  const body = data.body || "";
  const conversationId = data.conversationId ?? null;
  const unread = Number(data.unread || 0);
  const type = data.type || "message";
  const from = data.from != null ? Number(data.from) : null;
  const video = !!data.video;
  const tag = data.tag || (type === "call" && from
    ? `call-${from}`
    : (conversationId != null ? `cpgchat-${conversationId}` : "cpgchat"));
  event.waitUntil((async () => {
    try {
      if (self.registration.setAppBadge) {
        await self.registration.setAppBadge(unread > 0 ? unread : 1);
      }
    } catch { /* */ }
    await self.registration.showNotification(title, {
      body,
      tag,
      renotify: true,
      requireInteraction: type === "call",
      data: { conversationId, unread, type, from, video }
    });
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const nd = event.notification.data || {};
  const cid = nd.conversationId;
  const isCall = nd.type === "call";
  event.waitUntil((async () => {
    try { await self.registration.clearAppBadge?.(); } catch { /* */ }
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const msg = isCall
      ? { type: "incoming-call", conversationId: cid, from: nd.from, video: !!nd.video }
      : { type: "open-conversation", conversationId: cid };
    for (const client of windows) {
      try { client.postMessage(msg); } catch { /* */ }
      if ("focus" in client) return client.focus();
    }
    if (self.clients.openWindow) {
      let q = "/";
      if (isCall && nd.from) {
        const params = new URLSearchParams();
        params.set("incomingCall", String(nd.from));
        if (nd.video) params.set("video", "1");
        if (cid) params.set("open", String(cid));
        q = `/?${params.toString()}`;
      } else if (cid) {
        q = `/?open=${encodeURIComponent(cid)}`;
      }
      return self.clients.openWindow(q);
    }
    return undefined;
  })());
});
