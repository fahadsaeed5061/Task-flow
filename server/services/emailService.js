import nodemailer from "nodemailer";
import { validateEmail } from "../utils/validation.js";

export function isEmailConfigured() {
  return Boolean(process.env.EMAIL_USER && process.env.EMAIL_PASS);
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function formatDate(value) {
  return new Date(value).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function getLoginUrl() {
  const loginUrl = new URL(process.env.TASKFLOW_LOGIN_URL || "http://localhost:5173/login");
  if (!["http:", "https:"].includes(loginUrl.protocol)) {
    throw new Error("TaskFlow login URL must use HTTP or HTTPS");
  }
  return loginUrl.toString();
}

function getTransportOptions() {
  const port = Number(process.env.SMTP_PORT || 465);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("SMTP_PORT must be a valid port");
  }

  const configuredSecure = process.env.SMTP_SECURE;
  const secure = configuredSecure === undefined
    ? port === 465
    : ["true", "1", "yes"].includes(configuredSecure.trim().toLowerCase());

  return {
    host: process.env.SMTP_HOST?.trim() || "smtp.gmail.com",
    port,
    secure,
    auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
  };
}

function getFromAddress() {
  const name = process.env.EMAIL_FROM_NAME?.trim() || "TaskFlow";
  const address = process.env.EMAIL_FROM?.trim() || process.env.EMAIL_USER;
  return `"${name.replace(/["\\]/g, "")}" <${address}>`;
}

export async function sendTaskAssignedEmail(
  employee,
  task,
  manager,
  createTransport = nodemailer.createTransport
) {
  if (!isEmailConfigured()) {
    return { sent: false, reason: "Email service is not configured" };
  }
  if (!employee || !validateEmail(employee.email)) {
    return { sent: false, reason: "Assigned employee email is missing or invalid" };
  }

  const transporter = createTransport(getTransportOptions());

  const loginUrl = escapeHtml(getLoginUrl());
  const employeeName = escapeHtml(employee.name);
  const managerName = escapeHtml(manager.name);
  const title = escapeHtml(task.title);
  const description = escapeHtml(task.description);
  const priority = escapeHtml(task.priority);
  const priorityColor = {
    low: "#15803d",
    medium: "#1d4ed8",
    high: "#c2410c",
  }[String(task.priority).toLowerCase()] || "#475569";
  const startDate = escapeHtml(formatDate(task.start_date));
  const deadline = escapeHtml(formatDate(task.deadline));
  const status = escapeHtml(String(task.status).replaceAll("_", " "));

  const delivery = await transporter.sendMail({
    from: getFromAddress(),
    envelope: { from: process.env.EMAIL_USER, to: employee.email },
    to: employee.email,
    subject: `Task assignment: ${task.title}`,
    text: `Hello ${employee.name},

${manager.name} has assigned you a new task in TaskFlow.

Task: ${task.title}
Priority: ${priority}
Start date: ${task.start_date ? formatDate(task.start_date) : "Not set"}
Deadline: ${task.deadline ? formatDate(task.deadline) : "Not set"}
Status: ${String(task.status).replaceAll("_", " ")}

${task.description}

Open TaskFlow: ${getLoginUrl()}`,
    html: `
      <div style="font-family:Arial,Helvetica,sans-serif;max-width:620px;margin:24px auto;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;color:#1e293b">
        <div style="background:#4f46e5;padding:24px 28px;color:#fff">
          <div style="font-size:12px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase;opacity:.85">Office Management</div>
          <h1 style="margin:6px 0 0;font-size:24px">TaskFlow</h1>
        </div>
        <div style="padding:28px">
          <p style="margin:0 0 12px">Hello <strong>${employeeName}</strong>,</p>
          <p style="margin:0 0 22px;color:#475569">A new task has been assigned to you by <strong>${managerName}</strong>.</p>
          <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:20px">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:12px">
              <h2 style="margin:0;color:#0f172a;font-size:20px">${title}</h2>
              <span style="display:inline-block;border-radius:999px;background:#fff7ed;color:${priorityColor};padding:5px 10px;font-size:12px;font-weight:bold;text-transform:capitalize">${priority} priority</span>
            </div>
            <p style="margin:14px 0;color:#475569;line-height:1.6;white-space:pre-wrap">${description}</p>
            <table role="presentation" style="width:100%;border-collapse:collapse;font-size:14px">
              <tr><td style="padding:9px 0;color:#64748b">Start date</td><td style="padding:9px 0;text-align:right;font-weight:bold">${startDate}</td></tr>
              <tr><td style="padding:9px 0;color:#64748b">Deadline</td><td style="padding:9px 0;text-align:right;font-weight:bold;color:#b91c1c">${deadline}</td></tr>
              <tr><td style="padding:9px 0;color:#64748b">Status</td><td style="padding:9px 0;text-align:right;font-weight:bold;text-transform:capitalize">${status}</td></tr>
            </table>
          </div>
          <p style="margin:24px 0;text-align:center">
            <a href="${loginUrl}" style="display:inline-block;border-radius:9px;background:#4f46e5;padding:12px 22px;color:#fff;text-decoration:none;font-weight:bold">Log in to TaskFlow</a>
          </p>
          <p style="margin:0;color:#64748b;font-size:13px">Please log in to view your task and update its progress.</p>
        </div>
      </div>
    `,
  });

  return { sent: true, messageId: delivery.messageId };
}

export async function sendPasswordResetEmail(
  employee,
  token,
  createTransport = nodemailer.createTransport
) {
  if (!isEmailConfigured()) {
    return { sent: false, reason: "Email service is not configured" };
  }
  if (!employee || !validateEmail(employee.email)) {
    return { sent: false, reason: "Registered email address is invalid" };
  }

  const resetUrl = new URL("/reset-password", getLoginUrl());
  resetUrl.searchParams.set("token", token);
  const safeResetUrl = escapeHtml(resetUrl.toString());
  const employeeName = escapeHtml(employee.name);
  const transporter = createTransport(getTransportOptions());

  const delivery = await transporter.sendMail({
    from: getFromAddress(),
    envelope: { from: process.env.EMAIL_USER, to: employee.email },
    to: employee.email,
    subject: "Reset your TaskFlow password",
    text: `Hello ${employee.name}, use this link to reset your TaskFlow password. It expires in 15 minutes: ${resetUrl}`,
    html: `
      <div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:24px auto;border:1px solid #e2e8f0;border-radius:14px;color:#1e293b">
        <div style="background:#4f46e5;padding:22px 26px;color:#fff;border-radius:14px 14px 0 0">
          <h1 style="margin:0;font-size:23px">TaskFlow password reset</h1>
        </div>
        <div style="padding:26px">
          <p>Hello <strong>${employeeName}</strong>,</p>
          <p>We received a request to reset your password. Use the button below to choose a new one. This link expires in 15 minutes and can only be used once.</p>
          <p style="margin:24px 0;text-align:center">
            <a href="${safeResetUrl}" style="display:inline-block;border-radius:9px;background:#4f46e5;padding:12px 22px;color:#fff;text-decoration:none;font-weight:bold">Reset password</a>
          </p>
          <p style="color:#64748b;font-size:13px">If you did not request this, you can ignore this email.</p>
        </div>
      </div>
    `,
  });

  return { sent: true, messageId: delivery.messageId };
}
