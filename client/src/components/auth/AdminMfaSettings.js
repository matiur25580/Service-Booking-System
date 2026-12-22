"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "./AuthProvider";
import { apiRequest } from "../../lib/api";

export default function AdminMfaSettings({ user, accessToken }) {
  const router = useRouter();
  const { logout } = useAuth();
  const [enabled, setEnabled] = useState(Boolean(user?.adminMfaEnabled));
  const [setup, setSetup] = useState(null);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function beginEnrollment(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await apiRequest("/auth/admin/mfa/enroll", {
        method: "POST",
        token: accessToken,
        body: JSON.stringify({ password })
      });
      setSetup(result.data);
      setCode("");
      setMessage("Add the secret to an authenticator app. Setup expires in 10 minutes.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  async function confirmEnrollment(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await apiRequest("/auth/admin/mfa/confirm", {
        method: "POST",
        token: accessToken,
        body: JSON.stringify({ password, code })
      });
      setEnabled(true);
      setSetup(null);
      setPassword("");
      setCode("");
      setMessage("Administrator MFA is enabled. Wait for your authenticator to rotate to a new code, then sign in again.");
      await logout().catch(() => null);
      router.replace("/login");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6">
      <h2 className="text-xl font-bold text-slate-900">Administrator sign-in security</h2>
      <p className="mt-2 text-sm text-slate-600">Use a time-based authenticator code as a second factor after your password.</p>
      {enabled ? (
        <p className="mt-4 rounded-xl bg-emerald-50 p-4 text-sm font-medium text-emerald-800" role="status">
          Authenticator-based MFA is enabled for future administrator sign-ins.
        </p>
      ) : (
        <>
          {!setup ? (
            <form onSubmit={beginEnrollment} className="mt-4 space-y-3">
              <label htmlFor="admin-mfa-password" className="block text-sm font-medium text-slate-700">Confirm your current password</label>
              <input id="admin-mfa-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} required autoComplete="current-password" className="w-full max-w-md rounded-xl border border-slate-300 px-4 py-3" />
              <button disabled={busy} className="rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">
                {busy ? "Preparing…" : "Set up authenticator"}
              </button>
            </form>
          ) : (
            <form onSubmit={confirmEnrollment} className="mt-4 space-y-4">
              <div className="rounded-xl bg-slate-50 p-4">
                <p className="text-sm font-semibold text-slate-900">Add this secret manually in your authenticator app</p>
                <code className="mt-2 block break-all text-sm text-indigo-700">{setup.secret}</code>
                <p className="mt-3 text-xs text-slate-500">Provisioning URI (for authenticator apps that support URI import)</p>
                <code className="mt-1 block break-all text-xs text-slate-600">{setup.provisioningUri}</code>
                <p className="mt-3 text-xs text-amber-800">Keep this setup secret private. It is shown only during enrollment and expires at {new Date(setup.expiresAt).toLocaleTimeString()}.</p>
              </div>
              <div>
                <label htmlFor="admin-mfa-confirm-password" className="mb-2 block text-sm font-medium text-slate-700">Confirm your password again</label>
                <input id="admin-mfa-confirm-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} required autoComplete="current-password" className="w-full max-w-md rounded-xl border border-slate-300 px-4 py-3" />
              </div>
              <div>
                <label htmlFor="admin-mfa-code" className="mb-2 block text-sm font-medium text-slate-700">6-digit authenticator code</label>
                <input id="admin-mfa-code" type="text" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} required autoComplete="one-time-code" className="w-full max-w-md rounded-xl border border-slate-300 px-4 py-3 tracking-[0.35em]" />
              </div>
              <div className="flex flex-wrap gap-3">
                <button disabled={busy || code.length !== 6} className="rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">{busy ? "Verifying…" : "Enable MFA"}</button>
                <button type="button" onClick={() => { setSetup(null); setCode(""); setPassword(""); }} className="rounded-xl border border-slate-300 px-4 py-3 text-sm font-semibold text-slate-700">Cancel setup</button>
              </div>
            </form>
          )}
        </>
      )}
      {message && <p className="mt-4 text-sm text-emerald-700" role="status">{message}</p>}
      {error && <p className="mt-4 text-sm text-red-700" role="alert">{error}</p>}
      <p className="mt-4 text-xs leading-5 text-slate-500">Recovery codes are not currently provided. If the authenticator device is lost, use the documented trusted-operator recovery procedure before enabling MFA again.</p>
    </section>
  );
}
