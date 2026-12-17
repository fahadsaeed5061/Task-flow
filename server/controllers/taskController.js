import { cleanText, validateEmail } from "../utils/validation.js";
import { sendTaskAssignedEmail } from "../services/emailService.js";

export const effectiveTaskStatusSql = `
  CASE
    WHEN t.status = 'completed' THEN 'completed'
    WHEN t.deadline < CURRENT_TIMESTAMP THEN 'overdue'
    WHEN t.status = 'in_progress' THEN 'in_progress'
    ELSE 'pending'
  END
`;

const taskSelect = `
  SELECT t.id, t.title, t.description, t.start_date, t.assigned_employee_id,
         t.created_by, t.deadline, t.deadline AS due_date, t.priority,
         ${effectiveTaskStatusSql} AS status, t.status AS stored_status,
         t.created_at, t.created_at AS assigned_at, t.updated_at,
         t.actual_started_at, t.completed_at,
         e.name AS employee_name
  FROM tasks t
  JOIN employees e ON e.id = t.assigned_employee_id
`;

function getSafeEmailError(error) {
  let message = typeof error.message === "string" ? error.message : "Email transport failed";
  for (const secret of [process.env.EMAIL_PASS, process.env.EMAIL_USER]) {
    if (secret) message = message.replaceAll(secret, "[REDACTED]");
  }
  return {
    code: typeof error.code === "string" ? error.code : "UNKNOWN",
    responseCode: Number.isInteger(error.responseCode) ? error.responseCode : undefined,
    command: typeof error.command === "string" ? error.command : undefined,
    message: message.slice(0, 300),
  };
}

async function notifyTaskAssignment(sendEmail, employee, task, admin, taskId) {
  const sender = process.env.EMAIL_USER?.trim() || "";
  const employeeId = Number(employee?.id);
  const assignedEmployeeId = Number(task?.assigned_employee_id);
  const recipient = typeof employee?.email === "string" ? employee.email.trim() : "";
  if (!Number.isSafeInteger(employeeId) || employeeId !== assignedEmployeeId) {
    console.error("Task assignment email recipient does not match the saved assignee", {
      taskId,
      assignedEmployeeId,
      employeeId: Number.isSafeInteger(employeeId) ? employeeId : null,
      recipient: recipient || null,
      sender: sender || null,
    });
    return { sent: false, reason: "Assigned employee could not be matched to the saved task" };
  }

  if (!validateEmail(recipient)) {
    console.error("Task assignment email not sent: assigned employee email is missing or invalid", {
      taskId,
      employeeId,
      recipient: recipient || null,
      sender: sender || null,
    });
    return { sent: false, reason: "Assigned employee email is missing or invalid" };
  }

  const normalizedRecipient = recipient.toLowerCase();
  const adminEmail = typeof admin?.email === "string" ? admin.email.trim() : "";
  if (
    (sender && normalizedRecipient === sender.toLowerCase()) ||
    (adminEmail && normalizedRecipient === adminEmail.toLowerCase())
  ) {
    console.error("Task assignment email not sent: recipient matches sender or admin", {
      taskId,
      employeeId,
      recipient,
      sender: sender || null,
      recipientMatchesAdmin: Boolean(adminEmail && normalizedRecipient === adminEmail.toLowerCase()),
    });
    return { sent: false, reason: "Assigned employee email matches the sender or admin account" };
  }

  console.info("Sending task assignment email", {
    taskId,
    employeeId,
    recipient,
    sender: sender || null,
  });

  try {
    const emailStatus = await sendEmail({ ...employee, email: recipient }, task, admin);
    if (emailStatus.sent) {
      console.info("Task assignment email delivery result", {
        taskId,
        employeeId,
        recipient,
        sender: sender || null,
        result: "sent",
        messageId: emailStatus.messageId,
      });
    } else {
      console.error("Task assignment email was not sent", {
        taskId,
        employeeId,
        recipient,
        sender: sender || null,
        result: "not_sent",
        reason: emailStatus.reason,
      });
    }
    return emailStatus;
  } catch (error) {
    console.error("Task assignment email delivery failed", {
      taskId,
      employeeId,
      recipient,
      sender: sender || null,
      result: "failed",
      ...getSafeEmailError(error),
    });
    return { sent: false, reason: "Email delivery failed" };
  }
}

function parseDate(value, label) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) {
    throw new Error(`${label} must be a valid date and time`);
  }
  return date;
}

function validatePriority(priority) {
  const normalized = cleanText(priority || "medium").toLowerCase();
  if (!["low", "medium", "high"].includes(normalized)) {
    throw new Error("Priority must be low, medium, or high");
  }
  return normalized;
}

