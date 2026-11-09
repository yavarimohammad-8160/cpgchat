import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import express from "express";
import cors from "cors";
import multer from "multer";
import { Server } from "socket.io";
import { db, paths, flushDb } from "./db.js";
import "./seed.js";
import { authMiddleware, requireAdmin, sign, checkPassword, hashPassword, verifyToken } from "./auth.js";
import { fetchLinkPreview, extractUrls } from "./linkPreview.js";
import {
  isPushConfigured,
  getVapidPublicKey,
  saveSubscription,
  deleteSubscription,
  notifyUser
} from "./push.js";
import {
  FILE_MAX_BYTES,
  filesStorageReady,
  githubPathFor,
  putGithubFile,
  openGithubFile,
  readGithubFile,
  deleteGithubFile
} from "./githubFiles.js";
import { mutationDecision } from "./messageAccess.js";

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || "0.0.0.0";

function splitOrigins(value) {
  return String(value || "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s && s !== "*");
}

const ALLOWED_ORIGINS = new Set([
  ...splitOrigins(process.env.WEB_ORIGIN),
  ...splitOrigins(process.env.CORS_ORIGIN),
  ...splitOrigins(process.env.CORS_ORIGINS),
  "https://chat.cpg-pars.ir",
  "https://meet.cpg-pars.ir",
  "http://localhost:5173",
  "http://127.0.0.1:5173"
]);

function corsOrigin(origin, cb) {
  if (!origin) return cb(null, true);
  if (ALLOWED_ORIGINS.has(origin)) return cb(null, true);
  return cb(null, false);
}

const corsOptions = { origin: corsOrigin, credentials: true };
const UPLOAD_DIR = process.env.UPLOAD_DIR
  || (fs.existsSync("/var/data") ? path.join("/var/data", "uploads") : path.join(paths.rootDir, "uploads"));
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
const AVATAR_DIR = path.join(UPLOAD_DIR, "avatars");
fs.mkdirSync(AVATAR_DIR, { recursive: true });
// Local copy of GitHub-stored chat files so downloads survive GitHub/international outages.
const FILE_CACHE_DIR = path.join(UPLOAD_DIR, "cache");
fs.mkdirSync(FILE_CACHE_DIR, { recursive: true });
function cachePathFor(fileId) {
  return path.join(FILE_CACHE_DIR, String(Number(fileId)));
}
function writeFileCache(fileId, buffer) {
  try {
    const dest = cachePathFor(fileId);
    const tmp = `${dest}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, buffer, { mode: 0o600 });
    fs.renameSync(tmp, dest);
  } catch (err) {
    console.warn("file cache write", fileId, err?.message || err);
  }
}
function dropFileCache(fileId) {
  try { fs.unlinkSync(cachePathFor(fileId)); } catch { /* not cached */ }
}

const avatarUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, AVATAR_DIR),
    filename: (req, file, cb) => {
      const ext = (path.extname(file.originalname) || ".jpg").toLowerCase();
      const safe = [".png", ".jpg", ".jpeg", ".webp"].includes(ext) ? ext : ".jpg";
      const uid = Number(req.params.id || req.user.id);
      cb(null, `${uid}-${Date.now()}${safe}`);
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
});

const ALLOWED_EXT = new Set([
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
}

function decodeUtf8Filename(name) {
  if (name == null) return "";
  const raw = String(name);
  if (/[\u0600-\u06FF]/.test(raw)) return raw;
  try {
    const decoded = Buffer.from(raw, "latin1").toString("utf8");
    if (decoded.includes("\uFFFD")) return raw;
    if (/[\u0600-\u06FF]/.test(decoded)) return decoded;
    if (/[ØÙÃÂ]/.test(raw) && decoded !== raw && !/[\x00-\x08]/.test(decoded)) return decoded;
  } catch { /* keep raw */ }
  return raw;
}

function isMojibakeName(name) {
  const s = String(name || "").trim();
  if (!s) return true;
  if (/^[?؟\uFFFD\s._\-]+$/.test(s)) return true;
  if (/[ØÙÃÂ]/.test(s) && !/[\u0600-\u06FF]/.test(s)) return true;
  return false;
}

function fileKind(mime, name) {
  const m = String(mime || "").toLowerCase();
  const ext = path.extname(String(name || "")).toLowerCase();
  if (m.includes("pdf") || ext === ".pdf") return "pdf";
  if (m.includes("wordprocessingml") || ext === ".docx" || ext === ".doc") return "word";
  if (m.includes("spreadsheetml") || ext === ".xlsx" || ext === ".xls") return "excel";
  if (m.startsWith("image/") || [".png", ".jpg", ".jpeg", ".gif", ".webp", ".heic", ".heif"].includes(ext)) return "image";
  if (m.startsWith("audio/") || [".mp3", ".m4a", ".wav", ".aac", ".opus", ".ogg"].includes(ext)) return "audio";
  if (m.startsWith("video/") || [".mp4", ".mov", ".avi"].includes(ext)) return "video";
  if (ext === ".webm") return m.startsWith("video/") ? "video" : "audio";
  if (m.includes("zip") || ext === ".zip") return "zip";
  return "file";
}

function formatBytes(n) {
  const b = Number(n) || 0;
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}

function displayFileName(name, mime, size) {
  const decoded = decodeUtf8Filename(name);
  if (decoded && !isMojibakeName(decoded)) return decoded.replace(/[/\\]/g, "_");
  const kind = fileKind(mime, decoded || name);
  const ext = path.extname(decoded || name || "").toLowerCase()
    || ({ pdf: ".pdf", word: ".docx", excel: ".xlsx", image: ".jpg", zip: ".zip", audio: ".webm", video: ".mp4", file: "" }[kind] || "");
  return `${ext || kind} · ${formatBytes(size)}`.replace(/^\./, "");
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: FILE_MAX_BYTES },
  defParamCharset: "utf8",
  fileFilter: (_req, file, cb) => {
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
  }
});

const app = express();
app.use(cors(corsOptions));
// HTTP download of cert installer (colleagues use this BEFORE trusting HTTPS)
app.use("/cert-setup", express.static(path.join(paths.rootDir, "web", "public", "cert-setup"), { index: "index.html" }));
app.use(express.json({ limit: "2mb" }));
function stripLeak(res, body) {
  if (!body || typeof body !== "object" || Array.isArray(body) || typeof body.message !== "string") return body;
  const status = res.statusCode || 200;
  const leak = status >= 500 || /sqlite|syntax error|\bselect\b|\binsert\b|password_hash|\/opt\/|\/var\/|\bat\s+\S+:\d+/i.test(body.message);
  if (!leak) return body;
  const { message, ...rest } = body;
  return rest;
}

app.use((_req, res, next) => {
  const sendJson = res.json.bind(res);
  res.json = (body) => {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    return sendJson(stripLeak(res, body));
  };
  next();
});

let io;
const online = new Map();

function kickUser(userId) {
  if (!io) return;
  const id = Number(userId);
  for (const socket of io.sockets.sockets.values()) {
    if (Number(socket.user?.id) === id) socket.disconnect(true);
  }
}

function notifyConversation(userIds, row, joinRoom) {
  if (!io) return;
  const set = new Set((userIds || []).map(Number));
  for (const socket of io.sockets.sockets.values()) {
    const uid = Number(socket.user?.id);
    if (!set.has(uid)) continue;
    if (joinRoom) socket.join(joinRoom);
    socket.emit("conversation:new", shapeConversation(row, uid));
  }
}

function memberIdsOf(cid) {
  return db.prepare("SELECT user_id FROM members WHERE conversation_id = ?").all(cid)
    .map((r) => Number(r.user_id));
}

function findExistingDm(userA, userB) {
  const a = Number(userA);
  const b = Number(userB);
  if (!a || !b || a === b) return null;
  // Indexed lookup, no COUNT(*) over every member row.
  const row = db.prepare(`
    SELECT c.id
    FROM conversations c
    INNER JOIN members ma ON ma.conversation_id = c.id AND ma.user_id = ?
    INNER JOIN members mb ON mb.conversation_id = c.id AND mb.user_id = ?
    WHERE c.type = 'dm'
      AND NOT EXISTS (
        SELECT 1 FROM members mx
        WHERE mx.conversation_id = c.id
          AND mx.user_id NOT IN (?, ?)
      )
    LIMIT 1
  `).get(a, b, a, b);
  return row ? Number(row.id) : null;
}

function findSavedMessages(userId) {
  const uid = Number(userId);
  const byType = db.prepare(`
    SELECT c.id
    FROM conversations c
    JOIN members m ON m.conversation_id = c.id AND m.user_id = ?
    WHERE c.type = 'saved'
      AND (SELECT COUNT(*) FROM members x WHERE x.conversation_id = c.id) = 1
    LIMIT 1
  `).get(uid);
  if (byType) return Number(byType.id);
  // Legacy self-DM (single member)
  const legacy = db.prepare(`
    SELECT c.id
    FROM conversations c
    JOIN members m ON m.conversation_id = c.id AND m.user_id = ?
    WHERE c.type = 'dm'
      AND (SELECT COUNT(*) FROM members x WHERE x.conversation_id = c.id) = 1
    LIMIT 1
  `).get(uid);
  return legacy ? Number(legacy.id) : null;
}

function ensureSavedMessages(userId) {
  const uid = Number(userId);
  let cid = findSavedMessages(uid);
  if (cid) {
    // Hot path: saved already exists — skip prefs/type writes (extra D1 RTTs).
    return cid;
  }
  let info;
  try {
    info = db.prepare(
      "INSERT INTO conversations (type, title, created_by) VALUES (?, ?, ?)"
    ).run("saved", "Saved Messages", uid);
  } catch (err) {
    console.warn("saved type insert failed, falling back to dm", err?.message || err);
    info = db.prepare(
      "INSERT INTO conversations (type, title, created_by) VALUES (?, ?, ?)"
    ).run("dm", "Saved Messages", uid);
  }
  cid = Number(info.lastInsertRowid);
  db.prepare("INSERT OR IGNORE INTO members (conversation_id, user_id) VALUES (?, ?)").run(cid, uid);
  db.prepare(`
    INSERT INTO conversation_prefs (user_id, conversation_id, pinned, muted)
    VALUES (?, ?, 1, 0)
    ON CONFLICT(user_id, conversation_id) DO UPDATE SET pinned = 1
  `).run(uid, cid);
  return cid;
}

function placeholders(n) {
  return Array.from({ length: n }, () => "?").join(",");
}

/** Batch-shape many conversations with a few D1 roundtrips (not N×queries). */
/** One D1 batch for a user's full conversation list (no per-row roundtrips). */
function listConversationsFast(meId) {
  const me = Number(meId);
  const myCids = `SELECT conversation_id FROM members WHERE user_id = ?`;

  const listSql = `
    SELECT c.id, c.type, c.title, c.created_at, c.kind, c.unit_key, c.project_key
    FROM conversations c
    JOIN members mem ON mem.conversation_id = c.id
    WHERE mem.user_id = ?`;
  const membersSql = `
    SELECT m.conversation_id, m.user_id
    FROM members m
    WHERE m.conversation_id IN (${myCids})`;
  const lastSql = `
    SELECT m.conversation_id, m.body, m.created_at, m.file_id,
           f.name AS file_name, f.mime AS file_mime, f.size AS file_size
    FROM messages m
    LEFT JOIN files f ON f.id = m.file_id
    WHERE m.id IN (
      SELECT MAX(id) FROM messages
      WHERE conversation_id IN (${myCids}) AND IFNULL(deleted, 0) = 0
      GROUP BY conversation_id
    )`;
  const prefsSql = `
    SELECT conversation_id, pinned, muted FROM conversation_prefs
    WHERE user_id = ? AND conversation_id IN (${myCids})`;
  const unreadSql = `
    SELECT m.conversation_id, COUNT(*) AS n
    FROM messages m
    LEFT JOIN conversation_reads cr
      ON cr.conversation_id = m.conversation_id AND cr.user_id = ?
    WHERE m.conversation_id IN (${myCids})
      AND IFNULL(m.deleted, 0) = 0
      AND m.sender_id != ?
      AND m.id > IFNULL(cr.last_read_message_id, 0)
    GROUP BY m.conversation_id`;
  const peerReadSql = `
    SELECT conversation_id, MAX(last_read_message_id) AS mid
    FROM conversation_reads
    WHERE conversation_id IN (${myCids}) AND user_id != ?
    GROUP BY conversation_id`;

  let rows, memberRows, lastRows, prefRows, unreadRows, peerReadRows;
  if (typeof db.batch === "function") {
    const [listRes, memRes, lastRes, prefRes, unreadRes, peerRes] = db.batch([
      { sql: listSql, params: [me] },
      { sql: membersSql, params: [me] },
      { sql: lastSql, params: [me] },
      { sql: prefsSql, params: [me, me] },
      { sql: unreadSql, params: [me, me, me] },
      { sql: peerReadSql, params: [me, me] }
    ]);
    rows = listRes.results;
    memberRows = memRes.results;
    lastRows = lastRes.results;
    prefRows = prefRes.results;
    unreadRows = unreadRes.results;
    peerReadRows = peerRes.results;
  } else {
    rows = db.prepare(listSql).all(me);
    if (!rows.length) return [];
    return shapeConversations(rows, me);
  }

  if (!rows?.length) return [];

  const membersByCid = new Map();
  for (const r of memberRows) {
    const cid = Number(r.conversation_id);
    if (!membersByCid.has(cid)) membersByCid.set(cid, []);
    membersByCid.get(cid).push(Number(r.user_id));
  }
  const lastByCid = new Map();
  for (const r of lastRows) lastByCid.set(Number(r.conversation_id), r);
  const prefByCid = new Map();
  for (const r of prefRows) prefByCid.set(Number(r.conversation_id), r);
  const unreadByCid = new Map();
  for (const r of unreadRows) unreadByCid.set(Number(r.conversation_id), Number(r.n || 0));
  const peerReadByCid = new Map();
  for (const r of peerReadRows) peerReadByCid.set(Number(r.conversation_id), Number(r.mid || 0));

  const peerUserIds = new Set();
  for (const row of rows) {
    const cid = Number(row.id);
    const mids = membersByCid.get(cid) || [];
    const isSaved = row.type === "saved" || (row.type === "dm" && mids.length === 1 && mids[0] === me);
    if (row.type === "dm" && !isSaved) {
      const otherId = mids.find((uid) => uid !== me);
      if (otherId) peerUserIds.add(otherId);
    }
  }
  const usersById = new Map();
  if (peerUserIds.size) {
    const uids = [...peerUserIds];
    const uRows = db.prepare(
      `SELECT id, name, email, unit, last_seen, avatar_path FROM users WHERE id IN (${placeholders(uids.length)})`
    ).all(...uids);
    for (const u of uRows) usersById.set(Number(u.id), u);
  }

  return rows.map((row) => {
    const id = Number(row.id);
    const mids = membersByCid.get(id) || [];
    const last = lastByCid.get(id);
    const isSaved = row.type === "saved" || (row.type === "dm" && mids.length === 1 && mids[0] === me);
    let peer = null;
    if (row.type === "dm" && !isSaved) {
      const otherId = mids.find((uid) => uid !== me);
      const u = otherId ? usersById.get(otherId) : null;
      if (u) {
        peer = {
          id: Number(u.id),
          name: safeName(u),
          email: u.email,
          unit: u.unit ?? null,
          last_seen: u.last_seen || null,
          avatar_url: avatarUrl(u)
        };
      }
    }
    const title = isSaved
      ? (row.title || "Saved Messages")
      : row.type === "group"
        ? (safeName({ name: row.title }) || row.title || "")
        : (peer?.name || null);
    const pref = prefByCid.get(id);
    return {
      id,
      type: isSaved ? "saved" : row.type,
      title,
      created_at: row.created_at,
      last_body: last?.file_id
        ? displayFileName(last.file_name, last.file_mime, last.file_size)
        : (last?.body || null),
      last_at: last?.created_at || row.created_at || null,
      member_ids: mids,
      member_count: mids.length,
      peer,
      is_saved: isSaved ? 1 : 0,
      unread_count: unreadByCid.get(id) || 0,
      peer_last_read_message_id: peerReadByCid.get(id) || 0,
      pinned: isSaved ? 1 : (Number(pref?.pinned) ? 1 : 0),
      muted: Number(pref?.muted) ? 1 : 0,
      kind: row.kind || "general",
      unit_key: row.unit_key || null,
      project_key: row.project_key || null,
      is_channel: (!isSaved && row.type === "group" && (row.kind === "unit" || row.kind === "project")) ? 1 : 0
    };
  });
}

function shapeConversations(rows, meId) {
  const me = Number(meId);
  if (!rows?.length) return [];

  const ids = rows.map((r) => Number(r.id));
  const inList = placeholders(ids.length);

  const membersSql = `SELECT conversation_id, user_id FROM members WHERE conversation_id IN (${inList})`;
  const lastSql = `
    SELECT m.conversation_id, m.body, m.created_at, m.file_id,
           f.name AS file_name, f.mime AS file_mime, f.size AS file_size
    FROM messages m
    LEFT JOIN files f ON f.id = m.file_id
    WHERE m.id IN (
      SELECT MAX(id) FROM messages
      WHERE conversation_id IN (${inList}) AND IFNULL(deleted, 0) = 0
      GROUP BY conversation_id
    )`;
  const prefsSql = `SELECT conversation_id, pinned, muted FROM conversation_prefs
     WHERE user_id = ? AND conversation_id IN (${inList})`;
  const unreadSql = `
    SELECT m.conversation_id, COUNT(*) AS n
    FROM messages m
    LEFT JOIN conversation_reads cr
      ON cr.conversation_id = m.conversation_id AND cr.user_id = ?
    WHERE m.conversation_id IN (${inList})
      AND IFNULL(m.deleted, 0) = 0
      AND m.sender_id != ?
      AND m.id > IFNULL(cr.last_read_message_id, 0)
    GROUP BY m.conversation_id`;
  const peerReadSql = `
    SELECT conversation_id, MAX(last_read_message_id) AS mid
    FROM conversation_reads
    WHERE conversation_id IN (${inList}) AND user_id != ?
    GROUP BY conversation_id`;

  let memberRows, lastRows, prefRows, unreadRows, peerReadRows;
  if (typeof db.batch === "function") {
    const [mRes, lRes, pRes, uRes, rRes] = db.batch([
      { sql: membersSql, params: ids },
      { sql: lastSql, params: ids },
      { sql: prefsSql, params: [me, ...ids] },
      { sql: unreadSql, params: [me, ...ids, me] },
      { sql: peerReadSql, params: [...ids, me] }
    ]);
    memberRows = mRes.results;
    lastRows = lRes.results;
    prefRows = pRes.results;
    unreadRows = uRes.results;
    peerReadRows = rRes.results;
  } else {
    memberRows = db.prepare(membersSql).all(...ids);
    lastRows = db.prepare(lastSql).all(...ids);
    prefRows = db.prepare(prefsSql).all(me, ...ids);
    unreadRows = db.prepare(unreadSql).all(me, ...ids, me);
    peerReadRows = db.prepare(peerReadSql).all(...ids, me);
  }

  const membersByCid = new Map();
  for (const r of memberRows) {
    const cid = Number(r.conversation_id);
    if (!membersByCid.has(cid)) membersByCid.set(cid, []);
    membersByCid.get(cid).push(Number(r.user_id));
  }

  const lastByCid = new Map();
  for (const r of lastRows) lastByCid.set(Number(r.conversation_id), r);

  const prefByCid = new Map();
  for (const r of prefRows) prefByCid.set(Number(r.conversation_id), r);

  const unreadByCid = new Map();
  for (const r of unreadRows) unreadByCid.set(Number(r.conversation_id), Number(r.n || 0));

  const peerReadByCid = new Map();
  for (const r of peerReadRows) peerReadByCid.set(Number(r.conversation_id), Number(r.mid || 0));

  const peerUserIds = new Set();
  for (const row of rows) {
    const cid = Number(row.id);
    const mids = membersByCid.get(cid) || [];
    const isSaved = row.type === "saved" || (row.type === "dm" && mids.length === 1 && mids[0] === me);
    if (row.type === "dm" && !isSaved) {
      const otherId = mids.find((uid) => uid !== me);
      if (otherId) peerUserIds.add(otherId);
    }
  }
  const usersById = new Map();
  if (peerUserIds.size) {
    const uids = [...peerUserIds];
    const uRows = db.prepare(
      `SELECT id, name, email, unit, last_seen, avatar_path FROM users WHERE id IN (${placeholders(uids.length)})`
    ).all(...uids);
    for (const u of uRows) usersById.set(Number(u.id), u);
  }

  return rows.map((row) => {
    const id = Number(row.id);
    const mids = membersByCid.get(id) || [];
    const last = lastByCid.get(id);
    const isSaved = row.type === "saved" || (row.type === "dm" && mids.length === 1 && mids[0] === me);
    let peer = null;
    if (row.type === "dm" && !isSaved) {
      const otherId = mids.find((uid) => uid !== me);
      const u = otherId ? usersById.get(otherId) : null;
      if (u) {
        peer = {
          id: Number(u.id),
          name: safeName(u),
          email: u.email,
          unit: u.unit ?? null,
          last_seen: u.last_seen || null,
          avatar_url: avatarUrl(u)
        };
      }
    }
    const title = isSaved
      ? (row.title || "Saved Messages")
      : row.type === "group"
        ? (safeName({ name: row.title }) || row.title || "")
        : (peer?.name || null);
    const pref = prefByCid.get(id);
    return {
      id,
      type: isSaved ? "saved" : row.type,
      title,
      created_at: row.created_at,
      last_body: last?.file_id
        ? displayFileName(last.file_name, last.file_mime, last.file_size)
        : (last?.body || null),
      last_at: last?.created_at || row.created_at || null,
      member_ids: mids,
      member_count: mids.length,
      peer,
      is_saved: isSaved ? 1 : 0,
      unread_count: unreadByCid.get(id) || 0,
      peer_last_read_message_id: peerReadByCid.get(id) || 0,
      pinned: isSaved ? 1 : (Number(pref?.pinned) ? 1 : 0),
      muted: Number(pref?.muted) ? 1 : 0,
      kind: row.kind || "general",
      unit_key: row.unit_key || null,
      project_key: row.project_key || null,
      is_channel: (!isSaved && row.type === "group" && (row.kind === "unit" || row.kind === "project")) ? 1 : 0
    };
  });
}

/** Lightweight shape for a brand-new DM (no history / prefs yet) — 0 extra D1 roundtrips. */
function shapeNewDm(row, meId, peerUser, memberIds) {
  const me = Number(meId);
  const ids = (memberIds || []).map(Number);
  const peer = peerUser
    ? {
        id: Number(peerUser.id),
        name: safeName(peerUser),
        email: peerUser.email,
        unit: peerUser.unit ?? null,
        last_seen: peerUser.last_seen || null,
        avatar_url: avatarUrl(peerUser)
      }
    : null;
  return {
    id: Number(row.id),
    type: "dm",
    title: peer?.name || null,
    created_at: row.created_at,
    last_body: null,
    last_at: row.created_at || null,
    member_ids: ids,
    member_count: ids.length,
    peer,
    is_saved: 0,
    unread_count: 0,
    peer_last_read_message_id: 0,
    pinned: 0,
    muted: 0,
    kind: row.kind || "general",
    unit_key: row.unit_key || null,
    project_key: row.project_key || null,
    is_channel: 0
  };
}

function shapeConversation(row, meId) {
  if (!row) return null;
  return shapeConversations([row], meId)[0];
}

function unreadCount(cid, meId) {
  const read = db.prepare(
    "SELECT last_read_message_id FROM conversation_reads WHERE user_id = ? AND conversation_id = ?"
  ).get(meId, cid);
  const lastRead = Number(read?.last_read_message_id || 0);
  const row = db.prepare(`
    SELECT COUNT(*) AS n FROM messages
    WHERE conversation_id = ?
      AND IFNULL(deleted, 0) = 0
      AND id > ?
      AND sender_id != ?
  `).get(cid, lastRead, meId);
  return Number(row?.n || 0);
}

function markConversationRead(cid, userId, upToId) {
  let lastId = upToId == null ? null : Number(upToId);
  if (!lastId) {
    const latest = db.prepare(
      "SELECT MAX(id) AS mid FROM messages WHERE conversation_id = ? AND IFNULL(deleted, 0) = 0"
    ).get(cid);
    lastId = Number(latest?.mid || 0);
  }
  if (!lastId) {
    db.prepare(`
      INSERT INTO conversation_reads (user_id, conversation_id, last_read_message_id)
      VALUES (?, ?, 0)
      ON CONFLICT(user_id, conversation_id) DO NOTHING
    `).run(userId, cid);
    return 0;
  }
  const existing = db.prepare(
    "SELECT last_read_message_id FROM conversation_reads WHERE user_id = ? AND conversation_id = ?"
  ).get(userId, cid);
  const prev = Number(existing?.last_read_message_id || 0);
  if (lastId < prev) lastId = prev;
  db.prepare(`
    INSERT INTO conversation_reads (user_id, conversation_id, last_read_message_id)
    VALUES (?, ?, ?)
    ON CONFLICT(user_id, conversation_id) DO UPDATE SET
      last_read_message_id = excluded.last_read_message_id
  `).run(userId, cid, lastId);
  return lastId;
}

function peerLastReadMessageId(cid, meId) {
  const rows = db.prepare(`
    SELECT last_read_message_id FROM conversation_reads
    WHERE conversation_id = ? AND user_id != ?
  `).all(cid, meId);
  let max = 0;
  for (const r of rows) {
    const v = Number(r.last_read_message_id || 0);
    if (v > max) max = v;
  }
  return max;
}


function totalUnread(userId) {
  const uid = Number(userId);
  const rows = db.prepare("SELECT conversation_id FROM members WHERE user_id = ?").all(uid);
  let n = 0;
  for (const r of rows) n += unreadCount(Number(r.conversation_id), uid);
  return n;
}

function isConversationMuted(cid, userId) {
  const pref = db.prepare(
    "SELECT muted FROM conversation_prefs WHERE user_id = ? AND conversation_id = ?"
  ).get(Number(userId), Number(cid));
  return Number(pref?.muted || 0) === 1;
}

function pushNotifyForMessage(cid, mid, row, convRow) {
  if (!isPushConfigured()) return;
  const senderId = Number(row.sender_id);
  const mentionIds = new Set(parseMentionsJson(row.mentions));
  const members = memberIdsOf(cid).filter((uid) => uid !== senderId);
  if (!members.length) return;

  const senderName = safeName({ name: row.sender_name }) || "CPGChat";
  const isGroup = convRow?.type === "group";
  const groupTitle = isGroup
    ? (safeName({ name: convRow.title }) || convRow.title || "CPGChat")
    : null;
  const isFile = row.file_id != null;
  const rawBody = row.body == null ? "" : String(row.body);
  const previewText = isFile
    ? (row.file_name ? String(row.file_name) : "A file")
    : (rawBody || "…");

  for (const uid of members) {
    try {
      // Do not skip socket-online users. A live socket is not proof the
      // device will show the message (backgrounded PWA, iOS, suspended tab).
      // Calls already push as a backup for the same reason.
      if (isConversationMuted(cid, uid)) continue;
      const prefs = getNotifPrefs(uid);
      if (prefs.messages === "off") continue;
      if (prefs.messages === "mentions_only" && !mentionIds.has(uid)) continue;

      const title = isGroup ? groupTitle : senderName;
      let body = prefs.preview ? previewText : "New message";
      if (body.length > 140) body = `${body.slice(0, 140)}…`;
      const unread = totalUnread(uid);
      notifyUser(uid, {
        title: title || "CPGChat",
        body,
        conversationId: Number(cid),
        unread
      }).catch((err) => console.warn("notifyUser", err?.message || err));
    } catch (err) {
      console.warn("pushNotifyForMessage", err?.message || err);
    }
  }
}


const cancelledUploadTokens = new Map();
const uploadMessageIds = new Map();

function uploadTokenKey(userId, token) {
  const t = String(token || "").trim().slice(0, 80);
  if (!t) return "";
  return `${Number(userId)}:${t}`;
}

function rememberCancelledUpload(userId, token) {
  const key = uploadTokenKey(userId, token);
  if (!key) return;
  cancelledUploadTokens.set(key, Date.now());
  if (cancelledUploadTokens.size > 400) {
    const cutoff = Date.now() - 15 * 60 * 1000;
    for (const [k, ts] of cancelledUploadTokens) {
      if (ts < cutoff) cancelledUploadTokens.delete(k);
    }
  }
}

function isUploadCancelled(userId, token) {
  const key = uploadTokenKey(userId, token);
  return !!(key && cancelledUploadTokens.has(key));
}

function rememberUploadMessage(userId, token, cid, mid) {
  const key = uploadTokenKey(userId, token);
  if (!key || !mid) return;
  uploadMessageIds.set(key, { cid: Number(cid), mid: Number(mid) });
}

function discardUploadedFile(fileId) {
  const id = Number(fileId);
  if (!id) return;
  const file = db.prepare("SELECT * FROM files WHERE id = ?").get(id);
  if (!file) return;
  const still = db.prepare(
    "SELECT COUNT(*) AS n FROM messages WHERE file_id = ? AND IFNULL(deleted, 0) = 0"
  ).get(id);
  if (Number(still?.n || 0) > 0) return;
  db.prepare("DELETE FROM files WHERE id = ?").run(id);
  dropFileCache(id);
  const gh = file.github_path || (String(file.path || "").startsWith("uploads/") ? file.path : "");
  if (gh && gh !== "pending") {
    deleteGithubFile(gh, { parts: file.github_parts }).catch((err) => console.error("github delete", err?.message || err));
  } else if (file.path && file.path !== "pending") {
    try { fs.unlinkSync(path.join(UPLOAD_DIR, file.path)); } catch { /* missing on disk */ }
  }
}

function hardRemoveUnsentMessage(mid, fileId) {
  if (mid) db.prepare("DELETE FROM messages WHERE id = ?").run(Number(mid));
  discardUploadedFile(fileId);
}

function messageMutationGate(msg, actorId) {
  const cid = Number(msg.conversation_id);
  const conv = db.prepare("SELECT type FROM conversations WHERE id = ?").get(cid);
  const memberIds = db.prepare("SELECT user_id FROM members WHERE conversation_id = ?").all(cid).map((r) => r.user_id);
  const reads = db.prepare(
    "SELECT user_id, last_read_message_id FROM conversation_reads WHERE conversation_id = ?"
  ).all(cid);
  const decision = mutationDecision({
    actorId,
    senderId: msg.sender_id,
    conversationType: conv?.type || "",
    memberIds,
    messageId: msg.id,
    reads
  });
  if (decision.ok) return null;
  if (decision.error === "already_seen") {
    return { status: 403, body: { error: "already_seen", message: "Recipient has already seen this message" } };
  }
  return { status: 403, body: { error: "forbidden" } };
}

function softDeleteMessage(msg) {
  const mid = Number(msg.id);
  const cid = Number(msg.conversation_id);
  if (Number(msg.deleted) === 1) return { ok: true, already: true };
  const fileId = msg.file_id == null ? null : Number(msg.file_id);
  db.prepare("UPDATE messages SET deleted = 1, body = NULL, file_id = NULL WHERE id = ?").run(mid);
  if (fileId) discardUploadedFile(fileId);
  if (io) io.to(`conv:${cid}`).emit("message:deleted", { conversationId: cid, messageId: mid });
  emitConversationRefresh(cid);
  return { ok: true };
}

function emitConversationRead(cid, userId, lastReadMessageId) {
  if (!io) return;
  const payload = {
    conversationId: Number(cid),
    userId: Number(userId),
    last_read_message_id: Number(lastReadMessageId || 0)
  };
  for (const socket of io.sockets.sockets.values()) {
    const uid = Number(socket.user?.id);
    if (!uid || !isMember(cid, uid)) continue;
    socket.emit("conversation:read", payload);
  }
}

function emitConversationRefresh(cid) {
  if (!io) return;
  const row = db.prepare("SELECT id, type, title, created_at, kind, unit_key, project_key FROM conversations WHERE id = ?").get(cid);
  if (!row) return;
  for (const socket of io.sockets.sockets.values()) {
    const uid = Number(socket.user?.id);
    if (!uid || !isMember(cid, uid)) continue;
    socket.emit("conversation:updated", shapeConversation(row, uid));
  }
}

function replyFromRow(r) {
  if (!r) return null;
  if (Number(r.deleted) === 1) {
    return {
      id: Number(r.id),
      body: "",
      sender_name: safeName({ name: r.sender_name }),
      deleted: 1
    };
  }
  let body = r.body == null ? "" : String(r.body);
  if (r.file_id && (!body.trim() || isMojibakeName(body))) {
    body = displayFileName(r.file_name, r.file_mime, r.file_size);
  }
  if (body.length > 140) body = `${body.slice(0, 140)}…`;
  return {
    id: Number(r.id),
    body,
    sender_name: safeName({ name: r.sender_name }),
    deleted: 0
  };
}

function getReplyTo(replyToId) {
  if (!replyToId) return null;
  const r = db.prepare(`
    SELECT m.id, m.body, m.deleted, m.file_id, u.name AS sender_name,
           f.name AS file_name, f.mime AS file_mime, f.size AS file_size
    FROM messages m
    JOIN users u ON u.id = m.sender_id
    LEFT JOIN files f ON f.id = m.file_id
    WHERE m.id = ?
  `).get(Number(replyToId));
  return replyFromRow(r);
}

function getReactions(messageId, meId) {
  const rows = db.prepare(
    "SELECT emoji, user_id FROM message_reactions WHERE message_id = ?"
  ).all(Number(messageId));
  const map = new Map();
  for (const r of rows) {
    const emoji = String(r.emoji);
    if (!map.has(emoji)) map.set(emoji, { emoji, count: 0, me: false });
    const item = map.get(emoji);
    item.count += 1;
    if (Number(r.user_id) === Number(meId)) item.me = true;
  }
  return [...map.values()];
}

function groupReactions(rows, meId) {
  const byMsg = new Map();
  for (const r of rows || []) {
    const mid = Number(r.message_id);
    if (!byMsg.has(mid)) byMsg.set(mid, new Map());
    const map = byMsg.get(mid);
    const emoji = String(r.emoji);
    if (!map.has(emoji)) map.set(emoji, { emoji, count: 0, me: false });
    const item = map.get(emoji);
    item.count += 1;
    if (Number(r.user_id) === Number(meId)) item.me = true;
  }
  const out = new Map();
  for (const [mid, map] of byMsg) out.set(mid, [...map.values()]);
  return out;
}

/** One D1 roundtrip for reactions (and replies) of a whole thread. */
function presentMessageList(rows, meId, peerLast) {
  if (!rows?.length) return [];
  const ids = rows.map((r) => Number(r.id));
  const replyIds = [...new Set(rows.map((r) => Number(r.reply_to_id)).filter((n) => n > 0))];
  const reactionSql = `SELECT message_id, emoji, user_id FROM message_reactions WHERE message_id IN (${placeholders(ids.length)})`;
  const replySql = replyIds.length
    ? `SELECT m.id, m.body, m.deleted, m.file_id, u.name AS sender_name,
              f.name AS file_name, f.mime AS file_mime, f.size AS file_size
       FROM messages m
       JOIN users u ON u.id = m.sender_id
       LEFT JOIN files f ON f.id = m.file_id
       WHERE m.id IN (${placeholders(replyIds.length)})`
    : null;
  let reactionRows = [];
  let replyRows = [];
  if (typeof db.batch === "function") {
    const stmts = [{ sql: reactionSql, params: ids }];
    if (replySql) stmts.push({ sql: replySql, params: replyIds });
    const blocks = db.batch(stmts);
    reactionRows = blocks[0]?.results || [];
    replyRows = replySql ? (blocks[1]?.results || []) : [];
  } else {
    reactionRows = db.prepare(reactionSql).all(...ids);
    if (replySql) replyRows = db.prepare(replySql).all(...replyIds);
  }
  const reactionsByMsg = groupReactions(reactionRows, meId);
  const replyById = new Map(replyRows.map((r) => [Number(r.id), replyFromRow(r)]));
  return rows.map((r) => presentMessage(r, meId, peerLast, {
    reactions: reactionsByMsg.get(Number(r.id)) || [],
    reply: r.reply_to_id ? (replyById.get(Number(r.reply_to_id)) || null) : null
  }));
}

function parseMentionsJson(raw) {
  if (!raw) return [];
  try {
    const arr = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!Array.isArray(arr)) return [];
    return [...new Set(arr.map(Number).filter((n) => n > 0))];
  } catch {
    return [];
  }
}

function parseLinkPreviewJson(raw) {
  if (!raw) return null;
  try {
    const obj = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!obj || typeof obj !== "object" || !obj.url) return null;
    return {
      url: String(obj.url).slice(0, 500),
      title: String(obj.title || "").slice(0, 200),
      description: String(obj.description || "").slice(0, 300),
      image: String(obj.image || "").slice(0, 500),
      host: String(obj.host || "").slice(0, 120)
    };
  } catch {
    return null;
  }
}

function resolveMentions(body, conversationId) {
  const text = String(body || "");
  const ids = memberIdsOf(conversationId);
  if (!ids.length) return [];
  const users = db.prepare(
    `SELECT id, name, email FROM users WHERE id IN (${ids.map(() => "?").join(",")}) AND IFNULL(deleted, 0) = 0`
  ).all(...ids);
  const found = [];
  for (const u of users) {
    const name = safeName(u);
    if (!name) continue;
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp("(^|[\\s\\p{P}])@" + escaped + "(?=$|[\\s\\p{P}])", "iu");
    if (re.test(text)) found.push(Number(u.id));
  }
  return [...new Set(found)];
}


function loadMessageRow(mid) {
  return db.prepare(`
    SELECT m.id, m.conversation_id, m.body, m.created_at, m.sender_id, m.deleted, m.reply_to_id, m.forwarded_from_id,
           m.mentions, m.link_preview, m.duration_sec, m.edited_at,
           u.name AS sender_name, u.avatar_path AS sender_avatar_path,
           m.file_id, f.name AS file_name, f.size AS file_size, f.mime AS file_mime
    FROM messages m
    JOIN users u ON u.id = m.sender_id
    LEFT JOIN files f ON f.id = m.file_id
    WHERE m.id = ?
  `).get(Number(mid));
}

function emitMessageNew(cid, mid, preloadedRow = null) {
  // Prefer the row already loaded after INSERT — avoids D1 read-after-write miss.
  let row = preloadedRow || loadMessageRow(mid);
  if (!row) {
    try { spawnSync("sleep", ["0.25"], { stdio: "ignore" }); } catch { /* */ }
    row = loadMessageRow(mid);
  }
  if (!row) {
    console.warn("emitMessageNew: row missing after retry", { cid, mid });
    return;
  }
  const members = new Set(memberIdsOf(cid));
  const convRow = db.prepare(
    "SELECT id, type, title, created_at, kind, unit_key, project_key FROM conversations WHERE id = ?"
  ).get(cid);
  // Socket emit first (hot path) — do not wait on push / conv refresh.
  if (io) {
    for (const socket of io.sockets.sockets.values()) {
      const uid = Number(socket.user?.id);
      if (!uid || !members.has(uid)) continue;
      try {
        socket.emit("message:new", {
          conversationId: Number(cid),
          message: presentMessage(row, uid),
          unread_count: unreadCount(cid, uid),
          conversation: null
        });
      } catch (err) {
        console.warn("emit message:new", err?.message || err);
      }
    }
  }
  setImmediate(() => {
    try { emitConversationRefresh(cid); } catch (err) { console.warn("conv refresh", err?.message || err); }
    try { pushNotifyForMessage(cid, mid, row, convRow); } catch (err) { console.warn("push", err?.message || err); }
  });
}

function emitReactionUpdate(cid, mid) {
  if (!io) return;
  for (const socket of io.sockets.sockets.values()) {
    const uid = Number(socket.user?.id);
    if (!uid || !isMember(cid, uid)) continue;
    socket.emit("message:reaction", {
      conversationId: cid,
      messageId: Number(mid),
      reactions: getReactions(mid, uid)
    });
  }
}

function safeName(u) {
  const name = u?.name == null ? "" : String(u.name).trim();
  if (name && !/^[?؟\uFFFD\s._\-]+$/.test(name)) return name;
  return u?.email ? String(u.email) : "";
}

function avatarUrl(u) {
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
    avatar_url: avatarUrl(u),
    must_change_password: Number(u.must_change_password) ? 1 : 0
  };
}

function adminUserRow(u) {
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
}

function isMember(cid, uid) {
  return !!db.prepare("SELECT 1 FROM members WHERE conversation_id = ? AND user_id = ?").get(cid, uid);
}

function isDeleted(u) {
  return Number(u?.deleted) === 1;
}

function countActiveAdmins() {
  const row = db.prepare(
    "SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND active = 1 AND IFNULL(deleted, 0) = 0"
  ).get();
  return Number(row?.n ?? 0);
}

function wouldDropLastAdmin(current, nextRole, nextActive) {
  const wasAdmin = current.role === "admin" && Number(current.active) === 1;
  const stillAdmin = nextRole === "admin" && Number(nextActive) === 1;
  return wasAdmin && !stillAdmin && countActiveAdmins() <= 1;
}

function parseActive(value, fallback) {
  if (value === undefined) return fallback;
  if (value === false || value === 0 || value === "0") return 0;
  return 1;
}

function presentMessage(r, meId, peerLastRead = null, extras = null) {
  if (!r) return r;
  const mid = Number(r.id);
  const senderId = Number(r.sender_id);
  const mine = Number(meId) === senderId;
  const cid = r.conversation_id == null ? null : Number(r.conversation_id);
  let read = false;
  if (mine) {
    const plr = peerLastRead != null
      ? Number(peerLastRead)
      : (cid != null ? peerLastReadMessageId(cid, meId) : 0);
    read = plr >= mid;
  }
  if (Number(r.deleted) === 1) {
    return {
      id: mid,
      deleted: 1,
      body: "",
      created_at: r.created_at,
      sender_id: senderId,
      sender_name: safeName({ name: r.sender_name }),
      sender_avatar_url: avatarUrl({ id: senderId, avatar_path: r.sender_avatar_path }),
      file_id: null,
      file_name: null,
      file_size: null,
      file_mime: null,
      file_kind: null,
      reply_to: null,
      forwarded: false,
      forwarded_from_id: null,
      reactions: [],
      read: mine ? read : false,
      mentions: [],
      link_preview: null,
      duration_sec: null,
      edited_at: null
    };
  }
  const fileId = r.file_id == null ? null : Number(r.file_id);
  const fileName = fileId ? displayFileName(r.file_name, r.file_mime, r.file_size) : null;
  let body = r.body == null ? "" : String(r.body);
  if (fileId && (!body.trim() || body === r.file_name || isMojibakeName(body))) body = "";
  const fwdId = r.forwarded_from_id == null ? null : Number(r.forwarded_from_id);
  return {
    id: mid,
    deleted: 0,
    body,
    created_at: r.created_at,
    sender_id: senderId,
    sender_name: safeName({ name: r.sender_name }),
    sender_avatar_url: avatarUrl({ id: senderId, avatar_path: r.sender_avatar_path }),
    file_id: fileId,
    file_name: fileName,
    file_size: fileId ? Number(r.file_size || 0) : null,
    file_mime: fileId ? (r.file_mime || null) : null,
    file_kind: fileId ? fileKind(r.file_mime, r.file_name || fileName) : null,
    reply_to: extras && Object.prototype.hasOwnProperty.call(extras, "reply") ? extras.reply : getReplyTo(r.reply_to_id),
    forwarded: !!fwdId,
    forwarded_from_id: fwdId,
    reactions: extras && Object.prototype.hasOwnProperty.call(extras, "reactions") ? extras.reactions : getReactions(mid, meId),
    read: mine ? read : false,
    mentions: parseMentionsJson(r.mentions),
    link_preview: parseLinkPreviewJson(r.link_preview),
    duration_sec: r.duration_sec == null ? null : Number(r.duration_sec),
    edited_at: r.edited_at || null
  };
}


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


app.get("/api/health", (_req, res) => res.json({ ok: true, name: "CPGChat" }));

app.post("/api/auth/login", (req, res) => {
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
});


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


app.post("/api/auth/change-password", authMiddleware, (req, res) => {
  try {
    const currentPassword = String(req.body?.currentPassword || "");
    const newPassword = String(req.body?.newPassword || "");
    if (!newPassword) return res.status(400).json({ error: "missing_fields" });
    if (newPassword.length < 8) return res.status(400).json({ error: "password_short" });
    const user = db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id);
    if (!user) return res.status(401).json({ error: "unauthorized" });
    const forced = Number(user.must_change_password) === 1;
    if (!forced) {
      if (!currentPassword) return res.status(400).json({ error: "missing_fields" });
      if (!checkPassword(currentPassword, user.password_hash)) {
        return res.status(400).json({ error: "wrong_password" });
      }
    } else if (currentPassword && !checkPassword(currentPassword, user.password_hash)) {
      return res.status(400).json({ error: "wrong_password" });
    }
    db.prepare("UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?").run(
      hashPassword(newPassword),
      req.user.id
    );
    const fresh = db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id);
    res.json({ ok: true, user: publicUser(fresh) });
  } catch (err) {
    console.error("change-password", err);
    res.status(500).json({ error: "password_failed", message: String(err?.message || err) });
  }
});

app.get("/api/me", authMiddleware, (req, res) => {
  try {
    const user = db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id);
    if (!user) return res.status(401).json({ error: "unauthorized" });
    res.json(publicUser(user));
  } catch (err) {
    console.error("me error", err);
    res.status(500).json({ error: "me_failed", message: String(err?.message || err) });
  }
});



app.get("/api/push/vapid-public-key", (_req, res) => {
  const publicKey = getVapidPublicKey();
  if (!publicKey) return res.status(503).json({ error: "push_not_configured" });
  res.json({ publicKey });
});

app.post("/api/me/push-subscription", authMiddleware, (req, res) => {
  try {
    if (!isPushConfigured()) return res.status(503).json({ error: "push_not_configured" });
    const sub = req.body || {};
    const meta = clientMeta(req);
    saveSubscription(req.user.id, sub, meta.ua);
    res.json({ ok: true });
  } catch (err) {
    console.error("push-subscription save", err);
    res.status(400).json({ error: "push_subscribe_failed", message: String(err?.message || err) });
  }
});

app.delete("/api/me/push-subscription", authMiddleware, (req, res) => {
  try {
    const endpoint = req.body?.endpoint;
    res.json(deleteSubscription(req.user.id, endpoint));
  } catch (err) {
    console.error("push-subscription delete", err);
    res.status(500).json({ error: "push_unsubscribe_failed", message: String(err?.message || err) });
  }
});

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
    db.prepare("UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?").run(hashPassword(newPassword), req.user.id);
    const fresh = db.prepare("SELECT * FROM users WHERE id = ?").get(req.user.id);
    res.json({ ok: true, user: publicUser(fresh) });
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
        return res.status(413).json({ error: "file_too_large", message: "Avatar exceeds 2 MB limit" });
      }
      if (err.message === "avatar_type_not_allowed" || err.code === "avatar_type_not_allowed") {
        return res.status(400).json({ error: "avatar_type_not_allowed", message: "Use PNG, JPG, or WebP" });
      }
      return res.status(400).json({ error: err.message || "upload_failed" });
    }
    if (!req.file) return res.status(400).json({ error: "no_file" });
    try {
      saveUploadedAvatar(req.user.id, req.file, res);
    } catch (e) {
      console.error("me avatar", e);
      res.status(500).json({ error: "avatar_failed", message: String(e?.message || e) });
    }
  });
});

function serveAvatar(id, res) {
  const user = db.prepare("SELECT avatar_path FROM users WHERE id = ? AND IFNULL(deleted, 0) = 0").get(id);
  if (!user?.avatar_path) return res.status(404).json({ error: "not_found" });
  const filePath = path.join(AVATAR_DIR, user.avatar_path);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: "not_found" });
  const ext = path.extname(user.avatar_path).toLowerCase();
  const mime = ext === ".png" ? "image/png" : ext === ".webp" ? "image/webp" : "image/jpeg";
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Disposition", "inline");
  res.type(mime);
  fs.createReadStream(filePath).pipe(res);
}

function saveUploadedAvatar(userId, file, res) {
  const prev = db.prepare("SELECT avatar_path FROM users WHERE id = ?").get(userId);
  if (prev?.avatar_path) {
    try { fs.unlinkSync(path.join(AVATAR_DIR, prev.avatar_path)); } catch { /* */ }
  }
  db.prepare("UPDATE users SET avatar_path = ? WHERE id = ?").run(file.filename, userId);
  const fresh = db.prepare("SELECT * FROM users WHERE id = ?").get(userId);
  res.json(publicUser(fresh));
}

app.get("/api/avatars/:userId", authMiddleware, (req, res) => {
  try {
    serveAvatar(Number(req.params.userId), res);
  } catch (err) {
    console.error("avatar serve", err);
    res.status(500).json({ error: "avatar_failed" });
  }
});

app.get("/api/users/:id/avatar", authMiddleware, (req, res) => {
  try {
    serveAvatar(Number(req.params.id), res);
  } catch (err) {
    console.error("avatar serve", err);
    res.status(500).json({ error: "avatar_failed" });
  }
});


app.get("/api/users", authMiddleware, (_req, res) => {
  const rows = db.prepare(
    "SELECT id, name, email, locale, unit, role, active, last_seen, avatar_path FROM users WHERE active = 1 AND IFNULL(deleted, 0) = 0 ORDER BY name"
  ).all();
  res.json(rows.map(adminUserRow));
});

app.get("/api/users/:id", authMiddleware, (req, res) => {
  try {
    const id = Number(req.params.id);
    const row = db.prepare("SELECT * FROM users WHERE id = ?").get(id);
    if (!row) return res.status(404).json({ error: "not_found" });
    res.json({
      ...publicUser(row),
      online: online.has(id) ? 1 : 0
    });
  } catch (err) {
    console.error("user get", err);
    res.status(500).json({ error: "user_failed", message: String(err?.message || err) });
  }
});

app.get("/api/admin/users", authMiddleware, requireAdmin, (_req, res) => {
  const rows = db.prepare(
    "SELECT id, name, email, locale, unit, role, active, last_seen, avatar_path FROM users WHERE IFNULL(deleted, 0) = 0 ORDER BY name"
  ).all();
  res.json(rows.map(adminUserRow));
});

app.post("/api/admin/users", authMiddleware, requireAdmin, (req, res) => {
  try {
    const name = String(req.body?.name || "").trim();
    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    const unitRaw = req.body?.unit;
    const unit = unitRaw == null || String(unitRaw).trim() === "" ? null : String(unitRaw).trim();
    const role = String(req.body?.role || "user");
    const locale = String(req.body?.locale || "fa");
    if (!name || !email || !password) return res.status(400).json({ error: "missing_fields" });
    if (password.length < 8) return res.status(400).json({ error: "password_short" });
    if (!["user", "admin"].includes(role)) return res.status(400).json({ error: "bad_role" });
    if (!["fa", "en"].includes(locale)) return res.status(400).json({ error: "bad_locale" });
    const info = db.prepare(`
      INSERT INTO users (name, email, password_hash, locale, unit, role, active, external_dn, must_change_password)
      VALUES (?, ?, ?, ?, ?, ?, 1, NULL, 1)
    `).run(name, email, hashPassword(password), locale, unit, role);
    const created = db.prepare(
      "SELECT id, name, email, locale, unit, role, active, last_seen FROM users WHERE id = ?"
    ).get(Number(info.lastInsertRowid));
    res.status(201).json(adminUserRow(created));
  } catch (err) {
    const msg = String(err?.message || err);
    if (/UNIQUE/i.test(msg)) return res.status(409).json({ error: "email_taken" });
    console.error("admin create", err);
    res.status(500).json({ error: "create_failed", message: msg });
  }
});

app.patch("/api/admin/users/:id", authMiddleware, requireAdmin, (req, res) => {
  try {
    const id = Number(req.params.id);
    const current = db.prepare("SELECT * FROM users WHERE id = ?").get(id);
    if (!current || isDeleted(current)) return res.status(404).json({ error: "not_found" });

    const body = req.body || {};
    let name = current.name;
    let unit = current.unit;
    let role = current.role;
    let active = Number(current.active) ? 1 : 0;

    if (body.name !== undefined) {
      name = String(body.name).trim();
      if (!name) return res.status(400).json({ error: "missing_fields" });
    }
    if (body.unit !== undefined) {
      unit = body.unit == null || String(body.unit).trim() === "" ? null : String(body.unit).trim();
    }
    if (body.role !== undefined) {
      role = String(body.role);
      if (!["user", "admin"].includes(role)) return res.status(400).json({ error: "bad_role" });
    }
    if (body.active !== undefined) {
      active = parseActive(body.active, active);
    }

    if (wouldDropLastAdmin(current, role, active)) {
      return res.status(400).json({ error: "last_admin" });
    }

    db.prepare("UPDATE users SET name = ?, unit = ?, role = ?, active = ? WHERE id = ?")
      .run(name, unit, role, active, id);

    if (active === 0) kickUser(id);

    const updated = db.prepare(
      "SELECT id, name, email, locale, unit, role, active, last_seen FROM users WHERE id = ?"
    ).get(id);
    res.json(adminUserRow(updated));
  } catch (err) {
    console.error("admin patch", err);
    res.status(500).json({ error: "update_failed", message: String(err?.message || err) });
  }
});

app.post("/api/admin/users/:id/password", authMiddleware, requireAdmin, (req, res) => {
  try {
    const id = Number(req.params.id);
    const password = String(req.body?.password || "");
    if (password.length < 8) return res.status(400).json({ error: "password_short" });
    const current = db.prepare("SELECT id, deleted FROM users WHERE id = ?").get(id);
    if (!current || isDeleted(current)) return res.status(404).json({ error: "not_found" });
    db.prepare("UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ?").run(hashPassword(password), id);
    res.json({ ok: true });
  } catch (err) {
    console.error("admin password", err);
    res.status(500).json({ error: "password_failed", message: String(err?.message || err) });
  }
});

app.post("/api/admin/users/:id/avatar", authMiddleware, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (id !== Number(req.user.id)) return res.status(403).json({ error: "forbidden" });
  const current = db.prepare("SELECT id, deleted FROM users WHERE id = ?").get(id);
  if (!current || isDeleted(current)) return res.status(404).json({ error: "not_found" });
  avatarUpload.single("avatar")(req, res, (err) => {
    if (err) {
      if (err.code === "LIMIT_FILE_SIZE") {
        return res.status(413).json({ error: "file_too_large", message: "Avatar exceeds 2 MB limit" });
      }
      if (err.message === "avatar_type_not_allowed" || err.code === "avatar_type_not_allowed") {
        return res.status(400).json({ error: "avatar_type_not_allowed", message: "Use PNG, JPG, or WebP" });
      }
      return res.status(400).json({ error: err.message || "upload_failed" });
    }
    if (!req.file) return res.status(400).json({ error: "no_file" });
    try {
      saveUploadedAvatar(id, req.file, res);
    } catch (e) {
      console.error("admin avatar", e);
      res.status(500).json({ error: "avatar_failed", message: String(e?.message || e) });
    }
  });
});

app.delete("/api/admin/users/:id", authMiddleware, requireAdmin, (req, res) => {
  try {
    const id = Number(req.params.id);
    if (id === Number(req.user.id)) return res.status(400).json({ error: "cannot_delete_self" });
    const current = db.prepare("SELECT * FROM users WHERE id = ?").get(id);
    if (!current || isDeleted(current)) return res.status(404).json({ error: "not_found" });
    if (current.role === "admin" && Number(current.active) === 1 && countActiveAdmins() <= 1) {
      return res.status(400).json({ error: "last_admin" });
    }
    db.prepare(`
      UPDATE users
      SET deleted = 1, active = 0, name = ?, password_hash = ?
      WHERE id = ?
    `).run("کاربر حذف‌شده", hashPassword(crypto.randomBytes(18).toString("hex")), id);
    kickUser(id);
    res.json({ ok: true });
  } catch (err) {
    console.error("admin delete", err);
    res.status(500).json({ error: "delete_failed", message: String(err?.message || err) });
  }
});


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
    if (!/^cpgchat-\d{8}-\d{6}\.db$/i.test(name)) {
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

app.get("/api/conversations", authMiddleware, (req, res) => {
  const t0 = Date.now();
  try {
    try {
      ensureSavedMessages(req.user.id);
    } catch (err) {
      console.warn("ensureSavedMessages", err);
    }
    let shaped = listConversationsFast(req.user.id);
    // Only own Saved Messages (never another user's)
    shaped = shaped.filter((c) => {
      if (!c.is_saved && c.type !== "saved") return true;
      return Array.isArray(c.member_ids) && c.member_ids.length === 1 && Number(c.member_ids[0]) === Number(req.user.id);
    });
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
      const sa = (a.is_saved || a.type === "saved") ? 1 : 0;
      const sb = (b.is_saved || b.type === "saved") ? 1 : 0;
      if (sb !== sa) return sb - sa;
      const pin = (Number(b.pinned) ? 1 : 0) - (Number(a.pinned) ? 1 : 0);
      if (pin) return pin;
      return String(b.last_at || "").localeCompare(String(a.last_at || "")) || b.id - a.id;
    });
    const ms = Date.now() - t0;
    console.log(`[api/conversations] user=${req.user.id} n=${shaped.length} ${ms}ms`);
    res.json(shaped);
  } catch (err) {
    const ms = Date.now() - t0;
    console.error(`[api/conversations] user=${req.user.id} failed ${ms}ms`, err);
    res.status(500).json({ error: "conversations_failed", message: String(err?.message || err) });
  }
});

app.post("/api/conversations", authMiddleware, (req, res) => {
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
        const peerUser = db.prepare(
          "SELECT id, name, email, unit, last_seen, avatar_path FROM users WHERE id = ?"
        ).get(others[0]);
        // Lightweight shape — full shapeConversations was multi-RTT and caused mobile "Load failed".
        return res.json({
          id: existing,
          existing: true,
          conversation: shapeNewDm(row, req.user.id, peerUser, [Number(req.user.id), Number(others[0])])
        });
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
    let conversation;
    if (type === "dm") {
      const peerUser = db.prepare(
        "SELECT id, name, email, unit, last_seen, avatar_path FROM users WHERE id = ?"
      ).get(others[0]);
      conversation = shapeNewDm(row, req.user.id, peerUser, ids);
    } else {
      conversation = shapeConversations([row], req.user.id)[0];
    }
    notifyConversation(ids, row, `conv:${cid}`);
    res.status(201).json({ id: cid, conversation });
  } catch (err) {
    console.error("create conversation", err);
    res.status(500).json({ error: "create_failed", message: String(err?.message || err) });
  }
});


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
    const row = db.prepare("SELECT id, type, title, created_at, kind, unit_key, project_key FROM conversations WHERE id = ?").get(cid);
    res.json(shapeConversation(row, req.user.id));
  } catch (err) {
    console.error("prefs", err);
    res.status(500).json({ error: "prefs_failed", message: String(err?.message || err) });
  }
});

app.get("/api/conversations/:id/members", authMiddleware, (req, res) => {
  try {
    const cid = Number(req.params.id);
    if (!isMember(cid, req.user.id)) return res.status(403).json({ error: "forbidden" });
    const rows = db.prepare(`
      SELECT u.id, u.name, u.email, u.unit, u.role, u.avatar_path, u.last_seen, u.active
      FROM members m
      JOIN users u ON u.id = m.user_id
      WHERE m.conversation_id = ?
        AND IFNULL(u.deleted, 0) = 0
      ORDER BY lower(u.name) ASC, u.id ASC
    `).all(cid);
    res.json(rows.map((u) => publicUser(u)));
  } catch (err) {
    console.error("conversation members", err);
    res.status(500).json({ error: "members_failed", message: String(err?.message || err) });
  }
});


app.get("/api/conversations/:id/messages", authMiddleware, (req, res) => {
  const cid = Number(req.params.id);
  if (!isMember(cid, req.user.id)) return res.status(403).json({ error: "forbidden" });
  const q = String(req.query?.q || "").trim();
  let rows;
  if (q) {
    rows = db.prepare(`
      SELECT m.id, m.conversation_id, m.body, m.created_at, m.sender_id, m.deleted, m.reply_to_id, m.forwarded_from_id,
             m.mentions, m.link_preview, m.duration_sec, m.edited_at,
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
    return res.json(presentMessageList(rows, req.user.id, peerLast));
  }
  rows = db.prepare(`
    SELECT m.id, m.conversation_id, m.body, m.created_at, m.sender_id, m.deleted, m.reply_to_id, m.forwarded_from_id,
           m.mentions, m.link_preview, m.duration_sec, m.edited_at,
           u.name AS sender_name, u.avatar_path AS sender_avatar_path,
           m.file_id, f.name AS file_name, f.size AS file_size, f.mime AS file_mime
    FROM messages m
    JOIN users u ON u.id = m.sender_id
    LEFT JOIN files f ON f.id = m.file_id
    WHERE m.id IN (
      SELECT id FROM messages
      WHERE conversation_id = ?
      ORDER BY id DESC
      LIMIT 200
    )
    ORDER BY m.id ASC
  `).all(cid);
  const lastId = markConversationRead(cid, req.user.id);
  const peerLast = peerLastReadMessageId(cid, req.user.id);
  const payload = presentMessageList(rows, req.user.id, peerLast);
  res.json(payload);
  setImmediate(() => {
    try {
      emitConversationRead(cid, req.user.id, lastId);
      emitConversationRefresh(cid);
    } catch (err) {
      console.warn("messages side effects", err?.message || err);
    }
  });
});

