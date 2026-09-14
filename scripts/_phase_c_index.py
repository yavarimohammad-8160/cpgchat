# -*- coding: utf-8 -*-
"""Phase C — patch server/src/index.js"""
from pathlib import Path

p = Path(r"D:\Projects\cpgchat\server\src\index.js")
s = p.read_text(encoding="utf-8")

# 1) Import flushDb
if "flushDb" not in s:
    s = s.replace(
        'import { db, paths } from "./db.js";',
        'import { db, paths, flushDb } from "./db.js";'
    )

# 2) Add helper functions before first app.get / after countActiveAdmins area
HELPERS = r'''
function clientMeta(req) {
  const xf = String(req.headers["x-forwarded-for"] || "");
  const ip = (xf.split(",")[0] || "").trim() || String(req.socket?.remoteAddress || "") || null;
  const ua = String(req.headers["user-agent"] || "").slice(0, 400) || null;
  return { ip, ua };
}

function logAuthEvent({ userId = null, email = null, event, ip = null, ua = null }) {
  try {
    db.prepare(
      "INSERT INTO login_events (user_id, email, event, ip, user_agent) VALUES (?, ?, ?, ?, ?)"
    ).run(userId == null ? null : Number(userId), email ? String(email).toLowerCase() : null, event, ip, ua);
  } catch (err) {
    console.warn("login_events insert", err?.message || err);
  }
}

function getNotifPrefs(userId) {
  const row = db.prepare("SELECT messages, calls, sound, preview FROM user_notif_prefs WHERE user_id = ?").get(Number(userId));
  return {
    messages: row?.messages === "mentions_only" || row?.messages === "off" ? row.messages : "all",
    calls: row ? (Number(row.calls) ? 1 : 0) : 1,
    sound: row ? (Number(row.sound) ? 1 : 0) : 1,
    preview: row ? (Number(row.preview) ? 1 : 0) : 1
  };
}

function setNotifPrefs(userId, body = {}) {
  const cur = getNotifPrefs(userId);
  let messages = cur.messages;
  if (body.messages !== undefined) {
    const m = String(body.messages);
    messages = ["all", "mentions_only", "off"].includes(m) ? m : cur.messages;
  }
  const calls = body.calls !== undefined ? (body.calls ? 1 : 0) : cur.calls;
  const sound = body.sound !== undefined ? (body.sound ? 1 : 0) : cur.sound;
  const preview = body.preview !== undefined ? (body.preview ? 1 : 0) : cur.preview;
  db.prepare(`
    INSERT INTO user_notif_prefs (user_id, messages, calls, sound, preview)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      messages = excluded.messages,
      calls = excluded.calls,
      sound = excluded.sound,
      preview = excluded.preview
  `).run(Number(userId), messages, calls, sound, preview);
  return getNotifPrefs(userId);
}

function pad2(n) { return String(n).padStart(2, "0"); }

function backupStamp(d = new Date()) {
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`;
}

function backupsDir() {
  const dir = path.join(paths.rootDir, "data", "backups");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function pruneBackups(keep = 20) {
  const dir = backupsDir();
  const files = fs.readdirSync(dir)
    .filter((n) => /^cpgchat-\d{8}-\d{6}\.db$/i.test(n))
    .map((name) => {
      const full = path.join(dir, name);
      const st = fs.statSync(full);
      return { name, full, mtime: st.mtimeMs };
    })
    .sort((a, b) => b.mtime - a.mtime);
  for (const f of files.slice(Math.max(0, keep))) {
    try { fs.unlinkSync(f.full); } catch { /* */ }
  }
}

function createDbBackup() {
  flushDb();
  const dir = backupsDir();
  const name = `cpgchat-${backupStamp()}.db`;
  const dest = path.join(dir, name);
  fs.copyFileSync(paths.dbPath, dest);
  pruneBackups(20);
  const st = fs.statSync(dest);
  return {
    ok: true,
    path: `data/backups/${name}`,
    name,
    size: st.size,
    created_at: new Date(st.mtimeMs).toISOString()
  };
}

function listDbBackups() {
  const dir = backupsDir();
  return fs.readdirSync(dir)
    .filter((n) => /^cpgchat-\d{8}-\d{6}\.db$/i.test(n))
    .map((name) => {
      const full = path.join(dir, name);
      const st = fs.statSync(full);
      return {
        name,
        size: st.size,
        mtime: new Date(st.mtimeMs).toISOString(),
        path: `data/backups/${name}`
      };
    })
    .sort((a, b) => String(b.mtime).localeCompare(String(a.mtime)));
}

'''

