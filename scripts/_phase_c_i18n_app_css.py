# -*- coding: utf-8 -*-
import json
from pathlib import Path

ROOT = Path(r"D:\Projects\cpgchat")

en_extra = {
  "tabChannel": "Channel",
  "channelTitle": "Channel title",
  "channelKind": "Channel type",
  "channelKindUnit": "Unit",
  "channelKindProject": "Project",
  "channelPickUnit": "Select unit…",
  "channelUnitRequired": "Select a unit for the channel",
  "channelUnitHint": "Members default to everyone in this unit (you can adjust).",
  "channelProjectKey": "Project key (optional)",
  "channelProjectHint": "Select members for this project channel.",
  "createChannel": "Create channel",
  "adminUnitChannel": "Unit channel",
  "adminUnitChannelHint": "Quick-create a unit channel with all active users in that unit.",
  "createUnitChannel": "Create unit channel",
  "unitChannelCreated": "Unit channel created",
  "backupTitle": "Database backup",
  "backupHint": "Flush SQLite to disk and copy into data/backups (keeps last 20).",
  "backupCreate": "Create backup",
  "backupDone": "Backup created",
  "backupEmpty": "No backups yet.",
  "loginLogsTitle": "Login logs",
  "loginLogsEmpty": "No login events yet.",
  "loginEventOk": "Login OK",
  "loginEventFail": "Login failed",
  "loginEventLogout": "Logout",
  "time": "Time",
  "event": "Event",
  "refresh": "Refresh",
  "notifMessages": "Messages",
  "notifMessagesAll": "All messages",
  "notifMessagesMentions": "Mentions only",
  "notifMessagesOff": "Off",
  "notifCalls": "Call invites",
  "notifSound": "Notification sound",
  "notifPreview": "Show message preview",
  "notifHiddenPreview": "New message"
}

fa_extra = {
  "tabChannel": "کانال",
  "channelTitle": "عنوان کانال",
  "channelKind": "نوع کانال",
  "channelKindUnit": "واحد",
  "channelKindProject": "پروژه",
  "channelPickUnit": "انتخاب واحد…",
  "channelUnitRequired": "برای کانال یک واحد انتخاب کنید",
  "channelUnitHint": "اعضای پیش‌فرض همه کاربران فعال آن واحد هستند (قابل تغییر).",
  "channelProjectKey": "کلید پروژه (اختیاری)",
  "channelProjectHint": "اعضای کانال پروژه را انتخاب کنید.",
  "createChannel": "ساخت کانال",
  "adminUnitChannel": "کانال واحد",
  "adminUnitChannelHint": "ساخت سریع کانال واحد با همه کاربران فعال آن واحد.",
  "createUnitChannel": "ساخت کانال واحد",
  "unitChannelCreated": "کانال واحد ساخته شد",
  "backupTitle": "بک‌آپ پایگاه‌داده",
  "backupHint": "ذخیره SQLite روی دیسک و کپی در data/backups (۲۰ نسخه آخر نگه داشته می‌شود).",
  "backupCreate": "تهیه بک‌آپ",
  "backupDone": "بک‌آپ ساخته شد",
  "backupEmpty": "هنوز بک‌آپی نیست.",
  "loginLogsTitle": "لاگ ورود",
  "loginLogsEmpty": "هنوز رویدادی ثبت نشده.",
  "loginEventOk": "ورود موفق",
  "loginEventFail": "ورود ناموفق",
  "loginEventLogout": "خروج",
  "time": "زمان",
  "event": "رویداد",
  "refresh": "بازخوانی",
  "notifMessages": "پیام‌ها",
  "notifMessagesAll": "همه پیام‌ها",
  "notifMessagesMentions": "فقط منشن",
  "notifMessagesOff": "خاموش",
  "notifCalls": "دعوت تماس",
  "notifSound": "صدای اعلان",
  "notifPreview": "نمایش متن پیام در اعلان",
  "notifHiddenPreview": "پیام جدید"
}

for name, extra in (("en.json", en_extra), ("fa.json", fa_extra)):
    path = ROOT / "web" / "src" / "i18n" / name
    data = json.loads(path.read_text(encoding="utf-8"))
    data.update(extra)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print("updated", name, "keys", len(data))

# App.jsx logout
app_path = ROOT / "web" / "src" / "App.jsx"
app = app_path.read_text(encoding="utf-8")
old = """      onLogout={() => {
        localStorage.removeItem(\"token\");
        localStorage.removeItem(\"cpgchat-user\");
        setToken(\"\");
        setUser(null);
        socket?.close();
      }}"""
new = """      onLogout={() => {
        const tok = token;
        try {
          if (tok) {
            fetch(\"/api/auth/logout\", {
              method: \"POST\",
              headers: { Authorization: `Bearer ${tok}`, \"Content-Type\": \"application/json\" }
            }).catch(() => {});
          }
        } catch { /* */ }
        localStorage.removeItem(\"token\");
        localStorage.removeItem(\"cpgchat-user\");
        setToken(\"\");
        setUser(null);
        socket?.close();
      }}"""
if "/api/auth/logout" not in app:
    if old not in app:
        raise SystemExit("App logout block not found")
    app = app.replace(old, new, 1)
    app_path.write_text(app, encoding="utf-8", newline="\n")
    print("App.jsx logout patched")
else:
    print("App.jsx already has logout API")

# CSS — channel badge + backup list; preserve list scroll
css_path = ROOT / "web" / "src" / "styles" / "app.css"
css = css_path.read_text(encoding="utf-8")
# verify scroll rules still present
for needle in [".list-scroll {", "min-height: 0;", "overflow-y: auto"]:
    if needle not in css:
        print("WARN missing css", needle)

addon = """
/* Phase C — channel badges & admin extras */
.channel-badge {
  display: inline-block;
  margin-inline-end: 4px;
  font-size: 12px;
  line-height: 1;
  vertical-align: middle;
}
.channel-badge.unit { opacity: 0.95; }
.channel-badge.project { opacity: 0.95; }
.backup-list {
  list-style: none;
  margin: 10px 0 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.backup-list a {
  color: var(--navy, #0b3a5b);
  font-weight: 600;
  text-decoration: none;
}
.backup-list a:hover { text-decoration: underline; }
.channel-form select,
.channel-form .settings-label {
  display: block;
  width: 100%;
  margin-top: 6px;
}
"""
if "channel-badge" not in css:
    css = css.rstrip() + "\n" + addon
    css_path.write_text(css, encoding="utf-8", newline="\n")
    print("app.css appended Phase C styles")
else:
    print("app.css already has channel-badge")

# verify list scroll preserved after write
css2 = css_path.read_text(encoding="utf-8")
import re
m = re.search(r"\.list \{[^}]+\}", css2, re.S)
print("list block ok" if m and "min-height: 0" in m.group(0) and "overflow: hidden" in m.group(0) else "LIST BLOCK RISK")
m2 = re.search(r"\.list-scroll \{[^}]+\}", css2, re.S)
print("list-scroll ok" if m2 and "overflow-y: auto" in m2.group(0) and "min-height: 0" in m2.group(0) else "LIST-SCROLL RISK")