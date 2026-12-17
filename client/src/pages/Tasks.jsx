import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Play, Plus, Search, Pencil, Trash2 } from "lucide-react";
import { api } from "../services/api";
import { useAuth } from "../context/AuthContext";
import Modal from "../components/Modal";
import StatusBadge from "../components/StatusBadge";
import Toast from "../components/Toast";

function toLocalInput(value = new Date()) {
  const date = new Date(value);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

function newTaskForm() {
  return { title: "", description: "", assigned_employee_id: "", start_date: toLocalInput(), due_date: "", priority: "medium" };
}

function formatDate(value) {
  if (!value) return "-";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "-" : date.toLocaleString();
}

const priorityClasses = {
  low: "bg-slate-100 text-slate-600",
  medium: "bg-blue-50 text-blue-700",
  high: "bg-orange-50 text-orange-700",
};

export default function Tasks() {
  const { user } = useAuth();
  const admin = user.role === "admin";
  const [rows, setRows] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [employee, setEmployee] = useState("");
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState(false);
  const [form, setForm] = useState(newTaskForm);
  const [editing, setEditing] = useState(null);
  const [toast, setToast] = useState(null);
  const [saving, setSaving] = useState(false);
  const submissionInProgress = useRef(false);

  async function load() {
    setLoading(true);
    try {
      const params = {};
      if (search) params.search = search;
      if (status) params.status = status;
      if (employee) params.employee = employee;
      setRows(await api.tasks.list(params));
    } catch (error) {
      setToast({ type: "error", message: error.message });
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = setTimeout(load, 250);
    return () => clearTimeout(timer);
  }, [search, status, employee]);

  useEffect(() => {
    if (admin) api.employees.list().then(setEmployees).catch((error) => setToast({ type: "error", message: error.message }));
  }, [admin]);

  function openCreate() {
    setEditing(null);
    setForm(newTaskForm());
    setModal(true);
  }

  function openEdit(task) {
    setEditing(task.id);
    setForm({
      title: task.title,
      description: task.description || "",
      assigned_employee_id: String(task.assigned_employee_id),
      start_date: toLocalInput(task.start_date),
      due_date: toLocalInput(task.due_date),
      priority: task.priority || "medium",
    });
    setModal(true);
  }

  async function submit(event) {
    event.preventDefault();
    if (submissionInProgress.current) return;
    submissionInProgress.current = true;
    setSaving(true);
    try {
      const result = editing
        ? await api.tasks.update(editing, form)
        : await api.tasks.create(form);
      const notificationFailed = result.notificationSent === false;
      setToast({
        type: notificationFailed ? "error" : "success",
        message: editing ? result.message || "Task updated" : result.message,
      });
      setModal(false);
      load();
    } catch (error) {
      setToast({ type: "error", message: error.message });
    } finally {
      submissionInProgress.current = false;
      setSaving(false);
    }
  }

  async function updateStatus(task, nextStatus) {
    try {
      await api.tasks.setStatus(task.id, nextStatus);
      setToast({ type: "success", message: nextStatus === "completed" ? "Task marked completed" : "Task moved to In Progress" });
      load();
    } catch (error) {
      setToast({ type: "error", message: error.message });
    }
  }

  async function remove(task) {
    if (!window.confirm(`Delete task "${task.title}"?`)) return;
    try {
      await api.tasks.delete(task.id);
      setToast({ type: "success", message: "Task deleted" });
      load();
    } catch (error) {
      setToast({ type: "error", message: error.message });
    }
  }

  return (
    <div>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Tasks</h1>
          <p className="mt-1 text-sm text-slate-500">{admin ? "Create, assign and track workplace tasks." : "View and update your assigned tasks."}</p>
        </div>
        {admin && <button onClick={openCreate} className="flex items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"><Plus size={18} />Create Task</button>}
      </div>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 md:flex-row">
          <div className="flex min-w-0 flex-1 items-center rounded-xl border border-slate-200 px-3">
            <Search size={17} className="text-slate-400" />
            <input value={search} onChange={(event) => setSearch(event.target.value)} className="w-full px-3 py-2.5 outline-none" placeholder="Search tasks..." />
          </div>
          <select value={status} onChange={(event) => setStatus(event.target.value)} className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-600 outline-none">
            <option value="">All statuses</option>
            <option value="pending">Not Started</option>
            <option value="in_progress">In Progress</option>
            <option value="completed">Completed</option>
            <option value="overdue">Overdue</option>
          </select>
          {admin && <select value={employee} onChange={(event) => setEmployee(event.target.value)} className="rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-600 outline-none">
            <option value="">All employees</option>
            {employees.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1400px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-400">
              <tr>
                <th className="px-5 py-3">Task</th>
                <th className="px-5 py-3">Assigned employee</th>
                <th className="px-5 py-3">Assigned at</th>
                <th className="px-5 py-3">Planned start</th>
                <th className="px-5 py-3">Actually started</th>
                <th className="px-5 py-3">Due date</th>
                <th className="px-5 py-3">Completed at</th>
                <th className="px-5 py-3">Priority</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((task) => (
                <tr key={task.id} className="border-t border-slate-100">
                  <td className="max-w-sm px-5 py-4">
                    <p className="font-semibold text-slate-800">{task.title}</p>
                    <p className="mt-1 max-w-md truncate text-xs text-slate-400">{task.description}</p>
                  </td>
                  <td className="px-5 py-4 text-slate-600">{task.employee_name}</td>
                  <td className="whitespace-nowrap px-5 py-4 text-slate-500">{formatDate(task.assigned_at || task.created_at)}</td>
                  <td className="whitespace-nowrap px-5 py-4 text-slate-500">{formatDate(task.start_date)}</td>
                  <td className="whitespace-nowrap px-5 py-4 text-slate-500">{formatDate(task.actual_started_at)}</td>
                  <td className="whitespace-nowrap px-5 py-4 text-slate-500">{formatDate(task.due_date)}</td>
                  <td className="whitespace-nowrap px-5 py-4 text-slate-500">{formatDate(task.completed_at)}</td>
                  <td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold capitalize ${priorityClasses[task.priority] || priorityClasses.medium}`}>{task.priority}</span></td>
                  <td className="px-5 py-4"><StatusBadge status={task.status} /></td>
                  <td className="px-5 py-4">
                    <div className="flex justify-end gap-1">
                      {(task.stored_status || "pending") === "pending" && <button onClick={() => updateStatus(task, "in_progress")} title="Start task" className="flex items-center gap-1 rounded-lg px-2 py-2 text-xs font-semibold text-brand-600 hover:bg-brand-50"><Play size={15} />Start</button>}
                      {task.stored_status === "in_progress" && <button onClick={() => updateStatus(task, "completed")} title="Mark completed" className="rounded-lg p-2 text-slate-400 hover:bg-emerald-50 hover:text-emerald-600"><CheckCircle2 size={17} /></button>}
                      {admin && <>
                        <button onClick={() => openEdit(task)} title="Edit" className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-brand-600"><Pencil size={16} /></button>
                        <button onClick={() => remove(task)} title="Delete" className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={16} /></button>
                      </>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {loading && <p className="p-8 text-center text-sm text-slate-400">Loading tasks...</p>}
          {!loading && !rows.length && <p className="p-8 text-center text-sm text-slate-400">No tasks found.</p>}
        </div>
      </section>

      <Modal open={modal} title={editing ? "Edit Task" : "Create Task"} onClose={() => setModal(false)}>
        <form onSubmit={submit} className="space-y-4 p-6">
          <div>
            <label className="text-sm font-semibold text-slate-700">Task title</label>
            <input required maxLength={200} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 outline-none" />
          </div>
          <div>
            <label className="text-sm font-semibold text-slate-700">Description</label>
            <textarea required rows="4" value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 outline-none" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="text-sm font-semibold text-slate-700">Assign to</label>
              <select required value={form.assigned_employee_id} onChange={(event) => setForm({ ...form, assigned_employee_id: event.target.value })} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 outline-none">
                <option value="">Select employee</option>
                {employees.filter((item) => item.is_active && item.role === "employee").map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-sm font-semibold text-slate-700">Priority</label>
              <select value={form.priority} onChange={(event) => setForm({ ...form, priority: event.target.value })} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 outline-none">
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </div>
            <div>
              <label className="text-sm font-semibold text-slate-700">Start date</label>
              <input type="datetime-local" required value={form.start_date} onChange={(event) => setForm({ ...form, start_date: event.target.value })} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 outline-none" />
            </div>
            <div>
              <label className="text-sm font-semibold text-slate-700">Due date</label>
              <input type="datetime-local" required value={form.due_date} onChange={(event) => setForm({ ...form, due_date: event.target.value })} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 outline-none" />
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={() => setModal(false)} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600">Cancel</button>
            <button disabled={saving} className="rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-wait disabled:opacity-60">{saving ? "Saving..." : editing ? "Save Changes" : "Create & Assign"}</button>
          </div>
        </form>
      </Modal>
      <Toast toast={toast} onClose={() => setToast(null)} />
    </div>
  );
}