if "function logAuthEvent" not in s:
    # insert before app.get("/api/health"
    marker = 'app.get("/api/health"'
    idx = s.find(marker)
    if idx < 0:
        raise SystemExit("health route not found")
    s = s[:idx] + HELPERS + "\n" + s[idx:]

# 3) shapeConversation — include kind fields in SELECT usage and return
# Update conversations SELECTs that only get id,type,title,created_at
s = s.replace(
    "SELECT id, type, title, created_at FROM conversations WHERE id = ?",
    "SELECT id, type, title, created_at, kind, unit_key, project_key FROM conversations WHERE id = ?"
)

s = s.replace(
    """SELECT c.id, c.type, c.title, c.created_at
    FROM conversations c
    JOIN members mem ON mem.conversation_id = c.id
    WHERE mem.user_id = ?""",
    """SELECT c.id, c.type, c.title, c.created_at, c.kind, c.unit_key, c.project_key
    FROM conversations c
    JOIN members mem ON mem.conversation_id = c.id
    WHERE mem.user_id = ?"""
)

# shapeConversation return — add kind fields after muted
old_shape_tail = """    pinned: isSaved ? 1 : (Number(pref?.pinned) ? 1 : 0),
    muted: Number(pref?.muted) ? 1 : 0
  };
}"""
new_shape_tail = """    pinned: isSaved ? 1 : (Number(pref?.pinned) ? 1 : 0),
    muted: Number(pref?.muted) ? 1 : 0,
    kind: row.kind || "general",
    unit_key: row.unit_key || null,
    project_key: row.project_key || null,
    is_channel: (!isSaved && row.type === "group" && (row.kind === "unit" || row.kind === "project")) ? 1 : 0
  };
}"""
if "is_channel:" not in s:
    if old_shape_tail not in s:
        raise SystemExit("shapeConversation tail not found")
    s = s.replace(old_shape_tail, new_shape_tail, 1)

# 4) Replace login handler
old_login = '''app.post("/api/auth/login", (req, res) => {
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    if (!email || !password) {
      return res.status(400).json({ error: "missing_fields" });
    }
    const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
    if (!user || !checkPassword(password, user.password_hash)) {
      return res.status(401).json({ error: "invalid_credentials" });
    }
    if (!Number(user.active) || isDeleted(user)) {
      return res.status(401).json({ error: "inactive" });
    }
    db.prepare("UPDATE users SET last_seen = datetime('now') WHERE id = ?").run(Number(user.id));
    const fresh = db.prepare("SELECT * FROM users WHERE id = ?").get(Number(user.id)) || user;
    res.json({ token: sign(fresh), user: publicUser(fresh) });
  } catch (err) {
    console.error("login error", err);
    res.status(500).json({
      error: "login_failed",
      message: String(err?.message || err)
    });
  }
});'''

new_login = '''app.post("/api/auth/login", (req, res) => {
  const { ip, ua } = clientMeta(req);
  try {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    if (!email || !password) {
      logAuthEvent({ email: email || null, event: "login_fail", ip, ua });
      return res.status(400).json({ error: "missing_fields" });
    }
    const user = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
    if (!user || !checkPassword(password, user.password_hash)) {
      logAuthEvent({ userId: user?.id ?? null, email, event: "login_fail", ip, ua });
      return res.status(401).json({ error: "invalid_credentials" });
    }
    if (!Number(user.active) || isDeleted(user)) {
      logAuthEvent({ userId: user.id, email, event: "login_fail", ip, ua });
      return res.status(401).json({ error: "inactive" });
    }
    db.prepare("UPDATE users SET last_seen = datetime('now') WHERE id = ?").run(Number(user.id));
    const fresh = db.prepare("SELECT * FROM users WHERE id = ?").get(Number(user.id)) || user;
    logAuthEvent({ userId: fresh.id, email: fresh.email, event: "login_ok", ip, ua });
    res.json({ token: sign(fresh), user: publicUser(fresh) });
  } catch (err) {
    console.error("login error", err);
    res.status(500).json({
      error: "login_failed",
      message: String(err?.message || err)
    });
  }
});'''

if "login_ok" not in s:
    if old_login not in s:
        raise SystemExit("login handler not found exactly")
    s = s.replace(old_login, new_login, 1)

