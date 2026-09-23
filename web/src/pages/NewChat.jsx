import React, { useEffect, useMemo, useRef, useState } from "react";
import { displayName, initialOf, avatarColor } from "../names.js";
import UserAvatar from "../UserAvatar.jsx";
import { apiFetch, wakeApi } from "../apiFetch.js";
import { getCachedUsers, prefetchUsers } from "../usersCache.js";

function filterPeople(rows, meId) {
  const list = Array.isArray(rows) ? rows : [];
  return list.filter((u) => Number(u.id) !== Number(meId) && Number(u.active) !== 0);
}

export default function NewChat({ t, token, user, convs, onClose, onOpened, onProfile }) {
  const [tab, setTab] = useState("user");
  const [people, setPeople] = useState(() => filterPeople(getCachedUsers(), user.id));
  const [loadingPeople, setLoadingPeople] = useState(() => getCachedUsers() == null);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState(() => new Set());
  const [groupName, setGroupName] = useState("");
  const [channelTitle, setChannelTitle] = useState("");
  const [channelKind, setChannelKind] = useState("unit");
  const [unitKey, setUnitKey] = useState("");
  const [projectKey, setProjectKey] = useState("");
  const [error, setError] = useState("");
  const [groupBusy, setGroupBusy] = useState(false);
  const [openingIds, setOpeningIds] = useState(() => new Set());
  const openingRef = useRef(new Set());
  const groupBusyRef = useRef(false);

  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=utf-8" };

  useEffect(() => {
    let cancelled = false;
    // Wake in parallel with whatever is already cached — never block the list on Render.
    wakeApi().catch(() => {});
    const cached = getCachedUsers();
    if (cached) {
      setPeople(filterPeople(cached, user.id));
      setLoadingPeople(false);
      setError("");
    } else {
      setLoadingPeople(true);
    }
    prefetchUsers(token)
      .then((rows) => {
        if (cancelled) return;
        setPeople(filterPeople(rows, user.id));
        setError("");
      })
      .catch(() => {
        if (!cancelled && getCachedUsers() == null) setError(t.serverDown);
      })
      .finally(() => {
        if (!cancelled) setLoadingPeople(false);
      });
    return () => { cancelled = true; };
  }, [token, user.id, t.serverDown]);

  function existingDm(peerId) {
    const id = Number(peerId);
    return (convs || []).find((c) => c.type === "dm" && !c.is_saved && Number(c.peer?.id) === id) || null;
  }

  function markOpening(id, on) {
    if (on) openingRef.current.add(id);
    else openingRef.current.delete(id);
    setOpeningIds(new Set(openingRef.current));
  }

  const units = useMemo(() => {
    const set = new Set();
    for (const u of people) {
      const v = String(u.unit || "").trim();
      if (v) set.add(v);
    }
    if (user?.unit) set.add(String(user.unit).trim());
    return [...set].sort((a, b) => a.localeCompare(b, "fa"));
  }, [people, user?.unit]);

  const filtered = useMemo(() => {
    let list = people;
    if (tab === "channel" && channelKind === "unit" && unitKey) {
      list = list.filter((u) => String(u.unit || "").trim() === unitKey);
    }
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter((u) => {
      const name = displayName(u, t, u.email).toLowerCase();
      const email = String(u.email || "").toLowerCase();
      const unit = String(u.unit || "").toLowerCase();
      return name.includes(q) || email.includes(q) || unit.includes(q);
    });
  }, [people, query, t, tab, channelKind, unitKey]);

  // When kind=unit and unit selected, default-select all users in that unit
  useEffect(() => {
    if (tab !== "channel" || channelKind !== "unit" || !unitKey) return;
    const ids = people
      .filter((u) => String(u.unit || "").trim() === unitKey)
      .map((u) => Number(u.id));
    setPicked(new Set(ids));
  }, [tab, channelKind, unitKey, people]);

  function mapError(code, status) {
    const table = {
      dm_needs_one: t.dmNeedsOne,
      no_members: t.groupNeedsMembers,
      user_not_found: t.notFound,
      missing_fields: t.missingFields,
      forbidden: t.forbidden
    };
    return table[code] || `${t.errorGeneric}${status ? ` (${status})` : ""}`;
  }

  async function create(body, { openingUserId } = {}) {
    const opening = openingUserId != null ? Number(openingUserId) : null;
    if (opening != null) {
      if (openingRef.current.has(opening)) return;
      const already = existingDm(opening);
      if (already) {
        onOpened(Number(already.id), already);
        return;
      }
      markOpening(opening, true);
    } else if (groupBusyRef.current) {
      return;
    } else {
      groupBusyRef.current = true;
      setGroupBusy(true);
    }
    setError("");
    try {
      // Do not await wakeApi here — a chained health check made one tap feel like several.
      wakeApi().catch(() => {});
      const res = await apiFetch("/api/conversations", {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        timeoutMs: 20_000,
        retries: 1
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(mapError(data.error, res.status));
        return;
      }
      onOpened(Number(data.id), data.conversation);
    } catch (err) {
      setError(`${t.serverDown} ${err.message || ""}`.trim());
    } finally {
      if (opening != null) markOpening(opening, false);
      else {
        groupBusyRef.current = false;
        setGroupBusy(false);
      }
    }
  }

  function toggle(id) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function submitGroup(e) {
    e.preventDefault();
    const title = groupName.trim();
    if (!title) {
      setError(t.missingFields);
      return;
    }
    if (picked.size < 1) {
      setError(t.groupNeedsMembers);
      return;
    }
    create({ type: "group", title, memberIds: [...picked], kind: "general" });
  }

  function submitChannel(e) {
    e.preventDefault();
    const title = channelTitle.trim();
    if (!title) {
      setError(t.missingFields);
      return;
    }
    if (channelKind === "unit" && !unitKey) {
      setError(t.channelUnitRequired || t.missingFields);
      return;
    }
    const body = {
      type: "group",
      title,
      kind: channelKind,
      memberIds: [...picked],
      autoMembers: channelKind === "unit"
    };
    if (channelKind === "unit") body.unit_key = unitKey;
    if (channelKind === "project") body.project_key = projectKey.trim() || title;
    create(body);
  }

  const showPicker = tab === "user" || tab === "group" || tab === "channel";
  const multi = tab === "group" || tab === "channel";

  return (
    <div className="modal-back" onClick={onClose} role="presentation">
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-labelledby="newchat-title">
        <header className="modal-head">
          <h2 id="newchat-title">{t.newChat}</h2>
          <button type="button" className="ghost" onClick={onClose}>{t.cancel}</button>
        </header>
        <div className="tabs">
          <button type="button" className={tab === "user" ? "active" : ""} onClick={() => { setTab("user"); setPicked(new Set()); }}>{t.tabUser}</button>
          <button type="button" className={tab === "group" ? "active" : ""} onClick={() => { setTab("group"); setPicked(new Set()); }}>{t.tabGroup}</button>
          <button type="button" className={tab === "channel" ? "active" : ""} onClick={() => { setTab("channel"); setPicked(new Set()); }}>{t.tabChannel || "Channel"}</button>
        </div>
        <input
          className="search"
          placeholder={t.searchPeople}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {error ? <p className="banner error modal-err">{error}</p> : null}

        {tab === "group" ? (
          <form className="group-form" onSubmit={submitGroup}>
            <input
              type="text"
              placeholder={t.groupName}
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              required
            />
            <p className="hint tight">{t.selectedCount.replace("{n}", String(picked.size))}</p>
            <button className="primary" type="submit" disabled={groupBusy}>{groupBusy ? "..." : t.createGroup}</button>
          </form>
        ) : null}

        {tab === "channel" ? (
          <form className="group-form channel-form" onSubmit={submitChannel}>
            <input
              type="text"
              placeholder={t.channelTitle || t.groupName}
              value={channelTitle}
              onChange={(e) => setChannelTitle(e.target.value)}
              required
            />
            <label className="settings-label">{t.channelKind || "Kind"}</label>
            <div className="settings-row" style={{ marginBottom: 8 }}>
              <button type="button" className={`settings-chip ${channelKind === "unit" ? "on" : ""}`} onClick={() => setChannelKind("unit")}>
                {t.channelKindUnit || "Unit"}
              </button>
              <button type="button" className={`settings-chip ${channelKind === "project" ? "on" : ""}`} onClick={() => setChannelKind("project")}>
                {t.channelKindProject || "Project"}
              </button>
            </div>
            {channelKind === "unit" ? (
              <>
                <label className="settings-label">{t.unit}</label>
                <select value={unitKey} onChange={(e) => setUnitKey(e.target.value)} required>
                  <option value="">{t.channelPickUnit || "Select unit…"}</option>
                  {units.map((u) => (
                    <option key={u} value={u}>{u}</option>
                  ))}
                </select>
                <p className="hint tight">{t.channelUnitHint || "Members default to everyone in this unit."}</p>
              </>
            ) : (
              <>
                <input
                  type="text"
                  placeholder={t.channelProjectKey || "Project key (optional)"}
                  value={projectKey}
                  onChange={(e) => setProjectKey(e.target.value)}
                />
                <p className="hint tight">{t.channelProjectHint || "Pick members below."}</p>
              </>
            )}
            <p className="hint tight">{t.selectedCount.replace("{n}", String(picked.size))}</p>
            <button className="primary" type="submit" disabled={groupBusy}>{groupBusy ? "..." : (t.createChannel || "Create channel")}</button>
          </form>
        ) : null}

        {showPicker ? (
          <div className="picker-list">
            {loadingPeople && filtered.length === 0 ? (
              <div className="picker-skel" aria-busy="true" aria-label={t.connectingServer || "…"}>
                {[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="picker-skel-row" />)}
              </div>
            ) : filtered.length === 0 ? (
              <div className="empty">{people.length === 0 ? t.noColleagues : t.emptySearch}</div>
            ) : filtered.map((u) => {
              const label = displayName(u, t, u.email);
              const uid = Number(u.id);
              const selected = picked.has(uid);
              const opening = openingIds.has(uid);
              return (
                <button
                  type="button"
                  key={u.id}
                  className={`picker-row ${selected && multi ? "picked" : ""} ${opening ? "is-opening" : ""}`}
                  onClick={() => {
                    if (tab === "user") create({ type: "dm", memberIds: [uid] }, { openingUserId: uid });
                    else toggle(uid);
                  }}
                  aria-busy={opening ? "true" : undefined}
                >
                  <span
                    className="profile-hit"
                    role="button"
                    tabIndex={0}
                    title={t.profile}
                    aria-label={t.profile}
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      onProfile?.(uid, e, u);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        e.stopPropagation();
                        onProfile?.(uid, e, u);
                      }
                    }}
                  >
                    {u.avatar_url
                      ? <UserAvatar user={u} t={t} token={token} size="sm" />
                      : <span className="avatar sm" style={{ background: avatarColor(u.id) }}>{initialOf(u, t)}</span>}
                  </span>
                  <span className="picker-meta">
                    <strong>{label}</strong>
                    <small>
                      {opening
                        ? (t.openingChat || t.connectingServer || "…")
                        : (u.unit ? `${u.unit} · ${u.email}` : u.email)}
                    </small>
                  </span>
                  {opening ? <span className="picker-spin" aria-hidden="true" /> : null}
                  {multi && !opening ? <span className={`check ${selected ? "on" : ""}`} /> : null}
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
    </div>
  );
}
