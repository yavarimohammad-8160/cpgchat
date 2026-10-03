import bcrypt from "bcryptjs";
import { db } from "./db.js";

const DEFAULT_HASH = bcrypt.hashSync("ChangeMe!1405", 10);

const PILOT = [
  { name: "مدیر", email: "admin@cpg-pars.com", unit: "IT", role: "admin" }
];

const REMOVE_PILOT = [
  "ali@cpg-pars.com",
  "maryam@cpg-pars.com"
];

function garbled(value) {
  if (value == null) return true;
  const s = String(value).trim();
  if (!s) return true;
  return /^[?؟\uFFFD\s._\-]+$/.test(s);
}

const insertUser = db.prepare(`
  INSERT OR IGNORE INTO users (name, email, password_hash, locale, unit, role, active, external_dn)
  VALUES (@name, @email, @password_hash, @locale, @unit, @role, 1, NULL)
`);
const updateName = db.prepare("UPDATE users SET name = ?, unit = ? WHERE email = ?");
const byEmail = db.prepare("SELECT id, name, unit, deleted FROM users WHERE email = ?");

for (const person of PILOT) {
  insertUser.run({
    name: person.name,
    email: person.email,
    password_hash: DEFAULT_HASH,
    locale: "fa",
    unit: person.unit,
    role: person.role
  });
  const row = byEmail.get(person.email);
  if (!row) continue;
  if (Number(row.deleted) === 1) {
    db.prepare(`
      UPDATE users SET name = ?, unit = ?, role = ?, active = 1, deleted = 0, password_hash = ?
      WHERE email = ?
    `).run(person.name, person.unit, person.role, DEFAULT_HASH, person.email);
  } else if (garbled(row.name) || row.name !== person.name || row.unit !== person.unit) {
    updateName.run(person.name, person.unit, person.email);
  }
}

// Soft-delete former seed test users so they never appear in New Chat
db.prepare(`
  UPDATE users SET deleted = 1, active = 0
  WHERE email IN (${REMOVE_PILOT.map(() => "?").join(", ")})
`).run(...REMOVE_PILOT);

const broken = db.prepare("SELECT id, name, email FROM users").all();
for (const row of broken) {
  if (!garbled(row.name)) continue;
  if (row.email === "test.pilot@cpg-pars.com") {
    db.prepare("UPDATE users SET name = ? WHERE id = ?").run("کاربر تست", row.id);
  }
}

const adminRow = byEmail.get("admin@cpg-pars.com");
const adminId = adminRow ? Number(adminRow.id) : null;
let conv = db.prepare("SELECT id, title FROM conversations WHERE type = 'group' ORDER BY id ASC").get();
if (!conv && adminId) {
  const info = db.prepare(
    "INSERT INTO conversations (type, title, created_by) VALUES ('group', 'گروه پایلوت CPGChat', ?)"
  ).run(adminId);
  conv = { id: Number(info.lastInsertRowid), title: "گروه پایلوت CPGChat" };
} else if (conv && (garbled(conv.title) || conv.title !== "گروه پایلوت CPGChat")) {
  db.prepare("UPDATE conversations SET title = ? WHERE id = ?").run("گروه پایلوت CPGChat", conv.id);
}

if (conv && adminId) {
  const addMem = db.prepare("INSERT OR IGNORE INTO members (conversation_id, user_id) VALUES (?, ?)");
  addMem.run(Number(conv.id), adminId);
  const msgCount = db.prepare("SELECT COUNT(*) AS n FROM messages WHERE conversation_id = ?").get(Number(conv.id));
  if (Number(msgCount?.n ?? 0) === 0) {
    db.prepare(
      "INSERT INTO messages (conversation_id, sender_id, body) VALUES (?, ?, ?)"
    ).run(Number(conv.id), adminId, "خوش آمدید به پایلوت CPGChat.");
  }
}

db.prepare("UPDATE users SET name = 'مدیر' WHERE email = 'admin@cpg-pars.com' AND name != 'مدیر'").run();