app.post("/api/conversations/:id/messages", authMiddleware, async (req, res) => {
  try {
    const cid = Number(req.params.id);
    if (!isMember(cid, req.user.id)) return res.status(403).json({ error: "forbidden" });
    const body = String(req.body.body || "").trim();
    if (!body) return res.status(400).json({ error: "empty" });
    let replyToId = req.body.reply_to_id == null || req.body.reply_to_id === ""
      ? null
      : Number(req.body.reply_to_id);
    if (replyToId) {
      const reply = db.prepare(
        "SELECT id, conversation_id FROM messages WHERE id = ?"
      ).get(replyToId);
      if (!reply || Number(reply.conversation_id) !== cid) replyToId = null;
    }
    const mentionIds = resolveMentions(body, cid);
    const mentionsJson = mentionIds.length ? JSON.stringify(mentionIds) : null;
    let previewJson = null;
    if (extractUrls(body).length) {
      try {
        const preview = await fetchLinkPreview(body);
        if (preview) previewJson = JSON.stringify(preview);
      } catch (err) {
        console.warn("link preview", err?.message || err);
      }
    }
    const info = db.prepare(
      "INSERT INTO messages (conversation_id, sender_id, body, reply_to_id, mentions, link_preview) VALUES (?, ?, ?, ?, ?, ?)"
    ).run(cid, req.user.id, body, replyToId, mentionsJson, previewJson);
    const mid = Number(info.lastInsertRowid);
    markConversationRead(cid, req.user.id, mid);
    const msg = loadMessageRow(mid);
    res.status(201).json(presentMessage(msg, req.user.id));
    try { emitMessageNew(cid, mid, msg); } catch (err) { console.error("emit message", err); }
  } catch (err) {
    console.error("create message", err);
    res.status(500).json({ error: "create_failed", message: String(err?.message || err) });
  }
});

