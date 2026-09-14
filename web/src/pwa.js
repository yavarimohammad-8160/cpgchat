/** Capture beforeinstallprompt as soon as the module loads — before Login/Shell mount. */
let deferred = null;
const listeners = new Set();

export function isStandalone() {
  if (typeof window === "undefined") return false;
  return !!(window.matchMedia?.("(display-mode: standalone)")?.matches || window.navigator.standalone === true);
}

function notify() {
  for (const fn of listeners) {
    try { fn(deferred); } catch { /* */ }
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    notify();
  });
}

export function getDeferredPrompt() {
  return deferred;
}

export function subscribeInstallPrompt(fn) {
  listeners.add(fn);
  try { fn(deferred); } catch { /* */ }
  return () => listeners.delete(fn);
}

export async function registerServiceWorker() {
  if (typeof window === "undefined") return;
  if (!("serviceWorker" in navigator)) return;
  if (!window.isSecureContext) {
    console.warn("[CPGChat] PWA: not a secure context; service worker not registered.");
    return;
  }
  try {
    const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    console.info("[CPGChat] service worker", reg.scope);
  } catch (err) {
    console.warn("[CPGChat] service worker register failed", err);
  }
}
