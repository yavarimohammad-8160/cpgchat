import { fileApiUrl, directApiUrl, isSpaHtmlResponse } from "./apiBase.js";

/**
 * Download chat file bytes with the same host fallback that uploads use.
 *
 * Some office firewalls/IPS boxes block or reset traffic to chat.cpg-pars.ir
 * while still allowing chat-api.cpg-pars.ir. Uploads already retry on the
 * direct API host; downloads used to give up, so an image the user had just
 * sent showed "download failed" even though the server returned it.
 *
 * Network failures (no HTTP response, or the body was cut off mid-read)
 * retry once on the direct API host. HTTP errors (401/403/404/5xx) are real
 * answers and are thrown as-is.
 */
async function readOnce(url, token, signal) {
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    signal
  });
  if (!res.ok) {
    const err = new Error(`http_${res.status}`);
    err.status = res.status;
    throw err;
  }
  if (isSpaHtmlResponse(res)) {
    const err = new Error("spa_html");
    err.spaHtml = true;
    throw err;
  }
  return res.blob();
}

export async function fetchFileBlob(fileId, token, signal) {
  const path = `/api/files/${fileId}`;
  const first = fileApiUrl(path);
  const direct = directApiUrl(path);
  try {
    return await readOnce(first, token, signal);
  } catch (err) {
    if (signal?.aborted || err?.name === "AbortError") throw err;
    if (err?.status) throw err;
    if (first === direct) throw err;
    return readOnce(direct, token, signal);
  }
}
