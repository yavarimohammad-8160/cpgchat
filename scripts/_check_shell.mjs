import fs from "fs";
const s = fs.readFileSync("D:/Projects/cpgchat/web/src/pages/Shell.jsx", "utf8");
const checks = [
  ["UserAvatar import", s.includes("import UserAvatar")],
  ["onUserUpdate prop", s.includes("onUserUpdate")],
  ["savePassword", s.includes("async function savePassword")],
  ["patchConvPrefs", s.includes("async function patchConvPrefs")],
  ["typing stop emit", s.includes("typing:stop")],
  ["thread-search-bar", s.includes("thread-search-bar")],
  ["settings profile", s.includes("t.profile")],
  ["muted notif skip", s.includes("Number(conv.muted)")],
];
for (const [k, v] of checks) console.log(v ? "OK" : "FAIL", k);
let n = 0;
for (const c of s) {
  if (c === "{") n++;
  else if (c === "}") n--;
}
console.log("brace delta", n);
