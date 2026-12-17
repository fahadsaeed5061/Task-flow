import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { cleanText, validateEmail } from "../utils/validation.js";
import { getJwtSecret } from "../config/jwt.js";
import { consumeCaptcha } from "../services/captchaService.js";

export function login(pool) {
  return async (req, res, next) => {
    try {
      if (!consumeCaptcha(req.body?.captchaToken, req.body?.captchaAnswer)) {
        return res.status(400).json({
          message: "Incorrect or expired CAPTCHA. Please try the new question.",
        });
      }

      const email = cleanText(req.body.email).toLowerCase();
      const password = cleanText(req.body.password);
      if (!validateEmail(email) || !password) {
        return res.status(400).json({ message: "Email and password are required" });
      }
      const [rows] = await pool.query(
        "SELECT id,name,email,phone,password_hash,role,is_active FROM employees WHERE email=?",
        [email]
      );
      if (!rows.length || !rows[0].is_active) {
        return res.status(401).json({ message: "Invalid credentials or inactive account" });
      }
      const employee = rows[0];
      if (!(await bcrypt.compare(password, employee.password_hash))) {
        return res.status(401).json({ message: "Invalid credentials" });
      }
      const token = jwt.sign(
        { id: employee.id },
        getJwtSecret(),
        { expiresIn: "8h" }
      );
      res.json({
        token,
        user: { id: employee.id, name: employee.name, email: employee.email, role: employee.role },
      });
    } catch (error) {
      next(error);
    }
  };
}
