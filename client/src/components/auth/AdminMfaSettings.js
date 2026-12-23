"use client";

import { useState } from "react";
import { apiRequest } from "../../lib/api";

export default function AdminMfaSettings({ user, accessToken }) {
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState([]);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function rotateRecoveryCodes(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await apiRequest("/auth/admin/mfa/recovery-codes/rotate", {
        method: "POST",
        token: accessToken,
        body: JSON.stringify({ password, code })
      });
      setRecoveryCodes(result.data.recoveryCodes || []);
      setPassword("");
      setCode("");
      setMessage("New recovery codes generated. Every previous recovery code has been invalidated.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-6">
      <h2 className="text-xl font-bold text-slate-900">Administrator sign-in security</h2>
      <p className="mt-2 text-sm text-slate-600">Authenticator-based MFA is mandatory for administrator accounts. Recovery codes provide one-time access if your authenticator device is temporarily unavailable.</p>
      {user?.adminMfaEnabled ? (
        <p className="mt-4 rounded-xl bg-emerald-50 p-4 text-sm font-medium text-emerald-800" role="status">
          Multi-factor authentication is enabled for this administrator account.
        </p>
      ) : (
        <p className="mt-4 rounded-xl bg-amber-50 p-4 text-sm text-amber-900" role="alert">
          MFA is not enrolled. Sign out and sign in again to complete the mandatory setup before accessing administrator features.
        </p>
      )}
      <form onSubmit={rotateRecoveryCodes} className="mt-5 max-w-md space-y-3">
        <h3 className="font-semibold text-slate-900">Rotate recovery codes</h3>
        <p className="text-xs text-slate-500">This invalidates every previously issued recovery code. Confirm your password and a fresh authenticator code.</p>
        <label htmlFor="admin-recovery-password" className="block text-sm font-medium text-slate-700">Current password</label>
        <input id="admin-recovery-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} required autoComplete="current-password" className="w-full rounded-xl border border-slate-300 px-4 py-3" />
        <label htmlFor="admin-recovery-totp" className="block text-sm font-medium text-slate-700">Current 6-digit authenticator code</label>
        <input id="admin-recovery-totp" type="text" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} required autoComplete="one-time-code" className="w-full rounded-xl border border-slate-300 px-4 py-3 tracking-[0.35em]" />
        <button disabled={busy || code.length !== 6 || !user?.adminMfaEnabled} className="rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white disabled:opacity-60">
          {busy ? "Generating…" : "Generate new recovery codes"}
        </button>
      </form>
      {recoveryCodes.length > 0 && (
        <div className="mt-5 rounded-xl border border-amber-300 bg-amber-50 p-4">
          <h3 className="font-bold text-amber-950">Save these codes now</h3>
          <p className="mt-1 text-sm text-amber-900">They are displayed only in this response. Store them privately and offline.</p>
          <ul className="mt-3 grid grid-cols-2 gap-2 font-mono text-sm text-slate-900">
            {recoveryCodes.map((value) => <li key={value}>{value}</li>)}
          </ul>
        </div>
      )}
      {message && <p className="mt-4 text-sm text-emerald-700" role="status">{message}</p>}
      {error && <p className="mt-4 text-sm text-red-700" role="alert">{error}</p>}
    </section>
  );
}
