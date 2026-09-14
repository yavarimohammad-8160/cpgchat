# -*- coding: utf-8 -*-
from pathlib import Path

shell = Path(r"D:\Projects\cpgchat\web\src\pages\Shell.jsx")
st = shell.read_text(encoding="utf-8")

def must_replace(old, new, label):
    global st
    if old not in st:
        raise SystemExit(f"MISSING: {label}\n--- snippet ---\n{old[:200]}")
    st = st.replace(old, new, 1)
    print("OK", label)

# Nav user avatar
must_replace(
    '''        <div className="nav-user" title={meName}>
          <span className="avatar sm" style={{ background: avatarColor(user.id) }}>{initialOf(user, t)}</span>
          <span className="nav-user-name">{meName}</span>
        </div>''',
    '''        <div className="nav-user" title={meName}>
          <UserAvatar user={user} t={t} size="sm" />
          <span className="nav-user-name">{meName}</span>
        </div>''',
    "nav UserAvatar",
)

# Conversation list avatar + pin/mute badges
must_replace(
    '''                <span className="avatar" style={{ background: avatarColor(aid) }}>
                  {initialOf({ name: title }, t)}
                  <span className={`dot ${online ? "on" : ""}`} title={online ? t.online : t.offline} />
                </span>
                <span className="conv-body">
                  <span className="conv-top">
                    <span className="conv-title">{title}</span>
                    <time className="conv-time">{formatTime(c.last_at, locale)}</time>
                  </span>
                  <span className="conv-bottom">
                    <span className="conv-preview">
                      {c.type === "group" ? `${t.memberCount.replace("{n}", String(c.member_count || 0))} · ` : ""}
                      {c.last_body || t.emptyRoom}
                    </span>
                    {unread > 0 ? (
                      <span className="unread-badge" title={t.unread}>
                        {unread > 99 ? "99+" : unread}
                      </span>
                    ) : null}
                  </span>
                </span>''',
    '''                {c.type === "dm" && c.peer ? (
                  <UserAvatar user={c.peer} t={t}>
                  </UserAvatar>
                ) : (
                  <span className="avatar" style={{ background: avatarColor(aid) }}>
                    {initialOf({ name: title }, t)}
                  </span>
                )}
                <span className={`dot-wrap ${c.type === "dm" ? "over-avatar" : ""}`}>
                  {(c.type === "dm" ? (
                    <span className={`dot ${online ? "on" : ""}`} title={online ? t.online : t.offline} />
                  ) : (
                    <span className={`dot ${online ? "on" : ""}`} title={online ? t.online : t.offline} style={{ position: "absolute", insetInlineEnd: 0, bottom: 0 }} />
                  ))}
                </span>
                <span className="conv-body">
                  <span className="conv-top">
                    <span className="conv-title">
                      {Number(c.pinned) ? <span className="pin-mark" title={t.pinChat}>📌</span> : null}
                      {Number(c.muted) ? <span className="mute-mark" title={t.muteChat}>🔇</span> : null}
                      {title}
                    </span>
                    <time className="conv-time">{formatTime(c.last_at, locale)}</time>
                  </span>
                  <span className="conv-bottom">
                    <span className="conv-preview">
                      {c.type === "group" ? `${t.memberCount.replace("{n}", String(c.member_count || 0))} · ` : ""}
                      {c.last_body || t.emptyRoom}
                    </span>
                    {unread > 0 ? (
                      <span className="unread-badge" title={t.unread}>
                        {unread > 99 ? "99+" : unread}
                      </span>
                    ) : null}
                  </span>
                </span>''',
    "list avatar pin mute",
)

