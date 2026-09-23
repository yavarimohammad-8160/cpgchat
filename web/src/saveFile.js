/** Save a blob on desktop and on phones (share sheet, then a real download). */
export async function saveBlob(blob, filename, mime) {
  const name = String(filename || "file").replace(/[/\\]/g, "_") || "file";
  const type = mime || blob.type || "application/octet-stream";
  const file = new File([blob], name, { type });
  if (typeof navigator.canShare === "function") {
    try {
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: name });
        return true;
      }
    } catch (err) {
      if (err && err.name === "AbortError") return false;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return true;
}
