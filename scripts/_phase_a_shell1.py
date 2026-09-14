# -*- coding: utf-8 -*-
"""Phase A Shell.jsx patches — applied in order."""
from pathlib import Path

shell = Path(r"D:\Projects\cpgchat\web\src\pages\Shell.jsx")
st = shell.read_text(encoding="utf-8")

def must_replace(old, new, label):
    global st
    if old not in st:
        raise SystemExit(f"MISSING: {label}")
    st = st.replace(old, new, 1)
    print("OK", label)

# 1) imports
must_replace(
    'import { displayName, initialOf, isBrokenName, avatarColor } from "../names.js";',
    'import { displayName, initialOf, isBrokenName, avatarColor } from "../names.js";\nimport UserAvatar from "../UserAvatar.jsx";',
    "import UserAvatar",
)

# 2) icons pin / muteChat / search already have search
if "pin:" not in st:
    must_replace(
        '  fileDoc: "M7 3h7l5 5v13a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm7 1.5V9h4.5"\n};',
        '''  fileDoc: "M7 3h7l5 5v13a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm7 1.5V9h4.5",
  pin: "M16 3.2 14.5 9H19l-7 11.5V14H9.5L11 3.2H16Z",
  muteChat: "M5.5 4.1 4.1 5.5 8.6 10H5v4h3.5L14 19.5V13.9l4.5 4.5 1.4-1.4L5.5 4.1ZM14 4.5v5.7l2.8 2.8.2-.5L19 10h-5V4.5Z"
};''',
        "icons pin/mute",
    )

# 3) sort helper — replace upsertConv sort and filtered
must_replace(
    '''  function upsertConv(conv) {
    if (!conv?.id) return;
    setConvs((list) => {
      const rest = list.filter((c) => c.id !== conv.id);
      const next = [conv, ...rest];
      next.sort((a, b) => String(b.last_at || "").localeCompare(String(a.last_at || "")) || b.id - a.id);
      return next;
    });
  }''',
    '''  function sortConvs(list) {
    return [...list].sort((a, b) => {
      const pin = (Number(b.pinned) ? 1 : 0) - (Number(a.pinned) ? 1 : 0);
      if (pin) return pin;
      return String(b.last_at || "").localeCompare(String(a.last_at || "")) || b.id - a.id;
    });
  }

  function upsertConv(conv) {
    if (!conv?.id) return;
    setConvs((list) => {
      const rest = list.filter((c) => c.id !== conv.id);
      return sortConvs([conv, ...rest]);
    });
  }''',
    "sortConvs + upsertConv",
)

# 4) export default props
must_replace(
    "export default function Shell({ t, locale, setLocale, user, token, socket, onLogout }) {",
    "export default function Shell({ t, locale, setLocale, user, token, socket, onLogout, onUserUpdate }) {",
    "Shell props onUserUpdate",
)

# 5) state additions after desktopNotifs / notifPerm block — after sidebarW state
must_replace(
    '''  const [sidebarW, setSidebarW] = useState(() => {
    try {
      const v = Number(localStorage.getItem("cpgchat-sidebar-w"));
      if (v >= 240 && v <= 800) return v;
    } catch { /* */ }
    return null;
  });''',
    '''  const [sidebarW, setSidebarW] = useState(() => {
    try {
      const v = Number(localStorage.getItem("cpgchat-sidebar-w"));
      if (v >= 240 && v <= 800) return v;
    } catch { /* */ }
    return null;
  });
  const [profileName, setProfileName] = useState(user?.name || "");
  const [profileUnit, setProfileUnit] = useState(user?.unit || "");
  const [profileMsg, setProfileMsg] = useState("");
  const [profileErr, setProfileErr] = useState("");
  const [pwCurrent, setPwCurrent] = useState("");
  const [pwNew, setPwNew] = useState("");
  const [pwConfirm, setPwConfirm] = useState("");
  const [pwMsg, setPwMsg] = useState("");
  const [pwErr, setPwErr] = useState("");
  const [threadQuery, setThreadQuery] = useState("");
  const [threadSearchOpen, setThreadSearchOpen] = useState(false);
  const [threadMatchIdx, setThreadMatchIdx] = useState(0);
  const [typingMap, setTypingMap] = useState({});
  const avatarFileRef = useRef(null);
  const typingTimerRef = useRef(null);
  const typingStopRef = useRef(null);''',
    "new state fields",
)

