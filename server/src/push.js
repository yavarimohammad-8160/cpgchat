import webpush from "web-push";
import { db } from "./db.js";

const VAPID_PUBLIC_KEY = String(process.env.VAPID_PUBLIC_KEY || "").trim();
const VAPID_PRIVATE_KEY = String(process.env.VAPID_PRIVATE_KEY || "").trim();
const VAPID_SUBJECT = String(process.env.VAPID_SUBJECT || "mailto:m.yavari@cpg-pars.com").trim();

let configured = false;

if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
  try {
    webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
    configured = true;
  } catch (err) {
    console.warn("web-push VAPID configure failed:", err?.message || err);
    configured = false;
  }
}

export function isPushConfigured() {
  return configured;
}

export function getVapidPublicKey() {
  return configured ? VAPID_PUBLIC_KEY : null;
}

function keysFromSub(sub) {
  const keys = sub?.keys || {};
  return {
    p256dh: String(keys.p256dh || ""),
    auth: String(keys.auth || "")
  };
}

export function saveSubscription(userId, sub, userAgent = null) {
  const endpoint = String(sub?.endpoint || "").trim();
  if (!endpoint) throw new Error("missing_endpoint");
  const { p256dh, auth } = keysFromSub(sub);
  if (!p256dh || !auth) throw new Error("missing_keys");
  const ua = userAgent ? String(userAgent).slice(0, 400) : null;
  db.prepare(`
    INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth, user_agent, created_at)
    VALUES (?, ?, ?, ?, ?, datetime('now'))
    ON CONFLICT(endpoint) DO UPDATE SET
      user_id = excluded.user_id,
      p256dh = excluded.p256dh,
      auth = excluded.auth,
      user_agent = excluded.user_agent
  `).run(Number(userId), endpoint, p256dh, auth, ua);
  return { ok: true, endpoint };
}

export function deleteSubscription(userId, endpoint) {
  const ep = String(endpoint || "").trim();
  if (!ep) return { ok: true, changes: 0 };
  const info = db.prepare(
    "DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?"
  ).run(Number(userId), ep);
  return { ok: true, changes: Number(info?.changes || 0) };
}

function deleteEndpoint(endpoint) {
  try {
    db.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?").run(String(endpoint));
  } catch (err) {
    console.warn("push delete endpoint", err?.message || err);
  }
}

export function notifyUser(userId, payload) {
  if (!configured) return Promise.resolve({ skipped: true, reason: "not_configured" });
  const uid = Number(userId);
  const rows = db.prepare(
    "SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?"
  ).all(uid);
  if (!rows.length) return Promise.resolve({ sent: 0 });

  const body = JSON.stringify({
    title: String(payload?.title || "CPGChat"),
    body: String(payload?.body || ""),
    conversationId: payload?.conversationId == null ? null : Number(payload.conversationId),
    unread: Number(payload?.unread || 0),
    type: payload?.type ? String(payload.type) : "message",
    tag: payload?.tag ? String(payload.tag) : undefined,
    from: payload?.from == null ? null : Number(payload.from),
    video: payload?.video ? true : false
  });

  const sends = rows.map((row) => {
    const subscription = {
      endpoint: row.endpoint,
      keys: { p256dh: row.p256dh, auth: row.auth }
    };
    return webpush.sendNotification(subscription, body, { TTL: 120 }).then((res) => {
      const status = Number(res?.statusCode || 0);
      console.log(`web-push user=${uid} status=${status}`);
      return status;
    }).catch((err) => {
      const status = Number(err?.statusCode || err?.status || 0);
      if (status === 404 || status === 410) {
        deleteEndpoint(row.endpoint);
        console.warn(`web-push user=${uid} status=${status} removed`);
      } else {
        const detail = String(err?.body || err?.message || "error")
          .replace(/https?:\/\/\S+/g, "[endpoint]")
          .slice(0, 200);
        console.warn(`web-push user=${uid} status=${status} ${detail}`);
      }
      return null;
    });
  });

  return Promise.all(sends).then((results) => ({
    sent: results.filter(Boolean).length
  }));
}
