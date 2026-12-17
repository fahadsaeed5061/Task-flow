import mysql from "mysql2/promise";

export async function connectDatabase() {
  const required = ["DB_HOST", "DB_USER", "DB_NAME"];
  const missing = required.filter((key) => !process.env[key]?.trim());
  if (missing.length) {
    throw new Error(`Missing ${missing.join(", ")} in server/.env`);
  }

  const isLocalHost = ["localhost", "127.0.0.1", "::1"].includes(
    process.env.DB_HOST.trim().toLowerCase()
  );
  const pool = mysql.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME,
    allowPublicKeyRetrieval: isLocalHost,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
  });

  try {
    await pool.query("SELECT 1");
    return pool;
  } catch (error) {
    await pool.end();
    throw error;
  }
}
