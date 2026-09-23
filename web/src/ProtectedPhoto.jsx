import React, { useEffect, useRef, useState } from "react";
import { apiUrl } from "./apiBase.js";

/**
 * Deterrent-only photo: canvas (no <img src> to save), overlay, no context menu / drag.
 * Does not block OS screenshots or phone cameras.
 */
export default function ProtectedPhoto({
  srcUrl,
  token,
  alt = "",
  watermark = "",
  className = "",
  round = false
}) {
  const canvasRef = useRef(null);
  const [ok, setOk] = useState(false);

  useEffect(() => {
    let dead = false;
    if (!srcUrl || !token) {
      setOk(false);
      return undefined;
    }
    fetch(apiUrl(srcUrl), { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.blob() : Promise.reject()))
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        const img = new Image();
        img.onload = () => {
          URL.revokeObjectURL(url);
          if (dead) return;
          const canvas = canvasRef.current;
          if (!canvas) return;
          const w = img.naturalWidth || 512;
          const h = img.naturalHeight || 512;
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, w, h);
          if (watermark) {
            ctx.save();
            ctx.font = `${Math.max(14, Math.floor(w / 18))}px Vazirmatn, Tahoma, sans-serif`;
            ctx.fillStyle = "rgba(255,255,255,0.28)";
            ctx.textAlign = "center";
            ctx.translate(w / 2, h / 2);
            ctx.rotate(-0.35);
            ctx.fillText(watermark, 0, 0);
            ctx.restore();
          }
          setOk(true);
        };
        img.onerror = () => {
          URL.revokeObjectURL(url);
          if (!dead) setOk(false);
        };
        img.src = url;
      })
      .catch(() => {
        if (!dead) setOk(false);
      });
    return () => { dead = true; };
  }, [srcUrl, token, watermark]);

  function block(e) {
    e.preventDefault();
    e.stopPropagation();
    return false;
  }

  return (
    <span
      className={`protected-photo ${round ? "round" : ""} ${className}`.trim()}
      onContextMenu={block}
      onDragStart={block}
    >
      <canvas
        ref={canvasRef}
        className="protected-photo-canvas"
        style={{ visibility: ok ? "visible" : "hidden" }}
        aria-label={alt}
      />
      <span className="protected-photo-overlay" aria-hidden="true" />
    </span>
  );
}
