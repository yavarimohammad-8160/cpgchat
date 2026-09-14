import { db } from "./src/db.js";
db.prepare("UPDATE users SET name = ?, unit = ? WHERE email = ?").run("محمد یاوری", "تحقیق و توسعه", "m.yavari@cpg-pars.com");
const u = db.prepare("SELECT id, name, unit, avatar_path FROM users WHERE email = ?").get("m.yavari@cpg-pars.com");
console.log(JSON.stringify(u, null, 2));
console.log("users cols:", db.prepare("PRAGMA table_info(users)").all().map((r) => r.name).join(","));
console.log("prefs table:", db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='conversation_prefs'").get());
