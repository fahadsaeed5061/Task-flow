import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth.js";
import {
  listEmployees, getEmployee, createEmployee, updateEmployee, deleteEmployee,
} from "../controllers/employeeController.js";

export default function employeeRoutes(pool) {
  const router = Router();
  router.use(authenticate(pool), authorize("admin"));
  router.get("/", listEmployees(pool));
  router.get("/:id", getEmployee(pool));
  router.post("/", createEmployee(pool));
  router.put("/:id", updateEmployee(pool));
  router.delete("/:id", deleteEmployee(pool));
  return router;
}
