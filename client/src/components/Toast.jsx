export default function Toast({ toast, onClose }) {
  if (!toast) return null;
  return (
    <div className={`fixed bottom-5 right-5 z-[60] max-w-sm rounded-xl px-4 py-3 text-sm font-medium text-white shadow-xl ${toast.type === "error" ? "bg-rose-600" : "bg-emerald-600"}`}>
      <div className="flex items-center gap-4">
        <span>{toast.message}</span>
        <button onClick={onClose} className="text-lg leading-none text-white/70">&times;</button>
      </div>
    </div>
  );
}
