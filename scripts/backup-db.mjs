/**
 * CPGChat SQLite backup CLI
 *
 * Prefer calling the admin API (flushes in-memory sql.js first):
 *   set CPGCHAT_TOKEN=<admin JWT>
 *   set CPGCHAT_API=http://127.0.0.1:8787
 *   node scripts/backup-db.mjs
 *
 * Fallback: copies data/cpgchat.db -> data/backups/ (warns that server should be flushed first).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const dbPath = process.env.DB_PATH || path.join(rootDir, "data", "cpgchat.db");
const backups = path.join(rootDir, "data", "backups");
const api = (process.env.CPGCHAT_API || "http://127.0.0.1:8787").replace(/\/$/, "");
const token = process.env.CPGCHAT_TOKEN || process.env.TOKEN || "";

function pad2(n) {
  return String(n).padStart(2, "0");
}
function stamp(d = new Date()) {
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}`;
}

async function viaApi() {
  const res = await fetch(`${api}/api/admin/backup`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json"
    }
  });
  const text = await res.text();
  let data = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
  if (!res.ok) {
    throw new Error(`API backup failed (${res.status}): ${data.error || data.message || text}`);
  }
  console.log("Backup OK (API flush + copy):", data.path || data.name, data.size != null ? `(${data.size} bytes)` : "");
  return data;
}

function viaCopy() {
  fs.mkdirSync(backups, { recursive: true });
  if (!fs.existsSync(dbPath)) {
    throw new Error(`DB not found: ${dbPath}`);
  }
  console.warn("WARNING: copying file without server flush. Prefer CPGCHAT_TOKEN + API so sql.js memory is persisted first.");
  const name = `cpgchat-${stamp()}.db`;
  const dest = path.join(backups, name);
  fs.copyFileSync(dbPath, dest);
  const st = fs.statSync(dest);
  // prune >20
  const files = fs.readdirSync(backups)
    .filter((n) => /^cpgchat-\d{8}-\d{6}\.db$/i.test(n))
    .map((n) => ({ n, t: fs.statSync(path.join(backups, n)).mtimeMs }))
    .sort((a, b) => b.t - a.t);
  for (const f of files.slice(20)) {
    try { fs.unlinkSync(path.join(backups, f.n)); } catch { /* */ }
  }
  console.log("Backup OK (file copy):", path.relative(rootDir, dest), `(${st.size} bytes)`);
  return { ok: true, path: `data/backups/${name}`, name, size: st.size };
}

if (token) {
  viaApi().catch((err) => {
    console.error(err.message || err);
    process.exit(1);
  });
} else {
  try {
    viaCopy();
  } catch (err) {
    console.error(err.message || err);
    process.exit(1);
  }
}
