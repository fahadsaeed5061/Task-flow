import { NavLink, Outlet } from "react-router-dom";
import { LayoutDashboard, Users, ClipboardCheck, LogOut, CheckSquare } from "lucide-react";
import { useAuth } from "../context/AuthContext";

export default function DashboardLayout() {
  const { user, logout } = useAuth();
  const links = [
    { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
    { to: "/tasks", label: "Tasks", icon: ClipboardCheck },
    ...(user.role === "admin" ? [{ to: "/employees", label: "Employees", icon: Users }] : []),
  ];

  return (
    <div className="min-h-screen bg-slate-50 lg:flex">
      <aside className="border-b border-slate-200 bg-white px-4 py-3 lg:w-64 lg:border-b-0 lg:border-r lg:px-5 lg:py-6">
        <div className="flex items-center justify-between lg:block">
          <div className="flex items-center gap-3 lg:px-2">
            <div className="grid h-10 w-10 place-items-center rounded-xl bg-brand-600 text-white"><CheckSquare size={21} /></div>
            <span className="text-xl font-bold tracking-tight text-slate-900">TaskFlow</span>
          </div>
        </div>
        <nav className="mt-4 flex gap-2 overflow-x-auto lg:mt-8 lg:flex-col">
          {links.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} className={({ isActive }) => `flex min-w-max items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${isActive ? "bg-brand-50 text-brand-700" : "text-slate-500 hover:bg-slate-50 hover:text-slate-900"}`}>
              <Icon size={19} /><span>{label}</span>
            </NavLink>
          ))}
        </nav>
      </aside>
      <div className="min-w-0 flex-1">
        <header className="flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-8">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-slate-400">{user.role === "admin" ? "Admin workspace" : "Employee workspace"}</p>
            <p className="font-semibold text-slate-800">{user.name}</p>
          </div>
          <button onClick={logout} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50">
            <LogOut size={16} /><span className="hidden sm:inline">Logout</span>
          </button>
        </header>
        <main className="mx-auto max-w-[1500px] p-4 sm:p-6 lg:p-8"><Outlet /></main>
      </div>
    </div>
  );
}
