import React, { useEffect, useRef, useState, useCallback } from "react";
import { avatarColor, initialOf, displayName } from "../names.js";

const MAX_PEERS = 8;

function waitIceGather(pc, ms = 4000) {
  if (!pc || pc.iceGatheringState === "complete") return Promise.resolve();
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      pc.removeEventListener("icegatheringstatechange", onChange);
      resolve();
    };
    const onChange = () => {
      if (pc.iceGatheringState === "complete") finish();
    };
    pc.addEventListener("icegatheringstatechange", onChange);
    setTimeout(finish, ms);
  });
}

function formatElapsed(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function mediaErrorMessage(err, t, wantVideo) {
  const name = err?.name || "";
  if (!window.isSecureContext) {
    return t.mediaInsecure || "صفحه باید https یا localhost باشد.";
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    return t.mediaUnsupported || "مرورگر رسانه را پشتیبانی نمی‌کند.";
  }
  if (name === "NotAllowedError" || name === "PermissionDeniedError") return t.micDenied;
  if (name === "NotFoundError" || name === "DevicesNotFoundError") return t.noMediaDevice;
  if (name === "NotReadableError" || name === "TrackStartError" || name === "AbortError") {
    return t.mediaBusy || (wantVideo ? "دوربین/میکروفون درگیر است." : "میکروفون درگیر است.");
  }
  return t.mediaError || `${name || "Error"}: ${err?.message || ""}`;
}

async function getLocalStream(wantVideo) {
  if (wantVideo) {
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
    } catch {
      /* fall through */
    }
  }
  return navigator.mediaDevices.getUserMedia({ audio: true, video: false });
}

async function safePlay(el) {
  if (!el) return false;
  try {
    await el.play();
    return true;
  } catch {
    return false;
  }
}

/**
 * Mesh group call overlay.
 * Polite peer = lower userId; ignores glare offers when making an offer (perfect negotiation).
 */
