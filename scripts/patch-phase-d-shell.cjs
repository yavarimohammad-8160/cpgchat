const fs = require("fs");
const path = "D:/Projects/cpgchat/web/src/pages/Shell.jsx";
let c = fs.readFileSync(path, "utf8");

function once(label, find, repl) {
  if (!c.includes(find)) {
    console.log("MISS:", label);
    return false;
  }
  // only replace first occurrence
  c = c.replace(find, repl);
  console.log("OK:", label);
  return true;
}

// groupCallRef
once(
  "groupCallRef",
  "  const callRef = useRef(null);\n",
  "  const callRef = useRef(null);\n  const groupCallRef = useRef(null);\n"
);
once(
  "groupCallRef sync",
  "  callRef.current = call;\n",
  "  callRef.current = call;\n  groupCallRef.current = groupCall;\n"
);

// startGroupCall after startCall
const startCallFn = `  function startCall(video) {
    if (!current || current.type !== "dm" || !current.peer?.id) return;
    if (!onlineIds.has(Number(current.peer.id))) {
      setFlash(t.peerUnavailable);
      return;
    }
    if (call) return;
    setFlash("");
    setCall({
      role: "caller",
      video: !!video,
      peerId: Number(current.peer.id),
      peerName: convTitle(current, t)
    });
  }`;

const startCallPlus = `  function startCall(video) {
    if (!current || current.type !== "dm" || !current.peer?.id) return;
    if (!onlineIds.has(Number(current.peer.id))) {
      setFlash(t.peerUnavailable);
      return;
    }
    if (call || groupCall) return;
    setFlash("");
    setCall({
      role: "caller",
      video: !!video,
      peerId: Number(current.peer.id),
      peerName: convTitle(current, t)
    });
  }

  function startGroupCall(video) {
    if (!current || current.type !== "group") return;
    if (call || groupCall) return;
    setFlash("");
    setGroupCall({
      conversationId: Number(current.id),
      title: convTitle(current, t),
      video: !!video,
      invitePeers: true
    });
    setGcallActive((prev) => ({ ...prev, [current.id]: { video: !!video, from: user.id } }));
  }

  function joinGroupCall(video, convId, title) {
    if (call || groupCall) return;
    const cid = Number(convId || current?.id);
    if (!cid) return;
    setFlash("");
    setGroupCall({
      conversationId: cid,
      title: title || convTitle(current, t) || t.groupCall,
      video: !!video,
      invitePeers: false
    });
  }`;

once("startGroupCall", startCallFn, startCallPlus);

// Enable group header buttons
const disabledBtns = `                  ) : (
                    <>
                      <button type="button" className="ghost" disabled title={t.soonTooltip}>
                        <Icon d={ICONS.calls} size={20} className="" />
                      </button>
                      <button type="button" className="ghost" disabled title={t.soonTooltip}>
                        <Icon d={ICONS.video} size={20} className="" />
                      </button>
                    </>
                  )}`;

const enabledBtns = `                  ) : (
                    <>
                      <button type="button" className="ghost" title={t.voice} onClick={() => (gcallActive[current.id] ? joinGroupCall(false) : startGroupCall(false))}>
                        <Icon d={ICONS.calls} size={20} className="" />
                      </button>
                      <button type="button" className="ghost" title={t.video} onClick={() => (gcallActive[current.id] ? joinGroupCall(true) : startGroupCall(true))}>
                        <Icon d={ICONS.video} size={20} className="" />
                      </button>
                      {gcallActive[current.id] ? (
                        <span className="gcall-live-dot" title={t.groupCallActive || "Call in progress"} />
                      ) : null}
                    </>
                  )}`;

once("group buttons", disabledBtns, enabledBtns);

