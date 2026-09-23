/** Session-scoped /api/users cache so New Chat opens instantly. */
import { apiFetch } from "./apiFetch.js";

let cached = null;
let inflight = null;
let cachedAt = 0;

export function getCachedUsers() {
  return cached;
}

export function clearUsersCache() {
  cached = null;
  cachedAt = 0;
  inflight = null;
}

/**
 * Prefetch /api/users. Returns cached list immediately if present;
 * otherwise waits for network. Always refreshes in background when stale.
 */
export async function prefetchUsers(token, { force = false } = {}) {
  if (!token) return [];
  if (!force && cached) {
    // Background refresh if older than 60s
    if (Date.now() - cachedAt > 60_000) {
      loadUsers(token).catch(() => {});
    }
    return cached;
  }
  return loadUsers(token);
}

async function loadUsers(token) {
  if (inflight) return inflight;
  inflight = apiFetch("/api/users", {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }
  })
    .then(async (res) => {
      if (!res.ok) throw new Error(`users_${res.status}`);
      const rows = await res.json();
      const list = Array.isArray(rows) ? rows : [];
      cached = list;
      cachedAt = Date.now();
      return list;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}