app.post("/api/conversations/:id/files", authMiddleware, (req, res) => {
  const cid = Number(req.params.id);
  if (!isMember(cid, req.user.id)) return res.status(403).json({ error: "forbidden" });
  upload.single("file")(req, res, (err) => {
    if (err) {
      if (err.code === "LIMIT_FILE_SIZE") {
        return res.status(413).json({ error: "file_too_large", message: "File exceeds 100 MB limit" });
      }
      if (err.message === "file_type_not_allowed" || err.code === "file_type_not_allowed") {
        return res.status(400).json({
          error: "file_type_not_allowed",
          message: "File type not allowed. Use PDF, Office (doc/docx/xls/xlsx/ppt/pptx), images, audio, video, or ZIP."
        });
      }
      return res.status(400).json({ error: err.message || "upload_failed", message: err.message || "upload_failed" });
    }
    if (!req.file) return res.status(400).json({ error: "no_file", message: "No file received" });
    if (!filesStorageReady()) {
      return res.status(503).json({ error: "files_storage_unconfigured", message: "File storage is not configured" });
    }
    storeConversationFile(req, res, cid).catch((e) => {
      console.error("store chat file", e?.message || e);
      if (!res.headersSent) res.status(502).json({ error: "upload_failed", message: "Could not store file" });
    });
  });
});

