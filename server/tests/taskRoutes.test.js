import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import jwt from "jsonwebtoken";
import taskRoutes from "../routes/taskRoutes.js";

test("POST /api/tasks reaches the authenticated assignment handler", async () => {
  const previousSecret = process.env.JWT_SECRET;
  const secret = "taskflow-route-test-secret";
  process.env.JWT_SECRET = secret;
  const events = [];
  const employee = { id: 8, name: "Assigned Employee", email: "employee@example.com" };
  const task = {
    id: 73,
    title: "Test assignment",
    description: "API route check",
    start_date: "2030-01-01T09:00:00.000Z",
    deadline: "2030-01-02T15:30:00.000Z",
    assigned_employee_id: employee.id,
    created_by: 3,
    priority: "medium",
    status: "pending",
  };
  const pool = {
    async execute(sql, params) {
      if (sql.startsWith("SELECT id, name, email, role, is_active FROM employees")) {
        events.push("authenticate admin");
        assert.equal(params[0], 3);
        return [[{
          id: 3,
          name: "Task Admin",
          email: "admin@example.com",
          role: "admin",
          is_active: 1,
        }]];
      }
      if (sql.includes("SELECT id, name, email FROM employees")) {
        events.push("lookup assignee");
        assert.equal(params[0], employee.id);
        return [[employee]];
      }
      if (sql.startsWith("INSERT INTO tasks")) {
        events.push("save task");
        return [{ insertId: task.id }];
      }
      if (sql.includes("WHERE t.id = ?")) {
        events.push("load saved task");
        return [[task]];
      }
      throw new Error(`Unexpected SQL in API test: ${sql}`);
    },
  };
  const app = express();
  app.use(express.json());
  app.use("/api/tasks", taskRoutes(pool, async () => {
    events.push("send notification");
    return { sent: true };
  }));
  const server = app.listen(0, "127.0.0.1");

  try {
    await new Promise((resolve, reject) => {
      server.once("listening", resolve);
      server.once("error", reject);
    });

    const address = server.address();
    const response = await fetch(`http://127.0.0.1:${address.port}/api/tasks`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${jwt.sign({ id: 3 }, secret)}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title: task.title,
        description: task.description,
        assigned_employee_id: employee.id,
        start_date: task.start_date,
        due_date: task.deadline,
        priority: task.priority,
      }),
    });
    const body = await response.json();

    assert.equal(response.status, 201);
    assert.equal(body.notificationSent, true);
    assert.deepEqual(events, [
      "authenticate admin",
      "lookup assignee",
      "save task",
      "load saved task",
      "send notification",
    ]);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }
});
