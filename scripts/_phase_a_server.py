# -*- coding: utf-8 -*-
"""CPGChat Phase A — server index.js"""
from pathlib import Path

path = Path(r"D:\Projects\cpgchat\server\src\index.js")
text = path.read_text(encoding="utf-8")

if "POST /api/me/password" in text or 'app.post("/api/me/password"' in text:
    print("index.js already has /api/me/password — refreshing carefully")

# 1) AVATAR_DIR after UPLOAD_DIR
if "AVATAR_DIR" not in text:
    old = 'const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(paths.rootDir, "uploads");\nfs.mkdirSync(UPLOAD_DIR, { recursive: true });'
    new = '''const UPLOAD_DIR = process.env.UPLOAD_DIR || path.join(paths.rootDir, "uploads");
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
const AVATAR_DIR = path.join(UPLOAD_DIR, "avatars");
fs.mkdirSync(AVATAR_DIR, { recursive: true });

const avatarUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, AVATAR_DIR),
    filename: (req, file, cb) => {
      const ext = (path.extname(file.originalname) || ".jpg").toLowerCase();
      const safe = [".png", ".jpg", ".jpeg", ".webp"].includes(ext) ? ext : ".jpg";
      cb(null, `${req.user.id}-${Date.now()}${safe}`);
    }
  }),
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const mime = String(file.mimetype || "").toLowerCase();
    const ext = path.extname(file.originalname || "").toLowerCase();
    const okMime = ["image/png", "image/jpeg", "image/webp"].includes(mime);
    const okExt = [".png", ".jpg", ".jpeg", ".webp"].includes(ext);
    if (okMime || okExt) cb(null, true);
    else {
      const err = new Error("avatar_type_not_allowed");
      err.code = "avatar_type_not_allowed";
      cb(err);
    }
  }
});'''
    if old not in text:
        raise SystemExit("UPLOAD_DIR block missing")
    text = text.replace(old, new, 1)
    print("+ AVATAR_DIR + avatarUpload")

# 2) avatarUrl helper + update publicUser / adminUserRow / peer / shapeConversation
if "function avatarUrl" not in text:
    old = '''function publicUser(u) {
  if (!u) return null;
  return {
    id: Number(u.id),
    name: safeName(u),
    email: u.email,
    locale: u.locale || "fa",
    unit: u.unit ?? null,
    role: u.role,
    active: Number(u.active) ? 1 : 0,
    last_seen: u.last_seen || null
  };
}'''
    new = '''function avatarUrl(u) {
  if (!u?.id || !u.avatar_path) return null;
  return `/api/avatars/${Number(u.id)}?v=${encodeURIComponent(String(u.avatar_path))}`;
}

function publicUser(u) {
  if (!u) return null;
  return {
    id: Number(u.id),
    name: safeName(u),
    email: u.email,
    locale: u.locale || "fa",
    unit: u.unit ?? null,
    role: u.role,
    active: Number(u.active) ? 1 : 0,
    last_seen: u.last_seen || null,
    avatar_path: u.avatar_path || null,
    avatar_url: avatarUrl(u)
  };
}'''
    if old not in text:
        raise SystemExit("publicUser missing")
    text = text.replace(old, new, 1)
    print("+ publicUser avatar")

if "avatar_url: avatarUrl(u)" not in text.split("function adminUserRow")[1][:400]:
    old = '''function adminUserRow(u) {
  return {
    id: Number(u.id),
    name: safeName(u),
    email: u.email,
    locale: u.locale || "fa",
    unit: u.unit ?? null,
    role: u.role,
    active: Number(u.active) ? 1 : 0,
    last_seen: u.last_seen || null
  };
}'''
    new = '''function adminUserRow(u) {
  return {
    id: Number(u.id),
    name: safeName(u),
    email: u.email,
    locale: u.locale || "fa",
    unit: u.unit ?? null,
    role: u.role,
    active: Number(u.active) ? 1 : 0,
    last_seen: u.last_seen || null,
    avatar_url: avatarUrl(u)
  };
}'''
    if old not in text:
        raise SystemExit("adminUserRow missing")
    text = text.replace(old, new, 1)
    print("+ adminUserRow avatar")

