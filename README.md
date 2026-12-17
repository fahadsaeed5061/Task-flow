# TaskFlow - Task Management System

A complete responsive office task-management application using React, Express, MySQL, JWT, bcrypt, and Nodemailer.

## Features

- Separate Admin and Employee dashboards
- Employee CRUD with activation/deactivation
- Task CRUD, assignment, search and status filters
- Automatic overdue status updates
- Employee-only task access
- Task start/due dates, priorities, and pending/in-progress/completed/overdue tracking
- Overdue status calculated at read time without overwriting stored task status
- Gmail SMTP assignment notifications
- Email-based forgot-password and single-use reset links
- JWT authentication and role authorization
- One-time server-verified math CAPTCHA and per-IP login rate limiting
- Responsive Tailwind interface with Lucide icons

## Role-based access

Admin-only employee management and task assignment/edit/delete APIs are enforced by the server. Employee task reads and status updates are scoped to the authenticated employee. The server reloads the active account and role from MySQL on each protected request, so deactivation or role changes take effect immediately. `JWT_SECRET` must be configured in `server/.env`; there is no fallback signing secret.

Login requires a single-use math CAPTCHA from `GET /api/auth/captcha`; its answer remains on the server and the challenge expires after five minutes. Login is limited to 10 attempts per IP per 15-minute window. CAPTCHA storage and rate-limit counters are in process memory and reset when the server restarts.

## Prerequisites

- Node.js 18+
- MySQL 8+
- Gmail account with a 2-Step Verification app password

## Installation

```powershell
cd "C:\Users\usaee\OneDrive\Desktop\Re task"
npm install
npm run install:all
Copy-Item server\.env.example server\.env
```

Update `server\.env` with MySQL and Gmail credentials.

The backend connects to the existing database and runs a read-only `SELECT 1` connection check at startup. It does not create, drop, or modify databases or tables automatically. Make sure the existing tables have the columns used by the API before using application features.

## Task tracking database migration

The approved migration `server/database/migrations/20261214_task_tracking.sql` was applied to the configured database. It added `start_date` and `priority`, extended the stored status enum to include `in_progress`, and backfilled existing task start dates from `created_at`. The existing `deadline` and `assigned_employee_id` columns remain in use. Overdue is calculated from `deadline` when tasks are read and is not written to the stored status.

For another database, inspect its existing schema and apply this migration once before running the updated task APIs. Do not rerun it on a database where these changes are already present.

## Task lifecycle migration

The approved migration `server/database/migrations/20261214_task_lifecycle.sql` was applied to the configured database. It added nullable `actual_started_at` without changing existing task rows. The task API sets it when a task first moves to In Progress. `created_at` is returned as the initial assignment time, `start_date` is the planned start, `deadline` is the due date, and `completed_at` records completion. Stored `pending` is displayed as “Not Started”; Overdue remains calculated from the deadline and does not overwrite the stored status.

For another database, apply this migration once after the task tracking migration. Do not rerun it where `actual_started_at` already exists. Reassignment events are not retained separately.

## Run locally

```powershell
npm run dev
```

- Frontend: http://localhost:5173
- API: http://localhost:3001
- Health check: http://localhost:3001/api/health

The application does not insert a default admin account. To securely create the first admin in the existing `employees` table, run this once from the project root:

```powershell
npm run create-admin --prefix server
```

Enter the admin name, email, optional phone number, and password in the terminal. Password entry is hidden and the script asks for confirmation. It hashes the password with bcrypt (12 rounds), uses parameterized SQL, and refuses to proceed if an admin already exists or the email is already in use. The script does not create or alter tables. After it reports success, sign in at http://localhost:5173 with the email and password you entered.

## Gmail setup

1. Enable 2-Step Verification on the Gmail account.
2. Create a Gmail App Password.
3. Set `EMAIL_USER` and `EMAIL_PASS` in `server/.env`.
4. Set `TASKFLOW_LOGIN_URL` to the deployed TaskFlow login page URL (the local default is `http://localhost:5173/login`).
5. Do not use the normal Gmail password or commit `.env`.

For better inbox delivery in production, use a dedicated business mail account or SMTP provider rather than a personal Gmail account. Configure `EMAIL_FROM` as an address on a domain you control and complete the provider's SPF, DKIM, and DMARC setup. Gmail API/app-password delivery alone does not guarantee inbox placement.

When an admin creates and assigns a task, the backend saves it in MySQL before attempting to email the employee. The notification includes the employee and task details, priority, dates, status, and a TaskFlow login link. If email configuration, address validation, or SMTP delivery fails, the saved task remains and the API response reports that the notification was not sent. SMTP failures are logged on the backend without exposing credentials or raw SMTP responses to the client. The create form prevents duplicate submissions while a request is in progress.

## Password reset

Before using Forgot Password, apply `server/database/migrations/20261216_password_reset_tokens.sql` once to the configured MySQL database. The backend does not apply schema migrations automatically. This additive migration creates the token table and does not change existing employee accounts or passwords.

The login page links to Forgot Password. A reset request always returns the same message whether or not an active account exists. When an account is found, TaskFlow emails a single-use link to its registered address; only the SHA-256 token hash is stored in MySQL, and the token expires after 15 minutes. Resetting the password securely hashes it with bcrypt and removes the token in the same database transaction. Reset email uses the existing `EMAIL_USER` and `EMAIL_PASS` Gmail SMTP configuration and the `TASKFLOW_LOGIN_URL` setting.

To test the workflow, configure Gmail in `server/.env`, apply the migration, start the app, request a reset using a registered email, and follow the link received in that inbox. Backend automated tests use a mocked SMTP transport and do not send real email.

## Environment variables

See `.env.example` for all required values:

- `PORT`
- `DB_HOST`
- `DB_PORT` (defaults to `3306`)
- `DB_USER`
- `DB_PASSWORD`
- `DB_NAME`
- `JWT_SECRET`
- `EMAIL_USER`
- `EMAIL_PASS`
- `TASKFLOW_LOGIN_URL` (defaults to `http://localhost:5173/login`)
- `EMAIL_FROM` (defaults to `EMAIL_USER`)
- `EMAIL_FROM_NAME` (defaults to `TaskFlow`)
- `SMTP_HOST` (defaults to `smtp.gmail.com`)
- `SMTP_PORT` (defaults to `465`)
- `SMTP_SECURE` (defaults to `true`)

## Production build

```powershell
npm run build
npm start
```
