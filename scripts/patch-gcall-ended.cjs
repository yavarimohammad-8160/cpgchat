const fs = require("fs");
const path = "D:/Projects/cpgchat/server/src/index.js";
let c = fs.readFileSync(path, "utf8");
const old = `    room.delete(uid);
    socket.leave(\`gcall:\${cid}\`);
    if (room.size === 0) gcallRooms.delete(cid);
    socket.to(\`gcall:\${cid}\`).emit("gcall:peer-left", { conversationId: cid, id: uid, reason: reason || "leave" });`;
const neu = `    room.delete(uid);
    socket.leave(\`gcall:\${cid}\`);
    socket.to(\`gcall:\${cid}\`).emit("gcall:peer-left", { conversationId: cid, id: uid, reason: reason || "leave" });
    if (room.size === 0) {
      gcallRooms.delete(cid);
      // notify conversation members so UI can clear "call active"
      socket.to(\`conv:\${cid}\`).emit("gcall:ended", { conversationId: cid });
      emitToUser(uid, "gcall:ended", { conversationId: cid });
    }`;
if (!c.includes(old)) { console.log("MISS leaveGcall"); process.exit(1); }
c = c.replace(old, neu);
fs.writeFileSync(path, c);
console.log("server gcall:ended OK");
