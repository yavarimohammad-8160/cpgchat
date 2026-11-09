import React, { useCallback, useEffect, useRef, useState } from "react";
import { fileApiUrl } from "./apiBase.js";
import { saveBlob, saveResultFlash, mapDownloadError } from "./saveFile.js";

const LABELS = {
  pdf: "PDF",
  word: "DOC",
  excel: "XLS",
  image: "IMG",
  zip: "ZIP",
  audio: "AUD",
  video: "VID",
  file: "FILE"
};

const BLOB_TIMEOUT_MS = 900000; // up to 100 MB on slow links

export function formatBytes(n) {
  const b = Number(n) || 0;
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatDuration(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

export function isMojibakeName(name) {
  const s = String(name || "").trim();
  if (!s) return true;
  if (/^[?؟\uFFFD\s._\-]+$/.test(s)) return true;
  if (/[ØÙÃÂ]/.test(s) && !/[\u0600-\u06FF]/.test(s)) return true;
  return false;
}

async function fetchFileBlob(fileId, token, signal) {
  const res = await fetch(fileApiUrl(`/api/files/${fileId}`), {
    headers: { Authorization: `Bearer ${token}` },
    signal
  });
  if (!res.ok) {
    const err = new Error(`http_${res.status}`);
    err.status = res.status;
    throw err;
  }
  return res.blob();
}

/**
 * Same-origin /api/files/:id with Bearer → blob URL.
 * iOS Safari cannot use cross-origin <a download> to Render; this path works in PWA.
 * Returns { url, status: 'loading'|'ready'|'error', retry }.
 */
function useAuthBlobUrl(fileId, token) {
  const [url, setUrl] = useState("");
  const [status, setStatus] = useState("idle");
  const [tick, setTick] = useState(0);
  const retry = useCallback(() => setTick((n) => n + 1), []);

  useEffect(() => {
    let dead = false;
    let objectUrl = "";
    if (!fileId || !token) {
      setUrl("");
      setStatus("idle");
      return undefined;
    }
    setStatus("loading");
    setUrl("");

    async function load() {
      let lastErr = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        const ac = new AbortController();
        const timer = setTimeout(() => ac.abort(), BLOB_TIMEOUT_MS);
        try {
          const blob = await fetchFileBlob(fileId, token, ac.signal);
          clearTimeout(timer);
          if (dead) return;
          objectUrl = URL.createObjectURL(blob);
          setUrl(objectUrl);
          setStatus("ready");
          return;
        } catch (err) {
          clearTimeout(timer);
          lastErr = err;
          if (dead) return;
          if (attempt === 0) await new Promise((r) => setTimeout(r, 400));
        }
      }
      if (!dead) {
        setUrl("");
        setStatus("error");
        if (lastErr) console.warn("file blob", fileId, lastErr?.message || lastErr);
      }
    }

    load();
    return () => {
      dead = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [fileId, token, tick]);

  return { url, status, retry };
}

function LoadFail({ t, onRetry }) {
  return (
    <div className="media-load-fail">
      <span>{t?.downloadFailed || "دریافت فایل ناموفق بود"}</span>
      {onRetry ? (
        <button type="button" className="media-retry" onClick={(e) => { e.stopPropagation(); onRetry(); }}>
          {t?.retry || "تلاش دوباره"}
        </button>
      ) : null}
    </div>
  );
}

function MediaLightbox({ url, kind, alt, onClose, onPlayed }) {
  useEffect(() => {
    function onKey(e) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="media-lightbox" onClick={onClose} role="dialog" aria-modal="true">
      <button type="button" className="media-lightbox-close" onClick={onClose} aria-label="Close">×</button>
      <div className="media-lightbox-body" onClick={(e) => e.stopPropagation()}>
        {kind === "video" ? (
          <video src={url} controls autoPlay playsInline className="media-lightbox-video" onPlay={() => onPlayed?.()} />
        ) : (
          <img src={url} alt={alt || ""} className="media-lightbox-img" />
        )}
      </div>
    </div>
  );
}

function FileThumb({ fileId, token, alt, onExpand, t }) {
  const { url, status, retry } = useAuthBlobUrl(fileId, token);
  if (status === "error") return <LoadFail t={t} onRetry={retry} />;
  if (!url) return <span className="file-icon image loading">{LABELS.image}</span>;
  return (
    <button type="button" className="file-thumb-btn" onClick={(e) => { e.stopPropagation(); onExpand?.(url); }}>
      <img className="file-thumb" src={url} alt={alt || ""} />
    </button>
  );
}

function VoiceBubble({ fileId, token, durationSec, onPlayed, t }) {
  const { url, status, retry } = useAuthBlobUrl(fileId, token);
  const audioRef = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [cur, setCur] = useState(0);
  const [dur, setDur] = useState(Number(durationSec) || 0);

  useEffect(() => {
    const a = audioRef.current;
    if (!a) return undefined;
    const onTime = () => setCur(a.currentTime || 0);
    const onMeta = () => {
      if (a.duration && Number.isFinite(a.duration)) setDur(a.duration);
    };
    const onEnd = () => { setPlaying(false); setCur(0); };
    a.addEventListener("timeupdate", onTime);
    a.addEventListener("loadedmetadata", onMeta);
    a.addEventListener("ended", onEnd);
    return () => {
      a.removeEventListener("timeupdate", onTime);
      a.removeEventListener("loadedmetadata", onMeta);
      a.removeEventListener("ended", onEnd);
    };
  }, [url]);

  async function toggle() {
    const a = audioRef.current;
    if (!a) return;
    if (playing) {
      a.pause();
      setPlaying(false);
      return;
    }
    try {
      await a.play();
      setPlaying(true);
      onPlayed?.();
    } catch { /* */ }
  }

  function seek(e) {
    const a = audioRef.current;
    if (!a || !dur) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    a.currentTime = ratio * dur;
    setCur(a.currentTime);
  }

  const progress = dur > 0 ? Math.min(100, (cur / dur) * 100) : 0;
  const showDur = dur || Number(durationSec) || 0;

  if (status === "error") return <LoadFail t={t} onRetry={retry} />;
  if (!url) {
    // Never leave an infinite "…" — show duration + retry affordance while blob loads.
    return (
      <div className="voice-bubble loading" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="voice-play" disabled aria-label="Loading">…</button>
        <div className="voice-wave">
          <div className="voice-wave-bars" aria-hidden="true">
            {Array.from({ length: 24 }).map((_, i) => (
              <span key={i} style={{ height: `${30 + ((i * 37) % 70)}%` }} />
            ))}
          </div>
        </div>
        <span className="voice-dur">{formatDuration(showDur)}</span>
        {status === "loading" ? null : (
          <button type="button" className="media-retry" onClick={(e) => { e.stopPropagation(); retry(); }}>
            {t?.retry || "تلاش دوباره"}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="voice-bubble" onClick={(e) => e.stopPropagation()}>
      <audio ref={audioRef} src={url} preload="metadata" />
      <button type="button" className={`voice-play ${playing ? "playing" : ""}`} onClick={toggle} aria-label={playing ? "Pause" : "Play"}>
        {playing ? "❚❚" : "▶"}
      </button>
      <div className="voice-wave" onClick={seek} role="slider" aria-valuenow={Math.floor(cur)} aria-valuemin={0} aria-valuemax={Math.floor(showDur)}>
        <div className="voice-wave-bars" aria-hidden="true">
          {Array.from({ length: 24 }).map((_, i) => (
            <span key={i} style={{ height: `${30 + ((i * 37) % 70)}%` }} />
          ))}
        </div>
        <div className="voice-progress" style={{ width: `${progress}%` }} />
      </div>
      <span className="voice-dur">{formatDuration(playing || cur > 0 ? cur : showDur)}</span>
    </div>
  );
}

function AudioPlayer({ fileId, token, name, onPlayed, t }) {
  const { url, status, retry } = useAuthBlobUrl(fileId, token);
  if (status === "error") return <LoadFail t={t} onRetry={retry} />;
  if (!url) return <div className="audio-player loading">…</div>;
  return (
    <div className="audio-player" onClick={(e) => e.stopPropagation()}>
      <audio
        controls
        preload="metadata"
        src={url}
        className="audio-el"
        onPlay={() => onPlayed?.()}
      >
        <track kind="captions" />
      </audio>
      <span className="audio-name">{name}</span>
    </div>
  );
}

function VideoPlayer({ fileId, token, name, onExpand, onPlayed, t }) {
  const { url, status, retry } = useAuthBlobUrl(fileId, token);
  if (status === "error") return <LoadFail t={t} onRetry={retry} />;
  if (!url) return <div className="video-player loading">…</div>;
  return (
    <div className="video-player" onClick={(e) => e.stopPropagation()}>
      <video
        className="video-el"
        src={url}
        controls
        playsInline
        preload="metadata"
        onPlay={() => onPlayed?.()}
        onDoubleClick={() => onExpand?.(url)}
      />
      <button type="button" className="video-expand" onClick={() => onExpand?.(url)} title="Expand">⛶</button>
      <span className="video-name">{name}</span>
    </div>
  );
}

export function LinkPreviewCard({ preview }) {
  if (!preview || !preview.url) return null;
  const href = preview.url;
  let host = preview.host || "";
  try {
    if (!host) host = new URL(href).hostname.replace(/^www\./, "");
  } catch { host = preview.host || ""; }
  return (
    <a className="link-preview" href={href} target="_blank" rel="noopener noreferrer" onClick={(e) => e.stopPropagation()}>
      {preview.image ? (
        <span className="link-preview-img-wrap">
          <img src={preview.image} alt="" className="link-preview-img" loading="lazy" referrerPolicy="no-referrer" />
        </span>
      ) : null}
      <span className="link-preview-meta">
        <span className="link-preview-host">{host}</span>
        {preview.title ? <strong className="link-preview-title">{preview.title}</strong> : null}
        {preview.description ? <span className="link-preview-desc">{preview.description}</span> : null}
      </span>
    </a>
  );
}

export default function FileCard({ message: m, token, t, onPlayed }) {
  const kind = m.file_kind || "file";
  const name = m.file_name || t.attach;
  const size = formatBytes(m.file_size);
  const [lightbox, setLightbox] = useState(null);
  const [dlErr, setDlErr] = useState("");
  const [dlBusy, setDlBusy] = useState(false);
  const [dlOk, setDlOk] = useState(false);
  const looksVoice = kind === "audio" && (
    /^voice[-_]/i.test(String(m.file_name || "")) ||
    Number(m.duration_sec) > 0 ||
    /webm|ogg|opus|m4a|mp3|wav/i.test(String(m.file_mime || ""))
  );

  async function download() {
    if (dlBusy || !m.file_id || !token) return;
    setDlErr("");
    setDlOk(false);
    setDlBusy(true);
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), BLOB_TIMEOUT_MS);
    try {
      const blob = await fetchFileBlob(m.file_id, token, ac.signal);
      clearTimeout(timer);
      const status = await saveBlob(blob, name, m.file_mime || blob.type);
      const flash = saveResultFlash(status, t);
      if (status === "saved") {
        setDlOk(true);
        setTimeout(() => setDlOk(false), 2500);
      } else if (status === "cancelled") {
        // Soft — user dismissed share/picker; do not show errorGeneric.
        setDlErr("");
      } else {
        setDlErr(flash.msg);
      }
    } catch (err) {
      clearTimeout(timer);
      setDlErr(mapDownloadError(err, t));
    } finally {
      setDlBusy(false);
    }
  }

  const dlLabel = dlBusy
    ? (t?.downloading || "در حال دانلود…")
    : dlOk
      ? (t?.fileSaved || "فایل ذخیره شد")
      : `${size} · ${t?.saveToDevice || t?.download || "دانلود"}`;

  if (kind === "audio" && looksVoice) {
    return (
      <div className="media-bubble audio voice">
        <VoiceBubble
          fileId={m.file_id}
          token={token}
          durationSec={m.duration_sec}
          onPlayed={onPlayed}
          t={t}
        />
        <button type="button" className="media-dl" onClick={download} disabled={dlBusy}>
          {dlLabel}
        </button>
        {dlErr ? <div className="media-load-fail">{dlErr}</div> : null}
      </div>
    );
  }

  if (kind === "audio") {
    return (
      <div className="media-bubble audio">
        <AudioPlayer fileId={m.file_id} token={token} name={name} onPlayed={onPlayed} t={t} />
        <button type="button" className="media-dl" onClick={download} disabled={dlBusy}>{dlLabel}</button>
        {dlErr ? <div className="media-load-fail">{dlErr}</div> : null}
      </div>
    );
  }

  if (kind === "video") {
    return (
      <>
        <div className="media-bubble video">
          <VideoPlayer
            fileId={m.file_id}
            token={token}
            name={name}
            onPlayed={onPlayed}
            t={t}
            onExpand={(url) => setLightbox({ url, kind: "video", alt: name })}
          />
          <button type="button" className="media-dl" onClick={download} disabled={dlBusy}>{dlLabel}</button>
          {dlErr ? <div className="media-load-fail">{dlErr}</div> : null}
        </div>
        {lightbox ? (
          <MediaLightbox url={lightbox.url} kind={lightbox.kind} alt={lightbox.alt} onClose={() => setLightbox(null)} onPlayed={onPlayed} />
        ) : null}
      </>
    );
  }

  if (kind === "image") {
    return (
      <>
        <div className="media-bubble image">
          <FileThumb
            fileId={m.file_id}
            token={token}
            alt={name}
            t={t}
            onExpand={(url) => setLightbox({ url, kind: "image", alt: name })}
          />
          <button type="button" className="media-dl" onClick={download} disabled={dlBusy}>{dlLabel}</button>
          {dlErr ? <div className="media-load-fail">{dlErr}</div> : null}
        </div>
        {lightbox ? (
          <MediaLightbox url={lightbox.url} kind={lightbox.kind} alt={lightbox.alt} onClose={() => setLightbox(null)} />
        ) : null}
      </>
    );
  }

  return (
    <div className="file-card-wrap">
      <button type="button" className={`file-card kind-${kind}`} onClick={download} disabled={dlBusy}>
        <span className={`file-icon ${kind}`}>{LABELS[kind] || LABELS.file}</span>
        <span className="file-meta">
          <strong>{name}</strong>
          <small>{dlLabel}</small>
        </span>
      </button>
      {dlErr ? <div className="media-load-fail">{dlErr}</div> : null}
    </div>
  );
}
