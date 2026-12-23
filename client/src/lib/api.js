const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";
const REFRESH_LOCK_NAME = "service-booking-auth-refresh";
const SESSION_CHANNEL_NAME = "service-booking-auth-session";

const NO_REFRESH_PATHS = new Set([
  "/auth/login",
  "/auth/register",
  "/auth/refresh",
  "/auth/logout",
  "/auth/admin/mfa/verify"
]);

let currentSession = null;
let refreshPromise = null;
let bootstrapPromise = null;
let bootstrapAttempted = false;
let sessionChannel = null;
const sessionListeners = new Set();

function ensureSessionChannel() {
  if (typeof BroadcastChannel === "undefined") return null;
  if (!sessionChannel) {
    sessionChannel = new BroadcastChannel(SESSION_CHANNEL_NAME);
    sessionChannel.onmessage = ({ data }) => {
      if (data?.type !== "session") return;
      currentSession = data.session?.accessToken && data.session?.user ? data.session : null;
      sessionListeners.forEach((listener) => listener(currentSession));
    };
  }
  return sessionChannel;
}

function publishSession(session) {
  ensureSessionChannel()?.postMessage({ type: "session", session });
}

export function setApiSession(session) {
  currentSession = session?.accessToken && session?.user ? session : null;
  sessionListeners.forEach((listener) => listener(currentSession));
  publishSession(currentSession);
}

export function subscribeToApiSession(listener) {
  ensureSessionChannel();
  sessionListeners.add(listener);
  // Do not publish the initial null value: AuthProvider must stay in its
  // loading state until the cookie-backed bootstrap refresh has completed.
  if (currentSession) listener(currentSession);
  return () => sessionListeners.delete(listener);
}

async function performRefresh(observedToken) {
  // Another tab may have refreshed while this tab was waiting for the lock.
  if (currentSession?.accessToken && currentSession.accessToken !== observedToken) {
    return currentSession;
  }

  try {
    const response = await fetch(`${API_URL}/api/v1/auth/refresh`, {
      method: "POST",
      credentials: "include"
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || !payload.data?.accessToken || !payload.data?.user) {
      setApiSession(null);
      return null;
    }
    setApiSession(payload.data);
    return payload.data;
  } catch {
    setApiSession(null);
    return null;
  }
}

// Refreshes are single-flight within a tab and coordinated across tabs with
// the Web Locks API. BroadcastChannel shares the newly issued short-lived
// access token so waiting tabs do not rotate the same HttpOnly cookie again.
export function refreshAccessSession({ force = false, observedToken } = {}) {
  if (!force) {
    if (currentSession?.accessToken) return Promise.resolve(currentSession);
    if (bootstrapPromise) return bootstrapPromise;
    // React Strict Mode may mount the provider effects twice in development.
    // A failed cookie bootstrap must not rotate the same refresh cookie twice.
    if (bootstrapAttempted) return Promise.resolve(null);
    bootstrapAttempted = true;
  }

  if (refreshPromise) return refreshPromise;

  const tokenAtRefreshRequest = observedToken ?? currentSession?.accessToken ?? null;
  const refresh = () => {
    if (typeof navigator !== "undefined" && navigator.locks?.request) {
      return navigator.locks.request(REFRESH_LOCK_NAME, () => performRefresh(tokenAtRefreshRequest));
    }
    return performRefresh(tokenAtRefreshRequest);
  };

  const pendingRefresh = refresh().finally(() => {
    if (refreshPromise === pendingRefresh) refreshPromise = null;
    if (bootstrapPromise === pendingRefresh) bootstrapPromise = null;
  });
  refreshPromise = pendingRefresh;
  if (!force) bootstrapPromise = pendingRefresh;
  return pendingRefresh;
}

export async function apiRequest(path, { token, headers, ...options } = {}) {
  const requestToken = NO_REFRESH_PATHS.has(path) ? null : (currentSession?.accessToken || token);

  const send = (accessToken) => fetch(`${API_URL}/api/v1${path}`, {
    ...options,
    credentials: "include",
    headers: {
      ...(options.body && !(typeof FormData !== "undefined" && options.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...headers
    }
  });

  let response = await send(requestToken);
  if (response.status === 401 && requestToken && !NO_REFRESH_PATHS.has(path)) {
    const refreshedSession = await refreshAccessSession({ force: true, observedToken: requestToken });
    if (refreshedSession?.accessToken) {
      response = await send(refreshedSession.accessToken);
    }
  }

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.message || "The request could not be completed.");
    error.status = response.status;
    throw error;
  }
  return payload;
}
