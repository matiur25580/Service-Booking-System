"use client";

import { useState } from "react";
import { apiRequest } from "../../lib/api";

export default function BookingReviewForm({ bookingId, token }) {
  const [rating, setRating] = useState("5");
  const [comment, setComment] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await apiRequest("/reviews", {
        method: "POST",
        token,
        body: JSON.stringify({ bookingId, rating: Number(rating), comment })
      });
      setDone(true);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  if (done) return <p className="mt-4 text-sm font-medium text-emerald-700">Review submitted. Thank you!</p>;

  return (
    <form onSubmit={submit} className="mt-5 rounded-xl bg-slate-50 p-4">
      <h3 className="font-semibold text-slate-900">Rate this service</h3>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <label className="text-sm text-slate-600" htmlFor={`rating-${bookingId}`}>Rating</label>
        <select id={`rating-${bookingId}`} value={rating} onChange={(event) => setRating(event.target.value)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
          {[5, 4, 3, 2, 1].map((value) => <option key={value} value={value}>{value} / 5</option>)}
        </select>
      </div>
      <textarea value={comment} onChange={(event) => setComment(event.target.value)} maxLength={1000} rows={3} placeholder="Share your experience (optional)" className="mt-3 w-full rounded-lg border border-slate-300 bg-white p-3 text-sm" />
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
      <button disabled={saving} className="mt-3 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{saving ? "Submitting…" : "Submit review"}</button>
    </form>
  );
}