# Sync profile fields when user changes
must_replace(
    "  desktopNotifsRef.current = desktopNotifs;\n  convsRef.current = convs;\n  viewRef.current = view;",
    '''  desktopNotifsRef.current = desktopNotifs;
  convsRef.current = convs;
  viewRef.current = view;

  useEffect(() => {
    setProfileName(user?.name || "");
    setProfileUnit(user?.unit || "");
  }, [user?.id, user?.name, user?.unit]);''',
    "sync profile from user",
)

# 6) showDesktopNotification — skip muted
must_replace(
    '''  function showDesktopNotification(conversationId, message) {
    if (!desktopNotifsRef.current) return;
    if (typeof Notification === "undefined") return;
    if (Notification.permission !== "granted") return;
    if (document.hasFocus() && Number(conversationId) === Number(activeRef.current) && viewRef.current === "chats") {
      return;
    }
    const conv = (convsRef.current || []).find((c) => Number(c.id) === Number(conversationId));''',
    '''  function showDesktopNotification(conversationId, message) {
    if (!desktopNotifsRef.current) return;
    if (typeof Notification === "undefined") return;
    if (Notification.permission !== "granted") return;
    if (document.hasFocus() && Number(conversationId) === Number(activeRef.current) && viewRef.current === "chats") {
      return;
    }
    const conv = (convsRef.current || []).find((c) => Number(c.id) === Number(conversationId));
    if (conv && Number(conv.muted)) return;''',
    "mute skip notif",
)

# 7) onMsg sort — use sortConvs
must_replace(
    '''      setConvs((list) => {
        const next = list.map((c) => {
          if (c.id !== conversationId) return c;
          const prevUnread = Number(c.unread_count || 0);
          return {
            ...c,
            last_body: message?.body || message?.file_name || c.last_body,
            last_at: message?.created_at || c.last_at,
            unread_count: isActive ? 0 : (fromOther ? prevUnread + 1 : prevUnread)
          };
        });
        next.sort((a, b) => String(b.last_at || "").localeCompare(String(a.last_at || "")) || b.id - a.id);
        return next;
      });''',
    '''      setConvs((list) => {
        const next = list.map((c) => {
          if (c.id !== conversationId) return c;
          const prevUnread = Number(c.unread_count || 0);
          return {
            ...c,
            last_body: message?.body || message?.file_name || c.last_body,
            last_at: message?.created_at || c.last_at,
            unread_count: isActive ? 0 : (fromOther ? prevUnread + 1 : prevUnread)
          };
        });
        return sortConvs(next);
      });''',
    "onMsg sortConvs",
)