async function storeConversationFile(req, res, cid) {
  const original = decodeUtf8Filename(req.file.originalname);
  const storedName = original && !isMojibakeName(original) ? original : req.file.originalname;
  const clientUploadId = String(req.body?.client_upload_id || "").trim().slice(0, 80);
  let clientAborted = !!req.aborted;
  req.on("aborted", () => { clientAborted = true; });
  const fileInfo = db.prepare(
    "INSERT INTO files (owner_id, name, mime, size, path) VALUES (?, ?, ?, ?, ?)"
  ).run(req.user.id, storedName, req.file.mimetype, req.file.size, "pending");
  const fileId = Number(fileInfo.lastInsertRowid);
  const ghPath = githubPathFor(fileId, storedName);
  function cancelledNow() {
    return clientAborted || isUploadCancelled(req.user.id, clientUploadId);
  }
  if (cancelledNow()) {
    db.prepare("DELETE FROM files WHERE id = ?").run(fileId);
    if (!res.headersSent) res.status(400).json({ error: "cancelled" });
    return;
  }
  console.log("storeConversationFile start", {
    cid,
    fileId,
    size: req.file.size,
    mime: req.file.mimetype,
    name: storedName,
    githubPath: ghPath
  });
  try {
    const stored = await putGithubFile(ghPath, req.file.buffer);
    const ghParts = Number(stored?.parts) || 0;
    if (cancelledNow()) {
      db.prepare("UPDATE files SET path = ?, github_path = ?, github_parts = ? WHERE id = ?").run(ghPath, ghPath, ghParts, fileId);
      discardUploadedFile(fileId);
      if (!res.headersSent) res.status(400).json({ error: "cancelled" });
      return;
    }
    db.prepare("UPDATE files SET path = ?, github_path = ?, github_parts = ? WHERE id = ?").run(ghPath, ghPath, ghParts, fileId);
    writeFileCache(fileId, req.file.buffer);
    console.log("storeConversationFile ok", { fileId, size: req.file.size, githubPath: ghPath });
  } catch (err) {
    db.prepare("DELETE FROM files WHERE id = ?").run(fileId);
    const code = err?.code === "files_storage_unconfigured" ? 503 : err?.code === "LIMIT_FILE_SIZE" ? 413 : 502;
    console.error("storeConversationFile fail", { fileId, githubPath: ghPath, size: req.file.size, status: err?.status || "", message: err?.message || err });
    if (!res.headersSent) {
      res.status(code).json({
        error: code === 413 ? "file_too_large" : code === 503 ? "files_storage_unconfigured" : "upload_failed",
        message: code === 413 ? "File exceeds 100 MB limit" : "Could not store file"
      });
    }
    return;
  }
  if (cancelledNow()) {
    discardUploadedFile(fileId);
    if (!res.headersSent) res.status(400).json({ error: "cancelled" });
    return;
  }
  let durationSec = null;
  const durRaw = req.body?.duration_sec ?? req.body?.durationSec;
  if (durRaw != null && durRaw !== "") {
    const n = Number(durRaw);
    if (Number.isFinite(n) && n > 0 && n < 86400) durationSec = Math.round(n);
  }
  const msgInfo = db.prepare(
    "INSERT INTO messages (conversation_id, sender_id, body, file_id, duration_sec) VALUES (?, ?, ?, ?, ?)"
  ).run(cid, req.user.id, null, fileId, durationSec);
  const mid = Number(msgInfo.lastInsertRowid);
  rememberUploadMessage(req.user.id, clientUploadId, cid, mid);
  if (cancelledNow()) {
    hardRemoveUnsentMessage(mid, fileId);
    if (!res.headersSent) res.status(400).json({ error: "cancelled" });
    return;
  }
  markConversationRead(cid, req.user.id, mid);
  let rawRow = loadMessageRow(mid);
  if (!rawRow) {
    try { spawnSync("sleep", ["0.25"], { stdio: "ignore" }); } catch { /* */ }
    rawRow = loadMessageRow(mid);
  }
  if (cancelledNow() || Number(rawRow?.deleted) === 1) {
    if (rawRow && Number(rawRow.deleted) !== 1) hardRemoveUnsentMessage(mid, fileId);
    if (!res.headersSent) res.status(400).json({ error: "cancelled" });
    return;
  }
  const msg = presentMessage(rawRow, req.user.id);
  res.status(201).json(msg);
  if (cancelledNow()) {
    softDeleteMessage(rawRow);
    return;
  }
  // Emit immediately with the row we just wrote — peer should see file in ~1–2s.
  try { emitMessageNew(cid, mid, rawRow); } catch (err) { console.error("emit file message", err); }
}

