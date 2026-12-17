import { useEffect, useState } from "react";
import { Plus, Search, Pencil, Trash2 } from "lucide-react";
import { api } from "../services/api";
import Modal from "../components/Modal";
import Toast from "../components/Toast";

const empty = { name:"", email:"", phone:"", password:"", role:"employee", is_active:true };

export default function Employees() {
  const [rows,setRows]=useState([]), [search,setSearch]=useState(""), [loading,setLoading]=useState(true);
  const [modal,setModal]=useState(false), [form,setForm]=useState(empty), [editing,setEditing]=useState(null), [toast,setToast]=useState(null);

  async function load(q="") { setLoading(true); try { setRows(await api.employees.list(q)); } catch(e){setToast({type:"error",message:e.message});} finally{setLoading(false);} }
  useEffect(()=>{ load(); },[]);
  useEffect(()=>{ const id=setTimeout(()=>load(search),300); return()=>clearTimeout(id); },[search]);

  function openCreate(){ setEditing(null); setForm(empty); setModal(true); }
  function openEdit(e){ setEditing(e.id); setForm({name:e.name,email:e.email,phone:e.phone||"",password:"",role:e.role,is_active:!!e.is_active}); setModal(true); }
  function closeModal(){ setModal(false); setEditing(null); setForm(empty); }
  async function submit(e){
    e.preventDefault();
    try {
      if(editing) await api.employees.update(editing,form); else await api.employees.create(form);
      setToast({type:"success",message:editing?"Employee updated":"Employee created"});
      closeModal(); load(search);
    } catch(err){ setToast({type:"error",message:err.message}); }
  }
  async function remove(e){
    if(!window.confirm(`Delete or deactivate ${e.name}?`)) return;
    try { const r=await api.employees.delete(e.id); setToast({type:"success",message:r.message}); load(search); } catch(err){setToast({type:"error",message:err.message});}
  }

  return (
    <div>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"><div><h1 className="text-2xl font-bold text-slate-900">Employees</h1><p className="mt-1 text-sm text-slate-500">Manage employee accounts and roles.</p></div><button onClick={openCreate} className="flex items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700"><Plus size={18}/>Add Employee</button></div>
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="border-b border-slate-100 p-4"><div className="flex max-w-md items-center rounded-xl border border-slate-200 px-3"><Search size={17} className="text-slate-400"/><input value={search} onChange={e=>setSearch(e.target.value)} className="w-full px-3 py-2.5 outline-none" placeholder="Search name or email..."/></div></div>
        <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-400"><tr><th className="px-5 py-3">Employee</th><th className="px-5 py-3">Phone</th><th className="px-5 py-3">Role</th><th className="px-5 py-3">Status</th><th className="px-5 py-3 text-right">Actions</th></tr></thead>
          <tbody>{rows.map(e=><tr key={e.id} className="border-t border-slate-100"><td className="px-5 py-4"><p className="font-semibold text-slate-800">{e.name}</p><p className="text-xs text-slate-400">{e.email}</p></td><td className="px-5 py-4 text-slate-500">{e.phone||"-"}</td><td className="px-5 py-4 capitalize text-slate-600">{e.role}</td><td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${e.is_active?"bg-emerald-50 text-emerald-700":"bg-slate-100 text-slate-500"}`}>{e.is_active?"Active":"Inactive"}</span></td><td className="px-5 py-4"><div className="flex justify-end gap-1"><button onClick={()=>openEdit(e)} title="Edit" className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-brand-600"><Pencil size={16}/></button><button onClick={()=>remove(e)} title="Delete" className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 size={16}/></button></div></td></tr>)}</tbody>
        </table>{loading&&<p className="p-8 text-center text-sm text-slate-400">Loading...</p>}{!loading&&!rows.length&&<p className="p-8 text-center text-sm text-slate-400">No employees found.</p>}</div>
      </section>
      <Modal open={modal} title={editing?"Edit Employee":"Add Employee"} onClose={closeModal}>
        <form onSubmit={submit} autoComplete="off" className="space-y-4 p-6">
          <div><label className="text-sm font-semibold text-slate-700">Full Name</label><input required value={form.name} onChange={e=>setForm({...form,name:e.target.value})} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 outline-none focus:border-brand-500"/></div>
          <div><label className="text-sm font-semibold text-slate-700">Email Address</label><input type="email" name="taskflow-employee-email" autoComplete="off" autoCapitalize="none" spellCheck={false} required value={form.email} onChange={e=>setForm({...form,email:e.target.value})} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 outline-none focus:border-brand-500"/></div>
          <div className="grid gap-4 sm:grid-cols-2"><div><label className="text-sm font-semibold text-slate-700">Phone</label><input value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 outline-none"/></div><div><label className="text-sm font-semibold text-slate-700">Role</label><select value={form.role} onChange={e=>setForm({...form,role:e.target.value})} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 outline-none"><option value="employee">Employee</option><option value="admin">Admin</option></select></div></div>
          <div><label className="text-sm font-semibold text-slate-700">{editing?"New Password (optional)":"Password"}</label><input type="password" name="taskflow-employee-password" autoComplete="new-password" required={!editing} value={form.password} onChange={e=>setForm({...form,password:e.target.value})} className="mt-2 w-full rounded-xl border border-slate-200 px-3 py-2.5 outline-none"/></div>
          {editing&&<label className="flex items-center gap-2 text-sm text-slate-600"><input type="checkbox" checked={form.is_active} onChange={e=>setForm({...form,is_active:e.target.checked})}/>Active account</label>}
          <div className="flex justify-end gap-3 pt-2"><button type="button" onClick={closeModal} className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600">Cancel</button><button className="rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white">{editing?"Save Changes":"Create Employee"}</button></div>
        </form>
      </Modal>
      <Toast toast={toast} onClose={()=>setToast(null)}/>
    </div>
  );
}