// Overlay: extend to include group
const oldOverlay = `  const overlay = call && socket ? (
    <CallOverlay
      t={t}
      socket={socket}
      call={call}
      iceServers={iceServers}
      onSendFile={() => {
        setView("chats");
        setAttachMenuOpen(true);
        setTimeout(() => fileRef.current?.click(), 50);
      }}
      onEnd={(info) => {
        setCall(null);
        if (info) persistCallLog(info);
      }}
    />
  ) : null;`;

const newOverlay = `  const overlay = call && socket ? (
    <CallOverlay
      t={t}
      socket={socket}
      call={call}
      iceServers={iceServers}
      onSendFile={() => {
        setView("chats");
        setAttachMenuOpen(true);
        setTimeout(() => fileRef.current?.click(), 50);
      }}
      onEnd={(info) => {
        setCall(null);
        if (info) persistCallLog(info);
      }}
    />
  ) : groupCall && socket ? (
    <GroupCallOverlay
      t={t}
      socket={socket}
      call={groupCall}
      iceServers={iceServers}
      selfId={user.id}
      selfName={user.name}
      onEnd={(info) => {
        const cid = groupCall?.conversationId;
        setGroupCall(null);
        if (cid) {
          setGcallActive((prev) => {
            const next = { ...prev };
            delete next[cid];
            return next;
          });
        }
        if (info) persistCallLog(info);
      }}
    />
  ) : null;`;

once("overlay", oldOverlay, newOverlay);

// Socket: busy check for 1:1 should also consider groupCall
once(
  "busy check",
  "      if (callRef.current) {\n        // Same peer: mid-call renegotiation (e.g. screen share) — CallOverlay handles call:offer\n        if (Number(callRef.current.peerId) === Number(p.from)) return;\n        socket.emit(\"call:hangup\", { to: p.from, reason: \"busy\" });\n        return;\n      }",
  "      if (callRef.current || groupCallRef.current) {\n        // Same peer: mid-call renegotiation (e.g. screen share) — CallOverlay handles call:offer\n        if (callRef.current && Number(callRef.current.peerId) === Number(p.from)) return;\n        socket.emit(\"call:hangup\", { to: p.from, reason: \"busy\" });\n        return;\n      }"
);

// Add gcall invite / peer-joined listeners near call:offer registration
once(
  "register invite",
  '    socket.on("call:offer", onOffer);\n',
  `    const onGInvite = (p) => {
      const cid = Number(p.conversationId);
      if (!cid) return;
      setGcallActive((prev) => ({ ...prev, [cid]: { video: !!p.video, from: p.from, title: p.title || "" } }));
      if (groupCallRef.current || callRef.current) return;
      setFlash((t.groupCallInvite || "{name} started a group call").replace("{name}", p.name || t.user));
      if (desktopNotifsRef.current && notifPrefsRef.current?.calls !== false && Notification.permission === "granted") {
        try {
          const n = new Notification(t.groupCall || "Group call", {
            body: (t.groupCallInvite || "{name} started a group call").replace("{name}", p.name || ""),
            tag: "gcall-" + cid
          });
          n.onclick = () => {
            window.focus();
            setActive(cid);
            setView("chats");
            setMobileList(false);
          };
        } catch { /* */ }
      }
    };
    const onGJoinedBanner = (p) => {
      const cid = Number(p.conversationId);
      if (!cid) return;
      setGcallActive((prev) => ({ ...prev, [cid]: { video: !!p.video, from: p.id } }));
    };
    const onGLeftBanner = (p) => {
      const cid = Number(p.conversationId);
      if (!cid) return;
      // keep indicator until local leave; server may still have peers
    };
    socket.on("call:offer", onOffer);
    socket.on("gcall:invite", onGInvite);
    socket.on("gcall:peer-joined", onGJoinedBanner);
    socket.on("gcall:peer-left", onGLeftBanner);
`
);

once(
  "unregister invite",
  '      socket.off("call:offer", onOffer);\n',
  `      socket.off("call:offer", onOffer);
      socket.off("gcall:invite", onGInvite);
      socket.off("gcall:peer-joined", onGJoinedBanner);
      socket.off("gcall:peer-left", onGLeftBanner);
`
);

