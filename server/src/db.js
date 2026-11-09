/**
 * CPGChat DB layer.
 *
 * Default: local sql.js file SQLite (unchanged for local/dev).
 * When CLOUDFLARE_ACCOUNT_ID + CLOUDFLARE_API_TOKEN are set, use Cloudflare D1
 * HTTP API via a sync curl client (see db-d1.js). Optional D1_DATABASE_ID
 * (default 4a3c947d-128b-40bb-b26e-72051b622ed8).
 *
 * Interface stays sync: db.prepare().get/all/run, db.exec, db.pragma.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import initSqlJs from "sql.js";
import { createD1Db, DEFAULT_D1_DATABASE_ID } from "./db-d1.js";

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "../..");

const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
const apiToken = process.env.CLOUDFLARE_API_TOKEN;
const useD1 = Boolean(accountId && apiToken);
const d1DatabaseId = process.env.D1_DATABASE_ID || DEFAULT_D1_DATABASE_ID;

/** @type {{ prepare: Function, exec: Function, pragma: Function }} */
let db;
/** @type {string} */
let dbPath;
/** @type {() => string} */
let flushDbImpl;

if (useD1) {
  const d1 = createD1Db({
    accountId,
    apiToken,
    databaseId: d1DatabaseId
  });
  db = d1.db;
  dbPath = d1.dbPath; // e.g. d1:<uuid>
  flushDbImpl = d1.flushDb;
  console.log(`[CPGChat] Using Cloudflare D1 (${dbPath})`);
} else {
  dbPath =
    process.env.DB_PATH ||
    (fs.existsSync("/var/data")
      ? path.join("/var/data", "cpgchat.db")
      : path.join(rootDir, "data", "cpgchat.db"));
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const SQL = await initSqlJs({
    locateFile: (file) => path.join(path.dirname(require.resolve("sql.js")), file)
  });

  const raw = fs.existsSync(dbPath)
    ? new SQL.Database(fs.readFileSync(dbPath))
    : new SQL.Database();

  function persist() {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    fs.writeFileSync(dbPath, Buffer.from(raw.export()));
  }

  function toNumber(v) {
    if (typeof v === "bigint") return Number(v);
    return v;
  }

  function coerceValue(v) {
    if (typeof v === "bigint") return Number(v);
    return v;
  }

  function coerceRow(row) {
    if (!row) return undefined;
    const out = {};
    for (const [k, v] of Object.entries(row)) out[k] = coerceValue(v);
    return out;
  }

  function sanitizeBindValue(v) {
    if (v === undefined) return null;
    if (typeof v === "bigint") return Number(v);
    if (typeof v === "boolean") return v ? 1 : 0;
    return v;
  }

  /** Positional `?` via .get(a, b) or .get([a, b]); named `@name` / `:name` / `$name` via object. */
  function normalizeParams(args) {
    if (!args.length) return null;
    if (args.length === 1 && Array.isArray(args[0])) {
      return args[0].map(sanitizeBindValue);
    }
    const first = args[0];
    if (
      first &&
      typeof first === "object" &&
      !Array.isArray(first) &&
      !(first instanceof Date) &&
      !Buffer.isBuffer(first)
    ) {
      const mapped = {};
      for (const [k, v] of Object.entries(first)) {
        const key = /^[@:$]/.test(k) ? k : `@${k}`;
        mapped[key] = sanitizeBindValue(v);
      }
      return mapped;
    }
    return args.map(sanitizeBindValue);
  }

  function bindStmt(stmt, params) {
    if (params == null) return;
    if (Array.isArray(params)) {
      if (params.length) stmt.bind(params);
      return;
    }
    if (Object.keys(params).length) stmt.bind(params);
  }

  function scalar(sql) {
    const result = raw.exec(sql);
    const v = result[0]?.values?.[0]?.[0];
    return toNumber(v ?? 0);
  }

  function prepare(sql) {
    return {
      get(...args) {
        const stmt = raw.prepare(sql);
        try {
          bindStmt(stmt, normalizeParams(args));
          return stmt.step() ? coerceRow(stmt.getAsObject()) : undefined;
        } finally {
          stmt.free();
        }
      },
      all(...args) {
        const stmt = raw.prepare(sql);
        try {
          bindStmt(stmt, normalizeParams(args));
          const rows = [];
          while (stmt.step()) rows.push(coerceRow(stmt.getAsObject()));
          return rows;
        } finally {
          stmt.free();
        }
      },
      run(...args) {
        const stmt = raw.prepare(sql);
        try {
          bindStmt(stmt, normalizeParams(args));
          stmt.step();
        } finally {
          stmt.free();
        }
        const lastInsertRowid = Number(scalar("SELECT last_insert_rowid()"));
        const changes = Number(scalar("SELECT changes()"));
        persist();
        return { lastInsertRowid, changes };
      }
    };
  }

  db = {
    prepare,
    batch(statements) {
      return (statements || []).map((s) => {
        const results = prepare(s.sql).all(...(s.params || []));
        return { results, meta: {} };
      });
    },
    exec(sql) {
      raw.exec(sql);
      persist();
    },
    pragma() {}
  };

  flushDbImpl = () => {
    persist();
    return dbPath;
  };
}