export default function GroupCallOverlay({
  t,
  socket,
  call,
  iceServers,
  turnReady,
  selfId,
  selfName,
  onEnd
}) {
  const pcsRef = useRef(new Map()); // peerId -> RTCPeerConnection
  const makingOfferRef = useRef(new Map());
  const pendingIceRef = useRef(new Map());
  const localStreamRef = useRef(null);
  const screenStreamRef = useRef(null);
  const cameraTrackRef = useRef(null);
  const localVideoRef = useRef(null);
  const ended = useRef(false);
  const startedAt = useRef(new Date().toISOString());
  const connectedAt = useRef(0);
  const videoWanted = useRef(!!call.video);

  const [status, setStatus] = useState("joining");
  const [muted, setMuted] = useState(false);
  const [camOff, setCamOff] = useState(!call.video);
  const [error, setError] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const [minimized, setMinimized] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const gcallCardRef = useRef(null);
  const [sharing, setSharing] = useState(false);
  const [peers, setPeers] = useState([]); // [{ id, name }]
  const [remoteStreams, setRemoteStreams] = useState({}); // id -> MediaStream
  const [needSoundGesture, setNeedSoundGesture] = useState(false);

  const ice = iceServers || [{ urls: "stun:stun.l.google.com:19302" }];
  const convId = Number(call.conversationId);
  const title = call.title || t.groupCall || "Group call";

  const isPolite = useCallback((peerId) => Number(selfId) < Number(peerId), [selfId]);

  function bumpRemote(peerId, stream) {
    setRemoteStreams((prev) => {
      if (prev[peerId] === stream) return prev;
      return { ...prev, [peerId]: stream };
    });
  }

  function removeRemote(peerId) {
    setRemoteStreams((prev) => {
      if (!(peerId in prev)) return prev;
      const next = { ...prev };
      delete next[peerId];
      return next;
    });
  }

  function wireLocalPreview() {
    const pip = localVideoRef.current;
    if (!pip) return;
    if (sharing) {
      pip.srcObject = null;
      return;
    }
    const cam = localStreamRef.current;
    if (cam && cam.getVideoTracks().some((tr) => tr.readyState === "live")) {
      pip.srcObject = cam;
      pip.muted = true;
      safePlay(pip);
    } else {
      pip.srcObject = null;
    }
  }

  function closePc(peerId) {
    const pc = pcsRef.current.get(peerId);
    if (pc) {
      try { pc.close(); } catch { /* */ }
      pcsRef.current.delete(peerId);
    }
    makingOfferRef.current.delete(peerId);
    pendingIceRef.current.delete(peerId);
    removeRemote(peerId);
  }

  function cleanupAll() {
    ended.current = true;
    try { screenStreamRef.current?.getTracks()?.forEach((tr) => tr.stop()); } catch { /* */ }
    screenStreamRef.current = null;
    for (const id of [...pcsRef.current.keys()]) closePc(id);
    localStreamRef.current?.getTracks()?.forEach((tr) => tr.stop());
    localStreamRef.current = null;
    cameraTrackRef.current = null;
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
  }

  function finish(reason) {
    if (ended.current) return;
    const duration = connectedAt.current ? Math.floor((Date.now() - connectedAt.current) / 1000) : 0;
    const peerIds = peers.map((p) => p.id);
    cleanupAll();
    onEnd?.({
      mode: "group",
      conversationId: convId,
      peerId: peerIds[0] || null,
      peerIds,
      video: !!videoWanted.current,
      direction: "out",
      duration_sec: duration,
      status: reason ? `group_${reason}` : "group_hangup",
      started_at: startedAt.current
    });
  }

  function leave(reason) {
    if (ended.current) return;
    socket?.emit("gcall:leave", { conversationId: convId });
    finish(reason || "hangup");
  }

  async function ensureLocalMedia() {
    if (localStreamRef.current) return localStreamRef.current;
    const stream = await getLocalStream(!!videoWanted.current);
    localStreamRef.current = stream;
    cameraTrackRef.current = stream.getVideoTracks()[0] || null;
    setCamOff(!cameraTrackRef.current);
    wireLocalPreview();
    return stream;
  }

  function noteIce(peerId, pc) {
    const iceSt = pc.iceConnectionState;
    const connSt = pc.connectionState;
    console.warn("[gcall]", peerId, "iceConnectionState=", iceSt, "connectionState=", connSt);
    if (connSt === "connected" || iceSt === "connected" || iceSt === "completed") {
      if (!connectedAt.current) connectedAt.current = Date.now();
      setStatus("connected");
      return;
    }
    if (iceSt === "failed" || connSt === "failed") {
      console.warn("[gcall] network cut", peerId, { iceConnectionState: iceSt, connectionState: connSt });
      setError(t.callNetworkCut || "ارتباط شبکه قطع شد");
      closePc(peerId);
      setPeers((list) => list.filter((p) => Number(p.id) !== Number(peerId)));
    }
  }

  function createPc(peerId) {
    if (pcsRef.current.has(peerId)) return pcsRef.current.get(peerId);
    const pc = new RTCPeerConnection({ iceServers: ice, iceCandidatePoolSize: 4 });
    pcsRef.current.set(peerId, pc);

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        socket.emit("gcall:signal", {
          conversationId: convId,
          to: peerId,
          type: "ice",
          candidate: ev.candidate
        });
      }
    };

    const remote = new MediaStream();
    bumpRemote(peerId, remote);

    pc.ontrack = (ev) => {
      if (ev.track && !remote.getTracks().some((tr) => tr.id === ev.track.id)) {
        remote.addTrack(ev.track);
      }
      if (ev.streams?.[0]) {
        for (const tr of ev.streams[0].getTracks()) {
          if (!remote.getTracks().some((x) => x.id === tr.id)) remote.addTrack(tr);
        }
      }
      bumpRemote(peerId, remote);
      ev.track?.addEventListener("unmute", () => bumpRemote(peerId, remote));
      ev.track?.addEventListener("ended", () => bumpRemote(peerId, remote));
    };

    pc.onconnectionstatechange = () => noteIce(peerId, pc);
    pc.oniceconnectionstatechange = () => noteIce(peerId, pc);

    return pc;
  }

  async function addLocalToPc(pc) {
    const stream = await ensureLocalMedia();
    for (const track of stream.getTracks()) {
      const existing = pc.getSenders().find((s) => s.track?.kind === track.kind);
      if (existing) await existing.replaceTrack(track);
      else pc.addTrack(track, stream);
    }
  }

  async function makeOffer(peerId) {
    const pc = createPc(peerId);
    await addLocalToPc(pc);
    try {
      makingOfferRef.current.set(peerId, true);
      const offer = await pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: true });
      await pc.setLocalDescription(offer);
      await waitIceGather(pc);
      socket.emit("gcall:signal", {
        conversationId: convId,
        to: peerId,
        type: "offer",
        sdp: pc.localDescription
      });
    } finally {
      makingOfferRef.current.set(peerId, false);
    }
  }

  async function handleSignal(p) {
    const from = Number(p.from);
    if (!from || from === Number(selfId)) return;
    if (Number(p.conversationId) !== convId) return;

    if (p.type === "ice") {
      if (!p.candidate) return;
      const pc = pcsRef.current.get(from);
      if (!pc || !pc.remoteDescription) {
        const q = pendingIceRef.current.get(from) || [];
        q.push(p.candidate);
        pendingIceRef.current.set(from, q);
        return;
      }
      try { await pc.addIceCandidate(new RTCIceCandidate(p.candidate)); } catch { /* */ }
      return;
    }

    const pc = createPc(from);
    await addLocalToPc(pc);

    if (p.type === "offer" && p.sdp) {
      const polite = isPolite(from);
      const offering = makingOfferRef.current.get(from);
      const glare = offering || pc.signalingState !== "stable";
      if (glare) {
        if (!polite) return; // impolite ignores colliding remote offer
        try { await pc.setLocalDescription({ type: "rollback" }); } catch { /* */ }
      }
      await pc.setRemoteDescription(new RTCSessionDescription(p.sdp));
      const pending = pendingIceRef.current.get(from) || [];
      for (const c of pending) {
        try { await pc.addIceCandidate(new RTCIceCandidate(c)); } catch { /* */ }
      }
      pendingIceRef.current.set(from, []);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await waitIceGather(pc);
      socket.emit("gcall:signal", {
        conversationId: convId,
        to: from,
        type: "answer",
        sdp: pc.localDescription
      });
      return;
    }

    if (p.type === "answer" && p.sdp) {
      try {
        if (pc.signalingState === "have-local-offer") {
          await pc.setRemoteDescription(new RTCSessionDescription(p.sdp));
          const pending = pendingIceRef.current.get(from) || [];
          for (const c of pending) {
            try { await pc.addIceCandidate(new RTCIceCandidate(c)); } catch { /* */ }
          }
          pendingIceRef.current.set(from, []);
        }
      } catch { /* */ }
    }
  }

  async function renegotiateAll() {
    for (const peerId of pcsRef.current.keys()) {
      try { await makeOffer(peerId); } catch { /* */ }
    }
  }

  async function startScreenShare() {
    try {
      if (!navigator.mediaDevices?.getDisplayMedia) {
        setError(t.screenShareUnsupported || "Screen share not supported");
        return;
      }
      // one sharer locally; others keep camera
      const display = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
        selfBrowserSurface: "exclude",
        preferCurrentTab: false,
        surfaceSwitching: "include",
        systemAudio: "exclude"
      });
      const screenTrack = display.getVideoTracks()[0];
      if (!screenTrack) return;
      screenStreamRef.current = display;

      for (const pc of pcsRef.current.values()) {
        let sender = pc.getSenders().find((s) => s.track?.kind === "video");
        if (!sender) {
          const tr = pc.getTransceivers().find((x) => x.receiver?.track?.kind === "video");
          if (tr) {
            try { tr.direction = "sendrecv"; } catch { /* */ }
            sender = tr.sender;
          }
        }
        if (sender) await sender.replaceTrack(screenTrack);
        else pc.addTrack(screenTrack, display);
      }

      setSharing(true);
      wireLocalPreview();
      await renegotiateAll();
      screenTrack.onended = () => { stopScreenShare().catch(() => {}); };
    } catch (err) {
      if (err?.name !== "NotAllowedError") {
        setError(t.screenShareFailed || mediaErrorMessage(err, t, true));
      }
    }
  }

  async function stopScreenShare() {
    try {
      screenStreamRef.current?.getTracks()?.forEach((tr) => tr.stop());
      screenStreamRef.current = null;
      const cam = cameraTrackRef.current;
      for (const pc of pcsRef.current.values()) {
        const videoSender = pc.getSenders().find((s) => s.track?.kind === "video");
        if (videoSender) {
          if (cam && videoWanted.current) await videoSender.replaceTrack(cam);
          else await videoSender.replaceTrack(null);
        }
      }
      setSharing(false);
      wireLocalPreview();
      await renegotiateAll();
    } finally {
      setSharing(false);
    }
  }

  useEffect(() => {
    let cancelled = false;

    async function join() {
      try {
        await ensureLocalMedia();
        if (cancelled || ended.current) return;
        socket.emit("gcall:join", { conversationId: convId, video: !!videoWanted.current });
        if (call.invitePeers) {
          socket.emit("gcall:invite", { conversationId: convId, video: !!videoWanted.current });
        }
        setStatus("waiting");
      } catch (err) {
        setError(mediaErrorMessage(err, t, !!videoWanted.current));
        setStatus("error");
      }
    }

    const onPeers = async (p) => {
      if (Number(p.conversationId) !== convId) return;
      if (p.error === "full") {
        setError(t.groupCallFull || "Call is full (max 8).");
        setStatus("error");
        setTimeout(() => leave("full"), 1800);
        return;
      }
      if (p.error) {
        setError(p.message || t.callFailed);
        setStatus("error");
        return;
      }
      const list = Array.isArray(p.peers) ? p.peers : [];
      setPeers(list);
      if (p.video != null) videoWanted.current = !!p.video;
      for (const peer of list) {
        try { await makeOffer(Number(peer.id)); } catch { /* */ }
      }
      if (list.length) {
        if (!connectedAt.current) connectedAt.current = Date.now();
        setStatus("connected");
      } else {
        setStatus("waiting");
      }
    };

    const onJoined = async (p) => {
      if (Number(p.conversationId) !== convId) return;
      const id = Number(p.id);
      if (!id || id === Number(selfId)) return;
      setPeers((prev) => {
        if (prev.some((x) => Number(x.id) === id)) return prev;
        return [...prev, { id, name: p.name || "" }];
      });
      // Existing peers wait for joiner's offer (joiner creates offers to existing).
      // If we are higher id (impolite relative?), still create PC ready for their offer.
      createPc(id);
      await addLocalToPc(pcsRef.current.get(id));
      if (!connectedAt.current) connectedAt.current = Date.now();
      setStatus("connected");
    };

    const onLeft = (p) => {
      if (Number(p.conversationId) !== convId) return;
      const id = Number(p.id);
      closePc(id);
      setPeers((prev) => prev.filter((x) => Number(x.id) !== id));
    };

    const onSignal = (p) => {
      handleSignal(p).catch(() => {});
    };

    const onFull = (p) => {
      if (Number(p?.conversationId) !== convId) return;
      setError(t.groupCallFull || "Call is full (max 8).");
      setStatus("error");
      setTimeout(() => leave("full"), 1800);
    };

    socket.on("gcall:peers", onPeers);
    socket.on("gcall:peer-joined", onJoined);
    socket.on("gcall:peer-left", onLeft);
    socket.on("gcall:signal", onSignal);
    socket.on("gcall:full", onFull);

    join();

    return () => {
      cancelled = true;
      socket.off("gcall:peers", onPeers);
      socket.off("gcall:peer-joined", onJoined);
      socket.off("gcall:peer-left", onLeft);
      socket.off("gcall:signal", onSignal);
      socket.off("gcall:full", onFull);
      if (!ended.current) {
        try { socket.emit("gcall:leave", { conversationId: convId }); } catch { /* */ }
        cleanupAll();
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [socket, convId]);

  useEffect(() => {
    if (status !== "connected" && status !== "waiting") return undefined;
    if (!connectedAt.current) connectedAt.current = Date.now();
    const id = setInterval(() => {
      setElapsed(Math.floor((Date.now() - connectedAt.current) / 1000));
    }, 1000);
    return () => clearInterval(id);
  }, [status]);

  useEffect(() => {
    wireLocalPreview();
  }, [minimized, sharing, status, camOff]);

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    localStreamRef.current?.getAudioTracks()?.forEach((tr) => { tr.enabled = !next; });
  }

  function toggleCam() {
    if (!videoWanted.current || sharing) return;
    const next = !camOff;
    setCamOff(next);
    localStreamRef.current?.getVideoTracks()?.forEach((tr) => { tr.enabled = !next; });
    if (cameraTrackRef.current) cameraTrackRef.current.enabled = !next;
  }

  const statusLabel = {
    joining: t.connecting || "Connecting…",
    waiting: t.groupCallWaiting || "Waiting for others…",
    connected: formatElapsed(elapsed),
    error: error || t.callFailed
  }[status] || "";

  const peerTiles = peers.map((p) => {
    const stream = remoteStreams[p.id];
    const hasVideo = stream?.getVideoTracks()?.some((tr) => tr.readyState === "live" && tr.enabled);
    return (
      <div key={p.id} className="gcall-tile">
        {hasVideo ? (
          <video
            className="gcall-remote-video"
            autoPlay
            playsInline
            muted
            ref={(el) => {
              if (el && stream && el.srcObject !== stream) {
                el.srcObject = stream;
                el.muted = false;
                safePlay(el).then((ok) => { if (!ok) setNeedSoundGesture(true); });
              }
            }}
          />
        ) : (
          <div className="gcall-avatar-tile" style={{ background: avatarColor(p.id) }}>
            {initialOf({ name: displayName({ name: p.name, id: p.id }, t) }, t)}
          </div>
        )}
        {/* Always attach audio via hidden audio element */}
        <audio
          className="call-remote-audio"
          autoPlay
          playsInline
          ref={(el) => {
            if (!el || !stream) return;
            const audioTracks = stream.getAudioTracks().filter((tr) => tr.readyState === "live");
            const aStream = audioTracks.length ? new MediaStream(audioTracks) : null;
            if (el.srcObject !== aStream) {
              el.srcObject = aStream;
              el.muted = false;
              el.volume = 1;
              safePlay(el).then((ok) => { if (!ok && audioTracks.length) setNeedSoundGesture(true); });
            }
          }}
        />
        <span className="gcall-tile-name">{displayName({ name: p.name, id: p.id }, t)}</span>
      </div>
    );
  });

  async function toggleFullscreen() {
    const card = gcallCardRef.current;
    const dock = card?.closest?.(".call-dock");
    const exitCss = () => {
      card?.classList.remove("call-expanded");
      dock?.classList.remove("call-expanded");
      setIsFullscreen(false);
    };
    const enterCss = () => {
      card?.classList.add("call-expanded");
      dock?.classList.add("call-expanded");
      setIsFullscreen(true);
    };
    try {
      if (document.fullscreenElement || document.webkitFullscreenElement) {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
        exitCss();
        return;
      }
      if (card?.classList.contains("call-expanded")) {
        exitCss();
        return;
      }
      let fsTarget = card;
      let fsFn = card?.requestFullscreen || card?.webkitRequestFullscreen;
      if (fsFn) {
        await fsFn.call(fsTarget);
        setIsFullscreen(true);
        return;
      }
      enterCss();
    } catch {
      enterCss();
    }
  }

  if (minimized) {
    return (
      <div className="call-pip minimized gcall-pip">
        <button type="button" className="call-pip-bar" onClick={() => setMinimized(false)}>
          <span className="avatar sm" style={{ background: avatarColor(convId) }}>G</span>
          <span className="call-pip-meta">
            <strong>{title}</strong>
            <small>{statusLabel} · {(peers.length + 1)} {t.participants || "people"}{sharing ? ` · ${t.sharingScreen || "Sharing"}` : ""}</small>
          </span>
          <span className="call-pip-expand">{t.expandCall || "Expand"}</span>
        </button>
        {needSoundGesture ? (
          <button type="button" className="call-btn call-enable-sound" onClick={() => setNeedSoundGesture(false)}>
            {t.enableSound || "فعال‌سازی صدا"}
          </button>
        ) : null}
        <button type="button" className="call-btn end tiny" onClick={() => leave("hangup")}>{t.leaveCall || t.endCall}</button>
      </div>
    );
  }

  return (
    <div className={`call-dock gcall-dock ${isFullscreen ? "call-expanded" : ""}`}>
      <div
        ref={gcallCardRef}
        className={`call-card gcall-card ${videoWanted.current || sharing || peers.some((p) => remoteStreams[p.id]?.getVideoTracks()?.length) ? "video" : "audio"} ${isFullscreen ? "call-expanded" : ""}`}
      >
        <button type="button" className="call-fs-btn" onClick={toggleFullscreen}>
          {isFullscreen ? (t.exitFullscreen || "خروج از تمام‌صفحه") : (t.fullscreen || "تمام‌صفحه")}
        </button>
        <div className="gcall-grid">
          <div className="gcall-tile gcall-local-tile">
            {sharing ? (
              <div className="call-share-placard gcall-placard">
                <strong>{t.youAreSharing || "شما در حال اشتراک صفحه هستید"}</strong>
                <p>{t.sharePlacardHint || ""}</p>
              </div>
            ) : !camOff && videoWanted.current ? (
              <video ref={localVideoRef} className="gcall-local-video" autoPlay playsInline muted />
            ) : (
              <div className="gcall-avatar-tile" style={{ background: avatarColor(selfId) }}>
                {initialOf({ name: selfName || "Me" }, t)}
              </div>
            )}
            <span className="gcall-tile-name">{t.you || "You"}{muted ? ` · ${t.muted || "muted"}` : ""}</span>
          </div>
          {peerTiles}
        </div>

        <div className="call-info">
          <strong>{title}</strong>
          <div className="call-status">{statusLabel}</div>
          {turnReady === false ? <p className="hint">{t.callNoTurn || "سرور TURN تنظیم نشده؛ تماس پشت NAT ممکن است قطع شود."}</p> : null}
          {error ? <p className="error">{error}</p> : null}
        </div>

        <div className="call-actions">
          {needSoundGesture ? (
            <button type="button" className="call-btn call-enable-sound" onClick={() => setNeedSoundGesture(false)}>
              {t.enableSound || "فعال‌سازی صدا"}
            </button>
          ) : null}
          <button type="button" className={`call-btn ${muted ? "off" : ""}`} onClick={toggleMute}>
            {muted ? t.unmute : t.mute}
          </button>
          {videoWanted.current && !sharing ? (
            <button type="button" className={`call-btn ${camOff ? "off" : ""}`} onClick={toggleCam}>
              {camOff ? t.cameraOn : t.cameraOff}
            </button>
          ) : null}
          {(status === "connected" || status === "waiting" || status === "joining") ? (
            sharing ? (
              <button type="button" className="call-btn off" onClick={() => stopScreenShare()}>
                {t.stopSharing || "Stop sharing"}
              </button>
            ) : (
              <button type="button" className="call-btn" onClick={startScreenShare}>
                {t.shareScreen || "Share screen"}
              </button>
            )
          ) : null}
          {status !== "error" ? (
            <button type="button" className="call-btn" onClick={() => setMinimized(true)}>
              {t.minimizeCall || "Minimize"}
            </button>
          ) : null}
          <button type="button" className="call-btn end" onClick={() => leave("hangup")}>
            {t.leaveCall || t.endCall}
          </button>
        </div>
      </div>
    </div>
  );
}
