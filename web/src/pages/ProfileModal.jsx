import React, { useEffect, useRef, useState } from "react";
import { displayName, initialOf, avatarColor } from "../names.js";
import ProtectedPhoto from "../ProtectedPhoto.jsx";
import { cropSquareFile } from "../cropAvatar.js";
import { apiUrl, uploadUrl } from "../apiBase.js";

export default function ProfileModal({ t, token, me, userId, seed, onlineHint, onClose, onUpdated }) {
  const [profile, setProfile] = useState(seed || null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [photoKey, setPhotoKey] = useState(0);
  const fileRef = useRef(null);

  useEffect(() => {
    setProfile(seed || null);
    setError("");
    setPhotoKey(0);
    if (!userId || !token) return undefined;
    let dead = false;
    fetch(apiUrl(`/api/users/${userId}`), { headers: { Authorization: `Bearer ${token}` } })
      .then(async (r) => {
        const data = await r.json().catch(() => ({}));
        if (!r.ok) throw Object.assign(new Error(data.error || "fail"), { status: r.status, data });
        return data;
      })
      .then((data) => {
        if (dead) return;
        setProfile(data);
      })
      .catch(() => {
        if (dead) return;
        if (seed?.name) return;
        setError(t.errorGeneric);
      });
    return () => { dead = true; };
  }, [userId, token]);

  if (!userId) return null;

  const merged = { ...(seed || {}), ...(profile || {}), id: Number(userId) };
  const name = displayName(merged, t, merged.email);
  const unit = merged.unit || "—";
  const online = onlineHint != null ? !!onlineHint : Number(merged.online) === 1;
  const isSelf = Number(me?.id) === Number(userId);
  const photoUrl = merged.avatar_url
    ? `${merged.avatar_url}${merged.avatar_url.includes("?") ? "&" : "?"}k=${photoKey}`
    : null;

  async function onFile(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !isSelf) return;
    if (file.size > 2 * 1024 * 1024) {
      setError(t.avatarTooLarge || t.avatarHint);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const cropped = await cropSquareFile(file);
      const fd = new FormData();
      fd.append("avatar", cropped);
      let res;
      try {
        res = await fetch(uploadUrl("/api/me/avatar"), {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
          body: fd
        });
      } catch (err) {
        setError(`${t.serverDown} (${err?.message || "Failed to fetch"})`);
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const code = data.error || "";
        if (res.status === 413 || code === "file_too_large") setError(t.avatarTooLarge || t.avatarHint || t.fileTooLarge);
        else if (code === "avatar_type_not_allowed" || code === "file_type_not_allowed") setError(data.message || t.fileTypeInvalid);
        else setError(data.message || data.error || `${t.errorGeneric} (${res.status})`);
        return;
      }
      setProfile((p) => ({ ...(p || {}), ...data }));
      setPhotoKey((k) => k + 1);
      onUpdated?.(data);
    } catch (err) {
      setError(`${t.avatarUploadFailed || t.errorGeneric}${err?.message ? ` (${err.message})` : ""}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-back" onClick={onClose} role="presentation">
      <div className="modal profile-modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-labelledby="profile-title">
        <header className="modal-head">
          <h2 id="profile-title">{t.profile || "پروفایل"}</h2>
          <button type="button" className="ghost" onClick={onClose}>{t.cancel}</button>
        </header>
        <div className="profile-body">
          <div className="profile-photo-wrap">
            {photoUrl ? (
              <ProtectedPhoto
                srcUrl={photoUrl}
                token={token}
                alt=""
                watermark={name}
                className="profile-photo"
              />
            ) : (
              <span className="avatar xl" style={{ background: avatarColor(userId) }}>{initialOf({ name }, t)}</span>
            )}
          </div>
          <strong className="profile-name">{name}</strong>
          <p className="profile-unit">{unit}</p>
          <p className={`profile-online ${online ? "on" : ""}`}>{online ? t.online : t.offline}</p>
          {error ? <p className="banner error">{error}</p> : null}
          {isSelf ? (
            <div className="profile-upload">
              <input
                ref={fileRef}
                className="file-native"
                type="file"
                accept="image/png,image/jpeg,.png,.jpg,.jpeg"
                onChange={onFile}
              />
              <button type="button" className="primary" disabled={busy} onClick={() => fileRef.current?.click()}>
                {busy ? "..." : (t.changeAvatar || t.uploadAvatar)}
              </button>
              <p className="hint tight">{t.avatarHint}</p>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