# peer in shapeConversation
old_peer = '''      const u = db.prepare("SELECT id, name, email, unit, last_seen FROM users WHERE id = ?").get(otherId);
      if (u) {
        peer = {
          id: Number(u.id),
          name: safeName(u),
          email: u.email,
          unit: u.unit ?? null,
          last_seen: u.last_seen || null
        };
      }'''
new_peer = '''      const u = db.prepare("SELECT id, name, email, unit, last_seen, avatar_path FROM users WHERE id = ?").get(otherId);
      if (u) {
        peer = {
          id: Number(u.id),
          name: safeName(u),
          email: u.email,
          unit: u.unit ?? null,
          last_seen: u.last_seen || null,
          avatar_url: avatarUrl(u)
        };
      }'''
if old_peer in text:
    text = text.replace(old_peer, new_peer, 1)
    print("+ peer avatar")
elif "avatar_url: avatarUrl(u)" in text and "SELECT id, name, email, unit, last_seen, avatar_path" in text:
    print("peer avatar already ok")
else:
    raise SystemExit("peer block missing")

# prefs in shapeConversation return
old_ret = '''  return {
    id,
    type: row.type,
    title,
    created_at: row.created_at,
    last_body: last?.file_id
      ? displayFileName(last.file_name, last.file_mime, last.file_size)
      : (last?.body || null),
    last_at: last?.created_at || row.created_at || null,
    member_ids: ids,
    member_count: ids.length,
    peer,
    unread_count: unreadCount(id, meId),
    peer_last_read_message_id: peerLastReadMessageId(id, meId)
  };
}'''
new_ret = '''  const pref = db.prepare(
    "SELECT pinned, muted FROM conversation_prefs WHERE user_id = ? AND conversation_id = ?"
  ).get(meId, id);
  return {
    id,
    type: row.type,
    title,
    created_at: row.created_at,
    last_body: last?.file_id
      ? displayFileName(last.file_name, last.file_mime, last.file_size)
      : (last?.body || null),
    last_at: last?.created_at || row.created_at || null,
    member_ids: ids,
    member_count: ids.length,
    peer,
    unread_count: unreadCount(id, meId),
    peer_last_read_message_id: peerLastReadMessageId(id, meId),
    pinned: Number(pref?.pinned) ? 1 : 0,
    muted: Number(pref?.muted) ? 1 : 0
  };
}'''
if "pinned: Number(pref?.pinned)" not in text:
    if old_ret not in text:
        raise SystemExit("shapeConversation return missing")
    text = text.replace(old_ret, new_ret, 1)
    print("+ shapeConversation prefs")
else:
    print("shapeConversation prefs already ok")

# presentMessage: add sender_avatar_url
# Update loadMessageRow to include avatar_path
old_load = '''function loadMessageRow(mid) {
  return db.prepare(`
    SELECT m.id, m.conversation_id, m.body, m.created_at, m.sender_id, m.deleted, m.reply_to_id, m.forwarded_from_id,
           u.name AS sender_name,
           m.file_id, f.name AS file_name, f.size AS file_size, f.mime AS file_mime
    FROM messages m
    JOIN users u ON u.id = m.sender_id
    LEFT JOIN files f ON f.id = m.file_id
    WHERE m.id = ?
  `).get(Number(mid));
}'''
new_load = '''function loadMessageRow(mid) {
  return db.prepare(`
    SELECT m.id, m.conversation_id, m.body, m.created_at, m.sender_id, m.deleted, m.reply_to_id, m.forwarded_from_id,
           u.name AS sender_name, u.avatar_path AS sender_avatar_path,
           m.file_id, f.name AS file_name, f.size AS file_size, f.mime AS file_mime
    FROM messages m
    JOIN users u ON u.id = m.sender_id
    LEFT JOIN files f ON f.id = m.file_id
    WHERE m.id = ?
  `).get(Number(mid));
}'''
if "sender_avatar_path" not in text:
    if old_load not in text:
        raise SystemExit("loadMessageRow missing")
    text = text.replace(old_load, new_load, 1)
    print("+ loadMessageRow avatar")

