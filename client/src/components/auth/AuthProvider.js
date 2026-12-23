"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { apiRequest, refreshAccessSession, setApiSession, subscribeToApiSession } from "../../lib/api";
import { setRealtimeAccessToken } from "../../lib/realtime-session";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [accessToken, setAccessToken] = useState(null);
  const [status, setStatus] = useState("loading");

  const applySession = useCallback((session) => {
    setUser(session.user);
    setAccessToken(session.accessToken);
    setApiSession(session);
    setRealtimeAccessToken(session.accessToken);
    setStatus("authenticated");
  }, []);

  const clearSession = useCallback(() => {
    setUser(null);
    setAccessToken(null);
    setApiSession(null);
    setRealtimeAccessToken(null);
    setStatus("unauthenticated");
  }, []);

  const refreshSession = useCallback(async () => {
    const session = await refreshAccessSession();
    if (session) {
      applySession(session);
      return session;
    }
    clearSession();
    return null;
  }, [applySession, clearSession]);

  useEffect(() => subscribeToApiSession((session) => {
    if (session) {
      setUser(session.user);
      setAccessToken(session.accessToken);
      setRealtimeAccessToken(session.accessToken);
      setStatus("authenticated");
    } else {
      setUser(null);
      setAccessToken(null);
      setRealtimeAccessToken(null);
      setStatus("unauthenticated");
    }
  }), []);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  const login = useCallback(async (credentials) => {
    const result = await apiRequest("/auth/login", {
      method: "POST",
      body: JSON.stringify(credentials)
    });
    if (result.mfaRequired) return result;
    applySession(result.data);
    return { user: result.data.user };
  }, [applySession]);

  const verifyAdminMfa = useCallback(async ({ challengeToken, code, recoveryCode }) => {
    const result = await apiRequest("/auth/admin/mfa/verify", {
      method: "POST",
      body: JSON.stringify({ challengeToken, ...(code ? { code } : {}), ...(recoveryCode ? { recoveryCode } : {}) })
    });
    applySession(result.data);
    return result.data.user;
  }, [applySession]);

  const beginAdminMfaSetup = useCallback(async ({ challengeToken, password }) => {
    return apiRequest("/auth/admin/mfa/setup", {
      method: "POST",
      body: JSON.stringify({ challengeToken, password })
    });
  }, []);

  const completeAdminMfaSetup = useCallback(async ({ challengeToken, password, code }) => {
    const result = await apiRequest("/auth/admin/mfa/setup/confirm", {
      method: "POST",
      body: JSON.stringify({ challengeToken, password, code })
    });
    applySession(result.data);
    return result.data;
  }, [applySession]);

  const register = useCallback(async (details) => {
    const result = await apiRequest("/auth/register", {
      method: "POST",
      body: JSON.stringify(details)
    });
    applySession(result.data);
    return result.data.user;
  }, [applySession]);

  const logout = useCallback(async () => {
    try {
      await apiRequest("/auth/logout", { method: "POST" });
    } finally {
      clearSession();
    }
  }, [clearSession]);

  const value = useMemo(() => ({
    user,
    accessToken,
    status,
    isAuthenticated: status === "authenticated",
    login,
    verifyAdminMfa,
    beginAdminMfaSetup,
    completeAdminMfaSetup,
    register,
    logout,
    refreshSession
  }), [user, accessToken, status, login, verifyAdminMfa, beginAdminMfaSetup, completeAdminMfaSetup, register, logout, refreshSession]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider.");
  return context;
}
