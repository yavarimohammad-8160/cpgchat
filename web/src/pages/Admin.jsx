import React, { useEffect, useMemo, useState } from "react";
import { displayName } from "../names.js";
import ProfileModal from "./ProfileModal.jsx";
import { apiUrl } from "../apiBase.js";
import { apiFetch } from "../apiFetch.js";

const emptyForm = {
  name: "",
  email: "",
  password: "",
  unit: "",
  role: "user",
  locale: "fa"
};

export default function Admin({ t, token, me, onBack }) {
  const [users, setUsers] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [edit, setEdit] = useState(null);
  const [pw, setPw] = useState({ id: null, password: "" });
  const [confirmId, setConfirmId] = useState(null);
  const [profileUserId, setProfileUserId] = useState(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState(false);
  const [unitChannelUnit, setUnitChannelUnit] = useState("");
  const [unitChannelTitle, setUnitChannelTitle] = useState("");
  const [backups, setBackups] = useState([]);
  const [loginLogs, setLoginLogs] = useState([]);

  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

  const units = useMemo(() => {
    const set = new Set();
    for (const u of users) {
      const v = String(u.unit || "").trim();
      if (v) set.add(v);
    }
    return [...set].sort((a, b) => a.localeCompare(b, "fa"));
  }, [users]);

  function mapError(code, status, message) {
    const table = {
      last_admin: t.lastAdmin,
      cannot_delete_self: t.cannotDeleteSelf,
      email_taken: t.emailTaken,
      missing_fields: t.missingFields,
      password_short: t.passwordShort,
      forbidden: t.forbidden,
      inactive: t.inactiveAccount,
      not_found: t.notFound,
      bad_role: t.badRole,
      unauthorized: t.forbidden
    };
    if (table[code]) return table[code];
    if (message) return `${t.errorGeneric} (${status}): ${message}`;
    return `${t.errorGeneric}${status ? ` (${status})` : ""}`;
  }

  async function parse(res) {
    const text = await res.text();
    try {
      return text ? JSON.parse(text) : {};
    } catch {
      return { raw: text };
    }
  }

  function ok(msg) {
    setSuccess(msg);
    setError("");
  }

  function fail(msg) {
    setError(msg);
    setSuccess("");
  }

  async function load() {
    try {
      const res = await fetch(apiUrl("/api/admin/users"), { headers });
      const data = await parse(res);
      if (!res.ok) {
        fail(mapError(data.error, res.status, data.message));
        return;
      }
      setUsers(Array.isArray(data) ? data : []);
    } catch (err) {
      fail(`${t.serverDown} ${err.message || ""}`.trim());
    }
  }

  async function loadBackups() {
    try {
      const res = await fetch(apiUrl("/api/admin/backups"), { headers });
      const data = await parse(res);
      if (res.ok && Array.isArray(data)) setBackups(data);
    } catch { /* */ }
  }

  async function loadLoginLogs() {
    try {
      const res = await fetch(apiUrl("/api/admin/login-logs?limit=100"), { headers });
      const data = await parse(res);
      if (res.ok && Array.isArray(data)) setLoginLogs(data);
    } catch { /* */ }
  }

  useEffect(() => {
    load();
    loadBackups();
    loadLoginLogs();
  }, [token]);

  function onForm(e) {
    setForm((f) => ({ ...f, [e.target.name]: e.target.value }));
  }

  async function createUser(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch(apiUrl("/api/admin/users"), {
        method: "POST",
        headers,
        body: JSON.stringify(form)
      });
      const data = await parse(res);
      if (!res.ok) {
        fail(mapError(data.error, res.status, data.message));
        return;
      }
      setForm(emptyForm);
      ok(t.created);
      await load();
    } catch (err) {
      fail(`${t.serverDown} ${err.message || ""}`.trim());
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit(e) {
    e.preventDefault();
    if (!edit) return;
    setBusy(true);
    try {
      const res = await fetch(apiUrl(`/api/admin/users/${edit.id}`), {
        method: "PATCH",
        headers,
        body: JSON.stringify({ name: edit.name, unit: edit.unit, role: edit.role })
      });
      const data = await parse(res);
      if (!res.ok) {
        fail(mapError(data.error, res.status, data.message));
        return;
      }
      setEdit(null);
      ok(t.updated);
      await load();
    } catch (err) {
      fail(`${t.serverDown} ${err.message || ""}`.trim());
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(u) {
    const next = Number(u.active) ? 0 : 1;
    setBusy(true);
    try {
      const res = await fetch(apiUrl(`/api/admin/users/${u.id}`), {
        method: "PATCH",
        headers,
        body: JSON.stringify({ active: next })
      });
      const data = await parse(res);
      if (!res.ok) {
        fail(mapError(data.error, res.status, data.message));
        return;
      }
      ok(next ? t.activated : t.deactivated);
      await load();
    } catch (err) {
      fail(`${t.serverDown} ${err.message || ""}`.trim());
    } finally {
      setBusy(false);
    }
  }

  async function deleteUser(u) {
    setBusy(true);
    try {
      const res = await fetch(apiUrl(`/api/admin/users/${u.id}`), { method: "DELETE", headers });
      const data = await parse(res);
      if (!res.ok) {
        fail(mapError(data.error, res.status, data.message));
        return;
      }
      setConfirmId(null);
      ok(t.deleted);
      await load();
    } catch (err) {
      fail(`${t.serverDown} ${err.message || ""}`.trim());
    } finally {
      setBusy(false);
    }
  }

  async function savePassword(e) {
    e.preventDefault();
    if (!pw.id) return;
    setBusy(true);
    try {
      const res = await fetch(apiUrl(`/api/admin/users/${pw.id}/password`), {
        method: "POST",
        headers,
        body: JSON.stringify({ password: pw.password })
      });
      const data = await parse(res);
      if (!res.ok) {
        fail(mapError(data.error, res.status, data.message));
        return;
      }
      setPw({ id: null, password: "" });
      ok(t.passwordChanged);
    } catch (err) {
      fail(`${t.serverDown} ${err.message || ""}`.trim());
    } finally {
      setBusy(false);
    }
  }

  async function createUnitChannel(e) {
    e.preventDefault();
    if (!unitChannelUnit) {
      fail(t.channelUnitRequired || t.missingFields);
      return;
    }
    setBusy(true);
    try {
      const title = unitChannelTitle.trim() || `${t.channelKindUnit || "Unit"} · ${unitChannelUnit}`;
      const res = await fetch(apiUrl("/api/admin/unit-channels"), {
        method: "POST",
        headers,
        body: JSON.stringify({ unit: unitChannelUnit, title })
      });
      const data = await parse(res);
      if (!res.ok) {
        fail(mapError(data.error, res.status, data.message));
        return;
      }
      setUnitChannelTitle("");
      ok(t.unitChannelCreated || t.created);
    } catch (err) {
      fail(`${t.serverDown} ${err.message || ""}`.trim());
    } finally {
      setBusy(false);
    }
  }

  async function runBackup() {
    setBusy(true);
    try {
      const res = await fetch(apiUrl("/api/admin/backup"), { method: "POST", headers });
      const data = await parse(res);
      if (!res.ok) {
        fail(mapError(data.error, res.status, data.message));
        return;
      }
      ok(`${t.backupDone || "Backup created"}: ${data.name || data.path}`);
      await loadBackups();
    } catch (err) {
      fail(`${t.serverDown} ${err.message || ""}`.trim());
    } finally {
      setBusy(false);
    }
  }

  function formatSeen(value) {
    if (!value) return t.never;
    return String(value).replace("T", " ").slice(0, 19);
  }

  function formatBytes(n) {
    const v = Number(n) || 0;
    if (v < 1024) return `${v} B`;
    if (v < 1024 * 1024) return `${(v / 1024).toFixed(1)} KB`;
    return `${(v / (1024 * 1024)).toFixed(2)} MB`;
  }

  function eventLabel(ev) {
    if (ev === "login_ok") return t.loginEventOk || "login ok";
    if (ev === "login_fail") return t.loginEventFail || "login fail";
    if (ev === "logout") return t.loginEventLogout || "logout";
    return ev;
  }

  function truncUa(ua) {
    const s = String(ua || "");
    return s.length > 64 ? `${s.slice(0, 64)}…` : (s || "—");
  }

  return (
    <section className="admin" style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
      <header className="admin-head">
        <div>
          <h2>{t.adminTitle}</h2>
          <p className="hint" style={{ padding: 0 }}>{t.adminHint}</p>
        </div>
        {onBack ? (
          <button type="button" className="primary admin-back-chat" onClick={onBack}>
            {t.backToChat || "بازگشت به چت"}
          </button>
        ) : null}
      </header>

      {error ? <p className="banner error">{error}</p> : null}
      {success ? <p className="banner success">{success}</p> : null}

      <div className="admin-grid">
        <form className="admin-card" onSubmit={createUser}>
          <h3>{t.createUser}</h3>
          <label>{t.name}</label>
          <input name="name" value={form.name} onChange={onForm} required />
          <label>{t.email}</label>
          <input name="email" type="email" value={form.email} onChange={onForm} required />
          <label>{t.password}</label>
          <input name="password" type="password" value={form.password} onChange={onForm} minLength={8} required />
          <label>{t.unit}</label>
          <input name="unit" value={form.unit} onChange={onForm} />
          <label>{t.role}</label>
          <select name="role" value={form.role} onChange={onForm}>
            <option value="user">{t.roleUser}</option>
            <option value="admin">{t.roleAdmin}</option>
          </select>
          <label>{t.defaultLocale}</label>
          <select name="locale" value={form.locale} onChange={onForm}>
            <option value="fa">FA</option>
            <option value="en">EN</option>
          </select>
          <button className="primary" type="submit" disabled={busy}>{busy ? "..." : t.createUser}</button>
        </form>

        <form className="admin-card" onSubmit={createUnitChannel}>
          <h3>{t.adminUnitChannel || "Unit channel"}</h3>
          <p className="hint tight">{t.adminUnitChannelHint || "Create a unit channel and add all active users in that unit."}</p>
          <label>{t.unit}</label>
          <select value={unitChannelUnit} onChange={(e) => setUnitChannelUnit(e.target.value)} required>
            <option value="">{t.channelPickUnit || "Select unit…"}</option>
            {units.map((u) => (
              <option key={u} value={u}>{u}</option>
            ))}
          </select>
          <label>{t.channelTitle || t.groupName}</label>
          <input
            value={unitChannelTitle}
            onChange={(e) => setUnitChannelTitle(e.target.value)}
            placeholder={unitChannelUnit ? `${t.channelKindUnit || "Unit"} · ${unitChannelUnit}` : ""}
          />
          <button className="primary" type="submit" disabled={busy || !unitChannelUnit}>
            {busy ? "..." : (t.createUnitChannel || t.createChannel || "Create unit channel")}
          </button>
        </form>

        <div className="admin-card">
          <h3>{t.backupTitle || "Database backup"}</h3>
          <p className="hint tight">{t.backupHint || "Flush SQLite to disk and copy into data/backups (keeps last 20)."}</p>
          <button className="primary" type="button" disabled={busy} onClick={runBackup}>
            {busy ? "..." : (t.backupCreate || "Create backup")}
          </button>
          {backups.length === 0 ? (
            <p className="hint">{t.backupEmpty || "No backups yet."}</p>
          ) : (
            <ul className="backup-list">
              {backups.map((b) => (
                <li key={b.name}>
                  <a href={apiUrl(`/api/admin/backups/${encodeURIComponent(b.name)}`)} download={b.name}
                    onClick={async (e) => {
                      e.preventDefault();
                      try {
                        const res = await apiFetch(`/api/admin/backups/${encodeURIComponent(b.name)}`, {
                          headers: { Authorization: `Bearer ${token}` }
                        });
                        if (!res.ok) throw new Error(String(res.status));
                        const blob = await res.blob();
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement("a");
                        a.href = url;
                        a.download = b.name;
                        a.click();
                        URL.revokeObjectURL(url);
                      } catch (err) {
                        fail(`${t.errorGeneric}: ${err.message || ""}`);
                      }
                    }}
                  >
                    {b.name}
                  </a>
                  <span className="hint tight"> · {formatBytes(b.size)} · {formatSeen(b.mtime)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {edit ? (
          <form className="admin-card" onSubmit={saveEdit}>
            <h3>{t.editUser}</h3>
            <label>{t.name}</label>
            <input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} required />
            <label>{t.unit}</label>
            <input value={edit.unit || ""} onChange={(e) => setEdit({ ...edit, unit: e.target.value })} />
            <label>{t.role}</label>
            <select value={edit.role} onChange={(e) => setEdit({ ...edit, role: e.target.value })}>
              <option value="user">{t.roleUser}</option>
              <option value="admin">{t.roleAdmin}</option>
            </select>
            <div className="row-actions">
              <button className="primary" type="submit" disabled={busy}>{t.save}</button>
              <button className="ghost" type="button" onClick={() => setEdit(null)}>{t.cancel}</button>
            </div>
          </form>
        ) : null}

        {pw.id ? (
          <form className="admin-card" onSubmit={savePassword}>
            <h3>{t.changePassword}</h3>
            <label>{t.newPassword}</label>
            <input
              type="password"
              value={pw.password}
              minLength={8}
              onChange={(e) => setPw({ ...pw, password: e.target.value })}
              required
            />
            <div className="row-actions">
              <button className="primary" type="submit" disabled={busy}>{t.save}</button>
              <button className="ghost" type="button" onClick={() => setPw({ id: null, password: "" })}>{t.cancel}</button>
            </div>
          </form>
        ) : null}
      </div>

      <div className="admin-card table-wrap">
        <h3>{t.loginLogsTitle || "Login logs"}</h3>
        <div className="row-actions" style={{ marginBottom: 8 }}>
          <button className="ghost" type="button" onClick={loadLoginLogs}>{t.refresh || "Refresh"}</button>
        </div>
        {loginLogs.length === 0 ? <p className="hint">{t.loginLogsEmpty || "No login events yet."}</p> : null}
        <table className="admin-table">
          <thead>
            <tr>
              <th>{t.time || "Time"}</th>
              <th>{t.email}</th>
              <th>{t.event || "Event"}</th>
              <th>IP</th>
              <th>UA</th>
            </tr>
          </thead>
          <tbody>
            {loginLogs.map((row) => (
              <tr key={row.id}>
                <td data-label={t.time || "زمان"}>{formatSeen(row.created_at)}</td>
                <td data-label={t.email}>{row.email || (row.user_id ? `#${row.user_id}` : "—")}</td>
                <td data-label={t.event || "رویداد"}>
                  <span className={`badge ${row.event === "login_ok" ? "on" : row.event === "login_fail" ? "off" : ""}`}>{eventLabel(row.event)}</span>
                </td>
                <td data-label="IP">{row.ip || "—"}</td>
                <td data-label="UA" className="ua-cell" title={row.user_agent || ""}>{truncUa(row.user_agent)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="admin-card table-wrap">
        <h3>{t.users}</h3>
        {users.length === 0 ? <p className="hint">{t.noUsers}</p> : null}
        <table className="admin-table">
          <thead>
            <tr>
              <th>{t.name}</th>
              <th>{t.email}</th>
              <th>{t.unit}</th>
              <th>{t.role}</th>
              <th>{t.status}</th>
              <th>{t.lastLogin}</th>
              <th>{t.actions}</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id}>
                <td data-label={t.name}>{displayName(u, t, u.email)}</td>
                <td data-label={t.email}>{u.email}</td>
                <td data-label={t.unit}>{u.unit || "—"}</td>
                <td data-label={t.role}>{u.role === "admin" ? t.roleAdmin : t.roleUser}</td>
                <td data-label={t.status}>
                  <span className={`badge ${Number(u.active) ? "on" : "off"}`}>
                    {Number(u.active) ? t.active : t.inactive}
                  </span>
                </td>
                <td data-label={t.lastLogin}>{formatSeen(u.last_seen)}</td>
                <td className="row-actions" data-label={t.actions}>
                  <button className="ghost" type="button" onClick={() => setProfileUserId(u.id)}>{t.profile}</button>
                  <button className="ghost" type="button" onClick={() => setEdit({
                    id: u.id, name: u.name, unit: u.unit || "", role: u.role
                  })}>{t.edit}</button>
                  <button className="ghost" type="button" onClick={() => setPw({ id: u.id, password: "" })}>
                    {t.changePassword}
                  </button>
                  <button className="ghost" type="button" onClick={() => toggleActive(u)} disabled={busy}>
                    {Number(u.active) ? t.deactivate : t.activate}
                  </button>
                  {Number(me?.id) === Number(u.id) ? null : confirmId === u.id ? (
                    <>
                      <span className="hint tight">{t.deleteConfirm}</span>
                      <button className="ghost danger" type="button" onClick={() => deleteUser(u)} disabled={busy}>
                        {t.confirm}
                      </button>
                      <button className="ghost" type="button" onClick={() => setConfirmId(null)}>{t.cancel}</button>
                    </>
                  ) : (
                    <button className="ghost danger" type="button" onClick={() => setConfirmId(u.id)} disabled={busy}>
                      {t.deleteUser}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {profileUserId ? (
        <ProfileModal
          t={t}
          token={token}
          me={me}
          userId={profileUserId}
          seed={users.find((u) => Number(u.id) === Number(profileUserId)) || null}
          onClose={() => setProfileUserId(null)}
          onUpdated={() => { load(); }}
        />
      ) : null}
    </section>
  );
}
