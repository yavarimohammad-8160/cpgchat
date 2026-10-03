/**
 * Image files from a paste event. Text-only clipboards return [].
 * When both text and image are present, only images are returned so the
 * caller can suppress a filename-only text paste.
 */
const EXT_BY_MIME = {
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/pjpeg": ".jpg",
  "image/png": ".png",
  "image/gif": ".gif",
  "image/webp": ".webp",
  "image/bmp": ".bmp",
  "image/svg+xml": ".svg",
  "image/heic": ".heic",
  "image/heif": ".heif"
};

export function isImageMime(type) {
  return String(type || "").toLowerCase().startsWith("image/");
}

function extForMime(mime) {
  const m = String(mime || "").toLowerCase();
  return EXT_BY_MIME[m] || (m.startsWith("image/") ? ".png" : "");
}

function namedImageFile(file, type, index) {
  const mime = isImageMime(file?.type) ? String(file.type).toLowerCase() : type;
  const ext = extForMime(mime) || ".png";
  const rawName = String(file?.name || "").trim();
  const hasExt = /\.[a-z0-9]{2,5}$/i.test(rawName);
  const name = rawName && hasExt ? rawName : `pasted-image-${Date.now()}-${index}${ext}`;
  if (name === rawName && String(file.type || "").toLowerCase() === mime) return file;
  try {
    return new File([file], name, { type: mime || "image/png", lastModified: file.lastModified || Date.now() });
  } catch {
    return file;
  }
}

function pushImage(out, seen, file, type, index) {
  if (!file || !isImageMime(type)) return;
  const stable = `${type}|${Number(file.size) || 0}|${file.lastModified || 0}|${file.name || ""}`;
  if (seen.has(stable)) return;
  seen.add(stable);
  out.push(namedImageFile(file, type, index));
}

export function clipboardImageFiles(clipboardData) {
  if (!clipboardData) return [];
  const out = [];
  const seen = new Set();
  const items = clipboardData.items ? Array.from(clipboardData.items) : [];
  items.forEach((item, index) => {
    const type = String(item?.type || "").toLowerCase();
    if (!isImageMime(type)) return;
    if (item.kind && item.kind !== "file") return;
    const file = typeof item.getAsFile === "function" ? item.getAsFile() : null;
    pushImage(out, seen, file, isImageMime(file?.type) ? String(file.type).toLowerCase() : type, index);
  });
  if (!out.length && clipboardData.files) {
    Array.from(clipboardData.files).forEach((file, index) => {
      pushImage(out, seen, file, String(file?.type || "").toLowerCase(), index);
    });
  }
  return out;
}

/**
 * Paste handler for the chat composer.
 * Images go through the existing sendFiles/upload path (same as the file picker).
 * Real text is left for the textarea. Mixed text+image prefers the image.
 * Returns true when the paste was consumed.
 */
export function handleComposerPaste(event, sendFiles) {
  const images = clipboardImageFiles(event?.clipboardData);
  if (!images.length) return false;
  event.preventDefault?.();
  sendFiles(images);
  return true;
}
