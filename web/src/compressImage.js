/**
 * Shrink chat photo uploads before they hit Iran→CF→Render.
 * Keeps originals for non-raster images (GIF/SVG) and anything that won't decode.
 * Target: max edge ~1600px, JPEG quality ~0.72.
 */
const MAX_EDGE = 1600;
const JPEG_Q = 0.72;
const SKIP_UNDER_BYTES = 180 * 1024;

function isCompressibleImage(file) {
  if (!file || typeof file !== "object") return false;
  const mime = String(file.type || "").toLowerCase();
  if (!mime.startsWith("image/")) return false;
  if (mime === "image/gif" || mime === "image/svg+xml" || mime === "image/svg") return false;
  // HEIC/HEIF: only if the browser can decode into canvas (Safari often can after Photos picks JPEG).
  return true;
}

function jpgName(name) {
  const base = String(name || "photo").replace(/\.[^.]+$/, "") || "photo";
  return `${base}.jpg`;
}

/**
 * @param {File|Blob} file
 * @returns {Promise<File>}
 */
export async function compressImageForUpload(file) {
  if (!isCompressibleImage(file)) return file;
  if (file.size > 0 && file.size <= SKIP_UNDER_BYTES) return file;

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
      // Already small enough dimensions + moderate size — keep original encoding (e.g. HEIC→JPEG may grow).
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
  // If compression made it larger (rare for already-JPEG), keep original.
  if (blob.size >= file.size) return file;
  return new File([blob], jpgName(file.name), { type: "image/jpeg", lastModified: Date.now() });
}

/**
 * @param {File[]} files
 * @returns {Promise<File[]>}
 */
export async function compressFilesForUpload(files) {
  const out = [];
  for (const f of files || []) {
    try {
      out.push(await compressImageForUpload(f));
    } catch {
      out.push(f);
    }
  }
  return out;
}
