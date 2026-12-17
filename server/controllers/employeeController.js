import bcrypt from "bcryptjs";
import { cleanText, validateEmail } from "../utils/validation.js";

const publicFields = "id,name,email,phone,role,is_active,created_at";

export function listEmployees(pool) {
  return async (req, res, next) => {
    try {
      const search = `%${cleanText(req.query.search)}%`;
      const [rows] = await pool.query(
        `SELECT ${publicFields} FROM employees
         WHERE (name LIKE ? OR email LIKE ?) ORDER BY created_at DESC`,
        [search, search]
      );
      res.json(rows);
    } catch (error) { next(error); }
  };
}

export function getEmployee(pool) {
  return async (req, res, next) => {
    try {
      const [rows] = await pool.query(
        `SELECT ${publicFields} FROM employees WHERE id=?`,
        [req.params.id]
      );
      if (!rows.length) return res.status(404).json({ message: "Employee not found" });
      res.json(rows[0]);
    } catch (error) { next(error); }
  };
}

export function createEmployee(pool) {
  return async (req, res, next) => {
    try {
      const name = cleanText(req.body.name);
      const email = cleanText(req.body.email).toLowerCase();
      const phone = cleanText(req.body.phone);
      const role = req.body.role === "admin" ? "admin" : "employee";
      const password = cleanText(req.body.password);
      if (!name || !validateEmail(email) || password.length < 6) {
        return res.status(400).json({ message: "Name, valid email and a 6+ character password are required" });
      }
      const hash = await bcrypt.hash(password, 12);
      const [result] = await pool.query(
        "INSERT INTO employees (name,email,phone,password_hash,role,is_active) VALUES (?,?,?,?,?,TRUE)",
        [name, email, phone, hash, role]
      );
      const [rows] = await pool.query(`SELECT ${publicFields} FROM employees WHERE id=?`, [result.insertId]);
      res.status(201).json(rows[0]);
    } catch (error) {
      if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ message: "Email is already registered" });
      next(error);
    }
  };
}

export function updateEmployee(pool) {
  return async (req, res, next) => {
    try {
      const name = cleanText(req.body.name);
      const email = cleanText(req.body.email).toLowerCase();
      const phone = cleanText(req.body.phone);
      const role = req.body.role === "admin" ? "admin" : "employee";
      const is_active = req.body.is_active === false ? false : true;
      if (!name || !validateEmail(email)) {
        return res.status(400).json({ message: "Name and a valid email are required" });
      }

      if (req.body.password) {
        if (cleanText(req.body.password).length < 6) {
          return res.status(400).json({ message: "Password must be at least 6 characters" });
        }
        const hash = await bcrypt.hash(cleanText(req.body.password), 12);
        await pool.query(
          "UPDATE employees SET name=?,email=?,phone=?,role=?,is_active=?,password_hash=? WHERE id=?",
          [name, email, phone, role, is_active, hash, req.params.id]
        );
      } else {
        await pool.query(
          "UPDATE employees SET name=?,email=?,phone=?,role=?,is_active=? WHERE id=?",
          [name, email, phone, role, is_active, req.params.id]
        );
      }
      const [rows] = await pool.query(`SELECT ${publicFields} FROM employees WHERE id=?`, [req.params.id]);
      if (!rows.length) return res.status(404).json({ message: "Employee not found" });
      res.json(rows[0]);
    } catch (error) {
      if (error.code === "ER_DUP_ENTRY") return res.status(409).json({ message: "Email is already registered" });
      next(error);
    }
  };
}

export function deleteEmployee(pool) {
  return async (req, res, next) => {
    try {
      const [tasks] = await pool.query("SELECT id FROM tasks WHERE assigned_employee_id=? LIMIT 1", [req.params.id]);
      if (tasks.length) {
        await pool.query("UPDATE employees SET is_active=FALSE WHERE id=?", [req.params.id]);
        return res.json({ message: "Employee deactivated because assigned tasks exist", deactivated: true });
      }
      await pool.query("DELETE FROM employees WHERE id=?", [req.params.id]);
      res.json({ message: "Employee deleted" });
    } catch (error) { next(error); }
  };
}