# Fix the awkward UserAvatar children - UserAvatar doesn't take children. Let me fix that properly.
# Actually I made a mess with dot-wrap. Let me redo list item avatar more cleanly.
st = st.replace(
    '''                {c.type === "dm" && c.peer ? (
                  <UserAvatar user={c.peer} t={t}>
                  </UserAvatar>
                ) : (
                  <span className="avatar" style={{ background: avatarColor(aid) }}>
                    {initialOf({ name: title }, t)}
                  </span>
                )}
                <span className={`dot-wrap ${c.type === "dm" ? "over-avatar" : ""}`}>
                  {(c.type === "dm" ? (
                    <span className={`dot ${online ? "on" : ""}`} title={online ? t.online : t.offline} />
                  ) : (
                    <span className={`dot ${online ? "on" : ""}`} title={online ? t.online : t.offline} style={{ position: "absolute", insetInlineEnd: 0, bottom: 0 }} />
                  ))}
                </span>''',
    '''                <span className="avatar-slot">
                  {c.type === "dm" && c.peer ? (
                    <UserAvatar user={c.peer} t={t} />
                  ) : (
                    <span className="avatar" style={{ background: avatarColor(aid) }}>
                      {initialOf({ name: title }, t)}
                    </span>
                  )}
                  <span className={`dot ${online ? "on" : ""}`} title={online ? t.online : t.offline} />
                </span>''',
    1,
)
print("OK list avatar cleanup")

# Forward modal avatar — leave as is for now (optional)

# Settings panel — insert profile + password before locale card
must_replace(
    '''              {view === "settings" ? (
                <div className="panel-scroll settings-panel">
                  <div className="settings-card">
                    <label className="settings-label">{t.defaultLocale}</label>''',
    '''              {view === "settings" ? (
                <div className="panel-scroll settings-panel">
                  <div className="settings-card">
                    <strong>{t.profile}</strong>
                    <div className="settings-avatar-row">
                      <UserAvatar user={user} t={t} size="lg" />
                      <div>
                        <input ref={avatarFileRef} className="file-native" type="file" accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" onChange={uploadAvatar} />
                        <button type="button" className="settings-test-btn" onClick={() => avatarFileRef.current?.click()}>
                          {user?.avatar_url ? t.changeAvatar : t.uploadAvatar}
                        </button>
                        <p className="hint">{t.avatarHint}</p>
                      </div>
                    </div>
                    <form className="settings-form" onSubmit={saveProfile}>
                      <label className="settings-label">{t.displayName}</label>
                      <input className="settings-input" value={profileName} onChange={(e) => setProfileName(e.target.value)} autoComplete="name" />
                      <label className="settings-label">{t.unit}</label>
                      <input className="settings-input" value={profileUnit} onChange={(e) => setProfileUnit(e.target.value)} />
                      <button type="submit" className="settings-primary-btn">{t.saveProfile}</button>
                      {profileMsg ? <p className="settings-ok">{profileMsg}</p> : null}
                      {profileErr ? <p className="settings-err">{profileErr}</p> : null}
                    </form>
                  </div>
                  <div className="settings-card">
                    <strong>{t.changePassword}</strong>
                    <form className="settings-form" onSubmit={savePassword}>
                      <label className="settings-label">{t.currentPassword}</label>
                      <input className="settings-input" type="password" value={pwCurrent} onChange={(e) => setPwCurrent(e.target.value)} autoComplete="current-password" />
                      <label className="settings-label">{t.newPassword}</label>
                      <input className="settings-input" type="password" value={pwNew} onChange={(e) => setPwNew(e.target.value)} autoComplete="new-password" />
                      <label className="settings-label">{t.confirmPassword}</label>
                      <input className="settings-input" type="password" value={pwConfirm} onChange={(e) => setPwConfirm(e.target.value)} autoComplete="new-password" />
                      <button type="submit" className="settings-primary-btn">{t.savePassword}</button>
                      {pwMsg ? <p className="settings-ok">{pwMsg}</p> : null}
                      {pwErr ? <p className="settings-err">{pwErr}</p> : null}
                    </form>
                  </div>
                  <div className="settings-card">
                    <label className="settings-label">{t.defaultLocale}</label>''',
    "settings profile+password",
)

