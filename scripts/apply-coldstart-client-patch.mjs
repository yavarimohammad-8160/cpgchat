import fs from "fs";
import path from "path";

const root = process.cwd();

function once(s, from, to, file) {
  if (s.includes(to)) {
    console.log("skip (already)", file, to.slice(0, 60).replace(/\n/g, " "));
    return s;
  }
  if (!s.includes(from)) {
    console.error("MISSING", file, from.slice(0, 80).replace(/\n/g, " "));
    process.exitCode = 1;
    return s;
  }
  return s.split(from).join(to);
}

function patchFile(file, replacements) {
  const p = path.join(root, file);
  let s = fs.readFileSync(p, "utf8");
  for (const [from, to] of replacements) s = once(s, from, to, file);
  fs.writeFileSync(p, s);
  console.log("wrote", file);
}

patchFile("web/src/pages/Admin.jsx", [
  [
    'import { apiUrl } from "../apiBase.js";\n',
    'import { apiUrl } from "../apiBase.js";\nimport { apiFetch } from "../apiFetch.js";\n',
  ],
  [
    "<a href={`/api/admin/backups/${encodeURIComponent(b.name)}`} download={b.name}",
    "<a href={apiUrl(`/api/admin/backups/${encodeURIComponent(b.name)}`)} download={b.name}",
  ],
  [
    "const res = await fetch(apiUrl(`/api/admin/backups/${encodeURIComponent(b.name)}`), {",
    "const res = await apiFetch(`/api/admin/backups/${encodeURIComponent(b.name)}`, {",
  ],
]);

patchFile("web/src/pages/Shell.jsx", [
  [
    'import { apiUrl } from "../apiBase.js";\nimport { subscribePush, unsubscribePush } from "../pushClient.js";\n',
    'import { apiUrl } from "../apiBase.js";\nimport { apiFetch, wakeApi } from "../apiFetch.js";\nimport { subscribePush, unsubscribePush } from "../pushClient.js";\n',
  ],
  [
    '    const res = await fetch(apiUrl("/api/conversations"), { headers });',
    '    const res = await apiFetch("/api/conversations", { headers });',
  ],
  [
    `  useEffect(() => {
    loadConvs().catch(() => setFlash(t.serverDown));
    fetch(apiUrl("/api/call/ice"), { headers })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.iceServers?.length) setIceServers(data.iceServers);
      })
      .catch(() => {});
  }, [token]);`,
    `  useEffect(() => {
    wakeApi().catch(() => {});
    setFlash(t.connectingServer || "در حال اتصال به سرور…");
    loadConvs()
      .then(() => setFlash(""))
      .catch(() => setFlash(t.serverDown));
    apiFetch("/api/call/ice", { headers })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.iceServers?.length) setIceServers(data.iceServers);
      })
      .catch(() => {});
  }, [token]);`,
  ],
  [
    "    fetch(apiUrl(`/api/conversations/${active}/messages`), { headers })\n      .then((r) => r.json())\n      .then((rows) => {\n        const list = Array.isArray(rows) ? rows : [];\n        setMessages(list);\n        const lastId = list.length ? list[list.length - 1].id : null;\n        markRead(active, lastId);\n      });",
    "    apiFetch(`/api/conversations/${active}/messages`, { headers })\n      .then((r) => r.json())\n      .then((rows) => {\n        const list = Array.isArray(rows) ? rows : [];\n        setMessages(list);\n        const lastId = list.length ? list[list.length - 1].id : null;\n        markRead(active, lastId);\n      })\n      .catch(() => setFlash(t.serverDown));",
  ],
]);

for (const loc of ["fa", "en"]) {
  const p = path.join(root, `web/src/i18n/${loc}.json`);
  const data = JSON.parse(fs.readFileSync(p, "utf8"));
  if (!data.connectingServer) {
    data.connectingServer = loc === "fa" ? "در حال اتصال به سرور…" : "Connecting to server…";
    fs.writeFileSync(p, JSON.stringify(data, null, 2) + "\n");
    console.log("i18n added", loc);
  } else console.log("i18n ok", loc);
}
