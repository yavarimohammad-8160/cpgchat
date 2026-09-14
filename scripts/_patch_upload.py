from pathlib import Path
path = Path(r"D:\Projects\cpgchat\server\src\index.js")
text = path.read_text(encoding="utf-8")

old_allowed = '''const ALLOWED = new Set([
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/msword",
  "application/vnd.ms-excel",
  "application/zip",
  "application/x-zip-compressed",
  "application/octet-stream",
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/heic",
  "image/heif",
  "audio/webm",
  "audio/ogg",
  "audio/mpeg",
  "audio/mp3",
  "audio/mp4",
  "audio/m4a",
  "audio/x-m4a",
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/aac",
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/x-msvideo",
  "video/ogg"
]);

function isAllowedMime(mime, name) {
  const m = String(mime || "").toLowerCase();
  if (ALLOWED.has(m)) return true;
  if (m.startsWith("audio/") || m.startsWith("video/") || m.startsWith("image/")) return true;
  const ext = path.extname(String(name || "")).toLowerCase();
  return [".webm", ".ogg", ".mp3", ".m4a", ".wav", ".aac", ".mp4", ".mov", ".avi", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".pdf", ".docx", ".xlsx", ".zip"].includes(ext);
}'''

new_allowed = '''const ALLOWED_EXT = new Set([
  ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx",
  ".zip", ".rar", ".7z",
  ".png", ".jpg", ".jpeg", ".gif", ".webp", ".heic", ".heif", ".bmp", ".svg",
  ".webm", ".ogg", ".mp3", ".m4a", ".wav", ".aac", ".opus",
  ".mp4", ".mov", ".avi", ".mkv",
  ".txt", ".csv", ".rtf", ".json"
]);

const ALLOWED = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.ms-excel",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/zip",
  "application/x-zip-compressed",
  "application/x-rar-compressed",
  "application/vnd.rar",
  "application/x-7z-compressed",
  "application/octet-stream",
  "binary/octet-stream",
  "text/plain",
  "text/csv",
  "text/rtf",
  "application/rtf",
  "application/json",
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/heic",
  "image/heif",
  "image/bmp",
  "image/svg+xml",
  "audio/webm",
  "audio/ogg",
  "audio/mpeg",
  "audio/mp3",
  "audio/mp4",
  "audio/m4a",
  "audio/x-m4a",
  "audio/wav",
  "audio/x-wav",
  "audio/wave",
  "audio/aac",
  "audio/opus",
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/x-msvideo",
  "video/ogg",
  "video/x-matroska"
]);

function isAllowedMime(mime, name) {
  const m = String(mime || "").toLowerCase().trim();
  const ext = path.extname(String(name || "")).toLowerCase();
  // Browsers often send empty or generic octet-stream — accept by extension
  if (!m || m === "application/octet-stream" || m === "binary/octet-stream") {
    return ALLOWED_EXT.has(ext);
  }
  if (ALLOWED.has(m)) return true;
  if (m.startsWith("audio/") || m.startsWith("video/") || m.startsWith("image/")) return true;
  if (ALLOWED_EXT.has(ext)) return true;
  return false;
}'''

if old_allowed not in text:
    raise SystemExit("ALLOWED block not found")
text = text.replace(old_allowed, new_allowed)

old_filter = '''  fileFilter: (_req, file, cb) => {
    if (isAllowedMime(file.mimetype, file.originalname)) cb(null, true);
    else cb(new Error("file_type_not_allowed"));
  }'''

new_filter = '''  fileFilter: (_req, file, cb) => {
    const decoded = decodeUtf8Filename(file.originalname);
    const name = decoded || file.originalname;
    if (isAllowedMime(file.mimetype, name)) cb(null, true);
    else {
      const err = new Error("file_type_not_allowed");
      err.code = "file_type_not_allowed";
      err.mime = file.mimetype;
      err.nameHint = name;
      cb(err);
    }
  }'''

if old_filter not in text:
    raise SystemExit("fileFilter not found")
text = text.replace(old_filter, new_filter)

old_upload = '''  upload.single("file")(req, res, (err) => {
    if (err) return res.status(400).json({ error: err.message || "upload_failed" });
    if (!req.file) return res.status(400).json({ error: "no_file" });'''

new_upload = '''  upload.single("file")(req, res, (err) => {
    if (err) {
      if (err.code === "LIMIT_FILE_SIZE") {
        return res.status(400).json({ error: "file_too_large", message: "File exceeds 50 MB limit" });
      }
      if (err.message === "file_type_not_allowed" || err.code === "file_type_not_allowed") {
        return res.status(400).json({
          error: "file_type_not_allowed",
          message: "File type not allowed. Use PDF, Office (doc/docx/xls/xlsx/ppt/pptx), images, audio, video, or ZIP."
        });
      }
      return res.status(400).json({ error: err.message || "upload_failed", message: err.message || "upload_failed" });
    }
    if (!req.file) return res.status(400).json({ error: "no_file", message: "No file received" });'''

if old_upload not in text:
    raise SystemExit("upload handler not found")
text = text.replace(old_upload, new_upload)

path.write_text(text, encoding="utf-8")
print("index.js upload validation updated")
