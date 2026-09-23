/** API / Socket.IO base for local Vite proxy vs production Pages. */

function isLocalDevHost(hostname) {
  if (!hostname) return true;
  const h = String(hostname).toLowerCase();
  if (h === "localhost" || h === "127.0.0.1" || h === "[::1]" || h === "::1") return true;
  // Private LAN (RFC1918) — keep relative URLs so Vite proxy still works
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
  return false;
}

function trimTrailingSlash(s) {
  return String(s || "").replace(/\/+$/, "");
}

const hostname = typeof window !== "undefined" ? window.location.hostname : "";

/** Empty on localhost / private LAN (Vite proxies /api + /socket.io). */
export const API_BASE = isLocalDevHost(hostname)
  ? ""
  : trimTrailingSlash(import.meta.env.VITE_API_URL || "https://chat-api.cpg-pars.ir");

/**
 * Join API_BASE with a path that starts with /.
 * Absolute http(s) URLs are returned unchanged.
 */
export function apiUrl(path) {
  if (path == null || path === "") return path;
  const raw = String(path);
  if (/^https?:\/\//i.test(raw)) return raw;
  const p = raw.startsWith("/") ? raw : `/${raw}`;
  return `${API_BASE}${p}`;
}

/** Socket.IO server URL — same host as API in production; same-origin locally. */
export const socketUrl = API_BASE;
