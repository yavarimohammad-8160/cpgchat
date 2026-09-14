/**
 * Safe Open Graph / Twitter meta fetch for link previews.
 * Blocks private IPs, localhost, non-http(s), oversized responses, endless redirects.
 */
import dns from "node:dns/promises";
import net from "node:net";
import { URL } from "node:url";

const MAX_BYTES = 512 * 1024;
const TIMEOUT_MS = 2500;
const MAX_REDIRECTS = 3;

function isPrivateIp(ip) {
  if (!ip) return true;
  const s = String(ip).toLowerCase();
  if (s === "::1" || s === "0.0.0.0") return true;
  if (s.startsWith("fe80:") || s.startsWith("fc") || s.startsWith("fd")) return true;
  if (s.includes(":")) {
    const m = s.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (m) return isPrivateIp(m[1]);
    return false;
  }
  const parts = s.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
  const [a, b] = parts;
  if (a === 10) return true;
  if (a === 127) return true;
  if (a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

async function assertPublicHost(hostname) {
  const host = String(hostname || "").toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) {
    throw new Error("blocked_host");
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new Error("private_ip");
    return;
  }
  let addrs;
  try {
    addrs = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new Error("dns_failed");
  }
  if (!addrs?.length) throw new Error("dns_failed");
  for (const a of addrs) {
    if (isPrivateIp(a.address)) throw new Error("private_ip");
  }
}

function decodeEntities(s) {
  return String(s || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ");
}

function stripScripts(s) {
  return String(s || "").replace(/<[^>]*>/g, "").replace(/[\u0000-\u001f]/g, "").trim();
}

function extractMeta(html) {
  const get = (re) => {
    const m = html.match(re);
    return m ? decodeEntities(m[1].trim()) : "";
  };
  const title =
    get(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i) ||
    get(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i) ||
    get(/<meta[^>]+name=["']twitter:title["'][^>]+content=["']([^"']+)["']/i) ||
    get(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:title["']/i) ||
    get(/<title[^>]*>([^<]{1,200})<\/title>/i);
  const description =
    get(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i) ||
    get(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:description["']/i) ||
    get(/<meta[^>]+name=["']twitter:description["'][^>]+content=["']([^"']+)["']/i) ||
    get(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i) ||
    get(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']description["']/i);
  const image =
    get(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ||
    get(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i) ||
    get(/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i);
  return {
    title: stripScripts(title).slice(0, 200),
    description: stripScripts(description).slice(0, 300),
    image: image && /^https?:\/\//i.test(image) ? image.slice(0, 500) : ""
  };
}

export function extractUrls(text) {
  const re = /https?:\/\/[^\s<>"')\]]+/gi;
  const out = [];
  const raw = String(text || "");
  let m;
  while ((m = re.exec(raw))) {
    const u = m[0].replace(/[.,;:!?]+$/g, "");
    if (!out.includes(u)) out.push(u);
    if (out.length >= 3) break;
  }
  return out;
}

async function fetchOnce(urlStr, redirectCount = 0) {
  const u = new URL(urlStr);
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("bad_protocol");
  await assertPublicHost(u.hostname);

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(u.toString(), {
      method: "GET",
      redirect: "manual",
      signal: ctrl.signal,
      headers: {
        "User-Agent": "CPGChat-LinkPreview/1.0",
        Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8"
      }
    });
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const loc = res.headers.get("location");
      if (!loc || redirectCount >= MAX_REDIRECTS) throw new Error("redirect");
      const next = new URL(loc, u).toString();
      return fetchOnce(next, redirectCount + 1);
    }
    if (!res.ok) throw new Error("http_" + res.status);
    const ctype = String(res.headers.get("content-type") || "");
    if (!/text\/html|application\/xhtml/i.test(ctype) && ctype && !/text\//i.test(ctype)) {
      throw new Error("not_html");
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_BYTES) throw new Error("too_large");
    const html = buf.toString("utf8");
    const meta = extractMeta(html);
    const host = u.hostname.replace(/^www\./, "");
    if (!meta.title && !meta.description && !meta.image) {
      return { url: u.toString(), title: host, description: "", image: "", host };
    }
    return {
      url: u.toString(),
      title: meta.title || host,
      description: meta.description || "",
      image: meta.image || "",
      host
    };
  } finally {
    clearTimeout(timer);
  }
}

/** Returns preview object or null. Never throws. */
export async function fetchLinkPreview(text) {
  const urls = extractUrls(text);
  if (!urls.length) return null;
  try {
    return await fetchOnce(urls[0]);
  } catch {
    return null;
  }
}
