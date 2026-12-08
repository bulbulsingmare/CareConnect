import jwt from "jsonwebtoken";
import { readDb } from "./db.js";
const secret = process.env.JWT_SECRET || "development-only-change-me";
export function authenticate(req, res, next) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, "");
  if (!token) return res.status(401).json({ message: "Authentication required" });
  try {
    const payload = jwt.verify(token, secret);
    const user = readDb().users.find(u => u.id === payload.id);
    if (!user) return res.status(401).json({ message: "Account not found" });
    req.user = user;
    next();
  } catch { return res.status(401).json({ message: "Invalid or expired token" }); }
}
export const allow = (...roles) => (req, res, next) =>
  roles.includes(req.user.role) ? next() : res.status(403).json({ message: "You do not have permission to do that" });
export { secret };