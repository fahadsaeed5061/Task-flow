import { useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { Eye, EyeOff, LockKeyhole, Mail } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { api } from "../services/api";
import AuthLayout from "../components/AuthLayout";

export default function Login() {
  const { user, login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaQuestion, setCaptchaQuestion] = useState("");
  const [captchaAnswer, setCaptchaAnswer] = useState("");
  const [captchaLoading, setCaptchaLoading] = useState(true);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function refreshCaptcha() {
    setCaptchaLoading(true);
    setCaptchaToken("");
    setCaptchaQuestion("");
    setCaptchaAnswer("");
    try {
      const captcha = await api.captcha();
      setCaptchaToken(captcha.token);
      setCaptchaQuestion(captcha.question);
    } finally {
      setCaptchaLoading(false);
    }
  }

  useEffect(() => {
    refreshCaptcha().catch((err) => {
      setError(`Unable to load a verification question. ${err.message}`);
    });
  }, []);

  if (user) return <Navigate to="/dashboard" replace />;

  async function submit(e) {
    e.preventDefault();
    setError(""); setLoading(true);
    try { await login(email, password, captchaToken, captchaAnswer); }
    catch (err) {
      setError(err.message);
      try {
        await refreshCaptcha();
      } catch (refreshError) {
        setError(`${err.message} Unable to load a new verification question. ${refreshError.message}`);
      }
    }
    finally { setLoading(false); }
  }

  return (
    <AuthLayout>
        <form onSubmit={submit} autoComplete="off" className="w-full max-w-md">
          <h2 className="text-3xl font-bold text-slate-900">Welcome back</h2><p className="mt-2 text-slate-500">Sign in to continue to your workspace.</p>
          {error && <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
          <label className="mt-6 block text-sm font-semibold text-slate-700">Email address</label>
          <div className="mt-2 flex items-center rounded-xl border border-slate-200 bg-white px-3 focus-within:border-brand-500 focus-within:ring-4 focus-within:ring-brand-50"><Mail size={18} className="text-slate-400"/><input type="email" name="taskflow-login-email" autoComplete="off" autoCapitalize="none" spellCheck={false} value={email} onChange={(e)=>setEmail(e.target.value)} required className="w-full border-0 px-3 py-3 outline-none" placeholder="name@company.com"/></div>
          <label className="mt-5 block text-sm font-semibold text-slate-700">Password</label>
          <div className="mt-2 flex items-center rounded-xl border border-slate-200 bg-white px-3 focus-within:border-brand-500 focus-within:ring-4 focus-within:ring-brand-50"><LockKeyhole size={18} className="shrink-0 text-slate-400"/><input type={showPassword ? "text" : "password"} name="taskflow-login-password" autoComplete="new-password" value={password} onChange={(e)=>setPassword(e.target.value)} required className="w-full min-w-0 border-0 px-3 py-3 outline-none" placeholder="Enter password"/><button type="button" onClick={()=>setShowPassword((visible)=>!visible)} className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-slate-50 hover:text-slate-600 focus:outline-none focus:ring-2 focus:ring-brand-500" aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword}>{showPassword ? <EyeOff size={18}/> : <Eye size={18}/>}</button></div>
          <label htmlFor="captcha-answer" className="mt-5 block text-sm font-semibold text-slate-700">Verification</label>
          <p className="mt-2 text-sm text-slate-600" aria-live="polite">{captchaLoading ? "Loading question..." : captchaQuestion}</p>
          <input id="captcha-answer" type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off" value={captchaAnswer} onChange={(e)=>setCaptchaAnswer(e.target.value)} required disabled={captchaLoading || !captchaToken} aria-label="CAPTCHA answer" placeholder="Answer" className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-50 disabled:bg-slate-50"/>
          <button disabled={loading || captchaLoading || !captchaToken} className="mt-6 w-full rounded-xl bg-brand-600 py-3 font-semibold text-white shadow-lg shadow-brand-100 hover:bg-brand-700 disabled:opacity-60">{loading ? "Signing in..." : "Sign in"}</button>
          <p className="mt-4 text-right">
            <Link to="/forgot-password" className="text-sm font-semibold text-brand-600 hover:text-brand-700">Forgot password?</Link>
          </p>
        </form>
    </AuthLayout>
  );
}
