import jwt from "jsonwebtoken";
import { getJwtSecret } from "../config/jwt.js";

export function authenticate(pool) {
  return async (req, res, next) => {
    const header = req.headers.authorization;
    if (!header?.startsWith("Bearer ")) {
      return res.status(401).json({ message: "Authentication required" });
    }

    let secret;
    try {
      secret = getJwtSecret();
    } catch (error) {
      return next(error);
    }

    let payload;
    try {
      payload = jwt.verify(header.slice(7), secret);
    } catch {
      return res.status(401).json({ message: "Invalid or expired session" });
    }

    const userId = Number(payload?.id);
    if (!Number.isSafeInteger(userId) || userId < 1) {
      return res.status(401).json({ message: "Invalid or expired session" });
    }

    try {
      const [rows] = await pool.execute(
        "SELECT id, name, email, role, is_active FROM employees WHERE id = ?",
        [userId]
      );
      const account = rows[0];
      if (
        !account ||
        Number(account.is_active) !== 1 ||
        !["admin", "employee"].includes(account.role)
      ) {
        return res.status(401).json({ message: "Account is inactive or unavailable" });
      }

      req.user = {
        id: account.id,
        name: account.name,
        email: account.email,
        role: account.role,
      };
      return next();
    } catch (error) {
      return next(error);
    }
  };
}

export function authorize(...roles) {
  return (req, res, next) => {
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ message: "You do not have permission for this action" });
    }
    next();
  };
}
