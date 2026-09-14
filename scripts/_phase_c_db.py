# -*- coding: utf-8 -*-
"""Phase C patch for CPGChat — channels, notif prefs, backup, login logs."""
from pathlib import Path
import re
import json

ROOT = Path(r"D:\Projects\cpgchat")

def read(p):
    return Path(p).read_text(encoding="utf-8")

def write(p, text):
    Path(p).write_text(text, encoding="utf-8", newline="\n")
    print("wrote", p)

# ========== db.js ==========
db_path = ROOT / "server" / "src" / "db.js"
db = read(db_path)

if "user_notif_prefs" not in db:
    # export flush
    db = db.replace(
        "export const paths = { dbPath, rootDir };",
        "export const paths = { dbPath, rootDir };\n\nexport function flushDb() {\n  persist();\n  return dbPath;\n}\n"
    )
    # Phase C migrations before final blank or at end
    phase_c_mig = r'''
/* ——— Phase C: channels, notif prefs, login events ——— */
try {
  if (!tableColumns("conversations").includes("kind")) {
    db.exec("ALTER TABLE conversations ADD COLUMN kind TEXT DEFAULT 'general'");
  }
} catch (err) {
  const msg = String(err?.message || err);
  if (!/duplicate column/i.test(msg)) console.warn("migrate conversations.kind:", msg);
}
try {
  if (!tableColumns("conversations").includes("unit_key")) {
    db.exec("ALTER TABLE conversations ADD COLUMN unit_key TEXT");
  }
} catch (err) {
  const msg = String(err?.message || err);
  if (!/duplicate column/i.test(msg)) console.warn("migrate conversations.unit_key:", msg);
}
try {
  if (!tableColumns("conversations").includes("project_key")) {
    db.exec("ALTER TABLE conversations ADD COLUMN project_key TEXT");
  }
} catch (err) {
  const msg = String(err?.message || err);
  if (!/duplicate column/i.test(msg)) console.warn("migrate conversations.project_key:", msg);
}

db.exec(`
CREATE TABLE IF NOT EXISTS user_notif_prefs (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  messages TEXT NOT NULL DEFAULT 'all',
  calls INTEGER NOT NULL DEFAULT 1,
  sound INTEGER NOT NULL DEFAULT 1,
  preview INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS login_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  email TEXT,
  event TEXT NOT NULL CHECK (event IN ('login_ok','login_fail','logout')),
  ip TEXT,
  user_agent TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

'''
    if not db.rstrip().endswith(phase_c_mig.strip()[:40]):
        db = db.rstrip() + "\n" + phase_c_mig
    write(db_path, db)
else:
    print("db.js already has Phase C tables")

print("db.js done")