app.delete("/api/conversations/:id/messages/:messageId", authMiddleware, (req, res) => {
  try {
    const cid = Number(req.params.id);
    const mid = Number(req.params.messageId);
    if (!isMember(cid, req.user.id)) return res.status(403).json({ error: "forbidden" });
    const msg = db.prepare("SELECT * FROM messages WHERE id = ? AND conversation_id = ?").get(mid, cid);
    if (!msg) return res.status(404).json({ error: "not_found" });
    if (Number(msg.deleted) === 1) return res.json({ ok: true, already: true });
    const deny = messageMutationGate(msg, req.user.id);
    if (deny) return res.status(deny.status).json(deny.body);
    res.json(softDeleteMessage(msg));
  } catch (err) {
    console.error("delete message", err);
    res.status(500).json({ error: "delete_failed", message: String(err?.message || err) });
  }
});

app.patch("/api/conversations/:id/messages/:messageId", authMiddleware, async (req, res) => {
  try {
    const cid = Number(req.params.id);
    const mid = Number(req.params.messageId);
    if (!isMember(cid, req.user.id)) return res.status(403).json({ error: "forbidden" });
    const msg = db.prepare("SELECT * FROM messages WHERE id = ? AND conversation_id = ?").get(mid, cid);
    if (!msg || Number(msg.deleted) === 1) return res.status(404).json({ error: "not_found" });
    if (msg.file_id != null) return res.status(400).json({ error: "not_text", message: "Only text messages can be edited" });
    const deny = messageMutationGate(msg, req.user.id);
    if (deny) return res.status(deny.status).json(deny.body);
    const body = String(req.body?.body || "").trim();
    if (!body) return res.status(400).json({ error: "empty" });
    const mentionIds = resolveMentions(body, cid);
    const mentionsJson = mentionIds.length ? JSON.stringify(mentionIds) : null;
    let previewJson = null;
    if (extractUrls(body).length) {
      try {
        const preview = await fetchLinkPreview(body);
        if (preview) previewJson = JSON.stringify(preview);
      } catch (err) {
        console.warn("link preview edit", err?.message || err);
      }
    }
    db.prepare(
      "UPDATE messages SET body = ?, mentions = ?, link_preview = ?, edited_at = datetime('now') WHERE id = ?"
    ).run(body, mentionsJson, previewJson, mid);
    const row = loadMessageRow(mid);
    if (io) {
      const members = new Set(memberIdsOf(cid));
      for (const socket of io.sockets.sockets.values()) {
        const uid = Number(socket.user?.id);
        if (!uid || !members.has(uid)) continue;
        socket.emit("message:edited", {
          conversationId: cid,
          message: presentMessage(row, uid)
        });
      }
    }
    emitConversationRefresh(cid);
    res.json(presentMessage(row, req.user.id));
  } catch (err) {
    console.error("edit message", err);
    res.status(500).json({ error: "edit_failed", message: String(err?.message || err) });
  }
});

