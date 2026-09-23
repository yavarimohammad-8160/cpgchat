/** /api/users cache so New Chat paints from memory and does not wait on Render. */
import { apiFetch } from "./apiFetch.js";

const STORAGE_KEY = "cpgchat-users-cache";

function readStored() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const rows = JSON.parse(raw);
    return Array.isArray(rows) ? rows : null;
  } catch {
    return null;
  }
}

function writeStored(rows) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(rows)); } catch { /* quota */ }
}

let cached = readStored();
let inflight = null;
let cachedAt = 0;

export function getCachedUsers() {
  return cached;
}

export function clearUsersCache() {
  cached = null;
  cachedAt = 0;
  inflight = null;
  try { localStorage.removeItem(STORAGE_KEY); } catch { /* */ }
}

/**
 * Prefetch /api/users. Returns the cached list immediately when present
 * and refreshes in the background. Does not clear a good cache on failure.
 */
export async function prefetchUsers(token, { force = false } = {}) {
  if (!token) return cached || [];
  if (!force && cached) {
    if (!cachedAt || Date.now() - cachedAt > 60_000) {
      loadUsers(token).catch(() => {});
    }
    return cached;
  }
  return loadUsers(token);
}

async function loadUsers(token) {
  if (inflight) return inflight;
  inflight = apiFetch("/api/users", {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    timeoutMs: 25_000,
    retries: 2
  })
    .then(async (res) => {
      if (!res.ok) {
        const err = new Error(`users_${res.status}`);
        err.status = res.status;
        throw err;
      }
      const rows = await res.json();
      const list = Array.isArray(rows) ? rows : [];
      cached = list;
      cachedAt = Date.now();
      writeStored(list);
      return list;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}