# Update messages GET query similarly
old_msg_q = '''    SELECT m.id, m.conversation_id, m.body, m.created_at, m.sender_id, m.deleted, m.reply_to_id, m.forwarded_from_id,
           u.name AS sender_name,
           m.file_id, f.name AS file_name, f.size AS file_size, f.mime AS file_mime
    FROM messages m
    JOIN users u ON u.id = m.sender_id
    LEFT JOIN files f ON f.id = m.file_id
    WHERE m.conversation_id = ?
    ORDER BY m.id ASC
    LIMIT 200'''
new_msg_q = '''    SELECT m.id, m.conversation_id, m.body, m.created_at, m.sender_id, m.deleted, m.reply_to_id, m.forwarded_from_id,
           u.name AS sender_name, u.avatar_path AS sender_avatar_path,
           m.file_id, f.name AS file_name, f.size AS file_size, f.mime AS file_mime
    FROM messages m
    JOIN users u ON u.id = m.sender_id
    LEFT JOIN files f ON f.id = m.file_id
    WHERE m.conversation_id = ?
    ORDER BY m.id ASC
    LIMIT 200'''
if old_msg_q in text:
    text = text.replace(old_msg_q, new_msg_q, 1)
    print("+ messages SELECT avatar")

# Add sender_avatar_url in presentMessage returns
# For deleted branch and normal branch
if "sender_avatar_url" not in text:
    text = text.replace(
        '''      sender_name: safeName({ name: r.sender_name }),
      file_id: null,''',
        '''      sender_name: safeName({ name: r.sender_name }),
      sender_avatar_url: avatarUrl({ id: senderId, avatar_path: r.sender_avatar_path }),
      file_id: null,''',
        1,
    )
    text = text.replace(
        '''    sender_name: safeName({ name: r.sender_name }),
    file_id: fileId,''',
        '''    sender_name: safeName({ name: r.sender_name }),
    sender_avatar_url: avatarUrl({ id: senderId, avatar_path: r.sender_avatar_path }),
    file_id: fileId,''',
        1,
    )
    print("+ presentMessage sender_avatar_url")

# 3) Replace GET /api/conversations with search + pin sort
old_convs = '''app.get("/api/conversations", authMiddleware, (req, res) => {
  const rows = db.prepare(`
    SELECT c.id, c.type, c.title, c.created_at
    FROM conversations c
    JOIN members mem ON mem.conversation_id = c.id
    WHERE mem.user_id = ?
  `).all(req.user.id);
  const shaped = rows.map((r) => shapeConversation(r, req.user.id));
  shaped.sort((a, b) => String(b.last_at || "").localeCompare(String(a.last_at || "")) || b.id - a.id);
  res.json(shaped);
});'''
new_convs = '''app.get("/api/conversations", authMiddleware, (req, res) => {
  const rows = db.prepare(`
    SELECT c.id, c.type, c.title, c.created_at
    FROM conversations c
    JOIN members mem ON mem.conversation_id = c.id
    WHERE mem.user_id = ?
  `).all(req.user.id);
  let shaped = rows.map((r) => shapeConversation(r, req.user.id));
  const q = String(req.query?.q || "").trim().toLowerCase();
  if (q) {
    shaped = shaped.filter((c) => {
      const title = String(c.title || "").toLowerCase();
      const last = String(c.last_body || "").toLowerCase();
      const email = String(c.peer?.email || "").toLowerCase();
      const pname = String(c.peer?.name || "").toLowerCase();
      return title.includes(q) || last.includes(q) || email.includes(q) || pname.includes(q);
    });
  }
  shaped.sort((a, b) => {
    const pin = (Number(b.pinned) ? 1 : 0) - (Number(a.pinned) ? 1 : 0);
    if (pin) return pin;
    return String(b.last_at || "").localeCompare(String(a.last_at || "")) || b.id - a.id;
  });
  res.json(shaped);
});'''
if 'req.query?.q' not in text:
    if old_convs not in text:
        raise SystemExit("GET conversations missing")
    text = text.replace(old_convs, new_convs, 1)
    print("+ conversations q + pin sort")