app.post("/api/conversations/:id/uploads/cancel", authMiddleware, (req, res) => {
  try {
    const cid = Number(req.params.id);
    if (!isMember(cid, req.user.id)) return res.status(403).json({ error: "forbidden" });
    const token = String(req.body?.client_upload_id || "").trim().slice(0, 80);
    if (token) rememberCancelledUpload(req.user.id, token);
    const remembered = token ? uploadMessageIds.get(uploadTokenKey(req.user.id, token)) : null;
    const mid = Number(req.body?.message_id || remembered?.mid || 0);
    if (!mid) return res.json({ ok: true, pending: true });
    if (remembered && Number(remembered.cid) !== cid) return res.status(403).json({ error: "forbidden" });
    const msg = db.prepare("SELECT * FROM messages WHERE id = ? AND conversation_id = ?").get(mid, cid);
    if (!msg) return res.json({ ok: true, missing: true });
    if (Number(msg.deleted) === 1) return res.json({ ok: true, already: true });
    const deny = messageMutationGate(msg, req.user.id);
    if (deny) return res.status(deny.status).json(deny.body);
    res.json(softDeleteMessage(msg));
  } catch (err) {
    console.error("cancel upload", err);
    res.status(500).json({ error: "cancel_failed" });
  }
});

app.delete("/api/conversations/:id/membership", authMiddleware, (req, res) => {
  try {
    const cid = Number(req.params.id);
    if (!isMember(cid, req.user.id)) return res.status(403).json({ error: "forbidden" });
    const convRow = db.prepare("SELECT type FROM conversations WHERE id = ?").get(cid);
    const memN = db.prepare("SELECT COUNT(*) AS n FROM members WHERE conversation_id = ?").get(cid);
    const isSaved = convRow?.type === "saved" || (convRow?.type === "dm" && Number(memN?.n) === 1);
    if (isSaved) return res.status(400).json({ error: "cannot_leave_saved", message: "Cannot leave Saved Messages" });
    db.prepare("DELETE FROM members WHERE conversation_id = ? AND user_id = ?").run(cid, req.user.id);
    if (io) {
      for (const s of io.sockets.sockets.values()) {
        if (Number(s.user?.id) === Number(req.user.id)) s.leave(`conv:${cid}`);
      }
    }
    res.json({ ok: true });
  } catch (err) {
    console.error("leave conversation", err);
    res.status(500).json({ error: "leave_failed", message: String(err?.message || err) });
  }
});


app.post("/api/conversations/:id/read", authMiddleware, (req, res) => {
  try {
    const cid = Number(req.params.id);
    if (!isMember(cid, req.user.id)) return res.status(403).json({ error: "forbidden" });
    const upTo = req.body?.last_read_message_id == null
      ? null
      : Number(req.body.last_read_message_id);
    const lastId = markConversationRead(cid, req.user.id, upTo);
    emitConversationRead(cid, req.user.id, lastId);
    emitConversationRefresh(cid);
    res.json({ ok: true, unread_count: unreadCount(cid, req.user.id), last_read_message_id: lastId });
  } catch (err) {
    console.error("mark read", err);
    res.status(500).json({ error: "read_failed", message: String(err?.message || err) });
  }
});

app.post("/api/conversations/:id/messages/:messageId/read", authMiddleware, (req, res) => {
  try {
    const cid = Number(req.params.id);
    const mid = Number(req.params.messageId);
    if (!isMember(cid, req.user.id)) return res.status(403).json({ error: "forbidden" });
    const row = db.prepare(
      "SELECT id, conversation_id, sender_id FROM messages WHERE id = ? AND conversation_id = ?"
    ).get(mid, cid);
    if (!row) return res.status(404).json({ error: "not_found" });
    const lastId = markConversationRead(cid, req.user.id, mid);
    emitConversationRead(cid, req.user.id, lastId);
    emitConversationRefresh(cid);
    res.json({ ok: true, last_read_message_id: lastId });
  } catch (err) {
    console.error("message read/play", err);
    res.status(500).json({ error: "read_failed", message: String(err?.message || err) });
  }
});

app.post("/api/conversations/:id/messages/:messageId/forward", authMiddleware, (req, res) => {
  try {
    const srcCid = Number(req.params.id);
    const mid = Number(req.params.messageId);
    let targets = [];
    if (Array.isArray(req.body?.target_conversation_ids)) {
      targets = req.body.target_conversation_ids.map(Number).filter((n) => n > 0);
    } else if (req.body?.target_conversation_id != null) {
      targets = [Number(req.body.target_conversation_id)];
    }
    targets = [...new Set(targets)];
    if (!targets.length) return res.status(400).json({ error: "no_targets" });
    if (!isMember(srcCid, req.user.id)) return res.status(403).json({ error: "forbidden" });
    for (const tid of targets) {
      if (!isMember(tid, req.user.id)) return res.status(403).json({ error: "forbidden" });
    }
    const src = db.prepare(
      "SELECT * FROM messages WHERE id = ? AND conversation_id = ?"
    ).get(mid, srcCid);
    if (!src || Number(src.deleted) === 1) return res.status(404).json({ error: "not_found" });
    const body = src.body == null ? null : String(src.body);
    const fileId = src.file_id == null ? null : Number(src.file_id);
    const durationSec = src.duration_sec == null ? null : Number(src.duration_sec);
    const mentions = src.mentions == null ? null : String(src.mentions);
    const linkPreview = src.link_preview == null ? null : String(src.link_preview);
    if (!body && !fileId) return res.status(400).json({ error: "empty" });
    const created = [];
    for (const targetCid of targets) {
      // Debounce identical forward (same source → same chat by same user) within 20s — stops client re-tap loops.
      const recent = db.prepare(
        `SELECT id FROM messages
         WHERE conversation_id = ? AND sender_id = ? AND forwarded_from_id = ?
           AND created_at >= datetime('now', '-20 seconds')
         ORDER BY id DESC LIMIT 1`
      ).get(targetCid, req.user.id, mid);
      if (recent?.id) {
        created.push(presentMessage(loadMessageRow(recent.id), req.user.id));
        continue;
      }
      const info = db.prepare(
        "INSERT INTO messages (conversation_id, sender_id, body, file_id, forwarded_from_id, mentions, link_preview, duration_sec) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
      ).run(targetCid, req.user.id, body, fileId, mid, mentions, linkPreview, durationSec);
      const newId = Number(info.lastInsertRowid);
      markConversationRead(targetCid, req.user.id, newId);
      const row = loadMessageRow(newId);
      emitMessageNew(targetCid, newId, row);
      created.push(presentMessage(row || loadMessageRow(newId), req.user.id));
    }
    if (created.length === 1) return res.status(201).json(created[0]);
    res.status(201).json({ ok: true, count: created.length, messages: created });
  } catch (err) {
    console.error("forward message", err);
    res.status(500).json({ error: "forward_failed", message: String(err?.message || err) });
  }
});


