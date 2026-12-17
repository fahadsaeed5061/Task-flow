import assert from "node:assert/strict";
import test from "node:test";
import bcrypt from "bcryptjs";
import { login } from "../controllers/authController.js";
import { createCaptcha, consumeCaptcha } from "../services/captchaService.js";
import { loginRateLimit } from "../middleware/loginRateLimit.js";

function answerQuestion(question) {
  const [, left, operator, right] = question.match(/^(\d+) ([+-]) (\d+) = \?$/);
  return String(operator === "+" ? Number(left) + Number(right) : Number(left) - Number(right));
}

function responseMock() {
  return {
    statusCode: 200,
    headers: {},
    status(code) {
      this.statusCode = code;
      return this;
    },
    set(name, value) {
      this.headers[name] = value;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

test("CAPTCHA response contains a question but not its answer, and tokens are one-time", () => {
  const captcha = createCaptcha();
  assert.deepEqual(Object.keys(captcha).sort(), ["question", "token"]);
  const answer = answerQuestion(captcha.question);

  assert.equal(consumeCaptcha(captcha.token, answer), true);
  assert.equal(consumeCaptcha(captcha.token, answer), false);
});

test("incorrect CAPTCHA answers consume their token", () => {
  const captcha = createCaptcha();
  const answer = answerQuestion(captcha.question);

  assert.equal(consumeCaptcha(captcha.token, String(Number(answer) + 1)), false);
  assert.equal(consumeCaptcha(captcha.token, answer), false);
});

test("login rejects an invalid CAPTCHA before querying MySQL", async () => {
  let queryCount = 0;
  const handler = login({
    query: async () => {
      queryCount += 1;
      return [[]];
    },
  });
  const res = responseMock();

  await handler(
    { body: { email: "person@example.com", password: "password", captchaToken: "invalid", captchaAnswer: "4" } },
    res,
    (error) => {
      throw error;
    }
  );

  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /CAPTCHA/);
  assert.equal(queryCount, 0);
});

test("valid CAPTCHA continues through the existing credential and token flow", async () => {
  const passwordHash = await bcrypt.hash("correct-password", 4);
  const previousSecret = process.env.JWT_SECRET;
  process.env.JWT_SECRET = "test-only-jwt-secret";
  const employee = {
    id: 7,
    name: "Test User",
    email: "person@example.com",
    phone: null,
    password_hash: passwordHash,
    role: "employee",
    is_active: 1,
  };
  const captcha = createCaptcha();
  const res = responseMock();

  try {
    await login({ query: async () => [[employee]] })(
      {
        body: {
          email: employee.email,
          password: "correct-password",
          captchaToken: captcha.token,
          captchaAnswer: answerQuestion(captcha.question),
        },
      },
      res,
      (error) => {
        throw error;
      }
    );
  } finally {
    if (previousSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = previousSecret;
  }

  assert.equal(res.statusCode, 200);
  assert.equal(typeof res.body.token, "string");
  assert.deepEqual(res.body.user, {
    id: employee.id,
    name: employee.name,
    email: employee.email,
    role: employee.role,
  });
});

test("login rate limiter allows ten attempts and rejects further requests in the window", () => {
  const ip = `test-${Date.now()}-${Math.random()}`;
  let nextCount = 0;

  for (let attempt = 0; attempt < 10; attempt += 1) {
    loginRateLimit({ ip }, responseMock(), () => {
      nextCount += 1;
    });
  }

  const res = responseMock();
  loginRateLimit({ ip }, res, () => {
    nextCount += 1;
  });

  assert.equal(nextCount, 10);
  assert.equal(res.statusCode, 429);
  assert.ok(Number(res.headers["Retry-After"]) > 0);
});
