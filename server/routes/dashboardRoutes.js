import { Router } from "express";
import { authenticate } from "../middleware/auth.js";
import { dashboard } from "../controllers/dashboardController.js";

export default function dashboardRoutes(pool) {
  const router = Router();
  router.use(authenticate(pool));
  router.get("/", dashboard(pool));
  return router;
}
