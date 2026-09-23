import { apiUrl } from "./apiBase.js";

export function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}

async function getRegistration() {
  if (!("serviceWorker" in navigator)) return null;
  try {
    return await navigator.serviceWorker.ready;
  } catch {
    return null;
  }
}

export async function subscribePush(token) {
  if (!token) return null;
  if (!("PushManager" in window) || !("serviceWorker" in navigator)) return null;
  const reg = await getRegistration();
  if (!reg?.pushManager) return null;

  let publicKey;
  try {
    const res = await fetch(apiUrl("/api/push/vapid-public-key"));
    if (!res.ok) return null;
    const data = await res.json();
    publicKey = data?.publicKey;
  } catch {
    return null;
  }
  if (!publicKey) return null;

  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(publicKey)
    });
  }

  try {
    await fetch(apiUrl("/api/me/push-subscription"), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(sub.toJSON())
    });
  } catch {
    /* best-effort */
  }
  return sub;
}

export async function unsubscribePush(token) {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
  try {
    const reg = await getRegistration();
    const sub = await reg?.pushManager?.getSubscription();
    if (!sub) return;
    const endpoint = sub.endpoint;
    try {
      if (token && endpoint) {
        await fetch(apiUrl("/api/me/push-subscription"), {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({ endpoint })
        });
      }
    } catch { /* */ }
    try { await sub.unsubscribe(); } catch { /* */ }
  } catch { /* */ }
}
