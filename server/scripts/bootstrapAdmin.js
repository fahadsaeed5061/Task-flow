import bcrypt from "bcryptjs";
import dotenv from "dotenv";
import { createInterface } from "node:readline/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { connectDatabase } from "../config/database.js";
import { validateEmail } from "../utils/validation.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const envPath = path.join(__dirname, "..", ".env");
const bootstrapLockName = "task-management-first-admin-bootstrap";
dotenv.config({ path: envPath });

async function promptDetails() {
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const name = (await prompt.question("Admin name: ")).trim();
    const email = (await prompt.question("Admin email: ")).trim().toLowerCase();
    const phoneInput = (await prompt.question("Admin phone (optional): ")).trim();
    return { name, email, phone: phoneInput || null };
  } finally {
    prompt.close();
  }
}

function assertInteractiveTerminal() {
  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== "function") {
    throw new Error("Run this command directly in a terminal to enter the password securely.");
  }
}

function promptHidden(label) {
  const input = process.stdin;
  assertInteractiveTerminal();

  return new Promise((resolve, reject) => {
    let value = "";
    let settled = false;

    const cleanup = () => {
      input.off("data", onData);
      input.setRawMode(false);
      input.pause();
      process.stdout.write("\n");
    };

    const finish = (error) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (error) reject(error);
      else resolve(value);
    };

    const onData = (chunk) => {
      for (const character of chunk) {
        if (character === "\u0003") {
          finish(new Error("Password entry cancelled."));
          return;
        }
        if (character === "\r" || character === "\n") {
          finish();
          return;
        }
        if (character === "\u0008" || character === "\u007f") {
          value = Array.from(value).slice(0, -1).join("");
          continue;
        }
        if (character >= " ") value += character;
      }
    };

    process.stdout.write(label);
    input.setEncoding("utf8");
    input.setRawMode(true);
    input.resume();
    input.on("data", onData);
  });
}

async function verifyEmployeesTable(pool) {
  const [columns] = await pool.query("SHOW COLUMNS FROM employees");
  const byName = new Map(columns.map((column) => [column.Field, column]));
  const required = ["name", "email", "phone", "password_hash", "role", "is_active"];
  const missing = required.filter((name) => !byName.has(name));
  if (missing.length) {
    throw new Error(`The existing employees table is missing required columns: ${missing.join(", ")}`);
  }
  if (!String(byName.get("role").Type).includes("'admin'")) {
    throw new Error("The existing employees.role column does not accept the admin role.");
  }
}

async function hasAdmin(pool) {
  const [rows] = await pool.execute(
    "SELECT 1 AS found FROM employees WHERE role = ? LIMIT 1",
    ["admin"]
  );
  return rows.length > 0;
}

async function createFirstAdmin(pool, details, password) {
  const connection = await pool.getConnection();
  let lockAcquired = false;

  try {
    const [locks] = await connection.execute(
      "SELECT GET_LOCK(?, 10) AS acquired",
      [bootstrapLockName]
    );
    if (Number(locks[0].acquired) !== 1) {
      throw new Error("Could not acquire the admin bootstrap lock. Try again.");
    }
    lockAcquired = true;

    const [admins] = await connection.execute(
      "SELECT 1 AS found FROM employees WHERE role = ? LIMIT 1",
      ["admin"]
    );
    if (admins.length) {
      throw new Error("An admin account already exists. No account was created.");
    }

    const passwordHash = await bcrypt.hash(password, 12);
    await connection.execute(
      `INSERT INTO employees (name, email, phone, password_hash, role, is_active)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [details.name, details.email, details.phone, passwordHash, "admin", true]
    );
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      throw new Error("That email address is already in use. No account was created.");
    }
    throw error;
  } finally {
    if (lockAcquired) {
      try {
        await connection.execute("SELECT RELEASE_LOCK(?)", [bootstrapLockName]);
      } catch {
        connection.destroy();
        throw new Error("Could not release the bootstrap lock; the database connection was closed.");
      }
    }
    connection.release();
  }
}

async function main() {
  assertInteractiveTerminal();
  const pool = await connectDatabase();
  try {
    await verifyEmployeesTable(pool);
    if (await hasAdmin(pool)) {
      throw new Error("An admin account already exists. No account was created.");
    }

    const details = await promptDetails();
    if (!details.name || details.name.length > 100) {
      throw new Error("Admin name is required and must be 100 characters or fewer.");
    }
    if (!validateEmail(details.email) || details.email.length > 150) {
      throw new Error("Enter a valid admin email address of 150 characters or fewer.");
    }
    if (details.phone && details.phone.length > 20) {
      throw new Error("Phone number must be 20 characters or fewer.");
    }

    let password = "";
    let confirmation = "";
    try {
      password = await promptHidden("Admin password (input hidden): ");
      confirmation = await promptHidden("Confirm password (input hidden): ");
      if (password !== confirmation) {
        throw new Error("Passwords do not match. No account was created.");
      }
      if (password.length < 6) {
        throw new Error("Password must be at least 6 characters. No account was created.");
      }
      if (password !== password.trim()) {
        throw new Error("Password cannot start or end with whitespace because sign-in trims it.");
      }

      await createFirstAdmin(pool, details, password);
      console.log("First admin account created. Sign in at http://localhost:5173.");
    } finally {
      password = "";
      confirmation = "";
    }
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(`Admin bootstrap failed: ${error.message}`);
  process.exitCode = 1;
});
