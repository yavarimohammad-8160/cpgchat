import React, { useEffect, useState } from "react";
import InstallPwa from "./InstallPwa.jsx";
import { apiFetch, wakeApi } from "../apiFetch.js";

export default function Login({ t, locale, setLocale, onLogin }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [connecting, setConnecting] = useState(false);

  useEffect(() => {
    // Wake Render cold start before the user submits credentials
    wakeApi().catch(() => {});
  }, []);

  async function submit(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    setConnecting(true);
    try {
      const res = await apiFetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ email, password }),
        onRetry: () => setConnecting(true)
      });
      const text = await res.text();
      let data = {};
      try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
      if (!res.ok) {
        setConnecting(false);
        if (data.error === "invalid_credentials") setError(t.invalid);
        else if (data.error === "inactive") setError(t.inactiveAccount);
        else if (data.error === "missing_fields") setError(t.missingFields);
        else setError(`${t.loginError} (${res.status})${data.message ? `: ${data.message}` : ""}`);
        return;
      }
      if (!data.token || !data.user) {
        setConnecting(false);
        setError(t.incompleteResponse);
        return;
      }
      onLogin(data.token, data.user);
    } catch (err) {
      setConnecting(false);
      setError(`${t.serverDown} ${err.message || ""}`.trim());
    } finally {
      setBusy(false);
      setConnecting(false);
    }
  }

  return (
    <div className="login">
      <form className="card" onSubmit={submit} autoComplete="off">
        <div className="lang">
          <button type="button" className={locale === "fa" ? "active-lang" : ""} onClick={() => setLocale("fa")}>FA</button>
          <button type="button" className={locale === "en" ? "active-lang" : ""} onClick={() => setLocale("en")}>EN</button>
        </div>
        <img className="login-logo" src="/cpg-logo.png" alt="CPG PARS" />
        <h1 className="brand">{t.app}</h1>
        <p className="tag">{t.tagline}</p>
        <label>{t.email}</label>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="off" />
        <label>{t.password}</label>
        <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="off" />
        {connecting && busy ? (
          <p className="hint" role="status">{t.connectingServer || "در حال اتصال به سرور…"}</p>
        ) : null}
        {error ? <p className="error">{error}</p> : null}
        <button className="primary" type="submit" disabled={busy}>{busy ? "..." : t.signin}</button>
        <InstallPwa t={t} />
      </form>
    </div>
  );
}
