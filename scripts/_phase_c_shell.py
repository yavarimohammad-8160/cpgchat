# -*- coding: utf-8 -*-
from pathlib import Path
p = Path(r"D:\Projects\cpgchat\web\src\pages\Shell.jsx")
s = p.read_text(encoding="utf-8")

needle = """  const [notifPerm, setNotifPerm] = useState(() => (
    typeof Notification !== \"undefined\" ? Notification.permission : \"unsupported\"
  ));"""
insert_state = needle + """
  const [notifPrefs, setNotifPrefs] = useState({ messages: \"all\", calls: 1, sound: 1, preview: 1 });
  const notifPrefsRef = useRef(notifPrefs);"""
if "notifPrefs" not in s:
    if needle not in s:
        raise SystemExit("notifPerm state not found")
    s = s.replace(needle, insert_state, 1)

if "notifPrefsRef.current = notifPrefs" not in s:
    s = s.replace(
        "desktopNotifsRef.current = desktopNotifs;",
        "desktopNotifsRef.current = desktopNotifs;\n  notifPrefsRef.current = notifPrefs;",
        1,
    )

load_effect = """
  useEffect(() => {
    if (!token) return;
    fetch("/api/me/notif-prefs", { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        const next = {
          messages: data.messages === "mentions_only" || data.messages === "off" ? data.messages : "all",
          calls: data.calls ? 1 : 0,
          sound: data.sound ? 1 : 0,
          preview: data.preview ? 1 : 0
        };
        setNotifPrefs(next);
      })
      .catch(() => {});
  }, [token]);

"""
if "/api/me/notif-prefs" not in s:
    target = """  useEffect(() => {
    setProfileName(user?.name || "");
    setProfileUnit(user?.unit || "");
  }, [user?.id, user?.name, user?.unit]);"""
    if target not in s:
        raise SystemExit("profile useEffect not found")
    s = s.replace(target, target + "\n" + load_effect, 1)

old_fn_start = "  function showDesktopNotification(conversationId, message) {"
idx = s.find(old_fn_start)
if idx < 0:
    # maybe already patched
    if "playNotifBeep" not in s:
        raise SystemExit("showDesktopNotification not found")
else:
    idx2 = s.find("  async function enableDesktopNotifs()", idx)
    if idx2 < 0:
        raise SystemExit("enableDesktopNotifs not found")
    new_fn = r'''  function playNotifBeep() {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = 880;
      g.gain.value = 0.04;
      o.connect(g);
      g.connect(ctx.destination);
      o.start();
      setTimeout(() => {
        try { o.stop(); ctx.close(); } catch { /* */ }
      }, 120);
    } catch { /* */ }
  }

  function showDesktopNotification(conversationId, message, kind = "message") {
    if (!desktopNotifsRef.current) return;
    if (typeof Notification === "undefined") return;
    if (Notification.permission !== "granted") return;
    const prefs = notifPrefsRef.current || { messages: "all", calls: 1, sound: 1, preview: 1 };
    if (kind === "call") {
      if (!prefs.calls) return;
    } else {
      if (prefs.messages === "off") return;
    }
    if (document.hasFocus() && Number(conversationId) === Number(activeRef.current) && viewRef.current === "chats") {
      return;
    }
    const conv = (convsRef.current || []).find((c) => Number(c.id) === Number(conversationId));
    const mentioned = Array.isArray(message?.mentions)
      && message.mentions.map(Number).includes(Number(user.id));
    // Muted chats stay quiet unless this user was @mentioned
    if (conv && Number(conv.muted) && !mentioned) return;
    if (kind !== "call" && prefs.messages === "mentions_only" && !mentioned) return;
    const title = conv
      ? (conv.type === "dm" ? (conv.peer?.name || conv.title || "CPGChat") : (conv.title || "CPGChat"))
      : (message?.sender_name || "CPGChat");
    let body = message?.deleted
      ? ""
      : (message?.body || message?.file_name || "…");
    if (!prefs.preview) body = t.notifHiddenPreview || "New message";
    const notifTitle = mentioned
      ? `${message?.sender_name || title} ${t.mentionedYou || "mentioned you"}`
      : title;
    try {
      const n = new Notification(notifTitle, {
        body: String(body).slice(0, 140),
        tag: `cpgchat-conv-${conversationId}`,
        renotify: true
      });
      if (prefs.sound) playNotifBeep();
      n.onclick = () => {
        try { window.focus(); } catch { /* */ }
        setView("chats");
        setActive(Number(conversationId));
        setMobileList(false);
        n.close();
      };
    } catch { /* ignore */ }
  }

'''
    s = s[:idx] + new_fn + s[idx2:]

