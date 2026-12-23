"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "./AuthProvider";

export default function AuthForm({ mode }) {
  const isRegister = mode === "register";
  const router = useRouter();
  const { login, verifyAdminMfa, beginAdminMfaSetup, completeAdminMfaSetup, register, status } = useAuth();
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "customer" });
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [mfaChallengeToken, setMfaChallengeToken] = useState("");
  const [mfaEnrollmentRequired, setMfaEnrollmentRequired] = useState(false);
  const [setup, setSetup] = useState(null);
  const [mfaCode, setMfaCode] = useState("");
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState([]);

  const update = (event) => setForm((current) => ({ ...current, [event.target.name]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      if (isRegister) {
        await register({ name: form.name, email: form.email, password: form.password, role: form.role });
        router.replace("/account");
      } else if (mfaEnrollmentRequired && setup) {
        const result = await completeAdminMfaSetup({
          challengeToken: mfaChallengeToken,
          password: form.password,
          code: mfaCode
        });
        setRecoveryCodes(result.recoveryCodes || []);
      } else if (mfaEnrollmentRequired) {
        const result = await beginAdminMfaSetup({
          challengeToken: mfaChallengeToken,
          password: form.password
        });
        setSetup(result.data);
        setMfaCode("");
      } else if (mfaChallengeToken) {
        await verifyAdminMfa({
          challengeToken: mfaChallengeToken,
          ...(recoveryMode ? { recoveryCode: mfaCode } : { code: mfaCode })
        });
        router.replace("/account");
      } else {
        const result = await login({ email: form.email, password: form.password });
        if (result.mfaRequired) {
          setMfaChallengeToken(result.data.challengeToken);
          setMfaEnrollmentRequired(Boolean(result.mfaEnrollmentRequired));
          return;
        }
        router.replace("/account");
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (status === "loading") {
    return <p className="text-sm text-slate-500" role="status">Checking your session…</p>;
  }

  if (recoveryCodes.length) {
    return (
      <section className="space-y-5" aria-live="polite">
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
          <h2 className="font-bold">Save your administrator recovery codes</h2>
          <p className="mt-1">Each code works once. Store these somewhere private and offline. They will not be shown again.</p>
        </div>
        <ul className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-4 font-mono text-sm">
          {recoveryCodes.map((code) => <li key={code}>{code}</li>)}
        </ul>
        <button type="button" onClick={() => router.replace("/account")} className="w-full rounded-xl bg-indigo-600 px-5 py-3 font-semibold text-white">
          I have saved my codes — continue
        </button>
      </section>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      {isRegister && (
        <>
          <div>
            <label htmlFor="name" className="mb-2 block text-sm font-medium text-slate-700">Full name</label>
            <input id="name" name="name" value={form.name} onChange={update} required minLength={2} maxLength={80} autoComplete="name" className="w-full rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100" />
          </div>
          <div>
            <label htmlFor="role" className="mb-2 block text-sm font-medium text-slate-700">I want to join as</label>
            <select id="role" name="role" value={form.role} onChange={update} className="w-full rounded-xl border border-slate-300 bg-white px-4 py-3">
              <option value="customer">Customer</option>
              <option value="provider">Service provider</option>
            </select>
          </div>
        </>
      )}
      {!mfaChallengeToken ? (
        <>
          <div>
            <label htmlFor="email" className="mb-2 block text-sm font-medium text-slate-700">Email address</label>
            <input id="email" name="email" type="email" value={form.email} onChange={update} required maxLength={254} autoComplete="email" className="w-full rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100" />
          </div>
          <div>
            <label htmlFor="password" className="mb-2 block text-sm font-medium text-slate-700">Password</label>
            <input id="password" name="password" type="password" value={form.password} onChange={update} required minLength={isRegister ? 8 : 1} maxLength={72} autoComplete={isRegister ? "new-password" : "current-password"} className="w-full rounded-xl border border-slate-300 px-4 py-3 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100" />
            {isRegister && <p className="mt-1 text-xs text-slate-500">Use at least 8 characters.</p>}
          </div>
        </>
      ) : mfaEnrollmentRequired ? (
        <div className="space-y-4">
          <p className="rounded-xl bg-indigo-50 p-4 text-sm text-indigo-900">
            Administrator accounts must enable authenticator-based MFA before they can access the platform. Your password is verified; complete setup to continue.
          </p>
          {!setup ? (
            <button type="submit" disabled={submitting} className="w-full rounded-xl bg-indigo-600 px-5 py-3 font-semibold text-white disabled:opacity-60">
              {submitting ? "Preparing…" : "Set up authenticator"}
            </button>
          ) : (
            <>
              <div className="rounded-xl bg-slate-50 p-4">
                <p className="text-sm font-semibold text-slate-900">Add this secret to your authenticator app</p>
                <code className="mt-2 block break-all text-sm text-indigo-700">{setup.secret}</code>
                <p className="mt-3 text-xs text-slate-500">Provisioning URI</p>
                <code className="mt-1 block break-all text-xs text-slate-600">{setup.provisioningUri}</code>
                <p className="mt-3 text-xs text-amber-800">Setup expires at {new Date(setup.expiresAt).toLocaleTimeString()}. Keep the secret private.</p>
              </div>
              <label htmlFor="setup-code" className="block text-sm font-medium text-slate-700">Current 6-digit authenticator code</label>
              <input id="setup-code" type="text" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={mfaCode} onChange={(event) => setMfaCode(event.target.value.replace(/\D/g, "").slice(0, 6))} required autoComplete="one-time-code" className="w-full rounded-xl border border-slate-300 px-4 py-3 text-center text-lg tracking-[0.4em]" />
              <button type="submit" disabled={submitting || mfaCode.length !== 6} className="w-full rounded-xl bg-indigo-600 px-5 py-3 font-semibold text-white disabled:opacity-60">
                {submitting ? "Verifying…" : "Enable MFA and generate recovery codes"}
              </button>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <p className="rounded-xl bg-indigo-50 p-4 text-sm text-indigo-900">Password verified. Complete administrator sign-in with your authenticator or a one-time recovery code.</p>
          <label htmlFor="mfa-code" className="block text-sm font-medium text-slate-700">{recoveryMode ? "Recovery code" : "Authenticator code"}</label>
          <input id="mfa-code" type="text" inputMode={recoveryMode ? "text" : "numeric"} pattern={recoveryMode ? undefined : "[0-9]{6}"} maxLength={recoveryMode ? 29 : 6} value={mfaCode} onChange={(event) => setMfaCode(recoveryMode ? event.target.value.toUpperCase().slice(0, 19) : event.target.value.replace(/\D/g, "").slice(0, 6))} required autoComplete={recoveryMode ? "off" : "one-time-code"} className="w-full rounded-xl border border-slate-300 px-4 py-3 text-center text-lg tracking-wider" />
          <button type="button" onClick={() => { setRecoveryMode((value) => !value); setMfaCode(""); setError(""); }} className="text-sm font-semibold text-indigo-600">
            {recoveryMode ? "Use authenticator code instead" : "Use a recovery code"}
          </button>
        </div>
      )}
      {error && <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {mfaChallengeToken && <button type="button" onClick={() => { setMfaChallengeToken(""); setMfaEnrollmentRequired(false); setSetup(null); setMfaCode(""); setError(""); }} className="text-sm font-semibold text-indigo-600">Use a different account</button>}
      {!mfaEnrollmentRequired && !recoveryCodes.length && <button type="submit" disabled={submitting || (mfaChallengeToken && mfaCode.length < 6)} className="w-full rounded-xl bg-indigo-600 px-5 py-3 font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60">
        {submitting ? "Please wait…" : isRegister ? "Create account" : mfaChallengeToken ? "Verify sign-in" : "Sign in"}
      </button>}
      {!mfaChallengeToken && <p className="text-center text-sm text-slate-600">
        {isRegister ? "Already have an account?" : "New to Service Booking?"}{" "}
        <Link className="font-semibold text-indigo-600 hover:text-indigo-700" href={isRegister ? "/login" : "/register"}>
          {isRegister ? "Sign in" : "Create an account"}
        </Link>
      </p>}
    </form>
  );
}
