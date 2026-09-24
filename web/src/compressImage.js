/**
 * Shrink chat photo uploads before they hit Iran→CF→Render.
 * Keeps originals for non-raster images (GIF/SVG) and anything that won't decode.
 * Target: max edge ~1600px, JPEG quality ~0.72.
 * On iOS: skip non-JPEG (HEIC hang risk); hard-timeout returns original.
 */
const MAX_EDGE = 1600;
const JPEG_Q = 0.72;
const SKIP_UNDER_BYTES = 180 * 1024;
const DEFAULT_TIMEOUT_MS = 2500;

function isCompressibleImage(file) {
  if (!file || typeof file !== "object") return false;
  const mime = String(file.type || "").toLowerCase();
  if (!mime.startsWith("image/")) return false;
  if (mime === "image/gif" || mime === "image/svg+xml" || mime === "image/svg") return false;
  return true;
}

function isJpeg(file) {
  const mime = String(file?.type || "").toLowerCase();
  if (mime === "image/jpeg" || mime === "image/jpg") return true;
  const name = String(file?.name || "").toLowerCase();
  return name.endsWith(".jpg") || name.endsWith(".jpeg");
}

function jpgName(name) {
  const base = String(name || "photo").replace(/\.[^.]+$/, "") || "photo";
  return `${base}.jpg`;
}

function withTimeout(promise, ms, fallback) {
  if (!ms || ms <= 0) return promise;
  return new Promise((resolve) => {
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      resolve(fallback);
    }, ms);
    promise.then(
      (v) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(v);
      },
      () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve(fallback);
      }
    );
  });
}

/**
 * @param {File|Blob} file
 * @param {{ timeoutMs?: number, ios?: boolean }} [opts]
 * @returns {Promise<File>}
 */
export async function compressImageForUpload(file, opts = {}) {
  if (!isCompressibleImage(file)) return file;
  if (file.size > 0 && file.size <= SKIP_UNDER_BYTES) return file;
  // iOS: HEIC/unknown often hang createImageBitmap — upload original unless already JPEG.
  if (opts.ios && !isJpeg(file)) return file;

  const timeoutMs = opts.timeoutMs != null ? opts.timeoutMs : DEFAULT_TIMEOUT_MS;
  return withTimeout(compressImageCore(file), timeoutMs, file);
}

async function compressImageCore(file) {
  let bitmap = null;
  try {
    if (typeof createImageBitmap === "function") {
      bitmap = await createImageBitmap(file);
    }
  } catch {
    bitmap = null;
  }

  const draw = (w, h, paint) => {
    const scale = Math.min(1, MAX_EDGE / Math.max(w, h, 1));
    const dw = Math.max(1, Math.round(w * scale));
    const dh = Math.max(1, Math.round(h * scale));
    if (scale >= 1 && file.size <= 400 * 1024) {
      return null;
    }
    const canvas = document.createElement("canvas");
    canvas.width = dw;
    canvas.height = dh;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return null;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, dw, dh);
    paint(ctx, dw, dh);
    return canvas;
  };

  let canvas = null;
  try {
    if (bitmap) {
      canvas = draw(bitmap.width, bitmap.height, (ctx, dw, dh) => {
        ctx.drawImage(bitmap, 0, 0, dw, dh);
      });
      bitmap.close?.();
      bitmap = null;
    } else {
      canvas = await new Promise((resolve) => {
        const img = new Image();
        const url = URL.createObjectURL(file);
        img.onload = () => {
          try {
            const c = draw(img.naturalWidth || img.width, img.naturalHeight || img.height, (ctx, dw, dh) => {
              ctx.drawImage(img, 0, 0, dw, dh);
            });
            resolve(c);
          } catch {
            resolve(null);
          } finally {
            URL.revokeObjectURL(url);
          }
        };
        img.onerror = () => {
          URL.revokeObjectURL(url);
          resolve(null);
        };
        img.src = url;
      });
    }
  } catch {
    if (bitmap) try { bitmap.close?.(); } catch { /* */ }
    return file;
  }

  if (!canvas) return file;

  const blob = await new Promise((resolve) => {
    canvas.toBlob((b) => resolve(b), "image/jpeg", JPEG_Q);
  });
  if (!blob || blob.size <= 0) return file;
  if (blob.size >= file.size) return file;
  return new File([blob], jpgName(file.name), { type: "image/jpeg", lastModified: Date.now() });
}

/**
 * @param {File[]} files
 * @param {{ timeoutMs?: number, ios?: boolean }} [opts]
 * @returns {Promise<File[]>}
 */
export async function compressFilesForUpload(files, opts = {}) {
  const out = [];
  for (const f of files || []) {
    try {
      out.push(await compressImageForUpload(f, opts));
    } catch {
      out.push(f);
    }
  }
  return out;
}
