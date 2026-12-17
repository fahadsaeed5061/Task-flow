import assert from "node:assert/strict";
import test from "node:test";
import { createHash, randomBytes } from "node:crypto";
import express from "express";
import bcrypt from "bcryptjs";
import { forgotPassword, resetPassword } from "../controllers/passwordResetController.js";
import authRoutes from "../routes/authRoutes.js";
import { sendPasswordResetEmail } from "../services/emailService.js";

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

function withEmailEnvironment(callback) {
  const names = ["EMAIL_USER", "EMAIL_PASS", "TASKFLOW_LOGIN_URL"];
  const previous = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  process.env.EMAIL_USER = "taskflow-test-sender@example.com";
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

test("forgot password gives the same response for known and unknown emails and stores only a token hash", async () => {
  const employee = { id: 22, name: "Reset User", email: "reset-user@example.com" };
  const statements = [];
  let mailedToken;
  const pool = {
    async execute(sql, params) {
      statements.push({ sql, params });
      if (sql.startsWith("SELECT id, name, email FROM employees")) {
        return params[0] === employee.email ? [[employee]] : [[]];
      }
      if (sql.startsWith("INSERT INTO password_reset_tokens")) {
        return [{ affectedRows: 1 }];
      }
      throw new Error(`Unexpected SQL in test: ${sql}`);
    },
  };
  const sendEmail = async (recipient, token) => {
    assert.equal(recipient.id, employee.id);
    assert.equal(recipient.email, employee.email);
    mailedToken = token;
    return { sent: true };
  };
  const handler = forgotPassword(pool, sendEmail);
  const unknownResponse = responseMock();
  const knownResponse = responseMock();

  await handler({ body: { email: "unknown@example.com" } }, unknownResponse, (error) => { throw error; });
  await handler({ body: { email: "RESET-USER@example.com" } }, knownResponse, (error) => { throw error; });

  assert.equal(unknownResponse.statusCode, 200);
  assert.deepEqual(knownResponse.body, unknownResponse.body);
  assert.match(mailedToken, /^[a-f0-9]{64}$/);

  const insert = statements.find(({ sql }) => sql.startsWith("INSERT INTO password_reset_tokens"));
  assert.ok(insert);
  assert.equal(insert.params[0], employee.id);
  assert.equal(insert.params[1], createHash("sha256").update(mailedToken).digest("hex"));
  assert.notEqual(insert.params[1], mailedToken);
  assert.equal(insert.params[2], insert.params[1]);
  assert.match(insert.sql, /INTERVAL 15 MINUTE/);
});

test("reset email uses the registered email as the only recipient", async () => {
  await withEmailEnvironment(async () => {
    const employee = { id: 22, name: "Reset User", email: "reset-user@example.com" };
    const token = randomBytes(32).toString("hex");
    let message;

    const result = await sendPasswordResetEmail(employee, token, (options) => {
      assert.equal(options.host, "smtp.gmail.com");
      assert.equal(options.port, 465);
      assert.equal(options.secure, true);
      assert.equal(options.auth.user, process.env.EMAIL_USER);
      assert.equal(options.auth.pass, process.env.EMAIL_PASS);
      return {
        async sendMail(mail) {
          message = mail;
          return { messageId: "reset-test-message" };
        },
      };
    });

    assert.equal(result.sent, true);
    assert.equal(result.messageId, "reset-test-message");
    assert.equal(message.to, employee.email);
    assert.equal(message.from, `"TaskFlow" <${process.env.EMAIL_USER}>`);
    assert.equal(message.envelope.from, process.env.EMAIL_USER);
    assert.equal(message.envelope.to, employee.email);
    assert.equal("cc" in message, false);
    assert.equal("bcc" in message, false);
    assert.equal("replyTo" in message, false);
    assert.match(message.text, /expires in 15 minutes/i);
    assert.ok(message.text.includes(token));
    assert.ok(message.text.includes("https://taskflow.example/reset-password?token="));
  });
});

test("valid reset hashes the new password and consumes the token exactly once", async () => {
  const token = randomBytes(32).toString("hex");
  const tokenHash = createHash("sha256").update(token).digest("hex");
  const state = { used: false, passwordHash: null, updates: 0, commits: 0, rollbacks: 0 };
  const connection = {
    async beginTransaction() {},
    async execute(sql, params) {
      if (sql.includes("SELECT employee_id FROM password_reset_tokens")) {
        assert.match(sql, /expires_at > CURRENT_TIMESTAMP/);
        assert.match(sql, /FOR UPDATE/);
        assert.equal(params[0], tokenHash);
        return state.used ? [[]] : [[{ employee_id: 22 }]];
      }
      if (sql.startsWith("UPDATE employees SET password_hash")) {
        state.passwordHash = params[0];
        state.updates += 1;
        assert.equal(params[1], 22);
        return [{ affectedRows: 1 }];
      }
      if (sql.startsWith("DELETE FROM password_reset_tokens")) {
        state.used = true;
        assert.equal(params[0], 22);
        return [{ affectedRows: 1 }];
      }
      throw new Error(`Unexpected SQL in test: ${sql}`);
    },
    async commit() {
      state.commits += 1;
    },
    async rollback() {
      state.rollbacks += 1;
    },
    release() {},
  };
  const pool = { getConnection: async () => connection };
  const handler = resetPassword(pool);
  const request = {
    body: { token, password: "new-password-123", confirmPassword: "new-password-123" },
  };
  const firstResponse = responseMock();

  await handler(request, firstResponse, (error) => { throw error; });

  assert.equal(firstResponse.statusCode, 200);
  assert.equal(state.updates, 1);
  assert.equal(state.commits, 1);
  assert.equal(await bcrypt.compare("new-password-123", state.passwordHash), true);

  const secondResponse = responseMock();
  await handler(request, secondResponse, (error) => { throw error; });
  assert.equal(secondResponse.statusCode, 400);
  assert.equal(state.updates, 1);
  assert.equal(state.rollbacks, 1);
});

test("reset rejects invalid, expired, or mismatched requests without changing a password", async () => {
  let connectionCount = 0;
  const invalidInputHandler = resetPassword({
    getConnection: async () => {
      connectionCount += 1;
      throw new Error("Should not connect for invalid input");
    },
  });

  const mismatchResponse = responseMock();
  await invalidInputHandler(
    { body: { token: randomBytes(32).toString("hex"), password: "password-1", confirmPassword: "password-2" } },
    mismatchResponse,
    (error) => { throw error; }
  );
  assert.equal(mismatchResponse.statusCode, 400);
  assert.equal(connectionCount, 0);

  const token = randomBytes(32).toString("hex");
  let passwordUpdates = 0;
  const expiredConnection = {
    async beginTransaction() {},
    async execute(sql) {
      if (sql.includes("SELECT employee_id FROM password_reset_tokens")) return [[]];
      if (sql.startsWith("UPDATE employees")) passwordUpdates += 1;
      throw new Error("Unexpected SQL for expired token");
    },
    async commit() {},
    async rollback() {},
    release() {},
  };
  const expiredResponse = responseMock();
  await resetPassword({ getConnection: async () => expiredConnection })(
    { body: { token, password: "new-password-123", confirmPassword: "new-password-123" } },
    expiredResponse,
    (error) => { throw error; }
  );
  assert.equal(expiredResponse.statusCode, 400);
  assert.equal(passwordUpdates, 0);
});

test("forgot and reset password endpoints are available under the auth API", async () => {
  const app = express();
  app.use(express.json());
  app.use("/api/auth", authRoutes({
    async execute() {
      return [[]];
    },
  }));
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.once("listening", resolve);
  });

  try {
    const { port } = server.address();
    const forgotResponse = await fetch(`http://127.0.0.1:${port}/api/auth/forgot-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "unknown@example.com" }),
    });
    const forgotBody = await forgotResponse.json();
    assert.equal(forgotResponse.status, 200);
    assert.match(forgotBody.message, /if an account exists/i);

    const resetResponse = await fetch(`http://127.0.0.1:${port}/api/auth/reset-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: "invalid", password: "password-123", confirmPassword: "password-123" }),
    });
    assert.equal(resetResponse.status, 400);
    assert.match((await resetResponse.json()).message, /invalid or has expired/i);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});
