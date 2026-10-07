/** Save a blob to the user's device (desktop download / mobile share / iOS fallbacks). */

function safeName(filename) {
  return String(filename || "file").replace(/[/\\?%*:|"<>]/g, "_").trim() || "file";
}

function isIosLike() {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  return /iPad|iPhone|iPod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function isMobileLike() {
  if (typeof navigator === "undefined") return false;
  if (isIosLike()) return true;
  if (/Android/i.test(navigator.userAgent || "")) return true;
  try {
    if (window.matchMedia("(pointer: coarse)").matches && window.matchMedia("(max-width: 900px)").matches) {
      return true;
    }
  } catch { /* */ }
  return false;
}

function isUserAbort(err) {
  if (!err) return false;
  if (err.name === "AbortError") return true;
  // Some WebKit / Chromium builds use NotAllowedError or a Persian/localized message.
  const msg = String(err.message || "").toLowerCase();
  return msg.includes("abort") || msg.includes("cancel") || msg.includes("dismiss");
}

function triggerAnchorDownload(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.rel = "noopener";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Keep blob URL alive long enough for the browser / share sheet to read it.
  setTimeout(() => URL.revokeObjectURL(url), 120000);
  return url;
}

async function tryShare(file) {
  if (typeof navigator.canShare !== "function" || typeof navigator.share !== "function") {
    return "unsupported";
  }
  try {
    if (!navigator.canShare({ files: [file] })) return "unsupported";
    await navigator.share({ files: [file], title: file.name });
    return "shared";
  } catch (err) {
    if (isUserAbort(err)) return "aborted";
    return "failed";
  }
}

async function trySavePicker(blob, name, mime) {
  if (typeof window.showSaveFilePicker !== "function") return "unsupported";
  try {
    const ext = "." + (String(name).split(".").pop() || "bin").replace(/^\./, "");
    const accept = {};
    if (mime && mime !== "application/octet-stream") {
      accept[mime] = [ext];
    } else {
      accept["application/octet-stream"] = [ext];
    }
    const handle = await window.showSaveFilePicker({
      suggestedName: name,
      types: [{ description: "File", accept }]
    });
    const writable = await handle.createWritable();
    await writable.write(blob);
    await writable.close();
    return "saved";
  } catch (err) {
    if (isUserAbort(err)) return "aborted";
    return "failed";
  }
}

/**
 * Persist a file on the device.
 * Desktop: Save As picker when available, else <a download>.
 * Phones: Web Share (Save to Files / Downloads), then anchor download,
 * then iOS open-in-new-tab so the user can share/save manually.
 *
 * @returns {Promise<"saved"|"cancelled"|"failed">}
 *   saved     — save/share/download was completed or started
 *   cancelled — user dismissed Save As / share (no further action taken)
 *   failed    — no save path could be started
 */
export async function saveBlob(blob, filename, mime) {
  const name = safeName(filename);
  const type = mime || blob.type || "application/octet-stream";
  const typed = blob.type ? blob : new Blob([blob], { type });
  let file;
  try {
    file = new File([typed], name, { type });
  } catch {
    file = typed;
  }
  const mobile = isMobileLike();
  const ios = isIosLike();

  // Desktop Chrome/Edge: real "Save As". Cancel → fall through to <a download>
  // so dismissing the picker still gets a normal browser download (not an error).
  if (!mobile) {
    const picker = await trySavePicker(typed, name, type);
    if (picker === "saved") return "saved";
  }

  // Phones first: share sheet → "Save to Files" / Downloads / Drive.
  if (mobile && file instanceof File) {
    const shared = await tryShare(file);
    if (shared === "shared") return "saved";
    // User dismissed the sheet — do not treat as a hard error; try anchor next
    // on Android. On iOS <a download> is a no-op, so cancelled is honest if
    // the later share fallback is also dismissed.
    if (shared === "aborted" && !ios) {
      // Android: fall through to anchor download.
    } else if (shared === "aborted" && ios) {
      // Still try open-in-tab + one more share below; mark cancelled only if those fail.
    }
  }

  // Classic download attribute (works on desktop + most Android browsers).
  let url;
  try {
    url = triggerAnchorDownload(typed, name);
  } catch {
    return "failed";
  }

  // iOS Safari/PWA ignores <a download> for blobs — open so user can share/save.
  if (ios) {
    try {
      window.open(url, "_blank", "noopener");
    } catch { /* */ }
    if (file instanceof File) {
      const again = await tryShare(file);
      if (again === "shared") return "saved";
      if (again === "aborted") return "cancelled";
    }
    // Tab open counts as a started save path even if share was dismissed earlier.
    return "saved";
  }

  return "saved";
}

/** Map saveBlob() result to flash text + kind for Shell / FileCard. */
export function saveResultFlash(status, t = {}) {
  if (status === "saved") {
    return { msg: t.fileSaved || "فایل ذخیره شد", kind: "success" };
  }
  if (status === "cancelled") {
    return { msg: t.saveCancelled || "ذخیره لغو شد", kind: "info" };
  }
  return { msg: t.downloadFailed || "دانلود فایل ناموفق بود", kind: "error" };
}

/** Map fetch/download errors to Persian UI copy (never raw http_NNN / errorGeneric). */
export function mapDownloadError(err, t = {}) {
  if (!err) return t.downloadFailed || "دانلود فایل ناموفق بود";
  if (err.name === "AbortError" || isUserAbort(err)) {
    return t.downloadTimedOut || t.downloadFailed || "دانلود فایل ناموفق بود";
  }
  const status = Number(err.status) || Number(String(err.message || "").replace(/^http_/, "")) || 0;
  if (status === 401 || status === 403) return t.forbidden || t.downloadFailed || "دسترسی ندارید";
  if (status === 404) return t.fileMissing || t.notFound || t.downloadFailed || "فایل یافت نشد";
  if (status === 413) return t.fileTooLarge || t.downloadFailed || "حجم فایل زیاد است";
  // The server answered, so this is not a connectivity problem.
  if (status >= 500) {
    return `${t.fileServerError || "خطای سرور هنگام دریافت فایل. کمی بعد دوباره تلاش کنید."} (${status})`;
  }
  if (status >= 400) return `${t.downloadFailed || "دانلود فایل ناموفق بود"} (${status})`;
  // Only a fetch that never got an HTTP response is a genuine network failure.
  const msg = String(err.message || "");
  if (err instanceof TypeError || /failed to fetch|networkerror|load failed|network request failed/i.test(msg)) {
    return t.serverDown || t.downloadFailed || "سرویس در دسترس نیست";
  }
  return t.downloadFailed || "دانلود فایل ناموفق بود";
}