# 4) Insert me routes after GET /api/me
me_routes = '''
app.post("/api/me/password", authMiddleware, (req, res) => {
  try {
    const currentPassword = String(req.body?.currentPassword || "");
    const newPassword = String(req.body?.newPassword || "");
    if (!currentPassword || !newPassword) return res.status(400).json({ error: "missing_fields" });
    if (newPassword.length < 8) return res.status(400).json({ error: "password_short" });
    const user = db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id);
    if (!user) return res.status(401).json({ error: "unauthorized" });
    if (!checkPassword(currentPassword, user.password_hash)) {
      return res.status(400).json({ error: "wrong_password" });
    }
    db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hashPassword(newPassword), req.user.id);
    res.json({ ok: true });
  } catch (err) {
    console.error("me password", err);
    res.status(500).json({ error: "password_failed", message: String(err?.message || err) });
  }
});

app.patch("/api/me", authMiddleware, (req, res) => {
  try {
    const user = db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id);
    if (!user) return res.status(401).json({ error: "unauthorized" });
    const body = req.body || {};
    let name = user.name;
    let unit = user.unit;
    let locale = user.locale || "fa";
    if (body.name !== undefined) {
      name = String(body.name).trim();
      if (!name) return res.status(400).json({ error: "missing_fields" });
    }
    if (body.unit !== undefined) {
      unit = body.unit == null || String(body.unit).trim() === "" ? null : String(body.unit).trim();
    }
    if (body.locale !== undefined) {
      locale = String(body.locale || "fa");
      if (!["fa", "en"].includes(locale)) return res.status(400).json({ error: "bad_locale" });
    }
    db.prepare("UPDATE users SET name = ?, unit = ?, locale = ? WHERE id = ?").run(name, unit, locale, req.user.id);
    const fresh = db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id);
    res.json(publicUser(fresh));
  } catch (err) {
    console.error("me patch", err);
    res.status(500).json({ error: "update_failed", message: String(err?.message || err) });
  }
});

app.post("/api/me/avatar", authMiddleware, (req, res) => {
  avatarUpload.single("avatar")(req, res, (err) => {
    if (err) {
      if (err.code === "LIMIT_FILE_SIZE") {
        return res.status(400).json({ error: "file_too_large", message: "Avatar exceeds 2 MB limit" });
      }
      if (err.message === "avatar_type_not_allowed" || err.code === "avatar_type_not_allowed") {
        return res.status(400).json({ error: "avatar_type_not_allowed", message: "Use PNG, JPG, or WebP" });
      }
      return res.status(400).json({ error: err.message || "upload_failed" });
    }
    if (!req.file) return res.status(400).json({ error: "no_file" });
    try {
      const prev = db.prepare("SELECT avatar_path FROM users WHERE id = ?").get(req.user.id);
      if (prev?.avatar_path) {
        try { fs.unlinkSync(path.join(AVATAR_DIR, prev.avatar_path)); } catch { /* */ }
      }
      db.prepare("UPDATE users SET avatar_path = ? WHERE id = ?").run(req.file.filename, req.user.id);
      const fresh = db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id);
      res.json(publicUser(fresh));
    } catch (e) {
      console.error("me avatar", e);
      res.status(500).json({ error: "avatar_failed", message: String(e?.message || e) });
    }
  });
});

app.get("/api/avatars/:userId", authMiddleware, (req, res) => {
  try {
    const id = Number(req.params.userId);
    const user = db.prepare("SELECT avatar_path FROM users WHERE id = ? AND IFNULL(deleted, 0) = 0").get(id);
    if (!user?.avatar_path) return res.status(404).json({ error: "not_found" });
    const filePath = path.join(AVATAR_DIR, user.avatar_path);
    if (!fs.existsSync(filePath)) return res.status(404).json({ error: "not_found" });
    const ext = path.extname(user.avatar_path).toLowerCase();
    const mime = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
    res.setHeader("Cache-Control", "private, max-age=3600");
    res.type(mime);
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    console.error("avatar serve", err);
    res.status(500).json({ error: "avatar_failed" });
  }
});

'''

