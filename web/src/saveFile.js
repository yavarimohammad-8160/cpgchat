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
    if (err && err.name === "AbortError") return "aborted";
    return "failed";
  }
}

async function trySavePicker(blob, name, mime) {
  if (typeof window.showSaveFilePicker !== "function") return "unsupported";
  try {
    const handle = await window.showSaveFilePicker({
      suggestedName: name,
      types: mime
        ? [{ description: "File", accept: { [mime]: ["." + (name.split(".").pop() || "bin")] } }]
        : undefined
    });
    const writable = await handle.createWritable();
    await writable.write(blob);
    await writable.close();
    return "saved";
  } catch (err) {
    if (err && err.name === "AbortError") return "aborted";
    return "failed";
  }
}

/**
 * Persist a file on the device.
 * Desktop: Save As picker when available, else <a download>.
 * Phones: Web Share (Save to Files / Downloads), then anchor download,
 * then iOS open-in-new-tab so the user can share/save manually.
 * @returns {Promise<boolean>} true if a save/share path was started (or completed)
 */
export async function saveBlob(blob, filename, mime) {
  const name = safeName(filename);
  const type = mime || blob.type || "application/octet-stream";
  const typed = blob.type ? blob : new Blob([blob], { type });
  const file = new File([typed], name, { type });
  const mobile = isMobileLike();
  const ios = isIosLike();

  // Desktop Chrome/Edge: real "Save As".
  if (!mobile) {
    const picker = await trySavePicker(typed, name, type);
    if (picker === "saved") return true;
    if (picker === "aborted") return false;
  }

  // Phones first: share sheet → "Save to Files" / Downloads / Drive.
  if (mobile) {
    const shared = await tryShare(file);
    if (shared === "shared") return true;
    if (shared === "aborted") return false;
  }

  // Classic download attribute (works on desktop + most Android browsers).
  const url = triggerAnchorDownload(typed, name);

  // iOS Safari/PWA ignores <a download> for blobs — open so user can share/save.
  if (ios) {
    try {
      const opened = window.open(url, "_blank", "noopener");
      if (!opened) {
        // Popup blocked in standalone PWA: navigate top-level as last resort is too destructive;
        // leave the object URL and rely on the (no-op) download click above.
      }
    } catch { /* */ }
    // One more share attempt if the first was unsupported (older WebKit).
    const again = await tryShare(file);
    if (again === "shared") return true;
    if (again === "aborted") return false;
  }

  return true;
}