export { db };
export const paths = { dbPath, rootDir };
export function flushDb() {
  return flushDbImpl();
}

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  locale TEXT NOT NULL DEFAULT 'fa',
  unit TEXT,
  role TEXT NOT NULL DEFAULT 'user',
  active INTEGER NOT NULL DEFAULT 1,
  last_seen TEXT,
  external_dn TEXT
);
CREATE TABLE IF NOT EXISTS conversations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL CHECK (type IN ('dm','group','saved')),
  title TEXT,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS members (
  conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (conversation_id, user_id)
);
CREATE TABLE IF NOT EXISTS files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER NOT NULL REFERENCES users(id),
  name TEXT NOT NULL,
  mime TEXT,
  size INTEGER NOT NULL,
  path TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id INTEGER NOT NULL REFERENCES users(id),
  body TEXT,
  file_id INTEGER REFERENCES files(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

function tableColumns(table) {
  try {
    return db.prepare(`PRAGMA table_info(${table})`).all().map((r) => r.name);
  } catch {
    return [];
  }
}

try {
  if (!tableColumns("users").includes("deleted")) {
    db.exec("ALTER TABLE users ADD COLUMN deleted INTEGER NOT NULL DEFAULT 0");
  }
} catch (err) {
  const msg = String(err?.message || err);
  if (!/duplicate column/i.test(msg)) console.warn("migrate deleted:", msg);
}

try {
  if (!tableColumns("users").includes("must_change_password")) {
    db.exec("ALTER TABLE users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0");
  }
} catch (err) {
  const msg = String(err?.message || err);
  if (!/duplicate column/i.test(msg)) console.warn("migrate users.must_change_password:", msg);
}

try {
  if (!tableColumns("files").includes("github_path")) {
    db.exec("ALTER TABLE files ADD COLUMN github_path TEXT");
  }
} catch (err) {
  const msg = String(err?.message || err);
  if (!/duplicate column/i.test(msg)) console.warn("migrate files.github_path:", msg);
}
try {
  // >0 when a large file is stored in the files repo as N parts (<path>.part0 … partN-1).
  if (!tableColumns("files").includes("github_parts")) {
    db.exec("ALTER TABLE files ADD COLUMN github_parts INTEGER NOT NULL DEFAULT 0");
  }
} catch (err) {
  const msg = String(err?.message || err);
  if (!/duplicate column/i.test(msg)) console.warn("migrate files.github_parts:", msg);
}
try {
  if (!tableColumns("messages").includes("deleted")) {
    db.exec("ALTER TABLE messages ADD COLUMN deleted INTEGER NOT NULL DEFAULT 0");
  }
} catch (err) {
  const msg = String(err?.message || err);
  if (!/duplicate column/i.test(msg)) console.warn("migrate messages.deleted:", msg);
}

try {
  if (!tableColumns("messages").includes("reply_to_id")) {
    db.exec("ALTER TABLE messages ADD COLUMN reply_to_id INTEGER");
  }
} catch (err) {
  const msg = String(err?.message || err);
  if (!/duplicate column/i.test(msg)) console.warn("migrate messages.reply_to_id:", msg);
}

try {
  if (!tableColumns("messages").includes("forwarded_from_id")) {
    db.exec("ALTER TABLE messages ADD COLUMN forwarded_from_id INTEGER");
  }
} catch (err) {
  const msg = String(err?.message || err);
  if (!/duplicate column/i.test(msg)) console.warn("migrate messages.forwarded_from_id:", msg);
}

try {
  if (!tableColumns("users").includes("avatar_path")) {
    db.exec("ALTER TABLE users ADD COLUMN avatar_path TEXT");
  }
} catch (err) {
  const msg = String(err?.message || err);
  if (!/duplicate column/i.test(msg)) console.warn("migrate users.avatar_path:", msg);
}

try {
  const ddl = db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'conversations'").get();
  const sql = String(ddl?.sql || "");
  if (sql && !sql.includes("'saved'")) {
    db.exec(`
CREATE TABLE conversations__mig (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL CHECK (type IN ('dm','group','saved')),
  title TEXT,
  created_by INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT INTO conversations__mig (id, type, title, created_by, created_at)
  SELECT id, type, title, created_by, created_at FROM conversations;
DROP TABLE conversations;
ALTER TABLE conversations__mig RENAME TO conversations;
`);
  }
} catch (err) {
  const msg = String(err?.message || err);
  if (!/already exists/i.test(msg)) console.warn("migrate conversations.saved:", msg);
}

try {
  if (!tableColumns("messages").includes("mentions")) {
    db.exec("ALTER TABLE messages ADD COLUMN mentions TEXT");
  }
} catch (err) {
  const msg = String(err?.message || err);
  if (!/duplicate column/i.test(msg)) console.warn("migrate messages.mentions:", msg);
}

try {
  if (!tableColumns("messages").includes("link_preview")) {
    db.exec("ALTER TABLE messages ADD COLUMN link_preview TEXT");
  }
} catch (err) {
  const msg = String(err?.message || err);
  if (!/duplicate column/i.test(msg)) console.warn("migrate messages.link_preview:", msg);
}

try {
  if (!tableColumns("messages").includes("duration_sec")) {
    db.exec("ALTER TABLE messages ADD COLUMN duration_sec INTEGER");
  }
} catch (err) {
  const msg = String(err?.message || err);
  if (!/duplicate column/i.test(msg)) console.warn("migrate messages.duration_sec:", msg);
}

try {
  if (!tableColumns("messages").includes("edited_at")) {
    db.exec("ALTER TABLE messages ADD COLUMN edited_at TEXT");
  }
} catch (err) {
  const msg = String(err?.message || err);
  if (!/duplicate column/i.test(msg)) console.warn("migrate messages.edited_at:", msg);
}

db.exec(`
CREATE TABLE IF NOT EXISTS conversation_reads (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  last_read_message_id INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, conversation_id)
);
CREATE TABLE IF NOT EXISTS message_reactions (
  message_id INTEGER NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  emoji TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (message_id, user_id, emoji)
);
CREATE TABLE IF NOT EXISTS conversation_prefs (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  pinned INTEGER NOT NULL DEFAULT 0,
  muted INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, conversation_id)
);
CREATE TABLE IF NOT EXISTS call_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  peer_id INTEGER NOT NULL REFERENCES users(id),
  video INTEGER NOT NULL DEFAULT 0,
  direction TEXT NOT NULL CHECK (direction IN ('out','in')),
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  duration_sec INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ended'
);
`);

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

/* Phase D: optional conversation_id on call_logs for group calls */
try {
  if (!tableColumns("call_logs").includes("conversation_id")) {
    db.exec("ALTER TABLE call_logs ADD COLUMN conversation_id INTEGER");
  }
} catch (err) {
  const msg = String(err?.message || err);
  if (!/duplicate column/i.test(msg)) console.warn("migrate call_logs.conversation_id:", msg);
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
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`);

db.exec(`
CREATE INDEX IF NOT EXISTS idx_members_user_conv ON members(user_id, conversation_id);
CREATE INDEX IF NOT EXISTS idx_members_conv_user ON members(conversation_id, user_id);
CREATE INDEX IF NOT EXISTS idx_conversations_type_id ON conversations(type, id);
`);
