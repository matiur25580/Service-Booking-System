import "dotenv/config";
import mongoose from "mongoose";
import { createServer } from "node:http";
import app from "./app.js";
import { connectDatabase } from "./config/db.js";
import { initializeSocketServer } from "./realtime/socket.js";

const PORT = Number(process.env.PORT) || 5000;

let server;

const startServer = async () => {
  try {
    await connectDatabase();

    server = createServer(app);
    const io = initializeSocketServer(server);
    app.set("io", io);

    server.listen(PORT, () => {
      console.log(`API server listening on port ${PORT}`);
    });
  } catch (error) {
    console.error("Server startup failed:", error.message);
    process.exit(1);
  }
};

const shutdown = async (signal) => {
  console.log(`${signal} received. Shutting down gracefully...`);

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

  await mongoose.connection.close();
  process.exit(0);
};

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

startServer();
