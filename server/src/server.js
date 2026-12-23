import "dotenv/config";
import mongoose from "mongoose";
import { createServer } from "node:http";
import app from "./app.js";
import { connectDatabase } from "./config/db.js";
import { connectRedis, closeRedis } from "./config/redis.js";
import { initializeSocketServer } from "./realtime/socket.js";
import { startBookingNotificationQueue, closeBookingNotificationQueue } from "./queues/booking-notifications.js";

const PORT = Number(process.env.PORT) || 5000;

let server;

const startServer = async () => {
  try {
    await connectDatabase();
    const redisConnections = await connectRedis();

    server = createServer(app);
    const io = initializeSocketServer(server, redisConnections);
    app.set("io", io);
    app.set("redisConnections", redisConnections);
    await startBookingNotificationQueue(io);

    server.listen(PORT, () => {
      console.log(`API server listening on port ${PORT}`);
      console.log(redisConnections
        ? "Redis shared rate limits and Socket.IO adapter enabled."
        : "Redis not configured; using single-process rate-limit and Socket.IO defaults.");
    });
  } catch (error) {
    console.error("Server startup failed:", error.message);
    process.exit(1);
  }
};

const shutdown = async (signal) => {
  console.log(`${signal} received. Shutting down gracefully...`);

  // Stop accepting and drain notification jobs while Socket.IO and Redis are still available.
  await closeBookingNotificationQueue();

  if (server) {
    const io = app.get("io");
    if (io) {
      await new Promise((resolve) => io.close(resolve));
    } else {
      await new Promise((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
      });
    }
  }

  await closeRedis();
  await mongoose.connection.close();
  process.exit(0);
};

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

startServer();
