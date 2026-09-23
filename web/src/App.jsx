import React, { useEffect, useMemo, useState } from "react";
import { io } from "socket.io-client";
import { apiUrl, socketUrl } from "./apiBase.js";
import fa from "./i18n/fa.json";
import en from "./i18n/en.json";
import Login from "./pages/Login.jsx";
import Shell from "./pages/Shell.jsx";

const dicts = { fa, en };

export default function App() {
  const [locale, setLocale] = useState(localStorage.getItem("locale") || "fa");
  const [token, setToken] = useState(localStorage.getItem("token") || "");
  const [user, setUser] = useState(null);
  const t = useMemo(() => dicts[locale] || fa, [locale]);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "fa" ? "rtl" : "ltr";
    localStorage.setItem("locale", locale);
  }, [locale]);

  useEffect(() => {
    if (!token || user) return;
    fetch(apiUrl("/api/me"), { headers: { Authorization: `Bearer ${token}`, Accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setUser)
      .catch(() => {
        localStorage.removeItem("token");
        setToken("");
      });
  }, [token, user]);

  const socket = useMemo(() => {
    if (!token) return null;
    return socketUrl
      ? io(socketUrl, { path: "/socket.io", auth: { token }, withCredentials: true })
      : io({ path: "/socket.io", auth: { token }, withCredentials: true });
  }, [token]);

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
