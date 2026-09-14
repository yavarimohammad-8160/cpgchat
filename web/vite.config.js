import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const certDir = path.resolve(__dirname, "../certs");

function firstExisting(...names) {
  for (const n of names) {
    const p = path.join(certDir, n);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

const keyPath = firstExisting("cpgchat.key", "dev-key.pem");
const certPath = firstExisting("cpgchat.crt", "dev-cert.pem");
const hasCerts = !!(keyPath && certPath);
const https = hasCerts
  ? { key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath) }
  : false;

if (!hasCerts) {
  console.warn("[CPGChat] No TLS files in certs/. Run: node ../scripts/gen-dev-certs.mjs --trust");
} else {
  console.log("[CPGChat] HTTPS", certPath, "+", keyPath);
}

export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 5173,
    allowedHosts: true,
    https,
    proxy: {
      "/api": { target: "http://127.0.0.1:8787", changeOrigin: true },
      "/socket.io": { target: "http://127.0.0.1:8787", changeOrigin: true, ws: true }
    }
  }
});