if "async function saveNotifPrefs" not in s:
    helper = r'''
  async function saveNotifPrefs(patch) {
    const prev = notifPrefs;
    const next = { ...prev, ...patch };
    setNotifPrefs(next);
    try {
      const res = await fetch("/api/me/notif-prefs", {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(next)
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data) {
        setNotifPrefs({
          messages: data.messages === "mentions_only" || data.messages === "off" ? data.messages : "all",
          calls: data.calls ? 1 : 0,
          sound: data.sound ? 1 : 0,
          preview: data.preview ? 1 : 0
        });
      } else {
        setNotifPrefs(prev);
      }
    } catch {
      setNotifPrefs(prev);
    }
  }

'''
    s = s.replace("  function sendTestNotification() {", helper + "  function sendTestNotification() {", 1)

old_card_end = """                    <button
                      type=\"button\"
                      className=\"settings-test-btn\"
                      disabled={!(desktopNotifs && notifPerm === \"granted\")}
                      onClick={sendTestNotification}
                    >
                      {t.notifTest || \"Send test notification\"}
                    </button>
                  </div>"""

new_card_end = """                    <button
                      type=\"button\"
                      className=\"settings-test-btn\"
                      disabled={!(desktopNotifs && notifPerm === \"granted\")}
                      onClick={sendTestNotification}
                    >
                      {t.notifTest || \"Send test notification\"}
                    </button>
                    <label className=\"settings-label\" style={{ marginTop: 14 }}>{t.notifMessages || \"Messages\"}</label>
                    <select
                      className=\"settings-input\"
                      value={notifPrefs.messages}
                      onChange={(e) => saveNotifPrefs({ messages: e.target.value })}
                    >
                      <option value=\"all\">{t.notifMessagesAll || \"All messages\"}</option>
                      <option value=\"mentions_only\">{t.notifMessagesMentions || \"Mentions only\"}</option>
                      <option value=\"off\">{t.notifMessagesOff || \"Off\"}</option>
                    </select>
                    <div className=\"settings-toggle-row\">
                      <span>{t.notifCalls || \"Call invites\"}</span>
                      <button
                        type=\"button\"
                        className={`settings-toggle ${notifPrefs.calls ? \"on\" : \"\"}`}
                        role=\"switch\"
                        aria-checked={!!notifPrefs.calls}
                        onClick={() => saveNotifPrefs({ calls: notifPrefs.calls ? 0 : 1 })}
                      />
                    </div>
                    <div className=\"settings-toggle-row\">
                      <span>{t.notifSound || \"Sound\"}</span>
                      <button
                        type=\"button\"
                        className={`settings-toggle ${notifPrefs.sound ? \"on\" : \"\"}`}
                        role=\"switch\"
                        aria-checked={!!notifPrefs.sound}
                        onClick={() => saveNotifPrefs({ sound: notifPrefs.sound ? 0 : 1 })}
                      />
                    </div>
                    <div className=\"settings-toggle-row\">
                      <span>{t.notifPreview || \"Show message preview\"}</span>
                      <button
                        type=\"button\"
                        className={`settings-toggle ${notifPrefs.preview ? \"on\" : \"\"}`}
                        role=\"switch\"
                        aria-checked={!!notifPrefs.preview}
                        onClick={() => saveNotifPrefs({ preview: notifPrefs.preview ? 0 : 1 })}
                      />
                    </div>
                  </div>"""

