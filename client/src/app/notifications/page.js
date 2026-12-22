"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "../../components/auth/AuthProvider";
import { apiRequest } from "../../lib/api";

const formatDate = (value) => new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short"
}).format(new Date(value));

export default function NotificationsPage() {
  const router = useRouter();
  const { accessToken, status } = useAuth();
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [preferences, setPreferences] = useState({ realtimeBookingToasts: true });
  const [preferencesSaving, setPreferencesSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");

  const loadNotifications = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError("");
    try {
      const [inboxResult, preferenceResult] = await Promise.all([
        apiRequest("/notifications?limit=50", { token: accessToken }),
        apiRequest("/notifications/preferences", { token: accessToken })
      ]);
      setNotifications(inboxResult.data.notifications);
      setUnreadCount(inboxResult.data.unreadCount);
      setPreferences(preferenceResult.data.preferences);
    } catch (requestError) {
      setError(requestError.message || "Unable to load notifications.");
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    if (status === "unauthenticated") router.replace("/login");
    if (status === "authenticated") loadNotifications();
  }, [status, router, loadNotifications]);

  const updatePreferences = async (realtimeBookingToasts) => {
    setPreferencesSaving(true);
    setError("");
    try {
      const result = await apiRequest("/notifications/preferences", {
        method: "PATCH",
        token: accessToken,
        body: JSON.stringify({ realtimeBookingToasts })
      });
      setPreferences(result.data.preferences);
      window.dispatchEvent(new CustomEvent("notification-preferences-updated", {
        detail: result.data.preferences
      }));
      window.dispatchEvent(new CustomEvent("notification-preferences-updated", { detail: result.data.preferences }));
    } catch (requestError) {
      setError(requestError.message || "Unable to save notification preferences.");
    } finally {
      setPreferencesSaving(false);
    }
  };

  const markRead = async (notificationId) => {
    setBusyId(notificationId);
    try {
      await apiRequest("/notifications/" + notificationId + "/read", {
        method: "PATCH",
        token: accessToken
      });
      setNotifications((current) => current.map((item) =>
        item._id === notificationId && !item.readAt
          ? { ...item, readAt: new Date().toISOString() }
          : item
      ));
      setUnreadCount((count) => Math.max(0, count - 1));
    } catch (requestError) {
      setError(requestError.message || "Unable to update this notification.");
    } finally {
      setBusyId("");
    }
  };

  const markAllRead = async () => {
    setBusyId("all");
    try {
      await apiRequest("/notifications/read-all", { method: "PATCH", token: accessToken });
      const readAt = new Date().toISOString();
      setNotifications((current) => current.map((item) => ({ ...item, readAt: item.readAt || readAt })));
      setUnreadCount(0);
    } catch (requestError) {
      setError(requestError.message || "Unable to update notifications.");
    } finally {
      setBusyId("");
    }
  };

  if (status !== "authenticated") {
    return <main className="mx-auto max-w-4xl px-5 py-20 text-slate-600">Loading your notification inbox…</main>;
  }

  return (
    <main className="min-h-screen bg-slate-50 px-5 py-12">
      <section className="mx-auto max-w-4xl">
        <Link href="/account" className="text-sm font-semibold text-indigo-700 hover:text-indigo-900">← Back to account</Link>
        <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wider text-indigo-600">Your activity</p>
            <h1 className="mt-2 text-3xl font-bold text-slate-950">Notification inbox</h1>
            <p className="mt-2 text-slate-600">Booking updates stay here, even when you are offline.</p>
          </div>
          <div className="rounded-2xl border border-indigo-100 bg-white px-5 py-3 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Unread</p>
            <p className="text-2xl font-bold text-indigo-700">{unreadCount}</p>
          </div>
        </div>

        {error && <p role="alert" className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</p>}

        <section aria-labelledby="notification-preferences" className="mt-7 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="max-w-2xl">
              <h2 id="notification-preferences" className="font-semibold text-slate-900">Live booking pop-ups</h2>
              <p className="mt-1 text-sm leading-6 text-slate-600">Show short pop-up alerts while you are using the app. Your saved inbox history and booking updates are kept when this is turned off.</p>
            </div>
            <label className="inline-flex items-center gap-3 text-sm font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={preferences.realtimeBookingToasts}
                disabled={preferencesSaving || loading}
                onChange={(event) => updatePreferences(event.target.checked)}
                className="h-5 w-5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              {preferencesSaving ? "Saving…" : preferences.realtimeBookingToasts ? "On" : "Off"}
            </label>
          </div>
        </section>

        <div className="mt-8 flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-slate-900">Recent notifications</h2>
          <button
            type="button"
            onClick={markAllRead}
            disabled={unreadCount === 0 || busyId === "all"}
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busyId === "all" ? "Updating…" : "Mark all as read"}
          </button>
        </div>

        <div className="mt-4 space-y-3">
          {loading ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-8 text-slate-500">Loading notifications…</div>
          ) : notifications.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-xl text-indigo-700">✓</div>
              <h3 className="mt-4 font-semibold text-slate-900">You’re all caught up</h3>
              <p className="mt-1 text-sm text-slate-500">New booking activity will appear here.</p>
              <Link href="/account/bookings" className="mt-5 inline-flex rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700">View my bookings</Link>
            </div>
          ) : notifications.map((item) => (
            <article key={item._id} className={`rounded-2xl border bg-white p-5 shadow-sm ${item.readAt ? "border-slate-200" : "border-indigo-200 ring-1 ring-indigo-50"}`}>
              <div className="flex items-start gap-3">
                <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${item.readAt ? "bg-slate-300" : "bg-indigo-600"}`} aria-label={item.readAt ? "Read" : "Unread"} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold text-slate-900">{item.title}</h3>
                    <time className="text-xs text-slate-500" dateTime={item.createdAt}>{formatDate(item.createdAt)}</time>
                  </div>
                  <p className="mt-1 text-sm leading-6 text-slate-600">{item.message}</p>
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    <Link href="/account/bookings" className="text-sm font-semibold text-indigo-700 hover:text-indigo-900">View booking</Link>
                    {!item.readAt && (
                      <button
                        type="button"
                        onClick={() => markRead(item._id)}
                        disabled={busyId === item._id}
                        className="text-sm font-semibold text-slate-600 underline decoration-slate-300 underline-offset-4 hover:text-slate-900 disabled:opacity-50"
                      >
                        {busyId === item._id ? "Updating…" : "Mark as read"}
                      </button>
                    )}
                    <span className="text-xs capitalize text-slate-400">{item.type.replaceAll("_", " ")}</span>
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