export function listTasks(pool) {
  return async (req, res, next) => {
    try {
      let sql = taskSelect;
      const conditions = [];
      const params = [];
      if (req.user.role !== "admin") {
        conditions.push("t.assigned_employee_id = ?");
        params.push(req.user.id);
      }
      if (req.query.employee) {
        const employeeId = Number(req.query.employee);
        if (!Number.isInteger(employeeId) || employeeId < 1) {
          return res.status(400).json({ message: "Employee filter must be a valid ID" });
        }
        conditions.push("t.assigned_employee_id = ?");
        params.push(employeeId);
      }
      if (req.query.status) {
        const status = cleanText(req.query.status).toLowerCase();
        if (!["pending", "in_progress", "completed", "overdue"].includes(status)) {
          return res.status(400).json({ message: "Invalid task status filter" });
        }
        conditions.push(`(${effectiveTaskStatusSql}) = ?`);
        params.push(status);
      }
      if (req.query.search) {
        conditions.push("(t.title LIKE ? OR t.description LIKE ?)");
        params.push(`%${cleanText(req.query.search)}%`, `%${cleanText(req.query.search)}%`);
      }
      if (conditions.length) sql += ` WHERE ${conditions.join(" AND ")}`;
      sql += " ORDER BY t.deadline ASC";
      const [rows] = await pool.execute(sql, params);
      res.json(rows);
    } catch (error) {
      next(error);
    }
  };
}

export function getTask(pool) {
  return async (req, res, next) => {
    try {
      const [rows] = await pool.execute(`${taskSelect} WHERE t.id = ?`, [req.params.id]);
      if (!rows.length) return res.status(404).json({ message: "Task not found" });
      if (req.user.role !== "admin" && rows[0].assigned_employee_id !== req.user.id) {
        return res.status(403).json({ message: "You can only access your own tasks" });
      }
      res.json(rows[0]);
    } catch (error) {
      next(error);
    }
  };
}