# 8) socket typing handlers — add before return cleanup
must_replace(
    '''    socket.on("presence:snapshot", onSnap);
    socket.on("presence", onPresence);
    socket.on("message:new", onMsg);
    socket.on("conversation:read", onConvRead);
    socket.on("conversation:new", onNew);
    socket.on("conversation:updated", onUpdated);
    socket.on("message:deleted", onDeleted);
    socket.on("message:reaction", onReaction);
    socket.on("call:offer", onOffer);
    return () => {
      socket.off("presence:snapshot", onSnap);
      socket.off("presence", onPresence);
      socket.off("message:new", onMsg);
      socket.off("conversation:read", onConvRead);
      socket.off("conversation:new", onNew);
      socket.off("conversation:updated", onUpdated);
      socket.off("message:deleted", onDeleted);
      socket.off("message:reaction", onReaction);
      socket.off("call:offer", onOffer);
    };
  }, [socket, user.id, token]);''',
    '''    const onTyping = ({ conversationId, userId }) => {
      if (Number(userId) === Number(user.id)) return;
      const cid = Number(conversationId);
      const uid = Number(userId);
      setTypingMap((prev) => {
        const cur = { ...(prev[cid] || {}) };
        if (cur[uid]?.timer) clearTimeout(cur[uid].timer);
        const timer = setTimeout(() => {
          setTypingMap((p2) => {
            const next = { ...p2 };
            const room = { ...(next[cid] || {}) };
            delete room[uid];
            if (Object.keys(room).length) next[cid] = room;
            else delete next[cid];
            return next;
          });
        }, 3200);
        cur[uid] = { timer };
        return { ...prev, [cid]: cur };
      });
    };
    const onTypingStop = ({ conversationId, userId }) => {
      const cid = Number(conversationId);
      const uid = Number(userId);
      setTypingMap((prev) => {
        const room = { ...(prev[cid] || {}) };
        if (room[uid]?.timer) clearTimeout(room[uid].timer);
        delete room[uid];
        const next = { ...prev };
        if (Object.keys(room).length) next[cid] = room;
        else delete next[cid];
        return next;
      });
    };
    socket.on("presence:snapshot", onSnap);
    socket.on("presence", onPresence);
    socket.on("message:new", onMsg);
    socket.on("conversation:read", onConvRead);
    socket.on("conversation:new", onNew);
    socket.on("conversation:updated", onUpdated);
    socket.on("message:deleted", onDeleted);
    socket.on("message:reaction", onReaction);
    socket.on("call:offer", onOffer);
    socket.on("typing", onTyping);
    socket.on("typing:stop", onTypingStop);
    return () => {
      socket.off("presence:snapshot", onSnap);
      socket.off("presence", onPresence);
      socket.off("message:new", onMsg);
      socket.off("conversation:read", onConvRead);
      socket.off("conversation:new", onNew);
      socket.off("conversation:updated", onUpdated);
      socket.off("message:deleted", onDeleted);
      socket.off("message:reaction", onReaction);
      socket.off("call:offer", onOffer);
      socket.off("typing", onTyping);
      socket.off("typing:stop", onTypingStop);
    };
  }, [socket, user.id, token]);''',
    "typing socket handlers",
)

# 9) Clear thread search when active changes
must_replace(
    '''  useEffect(() => {
    setReplyTo(null);
    setEmojiOpen(false);
    setAttachMenuOpen(false);
    setReactStripId(null);
    setCtxMenu(null);
    setForwardMsg(null);
    if (!active) {
      setMessages([]);
      return;
    }''',
    '''  useEffect(() => {
    setReplyTo(null);
    setEmojiOpen(false);
    setAttachMenuOpen(false);
    setReactStripId(null);
    setCtxMenu(null);
    setForwardMsg(null);
    setThreadQuery("");
    setThreadSearchOpen(false);
    setThreadMatchIdx(0);
    if (!active) {
      setMessages([]);
      return;
    }''',
    "reset thread search on active",
)

# 10) send() — stop typing
must_replace(
    '''  async function send() {
    const body = text.trim();
    if (!body || !active) return;
    setText("");
    setFlash("");
    setEmojiOpen(false);
    setAttachMenuOpen(false);
    setReactStripId(null);''',
    '''  function emitTypingStop(cid) {
    if (!socket || !cid) return;
    socket.emit("typing:stop", { conversationId: cid });
    if (typingTimerRef.current) {
      clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    if (typingStopRef.current) {
      clearTimeout(typingStopRef.current);
      typingStopRef.current = null;
    }
  }

  function onComposerChange(value) {
    setText(value);
    if (!socket || !active) return;
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => {
      socket.emit("typing", { conversationId: active });
    }, 250);
    if (typingStopRef.current) clearTimeout(typingStopRef.current);
    typingStopRef.current = setTimeout(() => {
      socket.emit("typing:stop", { conversationId: active });
    }, 3000);
  }

  async function send() {
    const body = text.trim();
    if (!body || !active) return;
    emitTypingStop(active);
    setText("");
    setFlash("");
    setEmojiOpen(false);
    setAttachMenuOpen(false);
    setReactStripId(null);''',
    "typing helpers + send stop",
)

