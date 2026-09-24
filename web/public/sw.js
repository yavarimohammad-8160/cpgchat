/* CPGChat service worker — app-shell cache; network-first for /api and socket; Web Push */
const CACHE = "cpgchat-shell-v23";
const PRECACHE = ["/", "/index.html", "/manifest.webmanifest", "/favicon.ico", "/icons/icon-192.png", "/icons/icon-512.png", "/icons/icon-256.png"];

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
  event.waitUntil((async () => {
    try {
      if (self.registration.setAppBadge) {
        await self.registration.setAppBadge(unread > 0 ? unread : 1);
      }
    } catch { /* */ }
    await self.registration.showNotification(title, {
      body,
      tag: conversationId != null ? `cpgchat-${conversationId}` : "cpgchat",
      renotify: true,
      data: { conversationId, unread }
    });
  })());
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const cid = event.notification.data?.conversationId;
  event.waitUntil((async () => {
    try { await self.registration.clearAppBadge?.(); } catch { /* */ }
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      try { client.postMessage({ type: "open-conversation", conversationId: cid }); } catch { /* */ }
      if ("focus" in client) return client.focus();
    }
    if (self.clients.openWindow) {
      const q = cid ? `/?open=${encodeURIComponent(cid)}` : "/";
      return self.clients.openWindow(q);
    }
    return undefined;
  })());
});
