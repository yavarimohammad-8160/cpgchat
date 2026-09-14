# -*- coding: utf-8 -*-
"""CPGChat Phase A — db.js migrations"""
from pathlib import Path

path = Path(r"D:\Projects\cpgchat\server\src\db.js")
text = path.read_text(encoding="utf-8")

marker = 'CREATE TABLE IF NOT EXISTS call_logs ('
if "avatar_path" in text and "conversation_prefs" in text:
    print("db.js already has Phase A migrations")
else:
    block = r'''
try {
  if (!tableColumns("users").includes("avatar_path")) {
    db.exec("ALTER TABLE users ADD COLUMN avatar_path TEXT");
  }
} catch (err) {
  const msg = String(err?.message || err);
  if (!/duplicate column/i.test(msg)) console.warn("migrate users.avatar_path:", msg);
}

db.exec(`
CREATE TABLE IF NOT EXISTS conversation_prefs (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  pinned INTEGER NOT NULL DEFAULT 0,
  muted INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, conversation_id)
);
`);

'''
    if marker not in text:
        raise SystemExit("call_logs marker missing")
    # Insert avatar migration before call_logs CREATE, and prefs table with other CREATEs
    # Put avatar_path after reply_to migrations (before the big CREATE block with conversation_reads)
    insert_after = 'if (!/duplicate column/i.test(msg)) console.warn("migrate messages.forwarded_from_id:", msg);\n}\n\n'
    if insert_after not in text:
        raise SystemExit("forwarded_from_id marker missing")
    text = text.replace(
        insert_after,
        insert_after + '''try {
  if (!tableColumns("users").includes("avatar_path")) {
    db.exec("ALTER TABLE users ADD COLUMN avatar_path TEXT");
  }
} catch (err) {
  const msg = String(err?.message || err);
  if (!/duplicate column/i.test(msg)) console.warn("migrate users.avatar_path:", msg);
}

''',
        1,
    )
    # Add conversation_prefs to the CREATE TABLE block
    prefs = '''CREATE TABLE IF NOT EXISTS conversation_prefs (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  pinned INTEGER NOT NULL DEFAULT 0,
  muted INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, conversation_id)
);
'''
    if "conversation_prefs" not in text:
        text = text.replace(
            "CREATE TABLE IF NOT EXISTS call_logs (",
            prefs + "CREATE TABLE IF NOT EXISTS call_logs (",
            1,
        )
    path.write_text(text, encoding="utf-8")
    print("db.js updated")
