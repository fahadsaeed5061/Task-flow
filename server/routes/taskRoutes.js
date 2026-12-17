import { Router } from "express";
import { authenticate, authorize } from "../middleware/auth.js";
import {
  listTasks, getTask, createTask, updateTask, setTaskStatus, completeTask, deleteTask,
} from "../controllers/taskController.js";

export default function taskRoutes(pool, sendEmail) {
  const router = Router();
  router.use(authenticate(pool));
  router.get("/", listTasks(pool));
  router.get("/:id", getTask(pool));
  router.post("/", authorize("admin"), createTask(pool, sendEmail));
  router.put("/:id", authorize("admin"), updateTask(pool, sendEmail));
  router.patch("/:id/status", setTaskStatus(pool));
  router.patch("/:id/complete", completeTask(pool));
  router.delete("/:id", authorize("admin"), deleteTask(pool));
  return router;
}