# 11) profile / password / prefs / avatar handlers — before filtered useMemo
must_replace(
    "  const filtered = useMemo(() => {\n    const q = query.trim().toLowerCase();\n    if (!q) return convs;\n    return convs.filter((c) => {\n      const title = convTitle(c, t).toLowerCase();\n      const last = String(c.last_body || \"\").toLowerCase();\n      const email = String(c.peer?.email || \"\").toLowerCase();\n      return title.includes(q) || last.includes(q) || email.includes(q);\n    });\n  }, [convs, query, t]);",
    '''  async function saveProfile(e) {
    e?.preventDefault?.();
    setProfileMsg("");
    setProfileErr("");
    const name = String(profileName || "").trim();
    if (!name) {
      setProfileErr(t.missingFields);
      return;
    }
    try {
      const res = await fetch("/api/me", {
        method: "PATCH",
        headers,
        body: JSON.stringify({ name, unit: profileUnit, locale })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setProfileErr(data.error === "missing_fields" ? t.missingFields : (data.message || t.errorGeneric));
        return;
      }
      onUserUpdate?.(data);
      setProfileMsg(t.profileSaved);
    } catch {
      setProfileErr(t.serverDown);
    }
  }

  async function savePassword(e) {
    e?.preventDefault?.();
    setPwMsg("");
    setPwErr("");
    if (!pwCurrent || !pwNew) {
      setPwErr(t.missingFields);
      return;
    }
    if (pwNew.length < 8) {
      setPwErr(t.passwordShort);
      return;
    }
    if (pwNew !== pwConfirm) {
      setPwErr(t.passwordMismatch);
      return;
    }
    try {
      const res = await fetch("/api/me/password", {
        method: "POST",
        headers,
        body: JSON.stringify({ currentPassword: pwCurrent, newPassword: pwNew })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const map = {
          wrong_password: t.wrongPassword,
          password_short: t.passwordShort,
          missing_fields: t.missingFields
        };
        setPwErr(map[data.error] || data.message || t.errorGeneric);
        return;
      }
      setPwCurrent("");
      setPwNew("");
      setPwConfirm("");
      setPwMsg(t.passwordChanged);
    } catch {
      setPwErr(t.serverDown);
    }
  }

  async function uploadAvatar(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setProfileMsg("");
    setProfileErr("");
    const fd = new FormData();
    fd.append("avatar", file);
    try {
      const res = await fetch("/api/me/avatar", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: fd
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setProfileErr(data.message || data.error || t.errorGeneric);
        e.target.value = "";
        return;
      }
      onUserUpdate?.(data);
      setProfileMsg(t.avatarUpdated);
    } catch {
      setProfileErr(t.serverDown);
    }
    e.target.value = "";
  }

  async function patchConvPrefs(cid, patch) {
    try {
      const res = await fetch(`/api/conversations/${cid}/prefs`, {
        method: "PATCH",
        headers,
        body: JSON.stringify(patch)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFlash(data.message || t.errorGeneric);
        return;
      }
      upsertConv(data);
      setHeaderMenu(false);
    } catch {
      setFlash(t.serverDown);
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = convs;
    if (q) {
      list = convs.filter((c) => {
        const title = convTitle(c, t).toLowerCase();
        const last = String(c.last_body || "").toLowerCase();
        const email = String(c.peer?.email || "").toLowerCase();
        const pname = String(c.peer?.name || "").toLowerCase();
        return title.includes(q) || last.includes(q) || email.includes(q) || pname.includes(q);
      });
    }
    return sortConvs(list);
  }, [convs, query, t]);

  const threadMatches = useMemo(() => {
    const q = threadQuery.trim().toLowerCase();
    if (!q) return [];
    return messages.filter((m) => !m.deleted && String(m.body || "").toLowerCase().includes(q));
  }, [messages, threadQuery]);

  useEffect(() => {
    setThreadMatchIdx(0);
  }, [threadQuery, active]);

  useEffect(() => {
    if (!threadMatches.length) return;
    const m = threadMatches[Math.min(threadMatchIdx, threadMatches.length - 1)];
    if (!m) return;
    setHighlightId(m.id);
    const el = document.getElementById(`msg-${m.id}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [threadMatchIdx, threadMatches]);''',
    "profile/password/prefs + enhanced search",
)

shell.write_text(st, encoding="utf-8")
print("Shell.jsx part1 written, len", len(st))
