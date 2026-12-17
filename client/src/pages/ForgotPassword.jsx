import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import AuthLayout from "../components/AuthLayout";
import { api } from "../services/api";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    setLoading(true);
    setMessage("");
    setError("");
    try {
      const result = await api.requestPasswordReset(email);
      setMessage(result.message);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthLayout>
      <Link
        to="/login"
        aria-label="Back to sign in"
        title="Back to sign in"
        className="mb-5 inline-flex h-10 w-10 items-center justify-center rounded-full border border-brand-600 bg-white text-brand-600 transition hover:bg-white hover:text-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-500"
      >
        <ArrowLeft size={20} />
      </Link>
      <h2 className="text-3xl font-bold text-slate-900">Forgot password?</h2>
      <p className="mt-2 text-slate-500">Enter your registered email and we’ll send a reset link if an account exists.</p>
      {message && <div role="status" className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{message}</div>}
      {error && <div role="alert" className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
      <form onSubmit={submit} className="mt-6">
        <label htmlFor="reset-email" className="block text-sm font-semibold text-slate-700">Email address</label>
        <input
          id="reset-email"
          type="email"
          autoComplete="email"
          autoCapitalize="none"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-3 outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-50"
          placeholder="name@company.com"
        />
        <button disabled={loading} className="mt-6 w-full rounded-xl bg-brand-600 py-3 font-semibold text-white shadow-lg shadow-brand-100 hover:bg-brand-700 disabled:opacity-60">
          {loading ? "Sending..." : "Send reset link"}
        </button>
      </form>
      <p className="mt-6 text-center text-sm text-slate-500">
        Remembered your password? <Link to="/login" className="font-semibold text-brand-600 hover:text-brand-700">Sign in</Link>
      </p>
    </AuthLayout>
  );
}
