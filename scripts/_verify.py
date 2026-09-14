from pathlib import Path
import sqlite3, subprocess, os, json

files = [
  r"D:\Projects\cpgchat\web\src\pages\CallOverlay.jsx",
  r"D:\Projects\cpgchat\web\src\pages\Admin.jsx",
  r"D:\Projects\cpgchat\web\src\pages\Shell.jsx",
  r"D:\Projects\cpgchat\server\src\seed.js",
  r"D:\Projects\cpgchat\server\src\index.js",
  r"D:\Projects\cpgchat\web\src\styles\app.css",
  r"D:\Projects\cpgchat\web\src\i18n\en.json",
  r"D:\Projects\cpgchat\web\src\i18n\fa.json",
]
for f in files:
    p = Path(f)
    data = p.read_bytes()
    if data.startswith(b"\xef\xbb\xbf"):
        p.write_bytes(data[3:])
        print("stripped BOM", f)
    else:
        print("ok", Path(f).name)

# validate json
for j in [r"D:\Projects\cpgchat\web\src\i18n\en.json", r"D:\Projects\cpgchat\web\src\i18n\fa.json"]:
    json.loads(Path(j).read_text(encoding="utf-8"))
    print("json ok", Path(j).name)

# soft-delete now in DB if present
db_candidates = [
  Path(r"D:\Projects\cpgchat\data\cpgchat.db"),
  Path(r"D:\Projects\cpgchat\server\data\cpgchat.db"),
  Path(r"D:\Projects\cpgchat\data\chat.db"),
]
# find db from db.js
dbjs = Path(r"D:\Projects\cpgchat\server\src\db.js").read_text(encoding="utf-8")
print("--- db.js excerpt ---")
for line in dbjs.splitlines()[:40]:
    if "db" in line.lower() or "path" in line.lower() or "sqlite" in line.lower():
        print(line)
