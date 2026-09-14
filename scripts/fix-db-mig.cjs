const fs = require("fs");
const path = "D:/Projects/cpgchat/server/src/db.js";
let c = fs.readFileSync(path, "utf8");
const bad = `db.exec(\`

/* Phase D: optional conversation_id on call_logs for group calls */
try {
  if (!tableColumns("call_logs").includes("conversation_id")) {
    db.exec("ALTER TABLE call_logs ADD COLUMN conversation_id INTEGER");
  }
} catch (err) {
  const msg = String(err?.message || err);
  if (!/duplicate column/i.test(msg)) console.warn("migrate call_logs.conversation_id:", msg);
}
CREATE TABLE IF NOT EXISTS user_notif_prefs (`;

const good = `/* Phase D: optional conversation_id on call_logs for group calls */
try {
  if (!tableColumns("call_logs").includes("conversation_id")) {
    db.exec("ALTER TABLE call_logs ADD COLUMN conversation_id INTEGER");
  }
} catch (err) {
  const msg = String(err?.message || err);
  if (!/duplicate column/i.test(msg)) console.warn("migrate call_logs.conversation_id:", msg);
}

db.exec(\`
CREATE TABLE IF NOT EXISTS user_notif_prefs (`;

if (!c.includes(bad)) {
  console.log("BAD block not found");
  // show snippet
  const i = c.indexOf("Phase D: optional");
  console.log(JSON.stringify(c.slice(i - 30, i + 200)));
  process.exit(1);
}
c = c.replace(bad, good);
fs.writeFileSync(path, c);
console.log("db.js fixed");