app.post("/api/conversations/:id/messages/:messageId/reactions", authMiddleware, (req, res) => {
  try {
    const cid = Number(req.params.id);
    const mid = Number(req.params.messageId);
    if (!isMember(cid, req.user.id)) return res.status(403).json({ error: "forbidden" });
    const emoji = String(req.body?.emoji || "").trim();
    if (!emoji || emoji.length > 16) return res.status(400).json({ error: "bad_emoji" });
    const msg = db.prepare(
      "SELECT id, deleted FROM messages WHERE id = ? AND conversation_id = ?"
    ).get(mid, cid);
    if (!msg || Number(msg.deleted) === 1) return res.status(404).json({ error: "not_found" });
    const existing = db.prepare(
      "SELECT 1 AS ok FROM message_reactions WHERE message_id = ? AND user_id = ? AND emoji = ?"
    ).get(mid, req.user.id, emoji);
    if (existing) {
      db.prepare(
        "DELETE FROM message_reactions WHERE message_id = ? AND user_id = ? AND emoji = ?"
      ).run(mid, req.user.id, emoji);
    } else {
      db.prepare(
        "INSERT INTO message_reactions (message_id, user_id, emoji) VALUES (?, ?, ?)"
      ).run(mid, req.user.id, emoji);
    }
    const reactions = getReactions(mid, req.user.id);
    emitReactionUpdate(cid, mid);
    res.json({ ok: true, reactions });
  } catch (err) {
    console.error("reaction", err);
    res.status(500).json({ error: "reaction_failed", message: String(err?.message || err) });
  }
});

app.get("/api/files", authMiddleware, (req, res) => {
  try {
    const uid = Number(req.user.id);
    const rows = db.prepare(`
      SELECT f.id, f.name, f.mime, f.size, f.created_at,
             m.conversation_id AS conversation_id,
             c.type AS conversation_type, c.title AS conversation_title,
             peer.id AS peer_id, peer.name AS peer_name
      FROM files f
      JOIN messages m ON m.file_id = f.id AND IFNULL(m.deleted, 0) = 0
      JOIN members mem ON mem.conversation_id = m.conversation_id AND mem.user_id = ?
      JOIN conversations c ON c.id = m.conversation_id
      LEFT JOIN members mem2 ON mem2.conversation_id = c.id AND mem2.user_id != ? AND c.type = 'dm'
      LEFT JOIN users peer ON peer.id = mem2.user_id
      ORDER BY f.created_at DESC, f.id DESC
      LIMIT 200
    `).all(uid, uid);
    const seen = new Set();
    const out = [];
    for (const r of rows) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      out.push({
        id: r.id,
        name: displayFileName(r.name, r.mime, r.size),
        mime: r.mime,
        size: r.size,
        kind: fileKind(r.mime, r.name),
        created_at: r.created_at,
        conversation_id: r.conversation_id,
        conversation_title: r.conversation_type === "dm"
          ? (r.peer_name || r.conversation_title || "")
          : (r.conversation_title || ""),
        conversation_type: r.conversation_type
      });
    }
    res.json(out);
  } catch (err) {
    console.error("list files", err);
    res.status(500).json({ error: "list_failed", message: String(err?.message || err) });
  }
});

app.get("/api/files/:id", authMiddleware, (req, res) => {
  const file = db.prepare("SELECT * FROM files WHERE id = ?").get(Number(req.params.id));
  if (!file) return res.status(404).end();
  const member = db.prepare(`
    SELECT 1 AS ok FROM messages m
    JOIN members mem ON mem.conversation_id = m.conversation_id
    WHERE m.file_id = ? AND mem.user_id = ?
    LIMIT 1
  `).get(file.id, req.user.id);
  const allowed = !!member || Number(file.owner_id) === Number(req.user.id) || req.user.role === "admin";
  if (!allowed) return res.status(403).json({ error: "forbidden" });
  const gh = file.github_path || (String(file.path || "").startsWith("uploads/") ? file.path : "");
  if (gh) {
    if (!/^uploads\/\d{4}\/\d{2}\/[A-Za-z0-9._-]+$/.test(gh)) return res.status(404).json({ error: "file_missing" });
    serveStoredFile(req, res, file, gh).catch((err) => {
      console.error("file download", file.id, err?.status || err?.cause?.code || "", err?.message || err);
      if (res.headersSent) return;
      if (err?.status === 404) return res.status(404).json({ error: "file_missing" });
      res.status(503).json({ error: "storage_unavailable" });
    });
    return;
  }
  const full = path.join(UPLOAD_DIR, file.path || "");
  if (!file.path || file.path.includes("..") || !fs.existsSync(full)) return res.status(404).json({ error: "file_missing" });
  const downloadName = displayFileName(file.name, file.mime, file.size);
  res.download(full, downloadName);
});

const fileFills = new Map();
async function ensureCachedFile(file, ghPath) {
  const dest = cachePathFor(file.id);
  if (fs.existsSync(dest)) return dest;
  if (!fileFills.has(file.id)) {
    fileFills.set(file.id, readGithubFile(ghPath, { parts: file.github_parts })
      .then((buf) => { writeFileCache(file.id, buf); return dest; })
      .finally(() => fileFills.delete(file.id)));
  }
  return fileFills.get(file.id);
}

