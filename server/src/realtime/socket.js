import { createAdapter } from "@socket.io/redis-adapter";
import { Server } from "socket.io";
import User from "../models/User.js";
import { verifyAccessToken } from "../utils/tokens.js";

const userRoom = (userId) => `user:${userId}`;

export const initializeSocketServer = (httpServer, redisClients = null) => {
  const allowedOrigin = process.env.CLIENT_URL || "http://localhost:3000";
  const io = new Server(httpServer, {
    cors: {
      origin: allowedOrigin,
      methods: ["GET", "POST"],
      credentials: true
    },
    // CORS protects browser polling; allowRequest also checks WebSocket handshakes.
    allowRequest: (request, callback) => {
      const origin = request.headers.origin;
      callback(null, !origin || origin === allowedOrigin);
    },
    transports: ["websocket", "polling"],
    pingInterval: 25000,
    pingTimeout: 20000
  });

  if (redisClients?.pubClient?.status === "ready" && redisClients?.subClient?.status === "ready") {
    io.adapter(createAdapter(redisClients.pubClient, redisClients.subClient));
  }

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.accessToken;
      if (typeof token !== "string" || token.length < 20) {
        return next(new Error("Authentication required."));
      }

      const payload = verifyAccessToken(token);
      const user = await User.findById(payload.sub).select("_id role isActive authVersion");
      if (!user || !user.isActive || user.role !== payload.role || (payload.authVersion ?? 0) !== (user.authVersion ?? 0)) {
        return next(new Error("Invalid or inactive account."));
      }

      socket.data.user = {
        id: user._id.toString(),
        role: user.role
      };
      socket.data.accessTokenExpiresAt = payload.exp ? payload.exp * 1000 : null;
      return next();
    } catch {
      return next(new Error("Invalid or expired access token."));
    }
  });

  io.on("connection", (socket) => {
    // Clients cannot choose arbitrary rooms; the room is derived from the verified JWT user.
    socket.join(userRoom(socket.data.user.id));

    // A connected socket must not outlive the access token used to authenticate it.
    if (socket.data.accessTokenExpiresAt) {
      const expiryDelay = Math.max(0, socket.data.accessTokenExpiresAt - Date.now());
      socket.data.authExpiryTimer = setTimeout(() => socket.disconnect(true), expiryDelay);
      socket.data.authExpiryTimer.unref?.();
    }

    socket.on("disconnect", () => {
      if (socket.data.authExpiryTimer) clearTimeout(socket.data.authExpiryTimer);
    });
  });

  return io;
};

export const getUserRoom = userRoom;
