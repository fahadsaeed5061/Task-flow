import { CheckSquare } from "lucide-react";

export default function AuthLayout({ children }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_.9fr]">
      <div className="hidden flex-col justify-between bg-gradient-to-br from-brand-700 via-brand-600 to-indigo-400 p-12 text-white lg:flex">
        <div className="flex items-center gap-3"><div className="grid h-11 w-11 place-items-center rounded-xl bg-white/15"><CheckSquare /></div><span className="text-2xl font-bold">TaskFlow</span></div>
        <div className="max-w-xl"><p className="mb-4 text-sm font-bold uppercase tracking-[0.25em] text-indigo-100">Office task management</p><h1 className="text-5xl font-bold leading-tight">Plan work.<br />Track progress.</h1><p className="mt-5 max-w-md text-lg text-indigo-100">A focused workspace for managers and employees to keep every assignment moving.</p></div>
        <p className="text-sm text-indigo-200">TaskFlow &copy; 2026</p>
      </div>
      <div className="flex items-center justify-center p-6">
        <div className="w-full max-w-md">
          <div className="mb-8 flex items-center gap-3 lg:hidden"><div className="grid h-10 w-10 place-items-center rounded-xl bg-brand-600 text-white"><CheckSquare size={20}/></div><span className="text-xl font-bold">TaskFlow</span></div>
          {children}
        </div>
      </div>
    </div>
  );
}
