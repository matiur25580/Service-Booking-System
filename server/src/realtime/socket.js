import { Server } from "socket.io";
import User from "../models/User.js";
import { verifyAccessToken } from "../utils/tokens.js";

const userRoom = (userId) => `user:${userId}`;

export const initializeSocketServer = (httpServer) => {
  const allowedOrigin = process.env.CLIENT_URL || "http://localhost:3000";
  const io = new Server(httpServer, {
    cors: {
      origin: allowedOrigin,
      methods: ["GET", "POST"],
      credentials: true
    },
    transports: ["websocket", "polling"],
    pingInterval: 25000,
    pingTimeout: 20000
  });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.accessToken;
      if (typeof token !== "string" || token.length < 20) {
        return next(new Error("Authentication required."));
      }

      const payload = verifyAccessToken(token);
      const user = await User.findById(payload.sub).select("_id role isActive");
      if (!user || !user.isActive || user.role !== payload.role) {
        return next(new Error("Invalid or inactive account."));
      }

      socket.data.user = {
        id: user._id.toString(),
        role: user.role
      };
      return next();
    } catch {
      return next(new Error("Invalid or expired access token."));
    }
  });

  io.on("connection", (socket) => {
    // Clients cannot choose arbitrary rooms; the room is derived from the verified JWT user.
    socket.join(userRoom(socket.data.user.id));
  });

  return io;
};

export const getUserRoom = userRoom;
