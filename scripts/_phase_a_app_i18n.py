# -*- coding: utf-8 -*-
from pathlib import Path
import json

# --- App.jsx ---
app = Path(r"D:\Projects\cpgchat\web\src\App.jsx")
at = app.read_text(encoding="utf-8")
if "onUserUpdate" not in at:
    at = at.replace(
        """  return (
    <Shell
      t={t}
      locale={locale}
      setLocale={setLocale}
      user={user}
      token={token}
      socket={socket}
      onLogout={() => {
        localStorage.removeItem("token");
        setToken("");
        setUser(null);
        socket?.close();
      }}
    />
  );""",
        """  return (
    <Shell
      t={t}
      locale={locale}
      setLocale={setLocale}
      user={user}
      token={token}
      socket={socket}
      onUserUpdate={(u) => {
        if (!u) return;
        setUser(u);
        try { localStorage.setItem("cpgchat-user", JSON.stringify(u)); } catch { /* */ }
        if (u.locale && (u.locale === "fa" || u.locale === "en")) setLocale(u.locale);
      }}
      onLogout={() => {
        localStorage.removeItem("token");
        localStorage.removeItem("cpgchat-user");
        setToken("");
        setUser(null);
        socket?.close();
      }}
    />
  );""",
    )
    # Also cache user on login
    at = at.replace(
        """        onLogin={(tok, u) => {
          localStorage.setItem("token", tok);
          setUser(u);
          setToken(tok);
        }}""",
        """        onLogin={(tok, u) => {
          localStorage.setItem("token", tok);
          try { localStorage.setItem("cpgchat-user", JSON.stringify(u)); } catch { /* */ }
          setUser(u);
          setToken(tok);
        }}""",
    )
    app.write_text(at, encoding="utf-8")
    print("App.jsx updated")
else:
    print("App.jsx already has onUserUpdate")

# --- i18n ---
fa_extra = {
  "currentPassword": "رمز فعلی",
  "confirmPassword": "تکرار رمز جدید",
  "passwordMismatch": "رمز جدید و تکرار آن یکی نیستند",
  "wrongPassword": "رمز فعلی نادرست است",
  "profile": "پروفایل",
  "displayName": "نام نمایشی",
  "changeAvatar": "تغییر تصویر",
  "uploadAvatar": "آپلود تصویر",
  "avatarHint": "PNG، JPG یا WebP — حداکثر ۲ مگابایت",
  "avatarUpdated": "تصویر به‌روز شد",
  "profileSaved": "پروفایل ذخیره شد",
  "searchInChat": "جستجو در گفتگو",
  "searchMatches": "{n} نتیجه",
  "noMessageMatches": "پیامی پیدا نشد",
  "clearSearch": "پاک کردن",
  "jumpPrev": "قبلی",
  "jumpNext": "بعدی",
  "pinChat": "سنجاق کردن",
  "unpinChat": "برداشتن سنجاق",
  "muteChat": "بی‌صدا کردن",
  "unmuteChat": "باصدا کردن",
  "typing": "{name} در حال نوشتن است…",
  "typingMany": "چند نفر در حال نوشتن هستند…",
  "saveProfile": "ذخیره پروفایل",
  "savePassword": "تغییر رمز",
  "peerName": "نام مخاطب"
}

en_extra = {
  "currentPassword": "Current password",
  "confirmPassword": "Confirm new password",
  "passwordMismatch": "New password and confirmation do not match",
  "wrongPassword": "Current password is incorrect",
  "profile": "Profile",
  "displayName": "Display name",
  "changeAvatar": "Change photo",
  "uploadAvatar": "Upload photo",
  "avatarHint": "PNG, JPG, or WebP — max 2 MB",
  "avatarUpdated": "Photo updated",
  "profileSaved": "Profile saved",
  "searchInChat": "Search in chat",
  "searchMatches": "{n} matches",
  "noMessageMatches": "No messages found",
  "clearSearch": "Clear",
  "jumpPrev": "Previous",
  "jumpNext": "Next",
  "pinChat": "Pin",
  "unpinChat": "Unpin",
  "muteChat": "Mute",
  "unmuteChat": "Unmute",
  "typing": "{name} is typing…",
  "typingMany": "Several people are typing…",
  "saveProfile": "Save profile",
  "savePassword": "Change password",
  "peerName": "Peer name"
}

for lang, extra in [("fa", fa_extra), ("en", en_extra)]:
    p = Path(rf"D:\Projects\cpgchat\web\src\i18n\{lang}.json")
    data = json.loads(p.read_text(encoding="utf-8"))
    data.update(extra)
    p.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"{lang}.json +{len(extra)} keys")