if 'app.post("/api/me/password"' not in text:
    anchor = '''app.get("/api/me", authMiddleware, (req, res) => {
  try {
    const user = db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id);
    if (!user) return res.status(401).json({ error: "unauthorized" });
    res.json(publicUser(user));
  } catch (err) {
    console.error("me error", err);
    res.status(500).json({ error: "me_failed", message: String(err?.message || err) });
  }
});
'''
    if anchor not in text:
        raise SystemExit("GET /api/me anchor missing")
    text = text.replace(anchor, anchor + me_routes, 1)
    print("+ me password/patch/avatar routes")
else:
    print("me routes already present")

# 5) conversation prefs endpoint — insert before GET messages
prefs_route = '''
app.patch("/api/conversations/:id/prefs", authMiddleware, (req, res) => {
  try {
    const cid = Number(req.params.id);
    if (!isMember(cid, req.user.id)) return res.status(403).json({ error: "forbidden" });
    const body = req.body || {};
    const existing = db.prepare(
      "SELECT pinned, muted FROM conversation_prefs WHERE user_id = ? AND conversation_id = ?"
    ).get(req.user.id, cid);
    let pinned = Number(existing?.pinned) ? 1 : 0;
    let muted = Number(existing?.muted) ? 1 : 0;
    if (body.pinned !== undefined) pinned = body.pinned ? 1 : 0;
    if (body.muted !== undefined) muted = body.muted ? 1 : 0;
    db.prepare(`
      INSERT INTO conversation_prefs (user_id, conversation_id, pinned, muted)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(user_id, conversation_id) DO UPDATE SET
        pinned = excluded.pinned,
        muted = excluded.muted
    `).run(req.user.id, cid, pinned, muted);
    const row = db.prepare("SELECT id, type, title, created_at FROM conversations WHERE id = ?").get(cid);
    res.json(shapeConversation(row, req.user.id));
  } catch (err) {
    console.error("prefs", err);
    res.status(500).json({ error: "prefs_failed", message: String(err?.message || err) });
  }
});

'''
if 'app.patch("/api/conversations/:id/prefs"' not in text:
    marker = 'app.get("/api/conversations/:id/messages"'
    if marker not in text:
        raise SystemExit("messages route marker missing")
    text = text.replace(marker, prefs_route + marker, 1)
    print("+ prefs route")

# 6) Optional message search q= — enhance GET messages
old_get_msg = '''app.get("/api/conversations/:id/messages", authMiddleware, (req, res) => {
  const cid = Number(req.params.id);
  if (!isMember(cid, req.user.id)) return res.status(403).json({ error: "forbidden" });
  const rows = db.prepare(`
    SELECT m.id, m.conversation_id, m.body, m.created_at, m.sender_id, m.deleted, m.reply_to_id, m.forwarded_from_id,
           u.name AS sender_name, u.avatar_path AS sender_avatar_path,
           m.file_id, f.name AS file_name, f.size AS file_size, f.mime AS file_mime
    FROM messages m
    JOIN users u ON u.id = m.sender_id
    LEFT JOIN files f ON f.id = m.file_id
    WHERE m.conversation_id = ?
    ORDER BY m.id ASC
    LIMIT 200
  `).all(cid);
  const lastId = markConversationRead(cid, req.user.id);
  emitConversationRead(cid, req.user.id, lastId);
  emitConversationRefresh(cid);
  const peerLast = peerLastReadMessageId(cid, req.user.id);
  res.json(rows.map((r) => presentMessage(r, req.user.id, peerLast)));
});'''

