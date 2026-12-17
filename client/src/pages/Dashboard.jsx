import { useEffect, useState } from "react";
import { Activity, CheckCircle2, ClipboardList, Clock3, TriangleAlert, Users } from "lucide-react";
import { api } from "../services/api";
import { useAuth } from "../context/AuthContext";
import StatusBadge from "../components/StatusBadge";

function formatDate(value) {
  if (!value) return "-";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "-" : date.toLocaleString();
}

export default function Dashboard() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api.dashboard().then(setData).catch((requestError) => setError(requestError.message));
  }, []);

  if (error) return <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-rose-700">{error}</div>;
  if (!data) return <div className="grid h-64 place-items-center text-slate-400">Loading dashboard...</div>;

  const cards = [
    { label: "Total Employees", value: data.cards.totalEmployees, icon: Users, color: "bg-violet-50 text-violet-600", show: user.role === "admin" },
    { label: "Total Tasks", value: data.cards.totalTasks, icon: ClipboardList, color: "bg-indigo-50 text-indigo-600", show: true },
    { label: "Not Started", value: data.cards.pendingTasks, icon: Clock3, color: "bg-amber-50 text-amber-600", show: true },
    { label: "In Progress", value: data.cards.inProgressTasks, icon: Activity, color: "bg-blue-50 text-blue-600", show: true },
    { label: "Completed", value: data.cards.completedTasks, icon: CheckCircle2, color: "bg-emerald-50 text-emerald-600", show: true },
    { label: "Overdue", value: data.cards.overdueTasks, icon: TriangleAlert, color: "bg-rose-50 text-rose-600", show: true },
  ];

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Dashboard</h1>
        <p className="mt-1 text-sm text-slate-500">Overview of tasks and workplace activity.</p>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 xl:grid-cols-6">
        {cards.filter((card) => card.show).map(({ label, value, icon: Icon, color }) => (
          <div key={label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className={`grid h-10 w-10 place-items-center rounded-xl ${color}`}><Icon size={20} /></div>
            <p className="mt-4 text-2xl font-bold text-slate-900">{value}</p>
            <p className="mt-1 text-xs font-semibold text-slate-500 sm:text-sm">{label}</p>
          </div>
        ))}
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.45fr_.55fr]">
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <div className="border-b border-slate-100 px-5 py-4"><h2 className="font-bold text-slate-900">Recent Tasks</h2></div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[800px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-400">
                <tr><th className="px-5 py-3">Task</th><th className="px-5 py-3">Employee</th><th className="px-5 py-3">Start date</th><th className="px-5 py-3">Due date</th><th className="px-5 py-3">Priority</th><th className="px-5 py-3">Status</th></tr>
              </thead>
              <tbody>
                {data.recentTasks.map((task) => (
                  <tr key={task.id} className="border-t border-slate-100">
                    <td className="px-5 py-4 font-semibold text-slate-800">{task.title}</td>
                    <td className="px-5 py-4 text-slate-500">{task.employee_name}</td>
                    <td className="whitespace-nowrap px-5 py-4 text-slate-500">{formatDate(task.start_date)}</td>
                    <td className="whitespace-nowrap px-5 py-4 text-slate-500">{formatDate(task.due_date)}</td>
                    <td className="px-5 py-4 capitalize text-slate-600">{task.priority}</td>
                    <td className="px-5 py-4"><StatusBadge status={task.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!data.recentTasks.length && <p className="p-8 text-center text-sm text-slate-400">No tasks yet.</p>}
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white">
          <div className="border-b border-slate-100 px-5 py-4"><h2 className="font-bold text-slate-900">Upcoming Deadlines</h2></div>
          <div className="divide-y divide-slate-100">
            {data.upcomingDeadlines.map((task) => (
              <div key={task.id} className="px-5 py-4">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-semibold text-slate-800">{task.title}</p>
                  <StatusBadge status={task.status} />
                </div>
                <p className="mt-1 text-xs text-slate-400">{formatDate(task.due_date)}</p>
              </div>
            ))}
          </div>
          {!data.upcomingDeadlines.length && <p className="p-8 text-center text-sm text-slate-400">No upcoming deadlines.</p>}
        </section>
      </div>

      {data.employeeOverview.length > 0 && (
        <section className="mt-6 rounded-2xl border border-slate-200 bg-white">
          <div className="border-b border-slate-100 px-5 py-4"><h2 className="font-bold text-slate-900">Employee Task Overview</h2></div>
          <div className="grid gap-3 p-5 md:grid-cols-2 xl:grid-cols-4">
            {data.employeeOverview.map((employee) => (
              <div key={employee.id} className="rounded-xl border border-slate-100 p-4">
                <p className="font-semibold text-slate-800">{employee.name}</p>
                <p className="text-xs text-slate-400">{employee.email}</p>
                <div className="mt-4 grid grid-cols-5 gap-1 text-center text-sm">
                  <div><b>{employee.total}</b><p className="text-[10px] text-slate-400">Total</p></div>
                  <div><b>{employee.pending}</b><p className="text-[10px] text-slate-400">Not started</p></div>
                  <div><b>{employee.in_progress}</b><p className="text-[10px] text-slate-400">Active</p></div>
                  <div><b>{employee.completed}</b><p className="text-[10px] text-slate-400">Done</p></div>
                  <div><b>{employee.overdue}</b><p className="text-[10px] text-slate-400">Late</p></div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
