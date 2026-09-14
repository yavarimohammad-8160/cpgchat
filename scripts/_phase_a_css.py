# -*- coding: utf-8 -*-
from pathlib import Path

css = Path(r"D:\Projects\cpgchat\web\src\styles\app.css")
text = css.read_text(encoding="utf-8")
if ".avatar-img" in text:
    print("CSS already has phase A styles")
else:
    extra = '''

/* ——— Phase A: avatar / pin / mute / search / typing / settings forms ——— */
.avatar-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  border-radius: 50%;
  display: block;
}
.avatar-slot {
  position: relative;
  flex: 0 0 auto;
}
.avatar-slot .dot {
  position: absolute;
  inset-inline-end: 0;
  bottom: 0;
  z-index: 1;
}
.pin-mark, .mute-mark {
  margin-inline-end: 4px;
  font-size: 12px;
}
.msg-avatar {
  align-self: flex-end;
  margin-inline-end: 6px;
  margin-bottom: 2px;
}
.msg-mark {
  background: #ffe082;
  color: inherit;
  padding: 0 2px;
  border-radius: 3px;
}
.thread-search-bar {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  background: var(--panel);
  border-bottom: 1px solid var(--line);
  flex-wrap: wrap;
}
.thread-search-input {
  flex: 1 1 140px;
  min-width: 120px;
  border: 1px solid var(--line);
  border-radius: 999px;
  padding: 8px 12px;
  font: inherit;
  background: #fff;
}
.thread-search-meta {
  font-size: 12px;
  color: var(--muted);
  white-space: nowrap;
}
.header-menu-pop {
  position: absolute;
  top: 100%;
  inset-inline-end: 8px;
  z-index: 20;
  background: #fff;
  border-radius: 12px;
  box-shadow: var(--shadow-soft);
  padding: 6px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 160px;
}
.call-btns { position: relative; }
.settings-avatar-row {
  display: flex;
  align-items: center;
  gap: 14px;
}
.settings-form {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 6px;
}
.settings-input {
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 10px 12px;
  font: inherit;
  background: #fff;
}
.settings-primary-btn {
  border: 0;
  background: var(--tg-blue);
  color: #fff;
  border-radius: 10px;
  padding: 10px 14px;
  font-weight: 700;
  cursor: pointer;
  margin-top: 4px;
}
.settings-primary-btn:hover { filter: brightness(1.05); }
.settings-err {
  margin: 4px 0 0;
  padding: 8px 12px;
  border-radius: 10px;
  background: #fdecea;
  color: #b42318;
  font-weight: 600;
}
.typing-bar {
  padding: 4px 14px 0;
  font-size: 13px;
  color: var(--tg-blue);
  min-height: 1.2em;
}
.conv.pinned {
  background: rgba(11, 58, 77, 0.04);
}
'''
    text = text.rstrip() + "\n" + extra
    css.write_text(text, encoding="utf-8")
    print("CSS updated")
