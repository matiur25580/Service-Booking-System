"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../../../components/auth/AuthProvider";
import { apiRequest } from "../../../lib/api";

const initialForm = {
  legalName: "",
  businessName: "",
  businessType: "individual",
  serviceRegion: "",
  credentialType: "trade_license",
  issuingAuthority: "",
  referenceCode: "",
  expiresAt: ""
};

export default function ProviderVerificationPage() {
  const router = useRouter();
  const { user, accessToken, status } = useAuth();
  const [verification, setVerification] = useState(null);
  const [form, setForm] = useState(initialForm);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [documentFile, setDocumentFile] = useState(null);

  async function loadVerification() {
    const result = await apiRequest("/provider-verification/mine", { token: accessToken });
    setVerification(result.data);
    const record = result.data.verification;
    if (record) {
      setForm({
        legalName: record.legalName || "",
        businessName: record.businessName || "",
        businessType: record.businessType || "individual",
        serviceRegion: record.serviceRegion || "",
        credentialType: record.credentials?.[0]?.type || "trade_license",
        issuingAuthority: record.credentials?.[0]?.issuingAuthority || "",
        referenceCode: record.credentials?.[0]?.referenceCode || "",
        expiresAt: record.credentials?.[0]?.expiresAt ? new Date(record.credentials[0].expiresAt).toISOString().slice(0, 10) : ""
      });
    }
  }

  useEffect(() => {
    if (status === "unauthenticated") router.replace("/login");
    if (status === "authenticated" && user?.role !== "provider") router.replace("/account");
  }, [status, user, router]);

  useEffect(() => {
    if (status !== "authenticated" || user?.role !== "provider" || !accessToken) return;
    let active = true;
    apiRequest("/provider-verification/mine", { token: accessToken })
      .then((result) => {
        if (!active) return;
        setVerification(result.data);
        const record = result.data.verification;
        if (record) setForm({
          legalName: record.legalName || "",
          businessName: record.businessName || "",
          businessType: record.businessType || "individual",
          serviceRegion: record.serviceRegion || "",
          credentialType: record.credentials?.[0]?.type || "trade_license",
          issuingAuthority: record.credentials?.[0]?.issuingAuthority || "",
          referenceCode: record.credentials?.[0]?.referenceCode || "",
          expiresAt: record.credentials?.[0]?.expiresAt ? new Date(record.credentials[0].expiresAt).toISOString().slice(0, 10) : ""
        });
      })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [status, user, accessToken]);

  async function submit(event) {
    event.preventDefault();
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await apiRequest("/provider-verification", {
        method: "PUT",
        token: accessToken,
        body: JSON.stringify({
          legalName: form.legalName,
          ...(form.businessName ? { businessName: form.businessName } : {}),
          businessType: form.businessType,
          serviceRegion: form.serviceRegion,
          credentials: [{
            type: form.credentialType,
            issuingAuthority: form.issuingAuthority,
            ...(form.referenceCode ? { referenceCode: form.referenceCode } : {}),
            ...(form.expiresAt ? { expiresAt: new Date(form.expiresAt + "T23:59:59.000Z").toISOString() } : {})
          }]
        })
      });
      setMessage(result.message || "Verification submitted.");
      await loadVerification();
    } catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  }

  async function uploadDocument(event) {
    event.preventDefault();
    if (!documentFile) return;
    if (documentFile.size > 8 * 1024 * 1024) { setError("Document must be 8 MB or smaller."); return; }
    const body = new FormData();
    body.append("document", documentFile);
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await apiRequest("/provider-verification/documents", { method: "POST", token: accessToken, body });
      setMessage(result.message || "Document uploaded securely.");
      setDocumentFile(null);
      await loadVerification();
    } catch (requestError) { setError(requestError.message); }
    finally { setBusy(false); }
  }
  if (status !== "authenticated" || user?.role !== "provider" || loading) {
    return <main className="mx-auto max-w-3xl px-5 py-16 text-slate-600">Loading verification workspace…</main>;
  }

  const currentStatus = verification?.verification?.effectiveStatus || verification?.status || "not_submitted";
  const canSubmit = currentStatus !== "pending" && !(currentStatus === "approved" && verification?.isVerified);

  return (
    <main className="min-h-screen bg-slate-50 px-5 py-12">
      <section className="mx-auto max-w-3xl">
        <Link href="/provider" className="text-sm font-semibold text-indigo-600">← Provider workspace</Link>
        <h1 className="mt-5 text-3xl font-bold text-slate-900">Provider verification</h1>
        <p className="mt-2 text-slate-600">Submit your business and professional credential details for an administrator to review.</p>
        {error && <p role="alert" className="mt-5 rounded-lg bg-red-50 p-4 text-sm text-red-700">{error}</p>}
        {message && <p role="status" className="mt-5 rounded-lg bg-emerald-50 p-4 text-sm text-emerald-700">{message}</p>}
        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-slate-900">Current status</h2>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold capitalize text-slate-700">{currentStatus.replaceAll("_", " ")}</span>
          </div>
          {verification?.verification?.reviewNote && <p className="mt-3 text-sm text-slate-600">Admin note: {verification.verification.reviewNote}</p>}
          {verification?.verification?.validUntil && <p className="mt-2 text-sm text-slate-600">Valid until: {new Date(verification.verification.validUntil).toLocaleDateString()}</p>}
          {verification?.isVerified && <p className="mt-3 text-sm font-semibold text-emerald-700">Your provider profile is currently verified.</p>}
        </section>
        {verification?.verification && <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-xl font-bold text-slate-900">Verification evidence</h2>
          <p className="mt-2 text-sm text-slate-500">PDF, JPEG, or PNG · maximum 8 MB each · up to five documents. Files are scanned before private storage. Only authorized administrators can review them.</p>
          <div className="mt-4 space-y-2">{(verification.verification.documents || []).map((document) => <div key={document._id} className="flex items-center justify-between rounded-lg bg-slate-50 p-3 text-sm"><div><p className="font-medium text-slate-900">{document.originalName}</p><p className="text-slate-500">{document.mimeType} · {(document.size / 1024).toFixed(0)} KB · {document.scanStatus}</p></div><span className="text-xs text-slate-500">{new Date(document.uploadedAt).toLocaleDateString()}</span></div>)}</div>
          {currentStatus === "pending" && (verification.verification.documents || []).length < 5 && <form onSubmit={uploadDocument} className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end">
            <label className="grid flex-1 gap-1 text-sm font-medium text-slate-700">Add evidence document<input type="file" required accept="application/pdf,image/jpeg,image/png" onChange={(event) => setDocumentFile(event.target.files?.[0] || null)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" /></label>
            <button disabled={busy || !documentFile} className="rounded-lg bg-slate-900 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Uploading…" : "Upload securely"}</button>
          </form>}
        </section>}
        <section className="mt-6 rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-xl font-bold text-slate-900">Business and credential details</h2>
          <p className="mt-2 text-sm text-slate-500">Enter accurate details that an administrator can check against the issuing authority. Do not enter passwords, bank details, or full government identity numbers. Uploads are accepted only after private storage and malware scanning have been configured by the platform.</p>
          <form onSubmit={submit} className="mt-5 grid gap-4 sm:grid-cols-2">
            <label className="grid gap-1 text-sm font-medium text-slate-700">Legal name<input required minLength={2} maxLength={120} value={form.legalName} onChange={(e) => setForm({ ...form, legalName: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" /></label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">Business name (optional)<input maxLength={120} value={form.businessName} onChange={(e) => setForm({ ...form, businessName: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" /></label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">Business type<select value={form.businessType} onChange={(e) => setForm({ ...form, businessType: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2"><option value="individual">Individual</option><option value="sole_proprietorship">Sole proprietorship</option><option value="partnership">Partnership</option><option value="company">Company</option></select></label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">Service region<input required minLength={2} maxLength={160} value={form.serviceRegion} onChange={(e) => setForm({ ...form, serviceRegion: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" placeholder="City, district, state" /></label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">Credential type<select value={form.credentialType} onChange={(e) => setForm({ ...form, credentialType: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2"><option value="trade_license">Trade license</option><option value="professional_license">Professional license</option><option value="tax_registration">Tax registration</option><option value="insurance">Insurance</option><option value="other">Other</option></select></label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">Issuing authority<input required minLength={2} maxLength={120} value={form.issuingAuthority} onChange={(e) => setForm({ ...form, issuingAuthority: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" /></label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">Public registry reference (optional)<input maxLength={80} value={form.referenceCode} onChange={(e) => setForm({ ...form, referenceCode: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" /></label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">Credential expiry (optional)<input type="date" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" /></label>
            <div className="sm:col-span-2"><button disabled={busy || !canSubmit} className="rounded-lg bg-indigo-600 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Submitting…" : "Submit for verification"}</button>{!canSubmit && <p className="mt-2 text-xs text-slate-500">Your request is pending or your current verification is still valid.</p>}</div>
          </form>
        </section>
      </section>
    </main>
  );
}
