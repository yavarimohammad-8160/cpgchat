from pathlib import Path

# ---- app.css admin scroll ----
css = Path(r"D:\Projects\cpgchat\web\src\styles\app.css")
text = css.read_text(encoding="utf-8")
old = """.admin {
  overflow: auto;
  padding: 20px 24px 32px;
  background: var(--bg);
  min-width: 0;
}"""
new = """.shell.admin-view .thread {
  min-height: 0;
  overflow: hidden;
}
.shell.admin-view .thread-stage {
  min-height: 0;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}
.admin {
  flex: 1 1 auto;
  min-height: 0;
  min-width: 0;
  overflow-x: hidden;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  padding: 20px 24px 32px;
  background: var(--bg);
  height: 100%;
  max-height: 100%;
}"""
if old not in text:
    raise SystemExit("admin css block not found")
text = text.replace(old, new)
old2 = ".table-wrap { overflow: auto; }"
new2 = """.table-wrap {
  overflow: auto;
  min-height: 0;
  max-width: 100%;
  -webkit-overflow-scrolling: touch;
}"""
if old2 not in text:
    raise SystemExit("table-wrap not found")
text = text.replace(old2, new2)
css.write_text(text, encoding="utf-8")
print("app.css admin scroll fixed")

# ---- Admin.jsx: ensure section is flex scroll child ----
admin = Path(r"D:\Projects\cpgchat\web\src\pages\Admin.jsx")
at = admin.read_text(encoding="utf-8")
at2 = at.replace(
  '<section className="admin">',
  '<section className="admin" style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>'
)
if at2 == at:
    raise SystemExit("Admin section not found")
admin.write_text(at2, encoding="utf-8")
print("Admin.jsx updated")

# ---- Shell.jsx sendFile error mapping ----
shell = Path(r"D:\Projects\cpgchat\web\src\pages\Shell.jsx")
st = shell.read_text(encoding="utf-8")
old_sf = '''  async function sendFile(e) {
    const file = e.target.files?.[0];
    if (!file || !active) return;
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(`/api/conversations/${active}/files`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: fd
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setFlash(data.error || `${t.errorGeneric} (${res.status})`);
    }
    e.target.value = "";
  }'''
new_sf = '''  async function sendFile(e) {
    const file = e.target.files?.[0];
    if (!file || !active) return;
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(`/api/conversations/${active}/files`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: fd
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      const code = data.error || "";
      if (code === "file_type_not_allowed") {
        setFlash(data.message || t.fileTypeInvalid || "File type not allowed (PDF, Office, images, audio, video, ZIP).");
      } else if (code === "file_too_large") {
        setFlash(data.message || t.fileTooLarge || "File is too large (max 50 MB).");
      } else {
        setFlash(data.message || data.error || `${t.errorGeneric} (${res.status})`);
      }
    }
    e.target.value = "";
  }'''
if old_sf not in st:
    raise SystemExit("sendFile not found")
st = st.replace(old_sf, new_sf)

# Also ensure call file picker accept matches chat attach (fileRef has no accept — add explicit broad accept)
old_inputs = '''<input ref={photoRef} className="file-native" type="file" accept="image/*,video/*" onChange={sendFile} />
            <input ref={fileRef} className="file-native" type="file" onChange={sendFile} />'''
new_inputs = '''<input ref={photoRef} className="file-native" type="file" accept="image/*,video/*" onChange={sendFile} />
            <input
              ref={fileRef}
              className="file-native"
              type="file"
              accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip,.png,.jpg,.jpeg,.gif,.webp,.mp3,.m4a,.wav,.ogg,.webm,.mp4,.mov,.avi,.txt,.csv,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/zip,application/octet-stream,image/*,audio/*,video/*"
              onChange={sendFile}
            />'''
if old_inputs not in st:
    raise SystemExit("file inputs not found")
st = st.replace(old_inputs, new_inputs)
shell.write_text(st, encoding="utf-8")
print("Shell.jsx sendFile + accept updated")

# ---- i18n ----
for locale, pairs in {
  r"D:\Projects\cpgchat\web\src\i18n\en.json": [
    ('"maxUploadHint": "Up to 50 MB per file — photos, video, voice, PDF, Office, ZIP."',
     '"maxUploadHint": "Up to 50 MB per file — photos, video, voice, PDF, Office, ZIP.",\n  "fileTypeInvalid": "File type not allowed. Use PDF, Word, Excel, PowerPoint, images, audio, video, or ZIP.",\n  "fileTooLarge": "File is too large (max 50 MB)."'),
  ],
  r"D:\Projects\cpgchat\\web\\src\\i18n\\fa.json": [
    ('"maxUploadHint": "تا ۵۰ مگابایت برای هر فایل — عکس، ویدیو، صوت، PDF، آفیس، ZIP."',
     '"maxUploadHint": "تا ۵۰ مگابایت برای هر فایل — عکس، ویدیو، صوت، PDF، آفیس، ZIP.",\n  "fileTypeInvalid": "نوع فایل مجاز نیست. از PDF، ورد، اکسل، پاورپوینت، تصویر، صوت، ویدیو یا ZIP استفاده کنید.",\n  "fileTooLarge": "حجم فایل بیش از حد مجاز است (حداکثر ۵۰ مگابایت)."'),
  ],
}.items():
    p = Path(locale)
    t = p.read_text(encoding="utf-8")
    for a, b in pairs:
        if "fileTypeInvalid" in t:
            print(p.name, "already has fileTypeInvalid")
            continue
        if a not in t:
            raise SystemExit(f"i18n marker missing in {p}")
        t = t.replace(a, b)
    p.write_text(t, encoding="utf-8")
    print("i18n updated", p.name)