# 5) Add logout + notif-prefs after /api/me GET block — insert after login block end / before get /api/me is ok
# Insert logout right after login handler
if 'app.post("/api/auth/logout"' not in s:
    logout_block = '''
app.post("/api/auth/logout", authMiddleware, (req, res) => {
  const { ip, ua } = clientMeta(req);
  try {
    const user = db.prepare("SELECT id, email FROM users WHERE id = ?").get(req.user.id);
    logAuthEvent({
      userId: req.user.id,
      email: user?.email || req.user.email || null,
      event: "logout",
      ip,
      ua
    });
  } catch (err) {
    console.warn("logout log", err?.message || err);
  }
  res.json({ ok: true });
});

'''
    s = s.replace(
        'app.get("/api/me", authMiddleware, (req, res) => {',
        logout_block + 'app.get("/api/me", authMiddleware, (req, res) => {',
        1
    )

if 'app.get("/api/me/notif-prefs"' not in s:
    notif_routes = '''
app.get("/api/me/notif-prefs", authMiddleware, (req, res) => {
  try {
    res.json(getNotifPrefs(req.user.id));
  } catch (err) {
    console.error("notif-prefs get", err);
    res.status(500).json({ error: "notif_prefs_failed", message: String(err?.message || err) });
  }
});

app.patch("/api/me/notif-prefs", authMiddleware, (req, res) => {
  try {
    res.json(setNotifPrefs(req.user.id, req.body || {}));
  } catch (err) {
    console.error("notif-prefs patch", err);
    res.status(500).json({ error: "notif_prefs_failed", message: String(err?.message || err) });
  }
});

'''
    # insert after /api/me GET — find first occurrence of app.post("/api/me/password"
    s = s.replace(
        'app.post("/api/me/password", authMiddleware, (req, res) => {',
        notif_routes + 'app.post("/api/me/password", authMiddleware, (req, res) => {',
        1
    )

# 6) Replace POST /api/conversations to support channels
old_create = '''app.post("/api/conversations", authMiddleware, (req, res) => {
  try {
    const type = String(req.body?.type || "");
    if (type === "saved") return res.status(400).json({ error: "bad_type", message: "Saved Messages is created automatically" });
    if (!["dm", "group"].includes(type)) return res.status(400).json({ error: "bad_type" });
    const others = [...new Set((req.body?.memberIds || []).map(Number).filter((id) => id && id !== Number(req.user.id)))];

    if (type === "dm") {
      if (others.length !== 1) return res.status(400).json({ error: "dm_needs_one" });
      const other = db.prepare("SELECT id, active FROM users WHERE id = ?").get(others[0]);
      if (!other || !Number(other.active)) return res.status(400).json({ error: "user_not_found" });
      const existing = findExistingDm(req.user.id, others[0]);
      if (existing) {
        const row = db.prepare("SELECT id, type, title, created_at, kind, unit_key, project_key FROM conversations WHERE id = ?").get(existing);
        return res.json({ id: existing, existing: true, conversation: shapeConversation(row, req.user.id) });
      }
    } else {
      const title = String(req.body?.title || "").trim();
      if (!title) return res.status(400).json({ error: "missing_fields" });
      if (others.length < 1) return res.status(400).json({ error: "no_members" });
      for (const id of others) {
        const u = db.prepare("SELECT id, active FROM users WHERE id = ?").get(id);
        if (!u || !Number(u.active)) return res.status(400).json({ error: "user_not_found" });
      }
    }

    const title = type === "group" ? String(req.body.title).trim() : null;
    const ids = [Number(req.user.id), ...others];
    const info = db.prepare(
      "INSERT INTO conversations (type, title, created_by) VALUES (?, ?, ?)"
    ).run(type, title, req.user.id);
    const cid = Number(info.lastInsertRowid);
    const add = db.prepare("INSERT OR IGNORE INTO members (conversation_id, user_id) VALUES (?, ?)");
    for (const id of ids) add.run(cid, id);
    const row = db.prepare("SELECT id, type, title, created_at, kind, unit_key, project_key FROM conversations WHERE id = ?").get(cid);
    const conversation = shapeConversation(row, req.user.id);
    notifyConversation(ids, row, `conv:${cid}`);
    res.status(201).json({ id: cid, conversation });
  } catch (err) {
    console.error("create conversation", err);
    res.status(500).json({ error: "create_failed", message: String(err?.message || err) });
  }
});'''

