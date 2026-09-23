/**
 * Resilient fetch for Render free-tier cold starts.
 * Wraps apiUrl + AbortController timeout + retries on network/502/503/504.
 */
import { apiUrl, isSpaHtmlResponse, useDirectApi } from "./apiBase.js";

const DEFAULT_TIMEOUT_MS = 60_000;
const RETRY_BACKOFF_MS = [1000, 3000, 8000];
const RETRY_STATUSES = new Set([502, 503, 504]);

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function isRetryableError(err) {
  if (!err) return false;
  if (err.name === "AbortError") return true;
  const msg = String(err.message || err).toLowerCase();
  return (
    msg.includes("failed to fetch") ||
    msg.includes("networkerror") ||
    msg.includes("network request failed") ||
    msg.includes("load failed") ||
    msg.includes("aborted")
  );
}

/**
 * @param {string} path - Absolute path (e.g. /api/health) or full URL
 * @param {RequestInit & { timeoutMs?: number, retries?: number, onRetry?: (attempt:number, err:any)=>void }} [options]
 * @returns {Promise<Response>}
 */
export async function apiFetch(path, options = {}) {
  const {
    timeoutMs = DEFAULT_TIMEOUT_MS,
    retries = 3,
    onRetry,
    signal: outerSignal,
    ...fetchOpts
  } = options;

  let lastErr;
  let htmlFallbackUsed = false;

  for (let attempt = 0; attempt <= retries; attempt++) {
    if (outerSignal?.aborted) {
      const abortErr = new DOMException("Aborted", "AbortError");
      abortErr.attempts = attempt;
      throw abortErr;
    }

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const onOuterAbort = () => ctrl.abort();
    if (outerSignal) outerSignal.addEventListener("abort", onOuterAbort, { once: true });

    try {
      const requestUrl = apiUrl(path);
      let res = await fetch(requestUrl, { ...fetchOpts, signal: ctrl.signal });
      clearTimeout(timer);
      if (outerSignal) outerSignal.removeEventListener("abort", onOuterAbort);

      // Pages served index.html for /api — proxy isn't active. Try Render once.
      if (!htmlFallbackUsed && isSpaHtmlResponse(res) && useDirectApi()) {
        htmlFallbackUsed = true;
        const ctrl2 = new AbortController();
        const timer2 = setTimeout(() => ctrl2.abort(), timeoutMs);
        try {
          res = await fetch(apiUrl(path), { ...fetchOpts, signal: ctrl2.signal });
        } finally {
          clearTimeout(timer2);
        }
      }

      if (RETRY_STATUSES.has(res.status) && attempt < retries) {
        onRetry?.(attempt + 1, { status: res.status });
        await sleep(RETRY_BACKOFF_MS[Math.min(attempt, RETRY_BACKOFF_MS.length - 1)]);
        continue;
      }
      return res;
    } catch (err) {
      clearTimeout(timer);
      if (outerSignal) outerSignal.removeEventListener("abort", onOuterAbort);
      lastErr = err;
      if (outerSignal?.aborted) throw err;
      if (attempt < retries && isRetryableError(err)) {
        onRetry?.(attempt + 1, err);
        await sleep(RETRY_BACKOFF_MS[Math.min(attempt, RETRY_BACKOFF_MS.length - 1)]);
        continue;
      }
      if (err && typeof err === "object") err.attempts = attempt + 1;
      throw err;
    }
  }

  if (lastErr && typeof lastErr === "object") lastErr.attempts = retries + 1;
  throw lastErr || new Error("apiFetch failed");
}

let wakePromise = null;

/** Fire-and-forget GET /api/health to wake Render before login/submit. */
export function wakeApi(options = {}) {
  if (wakePromise) return wakePromise;
  const timeoutMs = options.timeoutMs ?? 90_000;
  wakePromise = apiFetch("/api/health", {
    method: "GET",
    headers: { Accept: "application/json" },
    timeoutMs,
    retries: 2
  })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => {
      // Allow a later wake after a cool-down if first failed
      setTimeout(() => {
        wakePromise = null;
      }, 30_000);
    });
  return wakePromise;
}
