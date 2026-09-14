CPGChat HTTPS for PWA
=====================

Vite (web/vite.config.js) loads, in order:
  certs/cpgchat.key  +  certs/cpgchat.crt
  fallback: certs/dev-key.pem + certs/dev-cert.pem

Required SAN:
  DNS: localhost
  IP:  172.19.111.8

Regenerate:
  node scripts/gen-dev-certs.mjs --trust

Colleague download (same origin as the app):
  https://172.19.111.8:5173/cpgchat.crt

Import in Chrome: Settings → Privacy and security → Security →
Manage certificates → Trusted Root → Import (Current User).
Fully quit Chrome, then reopen https://172.19.111.8:5173
Until the lock has no warning, isSecureContext/PWA will fail.
