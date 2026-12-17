import dotenv from "dotenv";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { connectDatabase } from "./config/database.js";
import { getJwtSecret } from "./config/jwt.js";
import authRoutes from "./routes/authRoutes.js";
import employeeRoutes from "./routes/employeeRoutes.js";
import taskRoutes from "./routes/taskRoutes.js";
import dashboardRoutes from "./routes/dashboardRoutes.js";

const app = express();
app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(cors({ origin: true }));
app.use(express.json({ limit: "1mb" }));

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, ".env") });

async function start() {
  getJwtSecret();
  const pool = await connectDatabase();
  console.log(`MySQL connection successful (database: ${process.env.DB_NAME}).`);
  app.use("/api/auth", authRoutes(pool));
  app.use("/api/employees", employeeRoutes(pool));
  app.use("/api/tasks", taskRoutes(pool));
  app.use("/api/dashboard", dashboardRoutes(pool));
  app.get("/api/health", (req, res) => res.json({ status: "ok" }));

  app.use("/api", (req, res) => {
    console.warn("TaskFlow API route not found", {
      method: req.method,
      path: `${req.baseUrl}${req.path}`,
    });
    res.status(404).json({ message: "Route not found" });
  });
  app.use((req, res) => res.status(404).json({ message: "Route not found" }));
  app.use((error, req, res, next) => {
    console.error(error);
    res.status(error.status || 500).json({
      message: error.message || "Internal server error",
    });
  });

  const port = Number(process.env.PORT || 3001);
  app.listen(port, () => {
    console.log(`TaskFlow API running at http://localhost:${port}`);
  });
}

start().catch((error) => {
  console.error("TaskFlow server failed to start:", error.message);
  console.error("Check server/.env and confirm MySQL is running and accessible.");
  process.exit(1);
});