# Thread header avatar
must_replace(
    '''                <div className="thread-who">
                  <span className="avatar" style={{ background: avatarColor(convAvatarId(current)) }}>
                    {initialOf({ name: convTitle(current, t) }, t)}
                  </span>
                  <div>
                    <strong className="thread-title">{convTitle(current, t)}</strong>
                    <div className="thread-sub">
                      {isGroup
                        ? t.memberCount.replace("{n}", String(current.member_count || current.member_ids?.length || 0))
                        : (peerOnline ? t.online : t.offline)}
                    </div>
                  </div>
                </div>''',
    '''                <div className="thread-who">
                  {current.type === "dm" && current.peer ? (
                    <UserAvatar user={current.peer} t={t} />
                  ) : (
                    <span className="avatar" style={{ background: avatarColor(convAvatarId(current)) }}>
                      {initialOf({ name: convTitle(current, t) }, t)}
                    </span>
                  )}
                  <div>
                    <strong className="thread-title">
                      {Number(current.pinned) ? <span className="pin-mark">📌</span> : null}
                      {convTitle(current, t)}
                    </strong>
                    <div className="thread-sub">
                      {(() => {
                        const typers = Object.keys(typingMap[current.id] || {});
                        if (typers.length) {
                          if (typers.length === 1 && current.type === "dm" && current.peer) {
                            return (t.typing || "{name} is typing…").replace("{name}", convTitle(current, t));
                          }
                          if (typers.length === 1) {
                            return (t.typing || "{name} is typing…").replace("{name}", t.user);
                          }
                          return t.typingMany || "Several people are typing…";
                        }
                        return isGroup
                          ? t.memberCount.replace("{n}", String(current.member_count || current.member_ids?.length || 0))
                          : (peerOnline ? t.online : t.offline);
                      })()}
                    </div>
                  </div>
                </div>''',
    "thread header avatar+typing",
)

# Header menu — add pin/mute/search before leave
must_replace(
    '''                  <button
                    type="button"
                    className="ghost"
                    title={t.leaveChat}
                    onClick={() => setHeaderMenu((v) => !v)}
                  >
                    <Icon d={ICONS.more} size={20} className="" />
                  </button>
                  {headerMenu ? (
                    leaveId === current.id ? (
                      <>
                        <button type="button" className="ghost texty danger" onClick={() => leaveConversation(current.id)}>{t.confirm}</button>
                        <button type="button" className="ghost texty" onClick={() => { setLeaveId(null); setHeaderMenu(false); }}>{t.cancel}</button>
                      </>
                    ) : (
                      <button type="button" className="ghost texty" onClick={() => setLeaveId(current.id)}>{t.leaveChat}</button>
                    )
                  ) : null}
                </div>
              </header>
              {flash ? <div className="banner error">{flash}</div> : null}''',
    '''                  <button
                    type="button"
                    className={`ghost ${threadSearchOpen ? "on" : ""}`}
                    title={t.searchInChat}
                    onClick={() => setThreadSearchOpen((v) => !v)}
                  >
                    <Icon d={ICONS.search} size={20} className="" />
                  </button>
                  <button
                    type="button"
                    className="ghost"
                    title={t.leaveChat}
                    onClick={() => setHeaderMenu((v) => !v)}
                  >
                    <Icon d={ICONS.more} size={20} className="" />
                  </button>
                  {headerMenu ? (
                    <div className="header-menu-pop">
                      <button
                        type="button"
                        className="ghost texty"
                        onClick={() => patchConvPrefs(current.id, { pinned: !Number(current.pinned) })}
                      >
                        {Number(current.pinned) ? t.unpinChat : t.pinChat}
                      </button>
                      <button
                        type="button"
                        className="ghost texty"
                        onClick={() => patchConvPrefs(current.id, { muted: !Number(current.muted) })}
                      >
                        {Number(current.muted) ? t.unmuteChat : t.muteChat}
                      </button>
                      {leaveId === current.id ? (
                        <>
                          <button type="button" className="ghost texty danger" onClick={() => leaveConversation(current.id)}>{t.confirm}</button>
                          <button type="button" className="ghost texty" onClick={() => { setLeaveId(null); setHeaderMenu(false); }}>{t.cancel}</button>
                        </>
                      ) : (
                        <button type="button" className="ghost texty" onClick={() => setLeaveId(current.id)}>{t.leaveChat}</button>
                      )}
                    </div>
                  ) : null}
                </div>
              </header>
              {threadSearchOpen ? (
                <div className="thread-search-bar">
                  <input
                    className="thread-search-input"
                    placeholder={t.searchInChat}
                    value={threadQuery}
                    onChange={(e) => setThreadQuery(e.target.value)}
                    autoFocus
                  />
                  <span className="thread-search-meta">
                    {threadQuery.trim()
                      ? (threadMatches.length
                        ? (t.searchMatches || "{n} matches").replace("{n}", String(threadMatches.length))
                        : t.noMessageMatches)
                      : ""}
                  </span>
                  <button
                    type="button"
                    className="ghost texty"
                    disabled={!threadMatches.length}
                    onClick={() => setThreadMatchIdx((i) => (i - 1 + threadMatches.length) % threadMatches.length)}
                  >{t.jumpPrev}</button>
                  <button
                    type="button"
                    className="ghost texty"
                    disabled={!threadMatches.length}
                    onClick={() => setThreadMatchIdx((i) => (i + 1) % threadMatches.length)}
                  >{t.jumpNext}</button>
                  <button
                    type="button"
                    className="ghost texty"
                    onClick={() => { setThreadQuery(""); setThreadSearchOpen(false); setHighlightId(null); }}
                  >{t.clearSearch}</button>
                </div>
              ) : null}
              {flash ? <div className="banner error">{flash}</div> : null}''',
    "header pin/mute/search UI",
)

