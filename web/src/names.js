export function isBrokenName(name) {
  if (name == null) return true;
  const s = String(name).trim();
  if (!s) return true;
  if (/^[?؟\uFFFD\s._\-]+$/.test(s)) return true;
  return false;
}

export function displayName(entity, t, emailFallback) {
  const name = entity && typeof entity === "object" ? entity.name : entity;
  if (!isBrokenName(name)) return String(name).trim();
  const email = (entity && entity.email) || emailFallback;
  if (email) return String(email);
  return (t && t.user) || "کاربر";
}

export function initialOf(entity, t) {
  const label = displayName(entity, t);
  const ch = [...label].find((c) => c.trim());
  return ch ? ch.toUpperCase() : "•";
}

const AVATAR_COLORS = [
  "#0B3A4D",
  "#1A6B7A",
  "#3d6b75",
  "#8a6b2d",
  "#4a6b8a",
  "#2f6f5e",
  "#6b4a6b",
  "#5a6b3d"
];

export function avatarColor(id) {
  const n = Math.abs(Number(id) || 0);
  return AVATAR_COLORS[n % AVATAR_COLORS.length];
}
