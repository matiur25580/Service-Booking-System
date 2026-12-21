"use client";

let accessToken = null;
const listeners = new Set();

export const setRealtimeAccessToken = (token) => {
  accessToken = typeof token === "string" && token.trim() ? token : null;
  listeners.forEach((listener) => listener(accessToken));
};

export const getRealtimeAccessToken = () => accessToken;

export const subscribeToRealtimeSession = (listener) => {
  listeners.add(listener);
  listener(accessToken);
  return () => listeners.delete(listener);
};
