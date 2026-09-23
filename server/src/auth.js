import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { db } from "./db.js";

const SECRET = process.env.JWT_SECRET || "cpgchat-pilot-change-me";
// JWT_TTL default 30d so PWA/localStorage sessions survive app close (override via env).


export function sign(user) {
  return jwt.sign(
    { id: Number(user.id), role: String(user.role), email: String(user.email) },
    SECRET,
    { expiresIn: process.env.JWT_TTL || "30d" }
  );
}

export function authMiddleware(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: "unauthorized" });
  try {
    req.user = jwt.verify(token, SECRET);
    req.user.id = Number(req.user.id);
    const row = db.prepare("SELECT id, active, role, deleted FROM users WHERE id = ?").get(req.user.id);
    if (!row || !Number(row.active) || Number(row.deleted) === 1) return res.status(401).json({ error: "inactive" });
    req.user.role = row.role;
    next();
  } catch {
    return res.status(401).json({ error: "unauthorized" });
  }
}

export function requireAdmin(req, res, next) {
  if (req.user?.role !== "admin") return res.status(403).json({ error: "forbidden" });
  next();
}

export function verifyToken(token) {
  const payload = jwt.verify(token, SECRET);
  payload.id = Number(payload.id);
  return payload;
}

export function checkPassword(plain, hash) {
  if (!plain || !hash) return false;
  return bcrypt.compareSync(plain, hash);
}

export function hashPassword(plain) {
  return bcrypt.hashSync(plain, 10);
}

export { SECRET };