// Login and admin user-create must NOT open a DM with the office admin.
// A one-time bulk create on 2026-09-26 (created_by m.yavari@cpg-pars.com, no
// messages) left an empty DM on every other account, so a first login showed
// محمد یاوری. Drop only those empty (or system-seed-only) DMs once. Real
// history, calls, files, reactions, and any later intentional chat stay.
const OFFICE_ADMIN_EMAIL = "m.yavari@cpg-pars.com";
const SYSTEM_SEED_BODIES = new Set(["خوش آمدید به پایلوت CPGChat."]);

function purgePhantomOfficeAdminDms() {
  db.exec("CREATE TABLE IF NOT EXISTS schema_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
  const flag = "purged_phantom_admin_dms_v1";
  if (db.prepare("SELECT key FROM schema_meta WHERE key = ?").get(flag)) return 0;
  const office = byEmail.get(OFFICE_ADMIN_EMAIL);
  const officeId = office ? Number(office.id) : 0;
  let removed = 0;
  if (officeId) {
    const candidates = db.prepare(`
      SELECT c.id
      FROM conversations c
      WHERE c.type = 'dm'
        AND c.created_by = ?
        AND EXISTS (
          SELECT 1 FROM members ma WHERE ma.conversation_id = c.id AND ma.user_id = ?
        )
        AND (SELECT COUNT(*) FROM members x WHERE x.conversation_id = c.id) = 2
    `).all(officeId, officeId);
    const msgsOf = db.prepare(`
      SELECT id, sender_id, body, file_id, deleted, reply_to_id, forwarded_from_id
      FROM messages WHERE conversation_id = ?
    `);
    const reactionCount = db.prepare(`
      SELECT COUNT(*) AS n
      FROM message_reactions r
      JOIN messages m ON m.id = r.message_id
      WHERE m.conversation_id = ?
    `);
    const callCount = db.prepare("SELECT COUNT(*) AS n FROM call_logs WHERE conversation_id = ?");
    const delReactions = db.prepare(`
      DELETE FROM message_reactions WHERE message_id IN (SELECT id FROM messages WHERE conversation_id = ?)
    `);
    const delMessages = db.prepare("DELETE FROM messages WHERE conversation_id = ?");
    const delPrefs = db.prepare("DELETE FROM conversation_prefs WHERE conversation_id = ?");
    const delReads = db.prepare("DELETE FROM conversation_reads WHERE conversation_id = ?");
    const delMembers = db.prepare("DELETE FROM members WHERE conversation_id = ?");
    const delConv = db.prepare("DELETE FROM conversations WHERE id = ? AND type = 'dm'");
    for (const row of candidates) {
      const id = Number(row.id);
      const msgs = msgsOf.all(id);
      const onlySeed = msgs.length > 0 && msgs.every((m) => {
        if (Number(m.deleted || 0) !== 0) return false;
        if (m.file_id || m.reply_to_id || m.forwarded_from_id) return false;
        if (Number(m.sender_id) !== officeId) return false;
        return SYSTEM_SEED_BODIES.has(String(m.body || "").trim());
      });
      if (msgs.length > 0 && !onlySeed) continue;
      if (Number(reactionCount.get(id)?.n || 0) > 0) continue;
      try {
        if (Number(callCount.get(id)?.n || 0) > 0) continue;
      } catch {
        // call_logs.conversation_id missing on a very old DB — leave the chat
        continue;
      }
      if (onlySeed) {
        delReactions.run(id);
        delMessages.run(id);
      }
      const left = Number(msgsOf.all(id).length);
      if (left !== 0) continue;
      delPrefs.run(id);
      delReads.run(id);
      delMembers.run(id);
      const result = delConv.run(id);
      if (Number(result?.changes || 0) > 0) removed += 1;
    }
  }
  db.prepare("INSERT INTO schema_meta (key, value) VALUES (?, ?)").run(flag, String(removed));
  return removed;
}

const purgedDms = purgePhantomOfficeAdminDms();
console.log(`seed: ready — مدیر (test users علی/مریم soft-deleted); empty admin DMs removed=${purgedDms}`);
