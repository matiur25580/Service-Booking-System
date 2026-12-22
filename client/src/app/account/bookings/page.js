"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../../../components/auth/AuthProvider";
import ProviderLocationShare from "../../../components/location/ProviderLocationShare";
import { apiRequest } from "../../../lib/api";
import BookingReviewForm from "../../../components/reviews/BookingReviewForm";

const ACTIVE_TRACKING = ["on_the_way", "in_progress"];

function loadRazorpayCheckout() {
  return new Promise((resolve) => {
    if (window.Razorpay) return resolve(true);
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export default function MyBookingsPage() {
  const router = useRouter();
  const { user, accessToken, status } = useAuth();
  const [bookings, setBookings] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [payingBookingId, setPayingBookingId] = useState(null);
  const [paymentError, setPaymentError] = useState("");
  const [rescheduleStartAt, setRescheduleStartAt] = useState("");
  const [rescheduleBusyId, setRescheduleBusyId] = useState(null);
  const [rescheduleFeedback, setRescheduleFeedback] = useState("");

  useEffect(() => {
    if (status === "unauthenticated") router.replace("/login");
  }, [status, router]);

  useEffect(() => {
    if (status !== "authenticated" || !accessToken) return;
    let active = true;
    apiRequest("/bookings/mine?limit=30", { token: accessToken })
      .then((result) => { if (active) setBookings(result.data.bookings || []); })
      .catch((requestError) => { if (active) setError(requestError.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [status, accessToken]);

  async function payForBooking(booking) {
    setPayingBookingId(booking._id);
    setPaymentError("");
    try {
      const checkoutLoaded = await loadRazorpayCheckout();
      if (!checkoutLoaded) throw new Error("Razorpay Checkout could not be loaded. Check your connection and try again.");

      const result = await apiRequest(`/payments/bookings/${booking._id}/order`, {
        method: "POST",
        token: accessToken
      });
      const { keyId, order } = result.data;

      await new Promise((resolve, reject) => {
        let paymentHandled = false;
        const checkout = new window.Razorpay({
          key: keyId,
          amount: order.amount,
          currency: order.currency,
          name: "Service Booking",
          description: booking.service?.title || "Service booking",
          order_id: order.id,
          prefill: {
            name: user?.name || "",
            email: user?.email || ""
          },
          notes: { bookingId: booking._id },
          theme: { color: "#4f46e5" },
          handler: async (response) => {
            paymentHandled = true;
            try {
              await apiRequest("/payments/verify", {
                method: "POST",
                token: accessToken,
                body: JSON.stringify(response)
              });
              resolve();
            } catch (error) {
              reject(error);
            }
          },
          modal: { ondismiss: () => { if (!paymentHandled) resolve(); } }
        });
        checkout.on("payment.failed", (response) => {
          paymentHandled = true;
          reject(new Error(response.error?.description || "Payment was not completed."));
        });
        checkout.open();
      });

      const refreshed = await apiRequest("/bookings/mine?limit=30", { token: accessToken });
      setBookings(refreshed.data.bookings || []);
    } catch (requestError) {
      setPaymentError(requestError.message);
    } finally {
      setPayingBookingId(null);
    }
  }


  async function refreshBookings() {
    const refreshed = await apiRequest("/bookings/mine?limit=30", { token: accessToken });
    setBookings(refreshed.data.bookings || []);
  }

  async function requestReschedule(booking) {
    if (!rescheduleStartAt) {
      setRescheduleFeedback("Choose a new appointment date and time first.");
      return;
    }
    setRescheduleBusyId(booking._id);
    setRescheduleFeedback("");
    try {
      await apiRequest(`/bookings/${booking._id}/reschedule`, {
        method: "POST",
        token: accessToken,
        body: JSON.stringify({ startAt: new Date(rescheduleStartAt).toISOString() })
      });
      setRescheduleFeedback("Your request was sent. The original appointment remains reserved until the provider responds.");
      setRescheduleStartAt("");
      await refreshBookings();
    } catch (requestError) {
      setRescheduleFeedback(requestError.message);
    } finally {
      setRescheduleBusyId(null);
    }
  }

  async function respondToReschedule(booking, decision) {
    setRescheduleBusyId(booking._id);
    setRescheduleFeedback("");
    try {
      await apiRequest(`/bookings/${booking._id}/reschedule`, {
        method: "PATCH",
        token: accessToken,
        body: JSON.stringify({ decision })
      });
      setRescheduleFeedback(decision === "approve" ? "New appointment time confirmed." : "Reschedule request declined.");
      await refreshBookings();
    } catch (requestError) {
      setRescheduleFeedback(requestError.message);
    } finally {
      setRescheduleBusyId(null);
    }
  }

  async function withdrawReschedule(booking) {
    setRescheduleBusyId(booking._id);
    setRescheduleFeedback("");
    try {
      await apiRequest(`/bookings/${booking._id}/reschedule`, {
        method: "DELETE",
        token: accessToken
      });
      setRescheduleFeedback("Reschedule request withdrawn.");
      await refreshBookings();
    } catch (requestError) {
      setRescheduleFeedback(requestError.message);
    } finally {
      setRescheduleBusyId(null);
    }
  }

  function toLocalDateTimeInput(date) {
    const value = new Date(date);
    return new Date(value.getTime() - value.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  }
\n  if (status !== "authenticated" || loading) {
    return <main className="mx-auto max-w-4xl px-5 py-16 text-slate-600">Loading bookings…</main>;
  }

  return (
    <main className="min-h-screen bg-slate-50 px-5 py-12">
      <section className="mx-auto max-w-4xl">
        <Link href="/account" className="text-sm font-semibold text-indigo-600">← My account</Link>
        <h1 className="mt-5 text-3xl font-bold text-slate-900">My bookings</h1>
        <p className="mt-2 text-slate-600">Review your booking history and track active services.</p>
        {error && <p role="alert" className="mt-5 rounded-lg bg-red-50 p-4 text-sm text-red-700">{error}</p>}
        {paymentError && <p role="alert" className="mt-5 rounded-lg bg-red-50 p-4 text-sm text-red-700">{paymentError}</p>}\n        {rescheduleFeedback && <p role="status" className="mt-5 rounded-lg bg-indigo-50 p-4 text-sm text-indigo-700">{rescheduleFeedback}</p>}
        {!bookings.length && !error && <p className="mt-8 rounded-xl border border-slate-200 bg-white p-6 text-slate-600">No bookings yet.</p>}
        <div className="mt-8 space-y-4">
          {bookings.map((booking) => (
            <article key={booking._id} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">{booking.service?.title || "Service booking"}</h2>
                  <p className="mt-1 text-sm text-slate-500">
                    {user.role === "customer" ? `Provider: ${booking.provider?.name || "Provider"}` : `Customer: ${booking.customer?.name || "Customer"}`}
                  </p>
                </div>
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold capitalize text-slate-700">{booking.status?.replaceAll("_", " ")}</span>
              </div>
              <p className="mt-4 text-sm text-slate-600">{new Date(booking.startAt).toLocaleString()}</p>
              <p className="mt-1 text-sm font-semibold text-slate-900">{booking.currency} {booking.priceAmount}</p>
              {user.role === "customer" && (
                <div className="mt-4 flex flex-wrap items-center gap-3">
                  {booking.payment?.status === "captured" && (
                    <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">Payment captured</span>
                  )}
                  {booking.payment?.status === "refunded" && (
                    <span className="rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-700">Full refund processed</span>
                  )}
                  {booking.payment?.status === "refund_pending" && (
                    <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700">Full refund processing</span>
                  )}
                  {booking.payment?.status === "authorized" && (
                    <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700">Payment authorised — awaiting capture</span>
                  )}
                  {booking.payment?.status === "order_creation_unknown" && (
                    <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700">Payment order needs support reconciliation</span>
                  )}
                  {["pending", "confirmed"].includes(booking.status)
                    && !["captured", "authorized", "refund_pending", "refunded", "order_creation_unknown"].includes(booking.payment?.status)
                    && (
                      <button
                        type="button"
                        disabled={payingBookingId === booking._id}
                        onClick={() => payForBooking(booking)}
                        className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                      >
                        {payingBookingId === booking._id ? "Opening secure checkout…" : "Pay securely"}
                      </button>
                    )}
                </div>
              )}
              {booking.rescheduleRequest?.status === "pending" && (
                <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
                  <p className="text-sm font-semibold text-amber-900">Reschedule requested</p>
                  <p className="mt-1 text-sm text-amber-800">
                    Requested time: {new Date(booking.rescheduleRequest.requestedStartAt).toLocaleString()}
                  </p>
                  <p className="mt-1 text-xs text-amber-700">The original appointment remains reserved until this request is approved.</p>
                  {user.role === "provider" && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button type="button" disabled={rescheduleBusyId === booking._id} onClick={() => respondToReschedule(booking, "approve")} className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-60">
                        {rescheduleBusyId === booking._id ? "Saving…" : "Approve new time"}
                      </button>
                      <button type="button" disabled={rescheduleBusyId === booking._id} onClick={() => respondToReschedule(booking, "reject")} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-60">
                        Decline
                      </button>
                    </div>
                  )}
                  {user.role === "customer" && (
                    <button type="button" disabled={rescheduleBusyId === booking._id} onClick={() => withdrawReschedule(booking)} className="mt-3 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-60">
                      Withdraw request
                    </button>
                  )}
                </div>
              )}
              {user.role === "customer" && booking.status === "confirmed"
                && booking.startAt && new Date(booking.startAt).getTime() > Date.now() + 12 * 60 * 60 * 1000
                && booking.rescheduleRequest?.status !== "pending" && (
                  <div className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                    <label htmlFor={`reschedule-${booking._id}`} className="block text-sm font-semibold text-slate-800">Need a different appointment time?</label>
                    <div className="mt-2 flex flex-wrap items-end gap-3">
                      <input
                        id={`reschedule-${booking._id}`}
                        type="datetime-local"
                        min={toLocalDateTimeInput(Date.now() + 12 * 60 * 60 * 1000)}
                        value={rescheduleStartAt}
                        onChange={(event) => setRescheduleStartAt(event.target.value)}
                        className="min-h-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                      <button type="button" disabled={rescheduleBusyId === booking._id || !rescheduleStartAt} onClick={() => requestReschedule(booking)} className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">
                        {rescheduleBusyId === booking._id ? "Sending…" : "Request new time"}
                      </button>
                    </div>
                    <p className="mt-2 text-xs text-slate-500">Requests must be made at least 12 hours before the appointment. Your provider must approve the change.</p>
                  </div>
                )}
              {booking.rescheduleHistory?.length > 0 && (
                <details className="mt-3 text-sm text-slate-600">
                  <summary className="cursor-pointer font-semibold">Reschedule history ({booking.rescheduleHistory.length})</summary>
                  <ul className="mt-2 space-y-1">
                    {booking.rescheduleHistory.map((entry, index) => (
                      <li key={`${booking._id}-reschedule-${index}`}>
                        {entry.decision}: {new Date(entry.fromStartAt).toLocaleString()} → {new Date(entry.toStartAt).toLocaleString()}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
              {user.role === "customer" && ACTIVE_TRACKING.includes(booking.status) && (
                <Link href={`/bookings/${booking._id}/track`} className="mt-4 inline-flex rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">Track provider</Link>
              )}
              {user.role === "provider" && ACTIVE_TRACKING.includes(booking.status) && (
                <ProviderLocationShare bookingId={booking._id} />
              )}
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
