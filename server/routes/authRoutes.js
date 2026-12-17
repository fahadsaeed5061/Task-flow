import { Router } from "express";
import { login } from "../controllers/authController.js";
import { forgotPassword, resetPassword } from "../controllers/passwordResetController.js";
import { createCaptcha } from "../services/captchaService.js";
import { loginRateLimit } from "../middleware/loginRateLimit.js";

export default function authRoutes(pool) {
  const router = Router();
  router.get("/captcha", (req, res) => {
    res.set("Cache-Control", "no-store");
    res.json(createCaptcha());
  });
  router.post("/login", loginRateLimit, login(pool));
  router.post("/forgot-password", forgotPassword(pool));
  router.post("/reset-password", resetPassword(pool));
  return router;
}
