# -*- coding: utf-8 -*-
from pathlib import Path

shell = Path(r"D:\Projects\cpgchat\web\src\pages\Shell.jsx")
st = shell.read_text(encoding="utf-8")

def must_replace(old, new, label):
    global st
    if old not in st:
        raise SystemExit(f"MISSING: {label}")
    st = st.replace(old, new, 1)
    print("OK", label)

must_replace(
    '''                      <div className={`msg-row ${mine ? "mine" : ""}`}>
                        <div
                          className={`bubble ${mine ? "mine" : ""}`}
                          onContextMenu={(e) => openContextMenu(e, m)}
                          onTouchStart={(e) => onBubbleTouchStart(e, m)}
                          onTouchEnd={onBubbleTouchEnd}
                          onTouchMove={onBubbleTouchEnd}
                        >
                          {isGroup && !mine ? <div className="msg-name">{sender}</div> : null}''',
    '''                      <div className={`msg-row ${mine ? "mine" : ""}`}>
                        {!mine ? (
                          <UserAvatar
                            user={{ id: m.sender_id, name: m.sender_name, avatar_url: m.sender_avatar_url }}
                            t={t}
                            size="sm"
                            className="msg-avatar"
                          />
                        ) : null}
                        <div
                          className={`bubble ${mine ? "mine" : ""}`}
                          onContextMenu={(e) => openContextMenu(e, m)}
                          onTouchStart={(e) => onBubbleTouchStart(e, m)}
                          onTouchEnd={onBubbleTouchEnd}
                          onTouchMove={onBubbleTouchEnd}
                        >
                          {isGroup && !mine ? <div className="msg-name">{sender}</div> : null}''',
    "msg avatar",
)

must_replace(
    '{bodyText ? <div className="msg-body">{bodyText}</div> : null}',
    '{bodyText ? <div className="msg-body">{highlightText(bodyText, threadQuery)}</div> : null}',
    "body highlight",
)

# Also need current / typingMap / threadMatches available in admin view branch?
# The settings are in a different return when view is calls/files/settings - check if saveProfile etc. are in scope (yes, same function).

# Fix: filtered useMemo depends on sortConvs which is recreated each render - OK.
# Fix: highlightText uses JSX so file must be JSX - it is.

# Ensure React is in scope for highlightText — Shell imports React? 
# `import React, { useEffect, useMemo, useRef, useState } from "react";` — yes React is imported, <mark> works with classic JSX transform via React. Or Vite uses automatic runtime. With automatic runtime, React import not needed for JSX but having <mark> in a helper outside component is fine with automatic JSX runtime.

shell.write_text(st, encoding="utf-8")
print("done part3")
