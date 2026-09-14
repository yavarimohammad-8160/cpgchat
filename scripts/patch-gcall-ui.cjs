const fs = require("fs");
const path = "D:/Projects/cpgchat/web/src/pages/Shell.jsx";
let c = fs.readFileSync(path, "utf8");

// listen for gcall:ended
if (!c.includes("gcall:ended")) {
  c = c.replace(
    '    socket.on("gcall:peer-left", onGLeftBanner);\n',
    `    const onGEnded = (p) => {
      const cid = Number(p?.conversationId);
      if (!cid) return;
      setGcallActive((prev) => {
        if (!(cid in prev)) return prev;
        const next = { ...prev };
        delete next[cid];
        return next;
      });
    };
    socket.on("gcall:peer-left", onGLeftBanner);
    socket.on("gcall:ended", onGEnded);
`
  );
  c = c.replace(
    '      socket.off("gcall:peer-left", onGLeftBanner);\n',
    `      socket.off("gcall:peer-left", onGLeftBanner);
      socket.off("gcall:ended", onGEnded);
`
  );
  console.log("ended listener OK");
}

// thread-sub: show active group call
const subReturn = `                        return isGroup
                          ? t.memberCount.replace("{n}", String(current.member_count || current.member_ids?.length || 0))
                          : (peerOnline ? t.online : t.offline);`;
const subReturnNew = `                        if (isGroup && gcallActive[current.id]) {
                          return t.groupCallActive || "Call in progress — tap to join";
                        }
                        return isGroup
                          ? t.memberCount.replace("{n}", String(current.member_count || current.member_ids?.length || 0))
                          : (peerOnline ? t.online : t.offline);`;
if (c.includes(subReturn)) {
  c = c.replace(subReturn, subReturnNew);
  console.log("thread-sub OK");
} else console.log("MISS thread-sub");

fs.writeFileSync(path, c);
