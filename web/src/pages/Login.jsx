import React, { useState } from "react";
import InstallPwa from "./InstallPwa.jsx";
import { apiUrl } from "../apiBase.js";

export default function Login({ t, locale, setLocale, onLogin }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      const res = await fetch(apiUrl("/api/auth/login"), {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ email, password })
      });
      const text = await res.text();
      let data = {};
      try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
      if (!res.ok) {
        if (data.error === "invalid_credentials") setError(t.invalid);
        else if (data.error === "inactive") setError(t.inactiveAccount);
        else if (data.error === "missing_fields") setError(t.missingFields);
        else setError(`${t.loginError} (${res.status})${data.message ? `: ${data.message}` : ""}`);
        return;
      }
      if (!data.token || !data.user) {
        setError(t.incompleteResponse);
        return;
      }
      onLogin(data.token, data.user);
    } catch (err) {
      setError(`${t.serverDown} ${err.message || ""}`.trim());
    } finally {
      setBusy(false);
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
        {error ? <p className="error">{error}</p> : null}
        <button className="primary" type="submit" disabled={busy}>{busy ? "..." : t.signin}</button>
        <InstallPwa t={t} />
      </form>
    </div>
  );
}
