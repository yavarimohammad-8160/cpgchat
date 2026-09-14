# -*- coding: utf-8 -*-
from pathlib import Path

# Fix UserAvatar image background
ua = Path(r"D:\Projects\cpgchat\web\src\UserAvatar.jsx")
ut = ua.read_text(encoding="utf-8")
ut2 = ut.replace(
    'style={showImg ? undefined : { background: avatarColor(id) }}',
    'style={showImg ? { background: "transparent", overflow: "hidden", padding: 0 } : { background: avatarColor(id) }}',
)
ua.write_text(ut2, encoding="utf-8")
print("UserAvatar style fix")

shell = Path(r"D:\Projects\cpgchat\web\src\pages\Shell.jsx")
st = shell.read_text(encoding="utf-8")
old = 'className={`conv ${c.id === active ? "active" : ""}`}'
new = 'className={`conv ${c.id === active ? "active" : ""} ${Number(c.pinned) ? "pinned" : ""}`}'
if old not in st:
    raise SystemExit("conv className missing")
st = st.replace(old, new, 1)

# typing bar above composer
needle = '<div className="composer-wrap">'
repl = '''{(Object.keys(typingMap[active] || {}).length) ? (
                <div className="typing-bar">
                  {current?.type === "dm"
                    ? (t.typing || "{name} is typing…").replace("{name}", convTitle(current, t))
                    : (Object.keys(typingMap[active] || {}).length > 1
                      ? (t.typingMany || "Several people are typing…")
                      : (t.typing || "{name} is typing…").replace("{name}", t.user))}
                </div>
              ) : null}
              <div className="composer-wrap">'''
if needle not in st:
    raise SystemExit("composer-wrap missing")
# only first occurrence in main thread (there might be one)
count = st.count(needle)
print("composer-wrap count", count)
st = st.replace(needle, repl, 1)

shell.write_text(st, encoding="utf-8")
print("Shell tweaks done")