# After SELECT replace, the old_create may already have kind columns. Build flexible version.
new_create = '''app.post("/api/conversations", authMiddleware, (req, res) => {
  try {
    let type = String(req.body?.type || "");
    if (type === "channel") type = "group";
    if (type === "saved") return res.status(400).json({ error: "bad_type", message: "Saved Messages is created automatically" });
    if (!["dm", "group"].includes(type)) return res.status(400).json({ error: "bad_type" });

    let kind = String(req.body?.kind || "general").toLowerCase();
    if (!["general", "unit", "project"].includes(kind)) kind = "general";
    if (type === "dm") kind = "general";
    const unitKey = kind === "unit" ? String(req.body?.unit_key || req.body?.unitKey || "").trim() || null : null;
    const projectKey = kind === "project" ? String(req.body?.project_key || req.body?.projectKey || "").trim() || null : null;

    let others = [...new Set((req.body?.memberIds || []).map(Number).filter((id) => id && id !== Number(req.user.id)))];

    if (type === "dm") {
      if (others.length !== 1) return res.status(400).json({ error: "dm_needs_one" });
      const other = db.prepare("SELECT id, active FROM users WHERE id = ?").get(others[0]);
      if (!other || !Number(other.active)) return res.status(400).json({ error: "user_not_found" });
      const existing = findExistingDm(req.user.id, others[0]);
      if (existing) {
        const row = db.prepare("SELECT id, type, title, created_at, kind, unit_key, project_key FROM conversations WHERE id = ?").get(existing);
        return res.json({ id: existing, existing: true, conversation: shapeConversation(row, req.user.id) });
      }
    } else {
      const title = String(req.body?.title || "").trim();
      if (!title) return res.status(400).json({ error: "missing_fields" });
      // Unit channel: default members = all active users in that unit
      if (kind === "unit" && unitKey && (req.body?.autoMembers !== false) && others.length < 1) {
        const unitUsers = db.prepare(
          "SELECT id FROM users WHERE active = 1 AND IFNULL(deleted, 0) = 0 AND unit = ?"
        ).all(unitKey);
        others = unitUsers.map((u) => Number(u.id)).filter((id) => id !== Number(req.user.id));
      }
      if (others.length < 1 && kind === "general") return res.status(400).json({ error: "no_members" });
      // channels may be creator-only initially if unit empty — still allow with just creator
      for (const id of others) {
        const u = db.prepare("SELECT id, active FROM users WHERE id = ?").get(id);
        if (!u || !Number(u.active)) return res.status(400).json({ error: "user_not_found" });
      }
    }

    const title = type === "group" ? String(req.body.title).trim() : null;
    const ids = [...new Set([Number(req.user.id), ...others])];
    const info = db.prepare(
      "INSERT INTO conversations (type, title, created_by, kind, unit_key, project_key) VALUES (?, ?, ?, ?, ?, ?)"
    ).run(type, title, req.user.id, kind, unitKey, projectKey);
    const cid = Number(info.lastInsertRowid);
    const add = db.prepare("INSERT OR IGNORE INTO members (conversation_id, user_id) VALUES (?, ?)");
    for (const id of ids) add.run(cid, id);
    const row = db.prepare("SELECT id, type, title, created_at, kind, unit_key, project_key FROM conversations WHERE id = ?").get(cid);
    const conversation = shapeConversation(row, req.user.id);
    notifyConversation(ids, row, `conv:${cid}`);
    res.status(201).json({ id: cid, conversation });
  } catch (err) {
    console.error("create conversation", err);
    res.status(500).json({ error: "create_failed", message: String(err?.message || err) });
  }
});'''

# Find and replace create conversation by marker
start = s.find('app.post("/api/conversations", authMiddleware, (req, res) => {')
if start < 0:
    raise SystemExit("create conversations not found")
# find matching end — next app.patch conversations prefs
end = s.find('app.patch("/api/conversations/:id/prefs"', start)
if end < 0:
    raise SystemExit("prefs route not found after create")
s = s[:start] + new_create + "\n\n\n" + s[end:]

