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
const DIRECT_API = trimTrailingSlash(import.meta.env.VITE_API_URL || "https://chat-api.cpg-pars.ir");

/**
 * Front host is Cloudflare. API host is Render (216.24.57.0/24), which
 * Irancell, Zitel and Pishgaman often block. Prefer same-origin /api so the
 * Pages worker proxies it. MCI can still fall back to DIRECT_API.
 */
function preferCloudflareProxy(host) {
  const h = String(host || "").toLowerCase();
  if (!h || isLocalDevHost(h)) return false;
  if (h === "chat-api.cpg-pars.ir") return false;
  return h === "chat.cpg-pars.ir" || h.endsWith(".pages.dev");
}

const preferProxy = preferCloudflareProxy(hostname);
let activeBase = isLocalDevHost(hostname) ? "" : (preferProxy ? "" : DIRECT_API);
let proxyRejected = false;

export function getApiBase() {
  return activeBase;
}

/** Call when same-origin /api answered with the SPA HTML (proxy not in front). */
export function useDirectApi() {
  if (!preferProxy || proxyRejected) return false;
  proxyRejected = true;
  activeBase = DIRECT_API;
  return true;
}

export function isSpaHtmlResponse(res) {
  const ct = String(res?.headers?.get?.("content-type") || "").toLowerCase();
  return ct.includes("text/html");
}

/** @deprecated read getApiBase(); kept for any stale import. */
export const API_BASE = activeBase;

/**
 * Join the active API base with a path that starts with /.
 * Absolute http(s) URLs are returned unchanged.
 */
export function apiUrl(path) {
  if (path == null || path === "") return path;
  const raw = String(path);
  if (/^https?:\/\//i.test(raw)) return raw;
  const p = raw.startsWith("/") ? raw : `/${raw}`;
  return `${getApiBase()}${p}`;
}

/** Same path on the Render host. Fallback when same-origin proxy fails (e.g. MCI). */
export function directApiUrl(path) {
  if (path == null || path === "") return path;
  const raw = String(path);
  if (/^https?:\/\//i.test(raw)) return raw;
  const p = raw.startsWith("/") ? raw : `/${raw}`;
  return `${DIRECT_API}${p}`;
}

/**
 * File, photo, avatar and voice uploads/downloads.
 * On chat.cpg-pars.ir / *.pages.dev use same-origin so the Pages worker
 * proxies to Render (many Iranian ISPs block Render IPs). Local Vite
 * stays relative. Callers may still retry via directApiUrl on network error.
 */
export function uploadUrl(path) {
  return apiUrl(path);
}

/** Chat file bytes — same base as uploadUrl (Cloudflare proxy in production). */
export function fileApiUrl(path) {
  return uploadUrl(path);
}

/**
 * Socket.IO must use same-origin on chat.cpg-pars.ir so the Pages worker
 * proxies it. Direct wss to chat-api (Render) is blocked on many Iranian ISPs,
 * which breaks presence, live chat, and call ringing for minutes at a time.
 */
export function getSocketUrl() {
  if (isLocalDevHost(hostname)) return "";
  if (preferCloudflareProxy(hostname)) return "";
  return DIRECT_API;
}

export const socketUrl = activeBase;
