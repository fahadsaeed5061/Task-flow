import { createHash, randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { cleanText, validateEmail } from "../utils/validation.js";
import { sendPasswordResetEmail } from "../services/emailService.js";

const RESET_REQUEST_MESSAGE =
  "If an account exists for that email, a password reset link will be sent.";
const INVALID_TOKEN_MESSAGE = "This password reset link is invalid or has expired.";

function logResetEmailFailure(employeeId, error) {
  console.error("Password reset email delivery failed", {
    employeeId,
    code: typeof error?.code === "string" ? error.code : "UNKNOWN",
    responseCode: Number.isInteger(error?.responseCode) ? error.responseCode : undefined,
    command: typeof error?.command === "string" ? error.command : undefined,
  });
}

export function forgotPassword(pool, sendResetEmail = sendPasswordResetEmail) {
  return async (req, res, next) => {
    try {
      const email = cleanText(req.body?.email).toLowerCase();
      if (!validateEmail(email)) {
        return res.json({ message: RESET_REQUEST_MESSAGE });
      }

      const [employees] = await pool.execute(
        "SELECT id, name, email FROM employees WHERE email = ? AND is_active = TRUE",
        [email]
      );
      if (!employees.length) {
        return res.json({ message: RESET_REQUEST_MESSAGE });
      }

      const employee = employees[0];
      const recipient = typeof employee.email === "string" ? employee.email.trim() : "";
      if (!validateEmail(recipient)) {
        console.error("Password reset skipped: registered employee email is missing or invalid", {
          employeeId: employee.id,
        });
        return res.json({ message: RESET_REQUEST_MESSAGE });
      }

      const token = randomBytes(32).toString("hex");
      const tokenHash = createHash("sha256").update(token).digest("hex");
      await pool.execute(
        `INSERT INTO password_reset_tokens (employee_id, token_hash, expires_at)
         VALUES (?, ?, DATE_ADD(CURRENT_TIMESTAMP, INTERVAL 15 MINUTE))
         ON DUPLICATE KEY UPDATE
           token_hash = ?,
           expires_at = DATE_ADD(CURRENT_TIMESTAMP, INTERVAL 15 MINUTE),
           created_at = CURRENT_TIMESTAMP`,
        [employee.id, tokenHash, tokenHash]
      );

      try {
        const result = await sendResetEmail({ ...employee, email: recipient }, token);
        if (!result?.sent) {
          console.error("Password reset email was not sent", {
            employeeId: employee.id,
            reason: result?.reason || "Email service returned no delivery status",
          });
        }
      } catch (error) {
        logResetEmailFailure(employee.id, error);
      }

      return res.json({ message: RESET_REQUEST_MESSAGE });
    } catch (error) {
      return next(error);
    }
  };
}

export function resetPassword(pool) {
  return async (req, res, next) => {
    const token = req.body?.token;
    const password = cleanText(req.body?.password);
    const confirmation = cleanText(req.body?.confirmPassword);

    if (typeof token !== "string" || !/^[a-f0-9]{64}$/i.test(token)) {
      return res.status(400).json({ message: INVALID_TOKEN_MESSAGE });
    }
    if (password.length < 6) {
      return res.status(400).json({ message: "Password must be at least 6 characters" });
    }
    if (password !== confirmation) {
      return res.status(400).json({ message: "Password confirmation does not match" });
    }

    let connection;
    let transactionStarted = false;
    try {
      const tokenHash = createHash("sha256").update(token).digest("hex");
      connection = await pool.getConnection();
      await connection.beginTransaction();
      transactionStarted = true;

      const [rows] = await connection.execute(
        `SELECT employee_id FROM password_reset_tokens
         WHERE token_hash = ? AND expires_at > CURRENT_TIMESTAMP
         FOR UPDATE`,
        [tokenHash]
      );
      if (!rows.length) {
        await connection.rollback();
        transactionStarted = false;
        return res.status(400).json({ message: INVALID_TOKEN_MESSAGE });
      }

      const employeeId = rows[0].employee_id;
      const passwordHash = await bcrypt.hash(password, 12);
      const [updateResult] = await connection.execute(
        "UPDATE employees SET password_hash = ? WHERE id = ?",
        [passwordHash, employeeId]
      );
      if (!updateResult.affectedRows) {
        throw new Error("Password reset account could not be updated");
      }

      await connection.execute(
        "DELETE FROM password_reset_tokens WHERE employee_id = ?",
        [employeeId]
      );
      await connection.commit();
      transactionStarted = false;

      return res.json({ message: "Password reset successfully. You can now sign in." });
    } catch (error) {
      if (transactionStarted) {
        try {
          await connection.rollback();
        } catch (rollbackError) {
          return next(rollbackError);
        }
      }
      return next(error);
    } finally {
      connection?.release();
    }
  };
}