# 7) Admin routes: unit channel, backup, login logs — insert before conversations GET or after admin delete
admin_extra = '''
app.post("/api/admin/unit-channels", authMiddleware, requireAdmin, (req, res) => {
  try {
    const unitKey = String(req.body?.unit || req.body?.unit_key || "").trim();
    const title = String(req.body?.title || "").trim() || (unitKey ? `واحد ${unitKey}` : "");
    if (!unitKey || !title) return res.status(400).json({ error: "missing_fields" });
    const unitUsers = db.prepare(
      "SELECT id FROM users WHERE active = 1 AND IFNULL(deleted, 0) = 0 AND unit = ?"
    ).all(unitKey);
    const ids = [...new Set([Number(req.user.id), ...unitUsers.map((u) => Number(u.id))])];
    if (ids.length < 1) return res.status(400).json({ error: "no_members" });
    const info = db.prepare(
      "INSERT INTO conversations (type, title, created_by, kind, unit_key, project_key) VALUES (?, ?, ?, ?, ?, ?)"
    ).run("group", title, req.user.id, "unit", unitKey, null);
    const cid = Number(info.lastInsertRowid);
    const add = db.prepare("INSERT OR IGNORE INTO members (conversation_id, user_id) VALUES (?, ?)");
    for (const id of ids) add.run(cid, id);
    const row = db.prepare("SELECT id, type, title, created_at, kind, unit_key, project_key FROM conversations WHERE id = ?").get(cid);
    const conversation = shapeConversation(row, req.user.id);
    notifyConversation(ids, row, `conv:${cid}`);
    res.status(201).json({ id: cid, conversation, member_count: ids.length });
  } catch (err) {
    console.error("admin unit-channel", err);
    res.status(500).json({ error: "create_failed", message: String(err?.message || err) });
  }
});

app.post("/api/admin/backup", authMiddleware, requireAdmin, (req, res) => {
  try {
    const result = createDbBackup();
    res.json(result);
  } catch (err) {
    console.error("admin backup", err);
    res.status(500).json({ error: "backup_failed", message: String(err?.message || err) });
  }
});

app.get("/api/admin/backups", authMiddleware, requireAdmin, (_req, res) => {
  try {
    res.json(listDbBackups());
  } catch (err) {
    console.error("admin backups list", err);
    res.status(500).json({ error: "backups_failed", message: String(err?.message || err) });
  }
});

app.get("/api/admin/backups/:name", authMiddleware, requireAdmin, (req, res) => {
  try {
    const name = String(req.params.name || "");
    if (!/^cpgchat-\\d{8}-\\d{6}\\.db$/i.test(name)) {
      return res.status(400).json({ error: "bad_name" });
    }
    const full = path.join(backupsDir(), name);
    if (!fs.existsSync(full)) return res.status(404).json({ error: "not_found" });
    res.download(full, name);
  } catch (err) {
    console.error("admin backup download", err);
    res.status(500).json({ error: "download_failed", message: String(err?.message || err) });
  }
});

app.get("/api/admin/login-logs", authMiddleware, requireAdmin, (req, res) => {
  try {
    let limit = Number(req.query?.limit || 100);
    if (!Number.isFinite(limit) || limit < 1) limit = 100;
    if (limit > 500) limit = 500;
    const rows = db.prepare(`
      SELECT id, user_id, email, event, ip, user_agent, created_at
      FROM login_events
      ORDER BY id DESC
      LIMIT ?
    `).all(limit);
    res.json(rows.map((r) => ({
      id: Number(r.id),
      user_id: r.user_id == null ? null : Number(r.user_id),
      email: r.email || null,
      event: r.event,
      ip: r.ip || null,
      user_agent: r.user_agent || null,
      created_at: r.created_at
    })));
  } catch (err) {
    console.error("login-logs", err);
    res.status(500).json({ error: "logs_failed", message: String(err?.message || err) });
  }
});

'''

# Fix the regex escaping in the Python string — we want JS regex with \d
admin_extra = admin_extra.replace("\\\\d", "\\d")

if 'app.post("/api/admin/backup"' not in s:
    marker = 'app.get("/api/conversations", authMiddleware, (req, res) => {'
    idx = s.find(marker)
    if idx < 0:
        raise SystemExit("conversations get not found")
    s = s[:idx] + admin_extra + s[idx:]

p.write_text(s, encoding="utf-8", newline="\n")
print("index.js patched, length", len(s))
# sanity
for needle in ["flushDb", "logAuthEvent", "login_ok", "notif-prefs", "unit-channels", "admin/backup", "login-logs", "is_channel", "kind, unit_key"]:
    print(needle, "OK" if needle in s else "MISSING")
