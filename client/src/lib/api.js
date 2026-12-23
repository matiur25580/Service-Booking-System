const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5000";

const NO_REFRESH_PATHS = new Set([
  "/auth/login",
  "/auth/register",
  "/auth/refresh",
  "/auth/logout",
  "/auth/admin/mfa/verify"
]);

let currentSession = null;
let refreshPromise = null;
const sessionListeners = new Set();

export function setApiSession(session) {
  currentSession = session?.accessToken && session?.user ? session : null;
  sessionListeners.forEach((listener) => listener(currentSession));
}

export function subscribeToApiSession(listener) {
  sessionListeners.add(listener);
  listener(currentSession);
  return () => sessionListeners.delete(listener);
}

// All callers in this browser tab share one refresh request. This prevents a
// burst of simultaneous 401 responses from rotating the same HttpOnly cookie.
export function refreshAccessSession() {
  if (!refreshPromise) {
    refreshPromise = (async () => {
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
    })().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

export async function apiRequest(path, { token, headers, ...options } = {}) {
  const isPublicAuthRequest = NO_REFRESH_PATHS.has(path);
  const requestToken = isPublicAuthRequest ? null : (currentSession?.accessToken || token);

  const send = (accessToken) => fetch(`${API_URL}/api/v1${path}`, {
    ...options,
    credentials: "include",
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...headers
    }
  });

  let response = await send(requestToken);
  if (response.status === 401 && requestToken && !NO_REFRESH_PATHS.has(path)) {
    const refreshedSession = await refreshAccessSession();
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
