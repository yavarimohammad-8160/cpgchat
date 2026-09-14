import React, { useEffect, useState } from "react";
import { getDeferredPrompt, isStandalone, subscribeInstallPrompt } from "../pwa.js";

export default function InstallPwa({ t }) {
  const [promptEvent, setPromptEvent] = useState(getDeferredPrompt);
  const [installed, setInstalled] = useState(isStandalone);
  const [secure, setSecure] = useState(() => typeof window !== "undefined" && window.isSecureContext);

  useEffect(() => {
    setInstalled(isStandalone());
    setSecure(window.isSecureContext);
    return subscribeInstallPrompt((ev) => {
      setPromptEvent(ev);
      if (isStandalone()) setInstalled(true);
    });
  }, []);

  if (installed) return null;

  async function onInstall() {
    if (!promptEvent) return;
    try {
      promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice?.outcome === "accepted") setInstalled(true);
    } catch { /* */ }
  }

  return (
    <div className="install-pwa">
      <button type="button" className="install-pwa-btn" onClick={onInstall}>
        {t.installAppButton || "نصب CPGChat"}
      </button>
      <p className="install-pwa-sub">{t.addToDesktop || "Add to desktop"}</p>
      {!secure ? (
        <p className="install-pwa-warn">{t.pwaInsecure || ""}</p>
      ) : null}
      <ol className="install-pwa-steps">
        <li>{t.pwaTrustStep1 || ""}</li>
        <li>
          <a href="/cpgchat.crt" download="cpgchat.crt">{t.pwaTrustDownload || "دانلود cpgchat.crt"}</a>
        </li>
        <li>{t.pwaTrustStep3 || ""}</li>
        <li>{t.pwaTrustStep4 || ""}</li>
        <li>{t.pwaTrustStep5 || ""}</li>
      </ol>
      {!promptEvent ? (
        <ol className="install-pwa-steps">
          <li>{t.installAppManualChrome || ""}</li>
          <li>{t.installAppManualAlt || ""}</li>
        </ol>
      ) : null}
    </div>
  );
}
