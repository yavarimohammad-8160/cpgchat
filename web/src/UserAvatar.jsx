import React, { useEffect, useState } from "react";
import { initialOf, avatarColor } from "./names.js";
import { apiUrl } from "./apiBase.js";

/** Telegram-like avatar: auth-fetched image if url, else colored initial circle. */
export default function UserAvatar({ user, t, token, size = "", className = "", title }) {
  const [broken, setBroken] = useState(false);
  const [blobUrl, setBlobUrl] = useState("");
  const id = user?.id ?? user?.peer?.id;
  const url = user?.avatar_url || user?.sender_avatar_url || null;
  const labelEntity = user?.name != null || user?.email != null
    ? user
    : { name: user?.sender_name || user?.title };

  useEffect(() => {
    setBroken(false);
    let dead = false;
    let objectUrl = "";
    if (!url || !token) {
      setBlobUrl("");
      return undefined;
    }
    fetch(apiUrl(url), { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))))
      .then((b) => {
        if (dead) return;
        objectUrl = URL.createObjectURL(b);
        setBlobUrl(objectUrl);
      })
      .catch(() => {
        if (!dead) {
          setBlobUrl("");
          setBroken(true);
        }
      });
    return () => {
      dead = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url, token]);

  const showImg = url && token && blobUrl && !broken;
  function block(e) {
    e.preventDefault();
    e.stopPropagation();
    return false;
  }
  return (
    <span
      className={`avatar ${size} ${className}`.trim()}
      style={showImg ? { background: "transparent", overflow: "hidden", padding: 0 } : { background: avatarColor(id) }}
      title={title}
      onContextMenu={block}
      onDragStart={block}
    >
      {showImg ? (
        <>
          <img
            className="avatar-img"
            src={blobUrl}
            alt=""
            draggable={false}
            onError={() => setBroken(true)}
          />
          <span className="avatar-shield" aria-hidden="true" />
        </>
      ) : (
        initialOf(labelEntity, t)
      )}
    </span>
  );
}