new_get_msg = '''app.get("/api/conversations/:id/messages", authMiddleware, (req, res) => {
  const cid = Number(req.params.id);
  if (!isMember(cid, req.user.id)) return res.status(403).json({ error: "forbidden" });
  const q = String(req.query?.q || "").trim();
  let rows;
  if (q) {
    rows = db.prepare(`
      SELECT m.id, m.conversation_id, m.body, m.created_at, m.sender_id, m.deleted, m.reply_to_id, m.forwarded_from_id,
             u.name AS sender_name, u.avatar_path AS sender_avatar_path,
             m.file_id, f.name AS file_name, f.size AS file_size, f.mime AS file_mime
      FROM messages m
      JOIN users u ON u.id = m.sender_id
      LEFT JOIN files f ON f.id = m.file_id
      WHERE m.conversation_id = ?
        AND IFNULL(m.deleted, 0) = 0
        AND m.body IS NOT NULL
        AND lower(m.body) LIKE ?
      ORDER BY m.id ASC
      LIMIT 500
    `).all(cid, `%${q.toLowerCase()}%`);
    const peerLast = peerLastReadMessageId(cid, req.user.id);
    return res.json(rows.map((r) => presentMessage(r, req.user.id, peerLast)));
  }
  rows = db.prepare(`
    SELECT m.id, m.conversation_id, m.body, m.created_at, m.sender_id, m.deleted, m.reply_to_id, m.forwarded_from_id,
           u.name AS sender_name, u.avatar_path AS sender_avatar_path,
           m.file_id, f.name AS file_name, f.size AS file_size, f.mime AS file_mime
    FROM messages m
    JOIN users u ON u.id = m.sender_id
    LEFT JOIN files f ON f.id = m.file_id
    WHERE m.conversation_id = ?
    ORDER BY m.id ASC
    LIMIT 200
  `).all(cid);
  const lastId = markConversationRead(cid, req.user.id);
  emitConversationRead(cid, req.user.id, lastId);
  emitConversationRefresh(cid);
  const peerLast = peerLastReadMessageId(cid, req.user.id);
  res.json(rows.map((r) => presentMessage(r, req.user.id, peerLast)));
});'''

if "AND lower(m.body) LIKE ?" not in text:
    if old_get_msg not in text:
        # maybe avatar not in query yet - try without avatar
        raise SystemExit("GET messages block missing for q= patch")
    text = text.replace(old_get_msg, new_get_msg, 1)
    print("+ messages q=")

# 7) typing:stop
old_typing = '''  socket.on("typing", (payload) => {
    if (!payload?.conversationId) return;
    socket.to(`conv:${payload.conversationId}`).emit("typing", {
      conversationId: payload.conversationId,
      userId: uid
    });
  });'''
new_typing = '''  socket.on("typing", (payload) => {
    const cid = Number(payload?.conversationId);
    if (!cid || !isMember(cid, uid)) return;
    socket.to(`conv:${cid}`).emit("typing", {
      conversationId: cid,
      userId: uid
    });
  });

  socket.on("typing:stop", (payload) => {
    const cid = Number(payload?.conversationId);
    if (!cid || !isMember(cid, uid)) return;
    socket.to(`conv:${cid}`).emit("typing:stop", {
      conversationId: cid,
      userId: uid
    });
  });'''
if "typing:stop" not in text:
    if old_typing not in text:
        raise SystemExit("typing handler missing")
    text = text.replace(old_typing, new_typing, 1)
    print("+ typing:stop")
else:
    print("typing:stop already ok")

# avatarUrl is used in shapeConversation before it's defined if we put publicUser later...
# Actually shapeConversation is defined BEFORE publicUser/avatarUrl in the file!
# Need to move avatarUrl BEFORE shapeConversation, or the function will fail at runtime
# due to TDZ for const... but function declarations are hoisted for `function avatarUrl`.
# We used `function avatarUrl` so it's hoisted. Good.

path.write_text(text, encoding="utf-8")
print("index.js written, length", len(text))
