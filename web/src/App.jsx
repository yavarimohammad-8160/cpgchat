import React, { useEffect, useMemo, useState } from "react";
import { io } from "socket.io-client";
import { apiUrl, socketUrl } from "./apiBase.js";
import { apiFetch, wakeApi } from "./apiFetch.js";
import fa from "./i18n/fa.json";
import en from "./i18n/en.json";
import Login from "./pages/Login.jsx";
import Shell from "./pages/Shell.jsx";

const dicts = { fa, en };

function ForcePasswordModal({ t, token, user, onDone }) {
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setErr("");
    if (pw.length < 8) {
      setErr(t.passwordShort || "رمز حداقل ۸ کاراکتر باشد");
      return;
    }
    if (pw !== pw2) {
      setErr(t.passwordMismatch || "رمز جدید و تکرار آن یکی نیستند");
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch("/api/auth/change-password", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify({ newPassword: pw })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const map = {
          password_short: t.passwordShort,
          wrong_password: t.wrongPassword,
          missing_fields: t.missingFields
        };
        setErr(map[data.error] || t.errorGeneric || "خطا");
        return;
      }
      onDone(data.user || { ...user, must_change_password: 0 });
    } catch {
      setErr(t.serverDown || "سرویس در دسترس نیست");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="force-pw-overlay" role="dialog" aria-modal="true">
      <form className="card force-pw-card" onSubmit={submit}>
        <h2 style={{ marginTop: 0 }}>{t.forcePasswordTitle || "لطفاً رمز عبور خود را عوض کنید"}</h2>
        <p className="tag" style={{ textAlign: "start" }}>
          {t.forcePasswordHint || "برای ادامه باید رمز موقت را با رمز جدید عوض کنید."}
        </p>
        <label>{t.newPassword || "رمز جدید"}</label>
        <input
          type="password"
          autoComplete="new-password"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
          minLength={8}
          required
        />
        <label>{t.confirmPassword || "تکرار رمز جدید"}</label>
        <input
          type="password"
          autoComplete="new-password"
          value={pw2}
          onChange={(e) => setPw2(e.target.value)}
          minLength={8}
          required
        />
        {err ? <p className="error">{err}</p> : null}
        <button className="primary" type="submit" disabled={busy}>
          {busy ? "..." : (t.savePassword || "تغییر رمز")}
        </button>
      </form>
    </div>
  );
}

export default function App() {
  const [locale, setLocale] = useState(localStorage.getItem("locale") || "fa");
  const [token, setToken] = useState(() => localStorage.getItem("token") || "");
  const [user, setUser] = useState(null);
  const t = useMemo(() => dicts[locale] || fa, [locale]);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "fa" ? "rtl" : "ltr";
    localStorage.setItem("locale", locale);
  }, [locale]);

  useEffect(() => {
    wakeApi().catch(() => {});
  }, []);

  useEffect(() => {
    if (!token || user) return;
    let cancelled = false;
    apiFetch("/api/me", {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" }
    })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((u) => {
        if (cancelled) return;
        setUser(u);
        try { localStorage.setItem("cpgchat-user", JSON.stringify(u)); } catch { /* */ }
      })
      .catch(() => {
        if (cancelled) return;
        localStorage.removeItem("token");
        localStorage.removeItem("cpgchat-user");
        setToken("");
      });
    return () => { cancelled = true; };
  }, [token, user]);

  const socket = useMemo(() => {
    if (!token || (user && Number(user.must_change_password) === 1)) return null;
    return socketUrl
      ? io(socketUrl, { path: "/socket.io", auth: { token }, withCredentials: true })
      : io({ path: "/socket.io", auth: { token }, withCredentials: true });
  }, [token, user]);

  if (!token || !user) {
    return (
      <Login
        t={t}
        locale={locale}
        setLocale={setLocale}
        onLogin={(tok, u) => {
          localStorage.setItem("token", tok);
          try { localStorage.setItem("cpgchat-user", JSON.stringify(u)); } catch { /* */ }
          setUser(u);
          setToken(tok);
        }}
      />
    );
  }

  if (Number(user.must_change_password) === 1) {
    return (
      <ForcePasswordModal
        t={t}
        token={token}
        user={user}
        onDone={(u) => {
          setUser(u);
          try { localStorage.setItem("cpgchat-user", JSON.stringify(u)); } catch { /* */ }
        }}
      />
    );
  }

  return (
    <Shell
      t={t}
      locale={locale}
      setLocale={setLocale}
      user={user}
      token={token}
      socket={socket}
      onUserUpdate={(u) => {
        if (!u) return;
        setUser(u);
        try { localStorage.setItem("cpgchat-user", JSON.stringify(u)); } catch { /* */ }
        if (u.locale && (u.locale === "fa" || u.locale === "en")) setLocale(u.locale);
      }}
      onLogout={() => {
        const tok = token;
        try {
          if (tok) {
            fetch(apiUrl("/api/auth/logout"), {
              method: "POST",
              headers: { Authorization: `Bearer ${tok}`, "Content-Type": "application/json" }
            }).catch(() => {});
          }
        } catch { /* */ }
        localStorage.removeItem("token");
        localStorage.removeItem("cpgchat-user");
        setToken("");
        setUser(null);
        socket?.close();
      }}
    />
  );
}