async function serveStoredFile(req, res, file, ghPath) {
  const full = await ensureCachedFile(file, ghPath);
  const downloadName = displayFileName(file.name, file.mime, file.size);
  const mime = file.mime || "application/octet-stream";
  const inline = /^(image|audio|video)\//.test(mime);
  const fallback = String(downloadName || "file").replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_") || "file";
  const star = encodeURIComponent(downloadName || "file");
  await new Promise((resolve, reject) => {
    res.sendFile(full, {
      headers: {
        "Content-Type": mime,
        "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${fallback}"; filename*=UTF-8''${star}`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff"
      },
      acceptRanges: true,
      lastModified: false,
      etag: false
    }, (err) => (err && !res.headersSent ? reject(err) : resolve()));
  });
}

async function streamGithubFile(res, file, ghPath) {
  const upstream = await openGithubFile(ghPath);
  const downloadName = displayFileName(file.name, file.mime, file.size);
  const mime = file.mime || "application/octet-stream";
  const inline = /^(image|audio|video)\//.test(mime);
  const fallback = String(downloadName || "file").replace(/[^\x20-\x7E]/g, "_").replace(/["\\]/g, "_") || "file";
  const star = encodeURIComponent(downloadName || "file");
  res.status(200);
  res.setHeader("Content-Type", mime);
  res.setHeader("Content-Disposition", `${inline ? "inline" : "attachment"}; filename="${fallback}"; filename*=UTF-8''${star}`);
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  const len = upstream.headers.get("content-length");
  if (len) res.setHeader("Content-Length", len);
  if (!upstream.body) {
    res.end();
    return;
  }
  const { Readable } = await import("node:stream");
  const stream = Readable.fromWeb(upstream.body);
  stream.on("error", () => {
    if (!res.headersSent) res.status(502).end();
    else res.destroy();
  });
  res.on("close", () => stream.destroy());
  stream.pipe(res);
}

app.get("/api/call-logs", authMiddleware, (req, res) => {
  try {
    const uid = Number(req.user.id);
    const rows = db.prepare(`
      SELECT cl.*, u.name AS peer_name, u.email AS peer_email
      FROM call_logs cl
      JOIN users u ON u.id = cl.peer_id
      WHERE cl.user_id = ?
      ORDER BY cl.started_at DESC, cl.id DESC
      LIMIT 100
    `).all(uid);
    res.json(rows);
  } catch (err) {
    console.error("call-logs list", err);
    res.status(500).json({ error: "list_failed" });
  }
});

app.post("/api/call-logs", authMiddleware, (req, res) => {
  try {
    const peerId = Number(req.body.peer_id);
    const conversationId = req.body.conversation_id != null ? Number(req.body.conversation_id) : null;
    const isGroup = String(req.body.status || "").startsWith("group") || !!req.body.mode && req.body.mode === "group";
    if (!peerId || peerId === Number(req.user.id)) {
      // Group calls may lack a single peer — require conversation_id then pick self-safe peer or skip peer check
      if (!(isGroup && conversationId)) return res.status(400).json({ error: "bad_peer" });
    }
    if (peerId && peerId !== Number(req.user.id)) {
      const peer = db.prepare("SELECT id FROM users WHERE id = ? AND IFNULL(deleted,0)=0").get(peerId);
      if (!peer) return res.status(404).json({ error: "not_found" });
    }
    const video = req.body.video ? 1 : 0;
    const direction = req.body.direction === "in" ? "in" : "out";
    const duration = Math.max(0, Number(req.body.duration_sec) || 0);
    const status = String(req.body.status || "ended").slice(0, 32);
    const startedAt = req.body.started_at || null;
    // For group without peer, store peer_id as self is invalid FK-wise; require a real peer id from client when possible
    let storePeer = peerId;
    if (!storePeer || storePeer === Number(req.user.id)) {
      if (conversationId) {
        const other = db.prepare(
          "SELECT user_id FROM members WHERE conversation_id = ? AND user_id != ? LIMIT 1"
        ).get(conversationId, req.user.id);
        storePeer = other ? Number(other.user_id) : null;
      }
    }
    if (!storePeer) return res.status(400).json({ error: "bad_peer" });
    const info = db.prepare(`
      INSERT INTO call_logs (user_id, peer_id, video, direction, started_at, duration_sec, status, conversation_id)
      VALUES (?, ?, ?, ?, COALESCE(?, datetime('now')), ?, ?, ?)
    `).run(req.user.id, storePeer, video, direction, startedAt, duration, status, conversationId);
    res.status(201).json({ id: Number(info.lastInsertRowid), ok: true });
  } catch (err) {
    console.error("call-logs create", err);
    res.status(500).json({ error: "create_failed" });
  }
});

let meteredIceCache = { at: 0, servers: null };

async function fetchMeteredIceServers() {
  const app = String(process.env.METERED_APP_NAME || "").trim();
  const apiKey = String(process.env.METERED_TURN_API_KEY || "").trim();
  if (!app || !apiKey) return null;
  const now = Date.now();
  if (meteredIceCache.servers && now - meteredIceCache.at < 5 * 60 * 1000) {
    return meteredIceCache.servers;
  }
  const url = `https://${app}.metered.live/api/v1/turn/credentials?apiKey=${encodeURIComponent(apiKey)}`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`metered_ice_http_${r.status}`);
  const servers = await r.json();
  if (!Array.isArray(servers) || servers.length < 1) throw new Error("metered_ice_empty");
  meteredIceCache = { at: now, servers };
  return servers;
}

function buildStaticIceServers() {
  const iceServers = [
    { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }
  ];
  const turnRaw = String(process.env.TURN_URLS || process.env.TURN_URL || "").trim();
  const urls = turnRaw.split(",").map((s) => s.trim()).filter(Boolean);
  if (urls.length) {
    iceServers.push({
      urls,
      username: process.env.TURN_USER || "",
      credential: process.env.TURN_PASS || ""
    });
  }
  return { iceServers, turn: urls.length > 0, provider: urls.length ? "env" : "stun-only" };
}

async function buildIceServers() {
  try {
    const metered = await fetchMeteredIceServers();
    if (metered) {
      const iceServers = [
        { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
        ...metered
      ];
      return { iceServers, turn: true, provider: "metered" };
    }
  } catch (err) {
    console.error("metered ice", err?.message || err);
  }
  return buildStaticIceServers();
}

app.get("/api/call/ice", authMiddleware, async (_req, res) => {
  try {
    res.json(await buildIceServers());
  } catch (err) {
    console.error("ice", err);
    res.status(500).json({ error: "ice_failed" });
  }
});

app.use((err, _req, res, _next) => {
  if (err?.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({ error: "file_too_large", message: "file too large" });
  }
  if (err?.code === "file_type_not_allowed") {
    return res.status(400).json({ error: "file_type_not_allowed", message: err.message, mime: err.mime || "" });
  }
  const status = Number(err.status || err.statusCode || 500) || 500;
  if (status >= 500) console.error("unhandled", err);
  res.status(status).json({
    error: status >= 500 ? "server_error" : "bad_request",
    message: String(err?.message || err)
  });
});

const server = http.createServer(app);
io = new Server(server, {
  cors: corsOptions,
  maxHttpBufferSize: 2e6
});

io.use((socket, next) => {
  try {
    const token = socket.handshake.auth?.token;
    socket.user = verifyToken(token);
    const row = db.prepare("SELECT active, deleted FROM users WHERE id = ?").get(socket.user.id);
    if (!row || !Number(row.active) || isDeleted(row)) return next(new Error("inactive"));
    next();
  } catch {
    next(new Error("unauthorized"));
  }
});

/** @type {Map<number, Set<number>>} conversationId -> userIds in group call */
const gcallRooms = new Map();
const GCALL_MAX = 8;

function emitToUser(userId, event, payload) {
  if (!io) return false;
  const id = Number(userId);
  if (!id) return false;
  io.to(`user:${id}`).emit(event, payload);
  // Also fan-out by scan as belt-and-suspenders (multi-tab / race on join)
  let found = online.has(id);
  for (const s of io.sockets.sockets.values()) {
    if (Number(s.user?.id) === id) {
      s.emit(event, payload);
      found = true;
    }
  }
  return found;
}

/** @type {Map<number, { from: number, name: string, video: boolean, sdp: any, conversationId: number|null, at: number }>} */
const pendingCalls = new Map();
const PENDING_CALL_TTL_MS = 90_000;

function clearPendingCall(toUserId, fromUserId) {
  const to = Number(toUserId);
  const pending = pendingCalls.get(to);
  if (!pending) return;
  if (fromUserId != null && Number(pending.from) !== Number(fromUserId)) return;
  pendingCalls.delete(to);
}

function storePendingCall(to, payload) {
  const id = Number(to);
  if (!id) return;
  const prev = pendingCalls.get(id) || {};
  pendingCalls.set(id, {
    from: Number(payload.from),
    name: String(payload.name || prev.name || ""),
    video: !!(payload.video ?? prev.video),
    sdp: payload.sdp !== undefined ? payload.sdp : prev.sdp,
    conversationId: payload.conversationId != null ? Number(payload.conversationId) : (prev.conversationId ?? null),
    at: Date.now()
  });
}

function prunePendingCalls() {
  const now = Date.now();
  for (const [id, row] of pendingCalls.entries()) {
    if (!row || now - Number(row.at || 0) > PENDING_CALL_TTL_MS) pendingCalls.delete(id);
  }
}

const callPushSentAt = new Map(); // `${to}:${from}` -> ts

function pushNotifyForCall(toUserId, { from, name, video, conversationId }) {
  if (!isPushConfigured()) return;
  const prefs = getNotifPrefs(toUserId);
  if (!prefs.calls) return;
  const key = `${Number(toUserId)}:${Number(from)}`;
  const now = Date.now();
  const prev = Number(callPushSentAt.get(key) || 0);
  if (now - prev < 8000) return;
  callPushSentAt.set(key, now);
  const caller = String(name || "CPGChat");
  const title = video ? "تماس تصویری" : "تماس صوتی";
  const body = `${caller} ${video ? "تماس تصویری" : "تماس صوتی"}…`;
  notifyUser(toUserId, {
    title,
    body,
    conversationId: conversationId != null ? Number(conversationId) : null,
    unread: 1,
    type: "call",
    tag: `call-${Number(from)}`,
    from: Number(from),
    video: !!video
  }).catch((err) => console.warn("notifyUser call", err?.message || err));
}

function replayPendingCall(socket, userId) {
  prunePendingCalls();
  const pending = pendingCalls.get(Number(userId));
  if (!pending) return;
  if (Date.now() - Number(pending.at || 0) > PENDING_CALL_TTL_MS) {
    pendingCalls.delete(Number(userId));
    return;
  }
  socket.emit("call:ring", {
    from: pending.from,
    name: pending.name,
    video: !!pending.video,
    conversationId: pending.conversationId
  });
  if (pending.sdp) {
    socket.emit("call:offer", {
      from: pending.from,
      name: pending.name,
      video: !!pending.video,
      sdp: pending.sdp
    });
  }
}

io.on("connection", (socket) => {
  const uid = Number(socket.user.id);
  socket.join(`user:${uid}`);
  online.set(uid, (online.get(uid) || 0) + 1);
  socket.emit("presence:snapshot", { userIds: [...online.keys()] });
  io.emit("presence", { userId: uid, online: true });
  try { replayPendingCall(socket, uid); } catch (err) { console.warn("replayPendingCall", err?.message || err); }

  socket.on("presence:request", () => {
    socket.emit("presence:snapshot", { userIds: [...online.keys()] });
  });

  const rooms = db.prepare("SELECT conversation_id FROM members WHERE user_id = ?").all(uid);
  for (const r of rooms) socket.join(`conv:${r.conversation_id}`);

  socket.on("message:played", (payload) => {
    try {
      const cid = Number(payload?.conversationId);
      const mid = Number(payload?.messageId);
      if (!cid || !mid || !isMember(cid, uid)) return;
      const row = db.prepare(
        "SELECT id FROM messages WHERE id = ? AND conversation_id = ?"
      ).get(mid, cid);
      if (!row) return;
      const lastId = markConversationRead(cid, uid, mid);
      emitConversationRead(cid, uid, lastId);
      emitConversationRefresh(cid);
    } catch (err) {
      console.error("message:played", err);
    }
  });

  socket.on("typing", (payload) => {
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
  });

  socket.on("call:ring", (p) => {
    const to = Number(p?.to);
    if (!to || to === uid) return;
    const me = db.prepare("SELECT name FROM users WHERE id = ?").get(uid);
    const video = !!p?.video;
    const conversationId = findExistingDm(uid, to);
    const payload = {
      from: uid,
      name: me?.name || "",
      video,
      conversationId
    };
    storePendingCall(to, { ...payload, sdp: null });
    emitToUser(to, "call:ring", payload);
    // Always push as backup (backgrounded PWA / suspended socket in Iran)
    pushNotifyForCall(to, payload);
  });
  socket.on("call:offer", (p) => {
    const to = Number(p?.to);
    if (!to || to === uid) return;
    const me = db.prepare("SELECT name FROM users WHERE id = ?").get(uid);
    const video = !!p.video;
    const conversationId = findExistingDm(uid, to);
    const payload = {
      from: uid,
      name: me?.name || "",
      video,
      sdp: p.sdp
    };
    const prior = pendingCalls.get(to);
    const alreadyRang = prior && Number(prior.from) === uid && (Date.now() - Number(prior.at || 0) < 60_000);
    storePendingCall(to, { ...payload, conversationId });
    const ok = emitToUser(to, "call:offer", payload);
    // Push only if caller skipped call:ring (same notification tag would renotify otherwise)
    if (!p?.renegotiate && !alreadyRang) {
      pushNotifyForCall(to, { from: uid, name: me?.name || "", video, conversationId });
    }
    // Only unavailable when neither socket peer nor push/pending can deliver
    if (!ok && !isPushConfigured()) socket.emit("call:unavailable", { to });
  });
  socket.on("call:answer", (p) => {
    const to = Number(p?.to);
    if (!to) return;
    clearPendingCall(uid, to);
    clearPendingCall(to, uid);
    emitToUser(to, "call:answer", { from: uid, sdp: p.sdp });
  });
  socket.on("call:ice", (p) => {
    const to = Number(p?.to);
    if (!to) return;
    emitToUser(to, "call:ice", { from: uid, candidate: p.candidate });
  });
  socket.on("call:pcm", (p) => {
    const to = Number(p?.to);
    if (!to || typeof p.pcm !== "string" || p.pcm.length > 200000) return;
    emitToUser(to, "call:pcm", { from: uid, pcm: p.pcm, rate: Number(p.rate) || 16000 });
  });
  socket.on("call:frame", (p) => {
    const to = Number(p?.to);
    if (!to || typeof p.jpeg !== "string" || p.jpeg.length > 500000) return;
    emitToUser(to, "call:frame", { from: uid, jpeg: p.jpeg });
  });
  socket.on("call:hangup", (p) => {
    const to = Number(p?.to);
    if (!to) return;
    clearPendingCall(to, uid);
    clearPendingCall(uid, to);
    emitToUser(to, "call:hangup", { from: uid, reason: p.reason || "hangup" });
  });
  socket.on("call:reject", (p) => {
    const to = Number(p?.to);
    if (!to) return;
    clearPendingCall(uid, to);
    clearPendingCall(to, uid);
    emitToUser(to, "call:hangup", { from: uid, reason: "reject" });
  });

  // ——— Phase D: mesh group calls ———
  function leaveGcallRoom(convId, reason) {
    const cid = Number(convId);
    if (!cid) return;
    const room = gcallRooms.get(cid);
    if (!room || !room.has(uid)) return;
    room.delete(uid);
    socket.leave(`gcall:${cid}`);
    socket.to(`gcall:${cid}`).emit("gcall:peer-left", { conversationId: cid, id: uid, reason: reason || "leave" });
    if (room.size === 0) {
      gcallRooms.delete(cid);
      // notify conversation members so UI can clear "call active"
      socket.to(`conv:${cid}`).emit("gcall:ended", { conversationId: cid });
      emitToUser(uid, "gcall:ended", { conversationId: cid });
    }
  }

  socket.on("gcall:join", (p) => {
    try {
      const cid = Number(p?.conversationId);
      if (!cid || !isMember(cid, uid)) {
        socket.emit("gcall:peers", { conversationId: cid || 0, error: "forbidden", message: "Not a member" });
        return;
      }
      let room = gcallRooms.get(cid);
      if (!room) {
        room = new Set();
        gcallRooms.set(cid, room);
      }
      if (!room.has(uid) && room.size >= GCALL_MAX) {
        socket.emit("gcall:full", { conversationId: cid });
        socket.emit("gcall:peers", { conversationId: cid, error: "full", peers: [] });
        return;
      }
      const peers = [];
      for (const peerId of room) {
        if (peerId === uid) continue;
        const u = db.prepare("SELECT id, name FROM users WHERE id = ?").get(peerId);
        if (u) peers.push({ id: Number(u.id), name: u.name || "" });
      }
      room.add(uid);
      socket.join(`gcall:${cid}`);
      const me = db.prepare("SELECT name FROM users WHERE id = ?").get(uid);
      const video = !!p?.video;
      socket.emit("gcall:peers", { conversationId: cid, peers, video });
      socket.to(`gcall:${cid}`).emit("gcall:peer-joined", {
        conversationId: cid,
        id: uid,
        name: me?.name || "",
        video
      });
    } catch (err) {
      console.error("gcall:join", err);
    }
  });

  socket.on("gcall:leave", (p) => {
    leaveGcallRoom(p?.conversationId, "leave");
  });

  socket.on("gcall:signal", (p) => {
    try {
      const cid = Number(p?.conversationId);
      const to = Number(p?.to);
      if (!cid || !to || to === uid) return;
      const room = gcallRooms.get(cid);
      if (!room || !room.has(uid) || !room.has(to)) return;
      const type = String(p?.type || "");
      if (!["offer", "answer", "ice"].includes(type)) return;
      emitToUser(to, "gcall:signal", {
        conversationId: cid,
        from: uid,
        type,
        sdp: p.sdp,
        candidate: p.candidate
      });
    } catch (err) {
      console.error("gcall:signal", err);
    }
  });

  socket.on("gcall:invite", (p) => {
    try {
      const cid = Number(p?.conversationId);
      if (!cid || !isMember(cid, uid)) return;
      const room = gcallRooms.get(cid) || new Set();
      const me = db.prepare("SELECT name FROM users WHERE id = ?").get(uid);
      const conv = db.prepare("SELECT title, type FROM conversations WHERE id = ?").get(cid);
      const members = db.prepare("SELECT user_id FROM members WHERE conversation_id = ?").all(cid);
      for (const m of members) {
        const mid = Number(m.user_id);
        if (mid === uid) continue;
        if (room.has(mid)) continue;
        emitToUser(mid, "gcall:invite", {
          conversationId: cid,
          from: uid,
          name: me?.name || "",
          title: conv?.title || "",
          video: !!p?.video
        });
        pushNotifyForCall(mid, {
          from: uid,
          name: me?.name || conv?.title || "",
          video: !!p?.video,
          conversationId: cid
        });
      }
    } catch (err) {
      console.error("gcall:invite", err);
    }
  });

  socket.on("disconnect", () => {
    // Leave any group calls this socket was in
    for (const [cid, room] of [...gcallRooms.entries()]) {
      if (room.has(uid)) leaveGcallRoom(cid, "disconnect");
    }
    const n = (online.get(uid) || 1) - 1;
    if (n <= 0) {
      online.delete(uid);
      io.emit("presence", { userId: uid, online: false });
    } else online.set(uid, n);
  });
});

server.listen(PORT, HOST, () => {
  console.log(`CPGChat API http://localhost:${PORT}`);
  console.log(`db ${paths.dbPath}`);
});
