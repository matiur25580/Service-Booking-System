"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../../../components/auth/AuthProvider";
import { apiRequest } from "../../../lib/api";

export default function AdminProviderVerificationsPage() {
  const router = useRouter();
  const { user, accessToken, status } = useAuth();
  const [records, setRecords] = useState([]);
  const [filter, setFilter] = useState("pending");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busyId, setBusyId] = useState("");

  async function load() {
    const result = await apiRequest(`/admin/provider-verifications?status=${filter}&limit=50`, { token: accessToken });
    setRecords(result.data.verifications || []);
  }

  useEffect(() => {
    if (status === "unauthenticated") router.replace("/login");
    if (status === "authenticated" && user?.role !== "admin") router.replace("/account");
  }, [status, user, router]);

  useEffect(() => {
    if (status !== "authenticated" || user?.role !== "admin" || !accessToken) return;
    let active = true;
    apiRequest(`/admin/provider-verifications?status=${filter}&limit=50`, { token: accessToken })
      .then((result) => { if (active) setRecords(result.data.verifications || []); })
      .catch((requestError) => { if (active) setError(requestError.message); });
    return () => { active = false; };
  }, [status, user, accessToken, filter]);

  async function openDocument(record, document) {
    const previewWindow = window.open("about:blank", "_blank");
    if (previewWindow) previewWindow.opener = null;
    setBusyId(record._id); setError("");
    try {
      const result = await apiRequest(`/admin/provider-verifications/${record._id}/documents/${document._id}/access`, { token: accessToken });
      if (previewWindow) previewWindow.location.href = result.data.url;
      else setError("Your browser blocked the preview window. Allow pop-ups and try again.");
    } catch (requestError) {
      previewWindow?.close();
      setError(requestError.message);
    } finally { setBusyId(""); }
  }
  async function review(record, decision) {
    let note = "";
    let validUntil;
    if (decision === "reject") {
      note = window.prompt("Provide a clear reason for rejection (at least 5 characters):") || "";
      if (note.trim().length < 5) return;
    } else {
      const oneYear = Date.now() + 365 * 86400000;
      const credentialExpiries = record.credentials.map((item) => item.expiresAt).filter(Boolean).map((item) => new Date(item).getTime());
      const defaultValidity = credentialExpiries.length ? Math.min(oneYear, ...credentialExpiries) : oneYear;
      const defaultDate = new Date(defaultValidity).toISOString().slice(0, 10);
      const date = window.prompt("Verification valid until (YYYY-MM-DD):", defaultDate);
      if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
      validUntil = new Date(date + "T23:59:59.000Z").toISOString();
    }
    setBusyId(record._id); setError(""); setMessage("");
    try {
      const result = await apiRequest(`/admin/provider-verifications/${record._id}/review`, {
        method: "PATCH", token: accessToken,
        body: JSON.stringify({ decision, ...(note ? { note } : {}), ...(validUntil ? { validUntil } : {}) })
      });
      setMessage(result.message || "Verification decision saved.");
      await load();
    } catch (requestError) { setError(requestError.message); }
    finally { setBusyId(""); }
  }

  if (status !== "authenticated" || user?.role !== "admin") {
    return <main className="px-6 py-16 text-slate-600">Checking admin access…</main>;
  }

  return (
    <main className="min-h-screen bg-slate-50 px-5 py-12">
      <section className="mx-auto max-w-5xl">
        <Link href="/admin" className="text-sm font-semibold text-indigo-600">← Admin dashboard</Link>
        <h1 className="mt-5 text-3xl font-bold text-slate-900">Provider trust review</h1>
        <p className="mt-2 text-slate-600">Review provider business and credential details. Verify claims against the relevant issuing authority before approving.</p>
        {error && <p role="alert" className="mt-5 rounded-lg bg-red-50 p-4 text-sm text-red-700">{error}</p>}
        {message && <p role="status" className="mt-5 rounded-lg bg-emerald-50 p-4 text-sm text-emerald-700">{message}</p>}
        <div className="mt-6 flex flex-wrap gap-2">
          {["pending", "approved", "rejected", "expired"].map((value) => <button key={value} onClick={() => setFilter(value)} className={`rounded-lg px-4 py-2 text-sm font-semibold capitalize ${filter === value ? "bg-indigo-600 text-white" : "border border-slate-300 bg-white text-slate-700"}`}>{value.replaceAll("_", " ")}</button>)}
        </div>
        <div className="mt-5 space-y-4">
          {records.map((record) => (
            <article key={record._id} className="rounded-2xl border border-slate-200 bg-white p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><h2 className="text-lg font-bold text-slate-900">{record.businessName || record.legalName}</h2><p className="mt-1 text-sm text-slate-500">{record.provider?.name} · {record.provider?.email}</p></div>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold capitalize text-slate-700">{record.effectiveStatus}</span>
              </div>
              <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                <div><dt className="text-slate-500">Legal name</dt><dd className="font-medium text-slate-900">{record.legalName}</dd></div>
                <div><dt className="text-slate-500">Business type</dt><dd className="font-medium capitalize text-slate-900">{record.businessType.replaceAll("_", " ")}</dd></div>
                <div><dt className="text-slate-500">Service region</dt><dd className="font-medium text-slate-900">{record.serviceRegion}</dd></div>
                <div><dt className="text-slate-500">Submitted</dt><dd className="font-medium text-slate-900">{new Date(record.submittedAt).toLocaleString()}</dd></div>
              </dl>
              <h3 className="mt-5 text-sm font-bold text-slate-900">Credentials</h3>
              <div className="mt-2 space-y-2">
                {record.credentials.map((credential, index) => <div key={index} className="rounded-lg bg-slate-50 p-3 text-sm"><p className="font-semibold capitalize text-slate-900">{credential.type.replaceAll("_", " ")}</p><p className="mt-1 text-slate-600">Issuer: {credential.issuingAuthority}{credential.referenceCode ? ` · Reference: ${credential.referenceCode}` : ""}</p><p className="mt-1 text-slate-500">Expires: {credential.expiresAt ? new Date(credential.expiresAt).toLocaleDateString() : "Not provided"}</p></div>)}
              </div>
              <h3 className="mt-5 text-sm font-bold text-slate-900">Private evidence documents</h3>
              <div className="mt-2 space-y-2">{(record.documents || []).map((document) => <div key={document._id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 p-3 text-sm"><div><p className="font-semibold text-slate-900">{document.originalName}</p><p className="text-slate-500">{document.mimeType} · {(document.size / 1024).toFixed(0)} KB · malware scan: {document.scanStatus}</p></div><button type="button" disabled={Boolean(busyId) || document.scanStatus !== "clean"} onClick={() => openDocument(record, document)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-semibold text-slate-700 disabled:opacity-50">{busyId === record._id ? "Opening…" : "Secure preview"}</button></div>)}</div>
              {record.status === "pending" && (record.documents || []).filter((document) => document.scanStatus === "clean").length === 0 && <p className="mt-3 text-sm text-amber-700">Approval is blocked until at least one clean evidence document is uploaded.</p>}
              {record.reviewNote && <p className="mt-3 text-sm text-slate-600">Previous review note: {record.reviewNote}</p>}
              {record.status === "pending" && <div className="mt-5 flex flex-wrap gap-2"><button disabled={Boolean(busyId) || !(record.documents || []).some((document) => document.scanStatus === "clean")} onClick={() => review(record, "approve")} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busyId === record._id ? "Saving…" : "Approve verification"}</button><button disabled={Boolean(busyId)} onClick={() => review(record, "reject")} className="rounded-lg border border-red-300 px-4 py-2 text-sm font-semibold text-red-700 disabled:opacity-50">Reject</button></div>}
            </article>
          ))}
          {!records.length && <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">No provider verifications found in this queue.</p>}
        </div>
      </section>
    </main>
  );
}