# Message body highlight for search + group avatar
# Find the msg-name line and enhance body rendering
# Composer onChange
must_replace(
    '''                    <input
                      ref={inputRef}
                      className="composer-input"
                      value={text}
                      placeholder={t.placeholder}
                      onChange={(e) => setText(e.target.value)}
                      onFocus={() => { setAttachMenuOpen(false); setReactStripId(null); }}
                      autoComplete="off"
                    />''',
    '''                    <input
                      ref={inputRef}
                      className="composer-input"
                      value={text}
                      placeholder={t.placeholder}
                      onChange={(e) => onComposerChange(e.target.value)}
                      onFocus={() => { setAttachMenuOpen(false); setReactStripId(null); }}
                      onBlur={() => emitTypingStop(active)}
                      autoComplete="off"
                    />''',
    "composer typing onChange/blur",
)

# Highlight match in message body — replace bodyText usage in bubble
# Look for how body is rendered
# Search for msg-name and body rendering
idx = st.find("{isGroup && !mine ? <div className=\"msg-name\">{sender}</div> : null}")
print("msg-name idx", idx)

# Add highlight helper near snippetOf if not present
if "function highlightText" not in st:
    must_replace(
        '''function snippetOf(m) {
  if (!m) return "";
  if (m.deleted) return "";
  if (m.body) return String(m.body).slice(0, 120);
  if (m.file_name) return m.file_name;
  return "";
}''',
        '''function snippetOf(m) {
  if (!m) return "";
  if (m.deleted) return "";
  if (m.body) return String(m.body).slice(0, 120);
  if (m.file_name) return m.file_name;
  return "";
}

function highlightText(text, query) {
  const raw = String(text || "");
  const q = String(query || "").trim();
  if (!q) return raw;
  const lower = raw.toLowerCase();
  const ql = q.toLowerCase();
  const parts = [];
  let i = 0;
  let key = 0;
  while (i < raw.length) {
    const at = lower.indexOf(ql, i);
    if (at < 0) {
      parts.push(raw.slice(i));
      break;
    }
    if (at > i) parts.push(raw.slice(i, at));
    parts.push(<mark key={key++} className="msg-mark">{raw.slice(at, at + q.length)}</mark>);
    i = at + q.length;
  }
  return parts;
}''',
        "highlightText helper",
    )

# In message render, after msg-name, the body is somewhere. Find bodyText usage.
# Pattern typically: {bodyText} or similar
# Let's find it
import re
m = re.search(r'\{bodyText\}', st)
print("bodyText count", len(re.findall(r'\{bodyText\}', st)))

# Replace bodyText display - need context. Read around bodyText.
pos = st.find("const bodyText =")
print("bodyText decl", pos)

shell.write_text(st, encoding="utf-8")
print("part2 interim saved")
