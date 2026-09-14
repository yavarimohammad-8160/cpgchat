from pathlib import Path
shell = Path(r"D:\Projects\cpgchat\web\src\pages\Shell.jsx")
st = shell.read_text(encoding="utf-8")

old_sf = """  async function sendFile(e) {
    const file = e.target.files?.[0];
    if (!file || !active) return;
    const fd = new FormData();
    fd.append(\"file\", file);
    const res = await fetch(`/api/conversations/${active}/files`, {
      method: \"POST\",
      headers: { Authorization: `Bearer ${token}` },
      body: fd
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setFlash(data.error || `${t.errorGeneric} (${res.status})`);
    }
    e.target.value = \"\";
  }"""

new_sf = """  async function sendFile(e) {
    const file = e.target.files?.[0];
    if (!file || !active) return;
    const fd = new FormData();
    fd.append(\"file\", file);
    const res = await fetch(`/api/conversations/${active}/files`, {
      method: \"POST\",
      headers: { Authorization: `Bearer ${token}` },
      body: fd
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      const code = data.error || \"\";
      if (code === \"file_type_not_allowed\") {
        setFlash(data.message || t.fileTypeInvalid || \"File type not allowed (PDF, Office, images, audio, video, ZIP).\");
      } else if (code === \"file_too_large\") {
        setFlash(data.message || t.fileTooLarge || \"File is too large (max 50 MB).\");
      } else {
        setFlash(data.message || data.error || `${t.errorGeneric} (${res.status})`);
      }
    }
    e.target.value = \"\";
  }"""

if old_sf not in st:
    raise SystemExit("sendFile block missing")
st = st.replace(old_sf, new_sf)

# replace fileRef input line only
needle = '<input ref={fileRef} className="file-native" type="file" onChange={sendFile} />'
repl = '''<input
                    ref={fileRef}
                    className="file-native"
                    type="file"
                    accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip,.png,.jpg,.jpeg,.gif,.webp,.mp3,.m4a,.wav,.ogg,.webm,.mp4,.mov,.avi,.txt,.csv,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/zip,application/octet-stream,image/*,audio/*,video/*"
                    onChange={sendFile}
                  />'''
if needle not in st:
    raise SystemExit("fileRef input missing")
st = st.replace(needle, repl, 1)
shell.write_text(st, encoding="utf-8")
print("Shell.jsx patched")

# i18n
for path, old, new in [
    (r"D:\Projects\cpgchat\web\src\i18n\en.json",
     '"maxUploadHint": "Up to 50 MB per file — photos, video, voice, PDF, Office, ZIP."',
     '"maxUploadHint": "Up to 50 MB per file — photos, video, voice, PDF, Office, ZIP.",\n  "fileTypeInvalid": "File type not allowed. Use PDF, Word, Excel, PowerPoint, images, audio, video, or ZIP.",\n  "fileTooLarge": "File is too large (max 50 MB)."'),
    (r"D:\Projects\cpgchat\web\src\i18n\fa.json",
     '"maxUploadHint": "تا ۵۰ مگابایت برای هر فایل — عکس، ویدیو، صوت، PDF، آفیس، ZIP."',
     '"maxUploadHint": "تا ۵۰ مگابایت برای هر فایل — عکس، ویدیو، صوت، PDF، آفیس، ZIP.",\n  "fileTypeInvalid": "نوع فایل مجاز نیست. از PDF، ورد، اکسل، پاورپوینت، تصویر، صوت، ویدیو یا ZIP استفاده کنید.",\n  "fileTooLarge": "حجم فایل بیش از حد مجاز است (حداکثر ۵۰ مگابایت)."'),
]:
    p = Path(path)
    t = p.read_text(encoding="utf-8")
    if "fileTypeInvalid" in t:
        print(p.name, "already ok")
        continue
    if old not in t:
        raise SystemExit(f"marker missing {p.name}")
    p.write_text(t.replace(old, new), encoding="utf-8")
    print("updated", p.name)
