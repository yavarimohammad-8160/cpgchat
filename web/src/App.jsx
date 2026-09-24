import React, { useEffect, useMemo, useState } from "react";
import { io } from "socket.io-client";
import { apiUrl, getSocketUrl } from "./apiBase.js";
import { apiFetch, wakeApi } from "./apiFetch.js";
import { clearUsersCache } from "./usersCache.js";
import fa from "./i18n/fa.json";
import en from "./i18n/en.json";
import Login from "./pages/Login.jsx";
import Shell from "./pages/Shell.jsx";

const dicts = { fa, en };

function readStoredToken() {
  try { return localStorage.getItem("token") || ""; } catch { return ""; }
}

function persistUser(u) {
  try { localStorage.setItem("cpgchat-user", JSON.stringify(u)); } catch { /* private mode */ }
}

/** Only 401/403 mean the saved PWA token is dead. Cold start / offline must keep it. */
function isAuthStatus(status) {
  return status === 401 || status === 403;
}

async function fetchMe(token) {
  const res = await apiFetch("/api/me", {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    timeoutMs: 20_000,
    retries: 0
  });
  if (isAuthStatus(res.status)) return { kind: "auth", status: res.status };
  if (!res.ok) return { kind: "transient", status: res.status };
  const user = await res.json().catch(() => null);
  if (!user || user.id == null) return { kind: "transient", status: res.status };
  return { kind: "ok", user };
}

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
  // localStorage (not sessionStorage) so iOS PWA keeps the session after the app is closed.
  const [token, setToken] = useState(readStoredToken);
  const [user, setUser] = useState(null);
  const [sessionPhase, setSessionPhase] = useState(() => (readStoredToken() ? "connecting" : "anon"));
  const [sessionAttempt, setSessionAttempt] = useState(0);
  const t = useMemo(() => dicts[locale] || fa, [locale]);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "fa" ? "rtl" : "ltr";
    localStorage.setItem("locale", locale);
  }, [locale]);

  function dropSession() {
    try {
      localStorage.removeItem("token");
      localStorage.removeItem("cpgchat-user");
    } catch { /* */ }
    clearUsersCache();
    setToken("");
    setUser(null);
    setSessionPhase("anon");
  }

  useEffect(() => {
    if (!token || user) return undefined;
    let cancelled = false;
    setSessionPhase("connecting");

    (async () => {
      // Wake Render in parallel with the first /api/me. On a cold start the
      // first call often 502s; after wakeApi resolves, call /api/me again.
      const wake = wakeApi();
      let result;
      try {
        result = await fetchMe(token);
      } catch {
        result = { kind: "transient" };
      }
      if (cancelled) return;
      if (result.kind === "ok") {
        setUser(result.user);
        persistUser(result.user);
        setSessionPhase("ready");
        return;
      }
      if (result.kind === "auth") {
        dropSession();
        return;
      }
      try { await wake; } catch { /* still try /api/me */ }
      if (cancelled) return;
      let again;
      try {
        again = await fetchMe(token);
      } catch {
        again = { kind: "transient" };
      }
      if (cancelled) return;
      if (again.kind === "ok") {
        setUser(again.user);
        persistUser(again.user);
        setSessionPhase("ready");
        return;
      }
      if (again.kind === "auth") {
        dropSession();
        return;
      }
      setSessionPhase("retry");
    })();

    return () => { cancelled = true; };
  }, [token, user, sessionAttempt]);

  const socket = useMemo(() => {
    if (!token || !user || Number(user.must_change_password) === 1) return null;
    const base = getSocketUrl();
    const opts = {
      path: "/socket.io",
      auth: { token },
      withCredentials: true,
      // Polling first survives CF proxy + Iranian NATs; then upgrade to websocket.
      transports: ["polling", "websocket"],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 800,
      reconnectionDelayMax: 8000,
      timeout: 20000
    };
    return base ? io(base, opts) : io(opts);
  }, [token, user]);

  if (token && !user) {
    return (
      <div className="login">
        <div className="card reconnect-card" role="status" aria-live="polite">
          <img className="login-logo" src="/cpg-logo.png" alt="CPG PARS" />
          <h1 className="brand">{t.app}</h1>
          <p className="tag">{t.connectingServer || "در حال اتصال به سرور…"}</p>
          {sessionPhase === "retry" ? (
            <>
              <p className="error">{t.serverDown}</p>
              <button
                className="primary"
                type="button"
                onClick={() => {
                  setSessionPhase("connecting");
                  wakeApi().catch(() => {});
                  setSessionAttempt((n) => n + 1);
                }}
              >
                {t.retry || "تلاش دوباره"}
              </button>
            </>
          ) : (
            <div className="reconnect-spin" aria-hidden="true" />
          )}
        </div>
      </div>
    );
  }

  if (!token || !user) {
    return (
      <Login
        t={t}
        locale={locale}
        setLocale={setLocale}
        onLogin={(tok, u) => {
          localStorage.setItem("token", tok);
          persistUser(u);
          setUser(u);
          setToken(tok);
          setSessionPhase("ready");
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
          persistUser(u);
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
        persistUser(u);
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
        dropSession();
        socket?.close();
      }}
    />
  );
}