// PWA beforeinstallprompt effect — insert after profile useEffect
const profileFx = `  useEffect(() => {
    setProfileName(user?.name || "");
    setProfileUnit(user?.unit || "");
  }, [user?.id, user?.name, user?.unit]);
`;

const pwaFx = `  useEffect(() => {
    setProfileName(user?.name || "");
    setProfileUnit(user?.unit || "");
  }, [user?.id, user?.name, user?.unit]);

  useEffect(() => {
    function onBip(e) {
      e.preventDefault();
      setDeferredInstall(e);
    }
    function onInstalled() {
      setPwaInstalled(true);
      setDeferredInstall(null);
    }
    window.addEventListener("beforeinstallprompt", onBip);
    window.addEventListener("appinstalled", onInstalled);
    const mq = window.matchMedia?.("(display-mode: standalone)");
    const onMq = () => setPwaInstalled(!!(mq?.matches || window.navigator.standalone === true));
    mq?.addEventListener?.("change", onMq);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBip);
      window.removeEventListener("appinstalled", onInstalled);
      mq?.removeEventListener?.("change", onMq);
    };
  }, []);
`;

once("pwa effect", profileFx, pwaFx);

// Settings install card before logout card
const logoutCard = `                  <div className="settings-card">
                    <button type="button" className="danger-btn" onClick={onLogout}>{t.logout}</button>
                  </div>`;

const installCard = `                  <div className="settings-card">
                    <strong>{t.installApp || "Install app"}</strong>
                    <p className="hint">{t.installAppHint || "Install CPGChat as an app (HTTPS required: CPGChat.cpg-pars.com)."}</p>
                    {pwaInstalled ? (
                      <p className="settings-ok">{t.appInstalled || "Installed"}</p>
                    ) : deferredInstall ? (
                      <button
                        type="button"
                        className="settings-primary-btn"
                        onClick={async () => {
                          try {
                            deferredInstall.prompt();
                            const choice = await deferredInstall.userChoice;
                            if (choice?.outcome === "accepted") setPwaInstalled(true);
                          } catch { /* */ }
                          setDeferredInstall(null);
                        }}
                      >
                        {t.installAppButton || "Install"}
                      </button>
                    ) : (
                      <p className="hint">{t.installAppManual || "Chrome menu → Install app / Add to Home Screen."}</p>
                    )}
                  </div>
                  <div className="settings-card">
                    <button type="button" className="danger-btn" onClick={onLogout}>{t.logout}</button>
                  </div>`;

once("install settings", logoutCard, installCard);

// persistCallLog: allow group logs
once(
  "persist group",
  `  async function persistCallLog(info) {
    if (!info?.peerId || !token) return;
    try {
      await api("/api/call-logs", {
        method: "POST",
        body: JSON.stringify({
          peer_id: info.peerId,
          video: !!info.video,
          direction: info.direction === "in" ? "in" : "out",
          duration_sec: info.duration_sec || 0,
          status: info.status || "ended",
          started_at: info.started_at || undefined
        })
      });
      if (viewRef.current === "calls") loadCallLogs().catch(() => {});
    } catch { /* */ }
  }`,
  `  async function persistCallLog(info) {
    if (!token) return;
    if (!info?.peerId && !info?.conversationId) return;
    try {
      await api("/api/call-logs", {
        method: "POST",
        body: JSON.stringify({
          peer_id: info.peerId || undefined,
          conversation_id: info.conversationId || undefined,
          mode: info.mode || undefined,
          video: !!info.video,
          direction: info.direction === "in" ? "in" : "out",
          duration_sec: info.duration_sec || 0,
          status: info.status || "ended",
          started_at: info.started_at || undefined
        })
      });
      if (viewRef.current === "calls") loadCallLogs().catch(() => {});
    } catch { /* */ }
  }`
);

fs.writeFileSync(path, c);
console.log("Shell.jsx patched, bytes", c.length);
