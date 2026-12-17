import assert from "node:assert/strict";
import test from "node:test";
import { randomBytes } from "node:crypto";
import { createTask, updateTask } from "../controllers/taskController.js";
import { sendTaskAssignedEmail } from "../services/emailService.js";

function responseMock() {
  return {
    statusCode: 200,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

function taskFixture(overrides = {}) {
  return {
    id: 73,
    title: "Prepare quarterly report",
    description: "Summarize the team results.",
    start_date: "2030-01-01T09:00:00.000Z",
    deadline: "2030-01-02T15:30:00.000Z",
    assigned_employee_id: 8,
    created_by: 3,
    priority: "high",
    status: "pending",
    ...overrides,
  };
}

function createPool(events, employee, task) {
  return {
    async execute(sql, params) {
      if (sql.includes("SELECT id, name, email FROM employees")) {
        events.push("employee lookup");
        assert.equal(params[0], employee.id);
        return [[employee]];
      }
      if (sql.startsWith("INSERT INTO tasks")) {
        events.push("task insert");
        assert.equal(params[2], employee.id);
        return [{ insertId: task.id }];
      }
      if (sql.includes("WHERE t.id = ?")) {
        events.push("task reload");
        return [[task]];
      }
      throw new Error(`Unexpected SQL in test: ${sql}`);
    },
  };
}

function assignmentRequest() {
  return {
    body: {
      title: "Prepare quarterly report",
      description: "Summarize the team results.",
      assigned_employee_id: "8",
      start_date: "2030-01-01T09:00:00.000Z",
      due_date: "2030-01-02T15:30:00.000Z",
      priority: "high",
    },
    user: { id: 3, name: "Admin User", email: "admin@example.com" },
  };
}

function withEmailEnvironment(callback) {
  const names = ["EMAIL_USER", "EMAIL_PASS", "TASKFLOW_LOGIN_URL"];
  const previous = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  process.env.EMAIL_USER = "test-sender@example.com";
  process.env.EMAIL_PASS = randomBytes(16).toString("hex");
  process.env.TASKFLOW_LOGIN_URL = "https://taskflow.example/login";

  return Promise.resolve()
    .then(callback)
    .finally(() => {
      for (const name of names) {
        if (previous[name] === undefined) delete process.env[name];
        else process.env[name] = previous[name];
      }
    });
}

test("task creation saves first, then sends the Gmail assignment email with task details", async () => {
  await withEmailEnvironment(async () => {
    const events = [];
    const employee = { id: 8, name: "Employee User", email: "employee@example.com" };
    const task = taskFixture();
    let message;
    const sendEmail = (assignedEmployee, assignedTask, admin) =>
      sendTaskAssignedEmail(assignedEmployee, assignedTask, admin, (options) => {
        events.push("Gmail transport");
        assert.equal(options.host, "smtp.gmail.com");
        assert.equal(options.port, 465);
        assert.equal(options.secure, true);
        assert.equal(options.auth.user, process.env.EMAIL_USER);
        assert.equal(options.auth.pass, process.env.EMAIL_PASS);
        return {
          async sendMail(mail) {
            events.push("email sent");
            message = mail;
            return { messageId: "test-message" };
          },
        };
      });
    const res = responseMock();
    const originalConsoleInfo = console.info;
    const loggedInfo = [];
    console.info = (...args) => loggedInfo.push(args);

    try {
      await createTask(createPool(events, employee, task), sendEmail)(
        assignmentRequest(),
        res,
        (error) => {
          throw error;
        }
      );
    } finally {
      console.info = originalConsoleInfo;
    }

    assert.deepEqual(events, [
      "employee lookup",
      "task insert",
      "task reload",
      "Gmail transport",
      "email sent",
    ]);
    assert.equal(message.to, employee.email);
    assert.notEqual(message.to, process.env.EMAIL_USER);
    assert.notEqual(message.to, "admin@example.com");
    assert.equal(message.from, `"TaskFlow" <${process.env.EMAIL_USER}>`);
    assert.equal(message.envelope.from, process.env.EMAIL_USER);
    assert.equal(message.envelope.to, employee.email);
    assert.equal("cc" in message, false);
    assert.equal("bcc" in message, false);
    assert.equal("replyTo" in message, false);
    assert.equal(events.filter((event) => event === "email sent").length, 1);
    assert.equal(message.subject, `Task assignment: ${task.title}`);
    assert.match(message.text, /assigned you a new task/i);
    assert.match(message.html, /Employee User/);
    assert.match(message.html, /Admin User/);
    assert.match(message.html, /Prepare quarterly report/);
    assert.match(message.html, /Summarize the team results\./);
    const expectedDeadline = new Date(task.deadline).toLocaleString("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
    });
    assert.ok(message.html.includes(expectedDeadline));
    assert.equal(res.statusCode, 201);
    assert.equal(res.body.notificationSent, true);
    assert.equal(loggedInfo[0][0], "Sending task assignment email");
    assert.equal(loggedInfo[0][1].recipient, employee.email);
    assert.equal(loggedInfo[0][1].sender, process.env.EMAIL_USER);
    assert.equal(loggedInfo[1][0], "Task assignment email delivery result");
    assert.equal(loggedInfo[1][1].result, "sent");
    assert.equal(loggedInfo[1][1].messageId, "test-message");
  });
});

test("missing assignee email is logged and never falls back to the sender", async () => {
  const events = [];
  const employee = { id: 8, name: "Employee User", email: "" };
  const task = taskFixture();
  const originalConsoleError = console.error;
  const loggedErrors = [];
  console.error = (...args) => loggedErrors.push(args);

  try {
    const res = responseMock();
    await createTask(
      createPool(events, employee, task),
      async () => {
        events.push("should not send");
        return { sent: true };
      }
    )(
      assignmentRequest(),
      res,
      (error) => {
        throw error;
      }
    );

    assert.equal(events.includes("should not send"), false);
    assert.equal(res.body.notificationSent, false);
    assert.match(res.body.emailStatus.reason, /email is missing or invalid/);
    assert.equal(
      loggedErrors[0][0],
      "Task assignment email not sent: assigned employee email is missing or invalid"
    );
    assert.equal(loggedErrors[0][1].employeeId, employee.id);
    assert.equal(loggedErrors[0][1].recipient, null);
  } finally {
    console.error = originalConsoleError;
  }
});

test("assignee email matching the configured sender is not used as recipient", async () => {
  const events = [];
  const sender = "taskflow-sender@example.com";
  const previousEmailUser = process.env.EMAIL_USER;
  const originalConsoleError = console.error;
  process.env.EMAIL_USER = sender;
  const loggedErrors = [];
  console.error = (...args) => loggedErrors.push(args);

  try {
    const employee = { id: 8, name: "Employee User", email: sender };
    const res = responseMock();
    await createTask(createPool(events, employee, taskFixture()), async () => {
      events.push("should not send");
      return { sent: true };
    })(
      assignmentRequest(),
      res,
      (error) => {
        throw error;
      }
    );

    assert.equal(events.includes("should not send"), false);
    assert.equal(res.body.notificationSent, false);
    assert.match(res.body.emailStatus.reason, /matches the sender or admin account/);
    assert.equal(
      loggedErrors[0][0],
      "Task assignment email not sent: recipient matches sender or admin"
    );
    assert.equal(loggedErrors[0][1].recipient, sender);
  } finally {
    console.error = originalConsoleError;
    if (previousEmailUser === undefined) delete process.env.EMAIL_USER;
    else process.env.EMAIL_USER = previousEmailUser;
  }
});

test("assignee email matching the admin is not used as recipient", async () => {
  const events = [];
  const adminEmail = "admin@example.com";
  const employee = { id: 8, name: "Employee User", email: adminEmail };
  const originalConsoleError = console.error;
  const loggedErrors = [];
  console.error = (...args) => loggedErrors.push(args);

  try {
    const res = responseMock();
    await createTask(
      createPool(events, employee, taskFixture()),
      async () => {
        events.push("should not send");
        return { sent: true };
      }
    )(
      assignmentRequest(),
      res,
      (error) => {
        throw error;
      }
    );

    assert.equal(events.includes("should not send"), false);
    assert.equal(res.body.notificationSent, false);
    assert.match(res.body.emailStatus.reason, /matches the sender or admin account/);
    assert.equal(
      loggedErrors[0][0],
      "Task assignment email not sent: recipient matches sender or admin"
    );
    assert.equal(loggedErrors[0][1].recipient, adminEmail);
    assert.equal(loggedErrors[0][1].recipientMatchesAdmin, true);
  } finally {
    console.error = originalConsoleError;
  }
});

test("SMTP failure is logged and leaves the saved task successful", async () => {
  const events = [];
  const employee = { id: 8, name: "Employee User", email: "employee@example.com" };
  const task = taskFixture();
  const originalConsoleError = console.error;
  const previousEmailUser = process.env.EMAIL_USER;
  const previousEmailPass = process.env.EMAIL_PASS;
  process.env.EMAIL_USER = "private-test-account@example.com";
  process.env.EMAIL_PASS = "private-test-app-password";
  const loggedErrors = [];
  console.error = (...args) => loggedErrors.push(args);

  try {
    const res = responseMock();
    await createTask(
      createPool(events, employee, task),
      async () => {
        events.push("email attempted");
        const error = new Error(
          `Authentication rejected for ${process.env.EMAIL_USER} using ${process.env.EMAIL_PASS}`
        );
        error.code = "ECONNECTION";
        error.responseCode = 535;
        error.command = "AUTH PLAIN";
        throw error;
      }
    )(
      assignmentRequest(),
      res,
      (error) => {
        throw error;
      }
    );

    assert.ok(events.includes("task insert"));
    assert.ok(events.includes("email attempted"));
    assert.equal(res.statusCode, 201);
    assert.equal(res.body.taskSaved, true);
    assert.equal(res.body.notificationSent, false);
    assert.equal(res.body.emailStatus.reason, "Email delivery failed");
    assert.equal(loggedErrors[0][0], "Task assignment email delivery failed");
    assert.equal(loggedErrors[0][1].code, "ECONNECTION");
    assert.equal(loggedErrors[0][1].responseCode, 535);
    assert.equal(loggedErrors[0][1].command, "AUTH PLAIN");
    assert.ok(loggedErrors[0][1].message.includes("[REDACTED]"));
    assert.ok(!loggedErrors[0][1].message.includes(process.env.EMAIL_USER));
    assert.ok(!loggedErrors[0][1].message.includes(process.env.EMAIL_PASS));
  } finally {
    console.error = originalConsoleError;
    if (previousEmailUser === undefined) delete process.env.EMAIL_USER;
    else process.env.EMAIL_USER = previousEmailUser;
    if (previousEmailPass === undefined) delete process.env.EMAIL_PASS;
    else process.env.EMAIL_PASS = previousEmailPass;
  }
});

test("changing a task's assignee sends a notification after the update", async () => {
  const events = [];
  const existing = taskFixture({ id: 91, assigned_employee_id: 4 });
  const employee = { id: 8, name: "New Assignee", email: "new-assignee@example.com" };
  const updated = taskFixture({ id: 91, assigned_employee_id: employee.id });
  const pool = {
    async execute(sql, params) {
      if (sql.startsWith("SELECT * FROM tasks")) {
        events.push("load existing task");
        return [[existing]];
      }
      if (sql.includes("SELECT id, name, email FROM employees")) {
        events.push("load new assignee");
        assert.equal(params[0], employee.id);
        return [[employee]];
      }
      if (sql.startsWith("UPDATE tasks")) {
        events.push("task update");
        return [{ affectedRows: 1 }];
      }
      if (sql.includes("WHERE t.id = ?")) {
        events.push("reload updated task");
        return [[updated]];
      }
      throw new Error(`Unexpected SQL in test: ${sql}`);
    },
  };
  const res = responseMock();

  await updateTask(pool, async (assignedEmployee, task, admin) => {
    events.push("send email");
    assert.equal(assignedEmployee.email, employee.email);
    assert.equal(task.assigned_employee_id, employee.id);
    assert.equal(admin.name, "Admin User");
    return { sent: true };
  })(
    {
      body: { assigned_employee_id: String(employee.id) },
      params: { id: String(existing.id) },
      user: { id: 3, name: "Admin User", email: "admin@example.com" },
    },
    res,
    (error) => {
      throw error;
    }
  );

  assert.deepEqual(events, [
    "load existing task",
    "load new assignee",
    "task update",
    "reload updated task",
    "send email",
  ]);
  assert.equal(res.body.notificationSent, true);
});