if "saveNotifPrefs({ messages" not in s:
    if old_card_end not in s:
        raise SystemExit("settings notif card end not found")
    s = s.replace(old_card_end, new_card_end, 1)

# Correct indentation (22 spaces base for inner list content from dump)
old_title = """                    <span className=\"conv-title\">
                      {isSavedConv(c) ? <span className=\"saved-mark\" title={title}>🔖</span> : null}
                      {!isSavedConv(c) && Number(c.pinned) ? <span className=\"pin-mark\" title={t.pinChat}>📌</span> : null}
                      {Number(c.muted) ? <span className=\"mute-mark\" title={t.muteChat}>🔇</span> : null}
                      {title}"""

new_title = """                    <span className=\"conv-title\">
                      {isSavedConv(c) ? <span className=\"saved-mark\" title={title}>🔖</span> : null}
                      {!isSavedConv(c) && Number(c.pinned) ? <span className=\"pin-mark\" title={t.pinChat}>📌</span> : null}
                      {Number(c.muted) ? <span className=\"mute-mark\" title={t.muteChat}>🔇</span> : null}
                      {c.kind === \"unit\" ? <span className=\"channel-badge unit\" title={t.channelKindUnit || \"Unit\"}>🏢</span> : null}
                      {c.kind === \"project\" ? <span className=\"channel-badge project\" title={t.channelKindProject || \"Project\"}>📁</span> : null}
                      {title}"""

if "channel-badge" not in s:
    if old_title not in s:
        # debug: show nearby
        i = s.find("conv-title")
        print(repr(s[i:i+280]))
        raise SystemExit("conv-title block not found")
    s = s.replace(old_title, new_title, 1)

marker = 'c.type === "group" ? `${t.memberCount.replace("{n}", String(c.member_count || 0))} · ` : ""'
if 'channelKindUnit || "Unit"}${c.unit_key' not in s and 'c.kind === "unit" ? `${t.channelKindUnit' not in s:
    wrapped = "{" + marker + "}"
    repl_inner = (
        'c.type === "group" && c.kind === "unit" ? `${t.channelKindUnit || "Unit"}${c.unit_key ? ` · ${c.unit_key}` : ""} · ` : ""}\n'
        '                      {c.type === "group" && c.kind === "project" ? `${t.channelKindProject || "Project"} · ` : ""}\n'
        '                      {c.type === "group" ? `${t.memberCount.replace("{n}", String(c.member_count || 0))} · ` : ""}'
    )
    if wrapped in s:
        s = s.replace(wrapped, "{" + repl_inner, 1)  # note: already includes closing from last piece
        # fix: last piece already has closing }, so wrapped replace should be:
        # Actually repl_inner ends with ` : ""}` which has closing brace — good for the last expression only.
        # Wait I started with { + repl_inner without final } for first two... 
        # Better replace just the marker line content carefully.
    else:
        print("WARN subtitle wrapped not found")

# Redo subtitle more carefully if needed
old_line = '                      {c.type === "group" ? `${t.memberCount.replace("{n}", String(c.member_count || 0))} · ` : ""}'
new_lines = (
    '                      {c.type === "group" && c.kind === "unit" ? `${t.channelKindUnit || "Unit"}${c.unit_key ? ` · ${c.unit_key}` : ""} · ` : ""}\n'
    '                      {c.type === "group" && c.kind === "project" ? `${t.channelKindProject || "Project"} · ` : ""}\n'
    '                      {c.type === "group" ? `${t.memberCount.replace("{n}", String(c.member_count || 0))} · ` : ""}'
)
if 'c.kind === "unit" ? `${t.channelKindUnit' not in s:
    if old_line in s:
        s = s.replace(old_line, new_lines, 1)
    else:
        print("WARN old_line subtitle not found", repr(old_line[:60]))

p.write_text(s, encoding="utf-8", newline="\n")
print("Shell.jsx patched", len(s))
for n in ["notifPrefs", "playNotifBeep", "saveNotifPrefs", "channel-badge", "mentions_only", "notifHiddenPreview", "channelKindUnit"]:
    print(n, "OK" if n in s else "MISSING")