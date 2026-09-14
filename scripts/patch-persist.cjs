const fs = require("fs");
const path = "D:/Projects/cpgchat/web/src/pages/Shell.jsx";
let c = fs.readFileSync(path, "utf8");
const old = `  async function persistCallLog(info) {
    if (!info?.peerId) return;
    try {
      await fetch("/api/call-logs", {
        method: "POST",
        headers,
        body: JSON.stringify({
          peer_id: info.peerId,
          video: !!info.video,
          direction: info.direction || "out",
          duration_sec: info.duration_sec || 0,
          status: info.status || "ended",
          started_at: info.started_at || null
        })
      });
    } catch { /* ignore */ }`;
const neu = `  async function persistCallLog(info) {
    if (!info?.peerId && !info?.conversationId) return;
    try {
      await fetch("/api/call-logs", {
        method: "POST",
        headers,
        body: JSON.stringify({
          peer_id: info.peerId || undefined,
          conversation_id: info.conversationId || undefined,
          mode: info.mode || undefined,
          video: !!info.video,
          direction: info.direction || "out",
          duration_sec: info.duration_sec || 0,
          status: info.status || "ended",
          started_at: info.started_at || null
        })
      });
    } catch { /* ignore */ }`;
if (!c.includes(old)) { console.log("MISS"); process.exit(1); }
c = c.replace(old, neu);
fs.writeFileSync(path, c);
console.log("OK persist");
