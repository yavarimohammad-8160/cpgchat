const fs = require("fs");

function addKeys(file, keys) {
  const j = JSON.parse(fs.readFileSync(file, "utf8"));
  let n = 0;
  for (const [k, v] of Object.entries(keys)) {
    if (j[k] === undefined) { j[k] = v; n++; }
  }
  fs.writeFileSync(file, JSON.stringify(j, null, 2) + "\n");
  console.log(file, "added", n);
}

addKeys("D:/Projects/cpgchat/web/src/i18n/en.json", {
  groupCall: "Group call",
  groupCallWaiting: "Waiting for others…",
  groupCallFull: "This call is full (max 8 people).",
  groupCallInvite: "{name} started a group call",
  groupCallActive: "Call in progress — tap to join",
  leaveCall: "Leave call",
  participants: "people",
  you: "You",
  muted: "muted",
  installApp: "Install app",
  installAppHint: "Install CPGChat on this device. Requires trusted HTTPS (CPGChat.cpg-pars.com).",
  installAppButton: "Install CPGChat",
  installAppManual: "In Chrome: menu → Install app / Add to Home Screen. Use the trusted HTTPS hostname.",
  appInstalled: "Installed",
  enableSound: "Enable sound"
});

addKeys("D:/Projects/cpgchat/web/src/i18n/fa.json", {
  groupCall: "تماس گروهی",
  groupCallWaiting: "در انتظار پیوستن دیگران…",
  groupCallFull: "ظرفیت تماس پر است (حداکثر ۸ نفر).",
  groupCallInvite: "{name} یک تماس گروهی شروع کرد",
  groupCallActive: "تماس در جریان است — برای پیوستن بزنید",
  leaveCall: "خروج از تماس",
  participants: "نفر",
  you: "شما",
  muted: "بی‌صدا",
  installApp: "نصب برنامه",
  installAppHint: "نصب CPGChat روی این دستگاه. فقط روی HTTPS معتبر (CPGChat.cpg-pars.com) کار می‌کند.",
  installAppButton: "نصب CPGChat",
  installAppManual: "در کروم: منو ← Install app / Add to Home Screen. از نام‌میزبان HTTPS معتبر استفاده کنید.",
  appInstalled: "نصب شده",
  enableSound: "فعال‌سازی صدا"
});
