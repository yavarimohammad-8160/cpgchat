from pathlib import Path

# ---- seed.js ----
seed = Path(r"D:\Projects\cpgchat\server\src\seed.js")
seed.write_text('''import bcrypt from "bcryptjs";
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
  return /^[?؟\\uFFFD\\s._\\-]+$/.test(s);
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
console.log("seed: ready — مدیر (test users علی/مریم soft-deleted)");
''', encoding='utf-8')
print('seed.js written')