export function createTask(pool, sendEmail = sendTaskAssignedEmail) {
  return async (req, res, next) => {
    try {
      const body = req.body || {};
      const title = cleanText(body.title);
      const description = cleanText(body.description);
      const assignedEmployeeId = Number(body.assigned_employee_id);
      const startDate = parseDate(body.start_date, "Start date");
      const deadline = parseDate(body.due_date ?? body.deadline, "Due date");
      const priority = validatePriority(body.priority);

      if (!title || title.length > 200 || !description || !Number.isInteger(assignedEmployeeId) || assignedEmployeeId < 1) {
        return res.status(400).json({ message: "Title, description, and a valid assigned employee are required" });
      }
      if (startDate > deadline) {
        return res.status(400).json({ message: "Start date cannot be after the due date" });
      }

      const [employees] = await pool.execute(
        "SELECT id, name, email FROM employees WHERE id = ? AND role = 'employee' AND is_active = TRUE",
        [assignedEmployeeId]
      );
      if (!employees.length) return res.status(400).json({ message: "Choose an active employee" });

      const [result] = await pool.execute(
        `INSERT INTO tasks
          (title, description, assigned_employee_id, created_by, start_date, deadline, priority, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [title, description, assignedEmployeeId, req.user.id, startDate, deadline, priority, "pending"]
      );
      const [rows] = await pool.execute(`${taskSelect} WHERE t.id = ?`, [result.insertId]);
      const task = rows[0];

      const emailStatus = await notifyTaskAssignment(
        sendEmail,
        employees[0],
        task,
        { name: req.user.name, email: req.user.email },
        result.insertId
      );
      res.status(201).json({
        ...task,
        taskSaved: true,
        notificationSent: emailStatus.sent,
        emailStatus,
        message: emailStatus.sent
          ? "Task assigned and notification email sent"
          : `Task assigned, but the notification email was not sent: ${emailStatus.reason}`,
      });
    } catch (error) {
      if (error.code === "ER_NO_DEFAULT_FOR_FIELD" || error.code === "ER_BAD_NULL_ERROR") {
        return res.status(400).json({ message: "Task details do not match the existing database schema" });
      }
      if (
        error.message?.includes("must be a valid date") ||
        error.message?.startsWith("Priority ") ||
        error.message?.startsWith("Start date cannot")
      ) {
        return res.status(400).json({ message: error.message });
      }
      next(error);
    }
  };
}

export function updateTask(pool, sendEmail = sendTaskAssignedEmail) {
  return async (req, res, next) => {
    try {
      const body = req.body || {};
      const [existingRows] = await pool.execute("SELECT * FROM tasks WHERE id = ?", [req.params.id]);
      if (!existingRows.length) return res.status(404).json({ message: "Task not found" });
      const existing = existingRows[0];

      const title = body.title !== undefined ? cleanText(body.title) : existing.title;
      const description = body.description !== undefined ? cleanText(body.description) : existing.description;
      const assignedEmployeeId = body.assigned_employee_id !== undefined
        ? Number(body.assigned_employee_id)
        : existing.assigned_employee_id;
      const startDate = body.start_date !== undefined
        ? parseDate(body.start_date, "Start date")
        : new Date(existing.start_date);
      const dueDateValue = body.due_date ?? body.deadline;
      const deadline = dueDateValue !== undefined ? parseDate(dueDateValue, "Due date") : new Date(existing.deadline);
      const priority = body.priority !== undefined ? validatePriority(body.priority) : existing.priority;

      if (!title || title.length > 200 || !Number.isInteger(assignedEmployeeId) || assignedEmployeeId < 1) {
        return res.status(400).json({ message: "Invalid task details" });
      }
      if (Number.isNaN(startDate.getTime()) || Number.isNaN(deadline.getTime()) || startDate > deadline) {
        return res.status(400).json({ message: "Start and due dates must be valid, and start cannot be after due date" });
      }
      if (!["low", "medium", "high"].includes(priority)) {
        return res.status(400).json({ message: "Priority must be low, medium, or high" });
      }

      const [employees] = await pool.execute(
        "SELECT id, name, email FROM employees WHERE id = ? AND role = 'employee' AND is_active = TRUE",
        [assignedEmployeeId]
      );
      if (!employees.length) return res.status(400).json({ message: "Choose an active employee" });

      await pool.execute(
        `UPDATE tasks
         SET title = ?, description = ?, assigned_employee_id = ?, start_date = ?, deadline = ?, priority = ?
         WHERE id = ?`,
        [title, description, assignedEmployeeId, startDate, deadline, priority, req.params.id]
      );
      const [rows] = await pool.execute(`${taskSelect} WHERE t.id = ?`, [req.params.id]);

      if (assignedEmployeeId !== Number(existing.assigned_employee_id)) {
        const emailStatus = await notifyTaskAssignment(
          sendEmail,
          employees[0],
          rows[0],
          { name: req.user.name, email: req.user.email },
          req.params.id
        );
        return res.json({
          ...rows[0],
          notificationSent: emailStatus.sent,
          emailStatus,
          message: emailStatus.sent
            ? "Task updated and notification email sent"
            : `Task updated, but the notification email was not sent: ${emailStatus.reason}`,
        });
      }

      res.json(rows[0]);
    } catch (error) {
      if (error.message?.includes("must be a valid date") || error.message?.startsWith("Priority ")) {
        return res.status(400).json({ message: error.message });
      }
      next(error);
    }
  };
}

export function setTaskStatus(pool) {
  return async (req, res, next) => {
    try {
      const status = cleanText(req.body?.status).toLowerCase();
      if (!["in_progress", "completed"].includes(status)) {
        return res.status(400).json({ message: "Status must be in_progress or completed; overdue is calculated automatically" });
      }

      const [rows] = await pool.execute(
        "SELECT assigned_employee_id, status FROM tasks WHERE id = ?",
        [req.params.id]
      );
      if (!rows.length) return res.status(404).json({ message: "Task not found" });
      if (req.user.role !== "admin" && rows[0].assigned_employee_id !== req.user.id) {
        return res.status(403).json({ message: "You can only update your own tasks" });
      }
      if (rows[0].status === "completed") {
        if (status === "completed") {
          const [updated] = await pool.execute(`${taskSelect} WHERE t.id = ?`, [req.params.id]);
          return res.json(updated[0]);
        }
        return res.status(409).json({ message: "Completed tasks cannot be restarted" });
      }
      if (status === "completed" && rows[0].status !== "in_progress") {
        return res.status(409).json({ message: "Start the task before completing it" });
      }

      await pool.execute(
        `UPDATE tasks
         SET status = ?,
             actual_started_at = CASE
               WHEN ? = 'in_progress' THEN COALESCE(actual_started_at, CURRENT_TIMESTAMP)
               ELSE actual_started_at
             END,
             completed_at = CASE
               WHEN ? = 'completed' THEN CURRENT_TIMESTAMP
               ELSE NULL
             END
         WHERE id = ?`,
        [status, status, status, req.params.id]
      );
      const [updated] = await pool.execute(`${taskSelect} WHERE t.id = ?`, [req.params.id]);
      res.json(updated[0]);
    } catch (error) {
      next(error);
    }
  };
}

export function completeTask(pool) {
  return async (req, res, next) => {
    req.body = { ...(req.body || {}), status: "completed" };
    return setTaskStatus(pool)(req, res, next);
  };
}

export function deleteTask(pool) {
  return async (req, res, next) => {
    try {
      const [result] = await pool.execute("DELETE FROM tasks WHERE id = ?", [req.params.id]);
      if (result.affectedRows === 0) return res.status(404).json({ message: "Task not found" });
      res.json({ message: "Task deleted" });
    } catch (error) {
      next(error);
    }
  };
}
