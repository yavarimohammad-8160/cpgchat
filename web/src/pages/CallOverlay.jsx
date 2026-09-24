import React, { useEffect, useRef, useState } from "react";
import { avatarColor, initialOf, displayName } from "../names.js";

function waitIceGather(pc, ms = 600) {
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
      /* fall through to audio */
    }
  }
  return navigator.mediaDevices.getUserMedia({ audio: true, video: false });
}

async function safePlay(el) {
  if (!el) return false;
  try {
    el.muted = el.tagName === "VIDEO" ? el.muted : false;
    await el.play();
    return true;
  } catch {
    return false;
  }
}

export default function CallOverlay({ t, socket, call, iceServers, turnReady, onEnd, onSendFile }) {
  const pcRef = useRef(null);
  const localStreamRef = useRef(null);
  const screenStreamRef = useRef(null);
  const cameraTrackRef = useRef(null);
  const remoteStreamRef = useRef(null);
  const pendingIce = useRef([]);
  const remoteVideoRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const localVideoRef = useRef(null);
  const videosRef = useRef(null);
  const ended = useRef(false);
  const startedAt = useRef(new Date().toISOString());
  const connectedAt = useRef(0);
  const makingOffer = useRef(false);
  const pendingOfferRef = useRef(call.offer || null);
  const callOfferRef = useRef(call.offer || null);
  const iceRestarted = useRef(false);
  const relayCtx = useRef(null);
  const relayProc = useRef(null);
  const relayGain = useRef(null);
  const relayNext = useRef(0);
  const relayTimer = useRef(null);
  const webrtcOk = useRef(false);
  const iceCutTimer = useRef(null);
  const mutedRef = useRef(false);
  const camOffRef = useRef(!call.video);
  const [relayFrame, setRelayFrame] = useState("");
  const statusRef = useRef(call.role === "callee" ? "ringing" : "calling");

  const [status, setStatus] = useState(call.role === "callee" ? "ringing" : "calling");
  statusRef.current = status;
  const [muted, setMuted] = useState(false);
  const [camOff, setCamOff] = useState(!call.video);
  const [error, setError] = useState("");
  const [elapsed, setElapsed] = useState(0);
  const [minimized, setMinimized] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [remoteHasVideo, setRemoteHasVideo] = useState(!!call.video);
  const [needSoundGesture, setNeedSoundGesture] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const peerName = displayName({ name: call.peerName, id: call.peerId }, t);
  const ice = iceServers || [{ urls: "stun:stun.l.google.com:19302" }];

  function attachRemote() {
    const stream = remoteStreamRef.current;
    if (!stream) return;

    const audioTracks = stream.getAudioTracks().filter((tr) => tr.readyState === "live");
    const videoTracks = stream.getVideoTracks().filter((tr) => tr.readyState === "live" && tr.enabled);
    setRemoteHasVideo(videoTracks.length > 0);

    const audioEl = remoteAudioRef.current;
    if (audioEl) {
      audioEl.srcObject = audioTracks.length ? new MediaStream(audioTracks) : null;
      audioEl.muted = false;
      audioEl.volume = 1;
      safePlay(audioEl).then((ok) => {
        if (ok) setNeedSoundGesture(false);
        else if (audioTracks.length) setNeedSoundGesture(true);
      });
    }

    // Viewer: show remote video/screen on MAIN — never mirror local share (feedback loop)
    const main = remoteVideoRef.current;
    if (main) {
      if (videoTracks.length) {
        main.srcObject = new MediaStream(videoTracks);
        main.muted = true;
        safePlay(main);
      } else if (!sharing) {
        main.srcObject = null;
      }
    }

    wireLocalPreview();
  }

  function wireLocalPreview() {
    const pip = localVideoRef.current;
    if (!pip) return;
    // Local preview = camera only. Do NOT attach screen share to any large preview (causes flicker).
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

  function cleanup() {
    ended.current = true;
    if (relayTimer.current) clearInterval(relayTimer.current);
    if (iceCutTimer.current) clearTimeout(iceCutTimer.current);
    iceCutTimer.current = null;
    relayTimer.current = null;
    try { relayProc.current?.disconnect(); } catch { /* */ }
    try { relayGain.current?.disconnect(); } catch { /* */ }
    relayProc.current = null;
    try { relayCtx.current?.close(); } catch { /* */ }
    relayCtx.current = null;
    try { screenStreamRef.current?.getTracks()?.forEach((tr) => tr.stop()); } catch { /* */ }
    screenStreamRef.current = null;
    try {
      pcRef.current?.getSenders()?.forEach((s) => {
        try { s.track?.stop(); } catch { /* */ }
      });
    } catch { /* */ }
    try { pcRef.current?.close(); } catch { /* */ }
    pcRef.current = null;
    localStreamRef.current?.getTracks()?.forEach((tr) => tr.stop());
    localStreamRef.current = null;
    cameraTrackRef.current = null;
    remoteStreamRef.current = null;
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
  }

  function finish(reason) {
    if (ended.current) return;
    const duration = connectedAt.current ? Math.floor((Date.now() - connectedAt.current) / 1000) : 0;
    cleanup();
    onEnd?.({
      peerId: call.peerId,
      video: !!call.video,
      direction: call.role === "caller" ? "out" : "in",
      duration_sec: duration,
      status: reason || "hangup",
      started_at: startedAt.current
    });
  }

  function hangup(reason) {
    if (ended.current) return;
    socket?.emit("call:hangup", { to: call.peerId, reason: reason || "hangup" });
    finish(reason || "hangup");
  }

  function noteIce(iceSt, connSt) {
    console.warn("[call] iceConnectionState=", iceSt, "connectionState=", connSt);
    if (iceSt === "connected" || iceSt === "completed" || connSt === "connected") {
      webrtcOk.current = true;
      if (!connectedAt.current) connectedAt.current = Date.now();
      setStatus("connected");
      attachRemote();
      if (iceCutTimer.current) {
        clearTimeout(iceCutTimer.current);
        iceCutTimer.current = null;
      }
      return;
    }
    const bad = iceSt === "failed" || iceSt === "disconnected" || connSt === "failed" || connSt === "disconnected";
    if (!bad || ended.current || iceCutTimer.current) return;
    const wait = iceSt === "failed" || connSt === "failed" ? 600 : 4000;
    iceCutTimer.current = setTimeout(() => {
      iceCutTimer.current = null;
      const pc = pcRef.current;
      if (!pc || ended.current) return;
      const iceNow = pc.iceConnectionState;
      const connNow = pc.connectionState;
      console.warn("[call] network cut", { iceConnectionState: iceNow, connectionState: connNow });
      if (iceNow === "connected" || iceNow === "completed" || connNow === "connected") return;
      setError(t.callNetworkCut || "ارتباط شبکه قطع شد");
      setStatus("error");
    }, wait);
  }

  function ensurePc() {
    if (pcRef.current) return pcRef.current;
    const pc = new RTCPeerConnection({ iceServers: ice, iceCandidatePoolSize: 4 });

    pc.onicecandidate = (ev) => {
      if (ev.candidate) socket.emit("call:ice", { to: call.peerId, candidate: ev.candidate });
    };

    pc.ontrack = (ev) => {
      let stream = remoteStreamRef.current;
      if (!stream) {
        stream = new MediaStream();
        remoteStreamRef.current = stream;
      }
      if (ev.track && !stream.getTracks().some((tr) => tr.id === ev.track.id)) {
        stream.addTrack(ev.track);
      }
      // Also prefer inbound streams when present
      if (ev.streams?.[0]) {
        for (const tr of ev.streams[0].getTracks()) {
          if (!stream.getTracks().some((x) => x.id === tr.id)) stream.addTrack(tr);
        }
      }
      ev.track?.addEventListener("unmute", () => attachRemote());
      ev.track?.addEventListener("ended", () => attachRemote());
      attachRemote();
      setTimeout(attachRemote, 100);
    };

    pc.onconnectionstatechange = () => {
      noteIce(pc.iceConnectionState, pc.connectionState);
    };
    pc.oniceconnectionstatechange = () => {
      noteIce(pc.iceConnectionState, pc.connectionState);
    };

    pcRef.current = pc;
    return pc;
  }

  async function addLocalMedia(wantVideo) {
    const stream = await getLocalStream(wantVideo);
    localStreamRef.current = stream;
    const cam = stream.getVideoTracks()[0] || null;
    cameraTrackRef.current = cam;
    setCamOff(!cam);
    const pc = ensurePc();

    // Classic pattern: one addTrack per kind only
    for (const track of stream.getTracks()) {
      const existing = pc.getSenders().find((s) => s.track?.kind === track.kind);
      if (existing) await existing.replaceTrack(track);
      else pc.addTrack(track, stream);
    }

    wireLocalPreview();
    return stream;
  }

  function ensureRelayCtx() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!relayCtx.current) relayCtx.current = new AC();
    relayCtx.current.resume?.().catch(() => {});
    return relayCtx.current;
  }

  function startRelay(stream) {
    if (relayProc.current || !stream) return;
    const ctx = ensureRelayCtx();
    if (!ctx) return;
    const source = ctx.createMediaStreamSource(stream);
    const proc = ctx.createScriptProcessor(2048, 1, 1);
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(proc);
    proc.connect(gain);
    gain.connect(ctx.destination);
    relayProc.current = proc;
    relayGain.current = gain;
    proc.onaudioprocess = (ev) => {
      if (ended.current || mutedRef.current || webrtcOk.current) return;
      const input = ev.inputBuffer.getChannelData(0);
      const ratio = ctx.sampleRate / 16000;
      const outLen = Math.max(1, Math.floor(input.length / ratio));
      const pcm = new Int16Array(outLen);
      for (let i = 0; i < outLen; i++) {
        const s = input[Math.min(input.length - 1, Math.floor(i * ratio))] || 0;
        const c = Math.max(-1, Math.min(1, s));
        pcm[i] = c < 0 ? c * 0x8000 : c * 0x7fff;
      }
      const bytes = new Uint8Array(pcm.buffer);
      let bin = "";
      const step = 0x8000;
      for (let i = 0; i < bytes.length; i += step) {
        bin += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
      }
      socket.emit("call:pcm", { to: call.peerId, pcm: btoa(bin), rate: 16000 });
    };
    if (call.video) {
      const canvas = document.createElement("canvas");
      canvas.width = 320;
      canvas.height = 240;
      const c2d = canvas.getContext("2d");
      relayTimer.current = setInterval(() => {
        if (ended.current || camOffRef.current || webrtcOk.current) return;
        const v = localVideoRef.current;
        if (!v || !v.videoWidth) return;
        c2d.drawImage(v, 0, 0, canvas.width, canvas.height);
        const jpeg = canvas.toDataURL("image/jpeg", 0.45);
        const comma = jpeg.indexOf(",");
        if (comma > 0) socket.emit("call:frame", { to: call.peerId, jpeg: jpeg.slice(comma + 1) });
      }, 500);
    }
  }

  function playRelayPcm(b64, rate) {
    if (statusRef.current === "ringing") return;
    const ctx = ensureRelayCtx();
    if (!ctx || !b64) return;
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const i16 = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
    const f32 = new Float32Array(i16.length);
    for (let i = 0; i < i16.length; i++) f32[i] = i16[i] / 32768;
    const buf = ctx.createBuffer(1, f32.length, rate || 16000);
    buf.copyToChannel(f32, 0);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    const now = ctx.currentTime;
    if (relayNext.current < now + 0.02) relayNext.current = now + 0.05;
    src.start(relayNext.current);
    relayNext.current += buf.duration;
    if (!connectedAt.current) {
      connectedAt.current = Date.now();
      setStatus("connected");
    }
  }

  async function startCaller() {
    try {
      // Re-emit ring (Shell already did on tap); server debounces push
      try { socket?.emit("call:ring", { to: call.peerId, video: !!call.video }); } catch { /* */ }
      await addLocalMedia(!!call.video);
      const pc = ensurePc();
      makingOffer.current = true;
      const offer = await pc.createOffer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: true
      });
      await pc.setLocalDescription(offer);
      // Trickle ICE via call:ice; brief gather only to include early candidates
      await waitIceGather(pc, 600);
      socket.emit("call:offer", { to: call.peerId, video: !!call.video, sdp: pc.localDescription });
    } catch (err) {
      setError(mediaErrorMessage(err, t, !!call.video));
      setStatus("error");
    } finally {
      makingOffer.current = false;
    }
  }

  async function accept() {
    try {
      setStatus("connecting");
      statusRef.current = "connecting";
      setError("");
      // Offer may arrive after call:ring — wait briefly if needed
      let remoteOffer = call.offer || pendingOfferRef.current;
      if (!remoteOffer) {
        remoteOffer = await new Promise((resolve) => {
          const start = Date.now();
          const tick = () => {
            if (ended.current) return resolve(null);
            const o = callOfferRef.current || pendingOfferRef.current;
            if (o) return resolve(o);
            if (Date.now() - start > 15000) return resolve(null);
            setTimeout(tick, 100);
          };
          tick();
        });
      }
      if (!remoteOffer) throw new Error("missing offer");
      pendingOfferRef.current = remoteOffer;
      await addLocalMedia(!!call.video);
      const pc = ensurePc();
      await pc.setRemoteDescription(new RTCSessionDescription(remoteOffer));
      for (const c of pendingIce.current) {
        try { await pc.addIceCandidate(new RTCIceCandidate(c)); } catch { /* */ }
      }
      pendingIce.current = [];
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await waitIceGather(pc, 600);
      socket.emit("call:answer", { to: call.peerId, sdp: pc.localDescription });
      attachRemote();
    } catch (err) {
      setError(mediaErrorMessage(err, t, !!call.video));
      setStatus("error");
    }
  }

  function reject() {
    socket?.emit("call:reject", { to: call.peerId });
    finish("reject");
  }

  async function renegotiate() {
    const pc = pcRef.current;
    if (!pc || ended.current) return;
    try {
      makingOffer.current = true;
      const offer = await pc.createOffer({
        offerToReceiveAudio: true,
        offerToReceiveVideo: true
      });
      await pc.setLocalDescription(offer);
      socket.emit("call:offer", {
        to: call.peerId,
        video: true,
        sdp: pc.localDescription,
        renegotiate: true
      });
    } finally {
      makingOffer.current = false;
    }
  }

  async function startScreenShare() {
    try {
      if (!navigator.mediaDevices?.getDisplayMedia) {
        setError(t.screenShareUnsupported || "Screen share not supported");
        return;
      }
      const display = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
        // Prevent capturing this tab into itself (Chrome 107+)
        selfBrowserSurface: "exclude",
        preferCurrentTab: false,
        surfaceSwitching: "include",
        systemAudio: "exclude"
      });
      const screenTrack = display.getVideoTracks()[0];
      if (!screenTrack) return;
      screenStreamRef.current = display;

      const pc = ensurePc();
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

      setSharing(true);
      wireLocalPreview();
      await renegotiate();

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
      const pc = pcRef.current;
      const sender = pc?.getSenders()?.find((s) => s.track?.kind === "video" || (!s.track && true));
      const videoSender = pc?.getSenders()?.find((s) => {
        const tr = pc.getTransceivers().find((t) => t.sender === s);
        return s.track?.kind === "video" || tr?.receiver?.track?.kind === "video";
      });
      const cam = cameraTrackRef.current;
      if (videoSender) {
        if (cam && call.video) await videoSender.replaceTrack(cam);
        else await videoSender.replaceTrack(null);
      }
      setSharing(false);
      wireLocalPreview();
      attachRemote();
      await renegotiate();
    } finally {
      setSharing(false);
    }
  }

  async function enableRemoteSound() {
    const ok = await safePlay(remoteAudioRef.current);
    if (ok) setNeedSoundGesture(false);
  }

  async function toggleFullscreen() {
    // CSS expand on .call-dock is primary (Android WebRTC video FS often greys out).
    // iOS: webkitEnterFullscreen only when remote video has painted frames; else CSS.
    if (sharing) {
      setError(t.shareFullscreenHint || "برای تمام‌صفحه، مخاطب باید صفحه را بزرگ کند. پیش‌نمایش محلی باعث چشمک می‌شود.");
      setTimeout(() => setError(""), 3500);
      return;
    }
    const main = remoteVideoRef.current;
    const box = videosRef.current;
    const dock = box?.closest?.(".call-dock") || box?.parentElement;

    const exitCss = () => {
      box?.classList.remove("call-expanded");
      dock?.classList.remove("call-expanded");
      setIsFullscreen(false);
    };
    const enterCss = () => {
      box?.classList.add("call-expanded");
      dock?.classList.add("call-expanded");
      setIsFullscreen(true);
      setTimeout(attachRemote, 50);
      setTimeout(attachRemote, 250);
    };

    try {
      if (document.fullscreenElement || document.webkitFullscreenElement) {
        if (document.exitFullscreen) await document.exitFullscreen();
        else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
        exitCss();
        return;
      }
      if (isFullscreen || box?.classList.contains("call-expanded") || dock?.classList.contains("call-expanded")) {
        exitCss();
        return;
      }
      // iOS Safari/PWA: video webkit FS only if frames are painted
      const iosVideoFs = main
        && typeof main.webkitEnterFullscreen === "function"
        && Number(main.videoWidth || 0) > 0;
      if (iosVideoFs) {
        try {
          main.webkitEnterFullscreen();
          setIsFullscreen(true);
          setTimeout(attachRemote, 50);
          return;
        } catch { /* fall through to CSS */ }
      }
      // Prefer CSS expand — never fullscreen bare <video> (Android grey loader)
      enterCss();
    } catch {
      enterCss();
    }
  }

  useEffect(() => {
    callOfferRef.current = call.offer || null;
    if (call.offer) pendingOfferRef.current = call.offer;
  }, [call.offer]);

  useEffect(() => {
    if (call.role === "caller") startCaller();

    const onAnswer = async (p) => {
      if (Number(p.from) !== Number(call.peerId)) return;
      const pc = pcRef.current;
      if (!pc || !p.sdp) return;
      try {
        if (pc.signalingState === "stable" && pc.currentRemoteDescription) return;
        await pc.setRemoteDescription(new RTCSessionDescription(p.sdp));
        for (const c of pendingIce.current) {
          try { await pc.addIceCandidate(new RTCIceCandidate(c)); } catch { /* */ }
        }
        pendingIce.current = [];
        attachRemote();
      } catch { /* */ }
    };

    const onRemoteOffer = async (p) => {
      if (Number(p.from) !== Number(call.peerId)) return;
      const pc = pcRef.current;
      if (!pc || !p.sdp) return;
      // Mid-call renegotiation (screen share)
      try {
        if (makingOffer.current && pc.signalingState !== "stable") {
          try { await pc.setLocalDescription({ type: "rollback" }); } catch { /* */ }
        }
        await pc.setRemoteDescription(new RTCSessionDescription(p.sdp));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit("call:answer", { to: call.peerId, sdp: pc.localDescription });
        attachRemote();
        setTimeout(attachRemote, 100);
      } catch { /* */ }
    };

    const onIce = async (p) => {
      if (Number(p.from) !== Number(call.peerId)) return;
      if (!p.candidate) return;
      const pc = pcRef.current;
      if (!pc || !pc.remoteDescription) {
        pendingIce.current.push(p.candidate);
        return;
      }
      try { await pc.addIceCandidate(new RTCIceCandidate(p.candidate)); } catch { /* */ }
    };

    const onHangup = (p) => {
      if (Number(p.from) !== Number(call.peerId)) return;
      finish(p.reason || "remote_hangup");
    };

    const onUnavail = (p) => {
      if (Number(p.to) !== Number(call.peerId)) return;
      setError(t.peerUnavailable);
      setStatus("error");
      setTimeout(() => finish("unavailable"), 1600);
    };

    const onFs = () => {
      const native = !!(document.fullscreenElement || document.webkitFullscreenElement);
      if (native) setIsFullscreen(true);
      else {
        const box = videosRef.current;
        const dock = box?.closest?.(".call-dock");
        setIsFullscreen(!!(box?.classList.contains("call-expanded") || dock?.classList.contains("call-expanded")));
      }
    };

    const onFrame = (p) => {
      if (Number(p.from) !== Number(call.peerId) || webrtcOk.current) return;
      if (statusRef.current === "ringing" || !p.jpeg) return;
      setRelayFrame(`data:image/jpeg;base64,${p.jpeg}`);
      if (!connectedAt.current) {
        connectedAt.current = Date.now();
        setStatus("connected");
      }
    };
    const onPcm = (p) => {
      if (Number(p.from) !== Number(call.peerId) || webrtcOk.current) return;
      playRelayPcm(p.pcm, p.rate);
    };

    socket.on("call:answer", onAnswer);
    socket.on("call:offer", onRemoteOffer);
    socket.on("call:ice", onIce);
    socket.on("call:pcm", onPcm);
    socket.on("call:frame", onFrame);
    socket.on("call:hangup", onHangup);
    socket.on("call:unavailable", onUnavail);
    document.addEventListener("fullscreenchange", onFs);
    document.addEventListener("webkitfullscreenchange", onFs);

    return () => {
      socket.off("call:answer", onAnswer);
      socket.off("call:offer", onRemoteOffer);
      socket.off("call:ice", onIce);
      socket.off("call:pcm", onPcm);
      socket.off("call:frame", onFrame);
      socket.off("call:hangup", onHangup);
      socket.off("call:unavailable", onUnavail);
      document.removeEventListener("fullscreenchange", onFs);
      document.removeEventListener("webkitfullscreenchange", onFs);
      if (!ended.current) cleanup();
    };
  }, [socket, call.peerId, call.role]);

  useEffect(() => {
    if (status !== "connected") return undefined;
    const id = setInterval(() => {
      setElapsed(Math.floor((Date.now() - connectedAt.current) / 1000));
    }, 1000);
    return () => clearInterval(id);
  }, [status]);

  useEffect(() => {
    attachRemote();
    wireLocalPreview();
  }, [minimized, sharing, status, remoteHasVideo]);

  function toggleMute() {
    const next = !muted;
    setMuted(next);
    mutedRef.current = next;
    localStreamRef.current?.getAudioTracks()?.forEach((tr) => { tr.enabled = !next; });
  }

  function toggleCam() {
    if (!call.video || sharing) return;
    const next = !camOff;
    setCamOff(next);
    camOffRef.current = next;
    localStreamRef.current?.getVideoTracks()?.forEach((tr) => { tr.enabled = !next; });
    if (cameraTrackRef.current) cameraTrackRef.current.enabled = !next;
  }

  const statusLabel = {
    ringing: t.incomingCall,
    calling: t.calling,
    connecting: t.connecting,
    connected: formatElapsed(elapsed),
    error: error || t.callFailed
  }[status] || "";

  const showVideoUi = remoteHasVideo || (!!call.video && !sharing) || sharing;

  const remoteAudioEl = (
    <audio ref={remoteAudioRef} className="call-remote-audio" autoPlay playsInline controls={false} />
  );

  const enableSoundBtn = needSoundGesture ? (
    <button type="button" className="call-btn call-enable-sound" onClick={enableRemoteSound}>
      {t.enableSound || "فعال‌سازی صدا"}
    </button>
  ) : null;

  if (minimized) {
    return (
      <div className="call-pip minimized">
        {remoteAudioEl}
        <button type="button" className="call-pip-bar" onClick={() => setMinimized(false)}>
          <span className="avatar sm" style={{ background: avatarColor(call.peerId) }}>
            {initialOf({ name: peerName }, t)}
          </span>
          <span className="call-pip-meta">
            <strong>{peerName}</strong>
            <small>{statusLabel}{sharing ? ` · ${t.sharingScreen || "Sharing"}` : ""}</small>
          </span>
          <span className="call-pip-expand">{t.expandCall || "Expand"}</span>
        </button>
        {enableSoundBtn}
        <button type="button" className="call-btn end tiny" onClick={() => hangup("hangup")}>{t.endCall}</button>
      </div>
    );
  }

  return (
    <div className={`call-dock ${status === "ringing" ? "incoming" : ""} ${isFullscreen ? "call-expanded" : ""}`}>
      {remoteAudioEl}
      <div className={`call-card ${showVideoUi ? "video" : "audio"} ${isFullscreen ? "call-expanded" : ""}`}>
        {showVideoUi ? (
          <div className={`call-videos ${isFullscreen ? "call-expanded" : ""}`} ref={videosRef}>
            {sharing ? (
              <div className="call-share-placard">
                <strong>{t.youAreSharing || "شما در حال اشتراک صفحه هستید"}</strong>
                <p>{t.sharePlacardHint || "مخاطب صفحه را می‌بیند. تمام‌صفحه را او باید بزند تا چشمک نزند."}</p>
              </div>
            ) : (
              <video ref={remoteVideoRef} className="call-remote" autoPlay playsInline muted />
            )}
            {relayFrame && !remoteHasVideo ? (
              <img className="call-remote" alt="" src={relayFrame} />
            ) : null}
            {!sharing ? (
              <video ref={localVideoRef} className="call-local" autoPlay playsInline muted />
            ) : null}
            {sharing ? <span className="call-share-badge">{t.sharingScreen || "Sharing"}</span> : null}
            {!sharing ? (
              <button type="button" className="call-fs-btn" onClick={toggleFullscreen}>
                {isFullscreen ? (t.exitFullscreen || "خروج از تمام‌صفحه") : (t.fullscreen || "تمام‌صفحه")}
              </button>
            ) : null}
          </div>
        ) : null}
        {/* Keep remote video ref mounted for track attach even in audio UI */}
        {!showVideoUi || sharing ? (
          <video ref={remoteVideoRef} className="call-remote-audio" autoPlay playsInline muted style={{ position: "fixed", left: -9999, width: 1, height: 1 }} />
        ) : null}

        <div className="call-info">
          <span className="avatar lg" style={{ background: avatarColor(call.peerId) }}>
            {initialOf({ name: peerName }, t)}
          </span>
          <strong>{peerName}</strong>
          <div className="call-status">{statusLabel}</div>
          {turnReady === false ? <p className="hint">{t.callNoTurn || "سرور TURN تنظیم نشده؛ تماس پشت NAT ممکن است قطع شود."}</p> : null}
          {error ? <p className="error">{error}</p> : null}
        </div>
        <div className="call-actions">
          {status === "ringing" ? (
            <>
              <button type="button" className="call-btn accept" onClick={accept}>
                {call.offer || pendingOfferRef.current ? (t.acceptCall) : (t.connecting || t.acceptCall)}
              </button>
              <button type="button" className="call-btn end" onClick={reject}>{t.rejectCall}</button>
            </>
          ) : (
            <>
              {enableSoundBtn}
              <button type="button" className={`call-btn ${muted ? "off" : ""}`} onClick={toggleMute}>
                {muted ? t.unmute : t.mute}
              </button>
              {call.video && !sharing ? (
                <button type="button" className={`call-btn ${camOff ? "off" : ""}`} onClick={toggleCam}>
                  {camOff ? t.cameraOn : t.cameraOff}
                </button>
              ) : null}
              {(status === "connected" || status === "calling" || status === "connecting") ? (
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
              {onSendFile && status !== "error" ? (
                <button
                  type="button"
                  className="call-btn"
                  onClick={() => { setMinimized(true); onSendFile(); }}
                >
                  {t.sendFileInCall || t.attachFile || "Send file"}
                </button>
              ) : null}
              {status !== "error" && status !== "ringing" ? (
                <button type="button" className="call-btn" onClick={() => setMinimized(true)}>
                  {t.minimizeCall || "Minimize"}
                </button>
              ) : null}
              <button type="button" className="call-btn end" onClick={() => hangup("hangup")}>{t.endCall}</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
