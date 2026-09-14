import fs from "fs";
import os from "os";
import path from "path";
import { spawnSync } from "child_process";
import { X509Certificate } from "crypto";
import { fileURLToPath } from "url";
import { createRequire } from "module";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const webDir = path.join(root, "web");
const certDir = path.join(root, "certs");
fs.mkdirSync(certDir, { recursive: true });

const keyPath = path.join(certDir, "cpgchat.key");
const crtPath = path.join(certDir, "cpgchat.crt");
const pemKeyLegacy = path.join(certDir, "dev-key.pem");
const pemCrtLegacy = path.join(certDir, "dev-cert.pem");
const cerPath = path.join(certDir, "dev-cert.cer");

const REQUIRED_DNS = ["localhost"];
const REQUIRED_IPS = ["172.19.111.8", "127.0.0.1"];

const args = process.argv.slice(2);
const doTrust = args.includes("--trust");
const force = args.includes("--force") || args.includes("--regen");

function loadForge() {
  const tries = [path.join(webDir, "package.json"), path.join(root, "package.json")];
  for (const pkg of tries) {
    try {
      return createRequire(pkg)("node-forge");
    } catch { /* */ }
  }
  console.error("node-forge not found. Run: cd web && npm install -D node-forge");
  process.exit(1);
}

function collectSans() {
  const dns = [...REQUIRED_DNS];
  const ips = [...REQUIRED_IPS];
  for (const nets of Object.values(os.networkInterfaces())) {
    for (const net of nets || []) {
      const v4 = net.family === "IPv4" || net.family === 4;
      if (v4 && !net.internal) ips.push(net.address);
    }
  }
  return { dns: [...new Set(dns)], ips: [...new Set(ips)] };
}

function publishCopies(keyPem, certPem) {
  fs.writeFileSync(keyPath, keyPem);
  fs.writeFileSync(crtPath, certPem);
  fs.writeFileSync(pemKeyLegacy, keyPem);
  fs.writeFileSync(pemCrtLegacy, certPem);
  const b64 = certPem.replace(/-----BEGIN CERTIFICATE-----/g, "")
    .replace(/-----END CERTIFICATE-----/g, "")
    .replace(/\s+/g, "");
  fs.writeFileSync(cerPath, Buffer.from(b64, "base64"));
  const publicCrt = path.join(webDir, "public", "cpgchat.crt");
  fs.writeFileSync(publicCrt, certPem);
  const setupDir = path.join(webDir, "public", "cert-setup");
  fs.mkdirSync(setupDir, { recursive: true });
  fs.copyFileSync(cerPath, path.join(setupDir, "dev-cert.cer"));
  fs.copyFileSync(crtPath, path.join(setupDir, "cpgchat.crt"));
}

function trustCurrentUser() {
  if (process.platform !== "win32") {
    console.log("Trust step is Windows-only (CurrentUser\\Root).");
    return;
  }
  const ps = `
    $cer = '${crtPath.replace(/'/g, "''")}';
    $cert = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2($cer);
    $store = New-Object System.Security.Cryptography.X509Certificates.X509Store('Root','CurrentUser');
    $store.Open('ReadWrite');
    $store.Add($cert);
    $store.Close();
    Write-Host 'Trusted in CurrentUser Root store.';
  `;
  const r = spawnSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps], { encoding: "utf8" });
  if (r.stdout) process.stdout.write(r.stdout);
  if (r.status !== 0) console.warn("Could not auto-trust cert:", r.stderr || r.status);
}

const { dns, ips } = collectSans();
const forge = loadForge();
const keys = forge.pki.rsa.generateKeyPair(2048);
const cert = forge.pki.createCertificate();
cert.publicKey = keys.publicKey;
cert.serialNumber = Date.now().toString(16) + Math.floor(Math.random() * 0xffff).toString(16);
cert.validity.notBefore = new Date(Date.now() - 60 * 1000);
cert.validity.notAfter = new Date();
cert.validity.notAfter.setFullYear(cert.validity.notBefore.getFullYear() + 2);
const attrs = [
  { name: "commonName", value: "172.19.111.8" },
  { name: "organizationName", value: "CPG PARS" }
];
cert.setSubject(attrs);
cert.setIssuer(attrs);
cert.setExtensions([
  { name: "basicConstraints", cA: true, critical: true },
  { name: "keyUsage", keyCertSign: true, digitalSignature: true, keyEncipherment: true, critical: true },
  { name: "extKeyUsage", serverAuth: true },
  {
    name: "subjectAltName",
    altNames: [
      ...dns.map((value) => ({ type: 2, value })),
      ...ips.map((ip) => ({ type: 7, ip }))
    ]
  }
]);
cert.sign(keys.privateKey, forge.md.sha256.create());

const keyPem = forge.pki.privateKeyToPem(keys.privateKey);
const certPem = forge.pki.certificateToPem(cert);
publishCopies(keyPem, certPem);

const issued = new X509Certificate(fs.readFileSync(crtPath));
console.log("CN:", issued.subject);
console.log("SAN:", issued.subjectAltName);
console.log("Wrote", keyPath);
console.log("Wrote", crtPath);
console.log("Wrote", pemKeyLegacy);
console.log("Wrote", pemCrtLegacy);
console.log("Public download: web/public/cpgchat.crt → https://172.19.111.8:5173/cpgchat.crt");

if (doTrust) trustCurrentUser();

console.log("Vite reads certs/cpgchat.key + certs/cpgchat.crt (fallback: dev-key.pem / dev-cert.pem)");
console.log("Restart: cd web && npm run dev");
console.log("Colleagues (no hosts): https://172.19.111.8:5173");
