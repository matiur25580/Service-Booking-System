import { afterAll, beforeAll, describe, expect, it } from "@jest/globals";
import express from "express";
import { createServer } from "node:http";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { rateLimit } from "express-rate-limit";
import { io as createClient } from "socket.io-client";
import request from "supertest";

const redisDescribe = process.env.REDIS_URL ? describe : describe.skip;

const waitForEvent = (emitter, event, timeout = 5000) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => {
    emitter.off(event, onEvent);
    reject(new Error(`Timed out waiting for ${event}`));
  }, timeout);
  const onEvent = (...args) => {
    clearTimeout(timer);
    resolve(args);
  };
  emitter.once(event, onEvent);
});

redisDescribe("Redis distributed reliability integration", () => {
  let redisConnections;
  let secondAdapterClients;
  let replSet;
  let User;
  let customer;
  let accessToken;
  let httpServerA;
  let httpServerB;
  let ioA;
  let ioB;
  let urlA;
  const clients = [];

  beforeAll(async () => {
    process.env.NODE_ENV = "test";
    process.env.CLIENT_URL = "http://localhost:3000";
    process.env.JWT_ACCESS_SECRET = "redis-integration-test-secret-long-enough-for-hmac";

    const redisModule = await import("../src/config/redis.js");
    redisConnections = await redisModule.connectRedis({ force: true });
    secondAdapterClients = await redisModule.createRedisAdapterClients();

    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: "wiredTiger" }
    });
    await mongoose.connect(replSet.getUri());
    User = (await import("../src/models/User.js")).default;
    customer = await User.create({
      name: "Redis Customer",
      email: "redis-customer@example.test",
      password: "StrongPassword123",
      role: "customer"
    });
    const { createAccessToken } = await import("../src/utils/tokens.js");
    accessToken = createAccessToken(customer);

    httpServerA = createServer();
    httpServerB = createServer();
    const { initializeSocketServer } = await import("../src/realtime/socket.js");
    ioA = initializeSocketServer(httpServerA, redisConnections);
    ioB = initializeSocketServer(httpServerB, secondAdapterClients);

    await Promise.all([
      new Promise((resolve) => httpServerA.listen(0, "127.0.0.1", resolve)),
      new Promise((resolve) => httpServerB.listen(0, "127.0.0.1", resolve))
    ]);
    urlA = `http://127.0.0.1:${httpServerA.address().port}`;
  });

  afterAll(async () => {
    const queueModule = await import("../src/queues/booking-notifications.js");
    await queueModule.closeBookingNotificationQueue();
    for (const client of clients) client.disconnect();
    if (ioA) await new Promise((resolve) => ioA.close(resolve));
    if (ioB) await new Promise((resolve) => ioB.close(resolve));
    await mongoose.disconnect();
    if (replSet) await replSet.stop();
    const redisModule = await import("../src/config/redis.js");
    await redisModule.closeRedisAdapterClients(secondAdapterClients);
    await redisModule.closeRedis();
  });

  it("shares a rate-limit counter across independent Express instances", async () => {
    const { createRedisRateLimitStore } = await import("../src/config/redis.js");
    const prefix = `test:shared-limit:${Date.now()}:`;

    const makeApp = () => {
      const app = express();
      app.use(rateLimit({
        windowMs: 60_000,
        limit: 2,
        keyGenerator: () => "same-logical-client",
        standardHeaders: false,
        legacyHeaders: false,
        store: createRedisRateLimitStore(prefix, { force: true })
      }));
      app.get("/probe", (req, res) => res.status(200).json({ success: true }));
      return app;
    };

    const appA = makeApp();
    const appB = makeApp();

    expect((await request(appA).get("/probe")).status).toBe(200);
    expect((await request(appB).get("/probe")).status).toBe(200);
    expect((await request(appA).get("/probe")).status).toBe(429);
  });

  it("delivers a private user-room event across two Socket.IO server instances", async () => {
    const client = createClient(urlA, {
      transports: ["websocket"],
      auth: { accessToken },
      reconnection: false,
      timeout: 4000
    });
    clients.push(client);
    await waitForEvent(client, "connect");

    const event = waitForEvent(client, "distributed:probe");
    ioB.to(`user:${customer._id.toString()}`).emit("distributed:probe", {
      origin: "second-api-instance"
    });
    const [payload] = await event;
    expect(payload).toEqual({ origin: "second-api-instance" });
  });

  it("delivers transactional outbox notifications through BullMQ across API instances", async () => {
    const queueModule = await import("../src/queues/booking-notifications.js");
    const NotificationOutboxEvent = (await import("../src/models/NotificationOutboxEvent.js")).default;
    await queueModule.startBookingNotificationQueue(ioB);

    const client = createClient(urlA, {
      transports: ["websocket"],
      auth: { accessToken },
      reconnection: false,
      timeout: 4000
    });
    clients.push(client);
    await waitForEvent(client, "connect");

    const outboxEvent = await NotificationOutboxEvent.create({
      eventName: "booking:created",
      recipientIds: [customer._id],
      payload: {
        event: "booking.created",
        booking: { id: "bullmq-outbox-probe", status: "pending" }
      }
    });
    const delivered = waitForEvent(client, "booking:created", 10000);
    await queueModule.publishOutboxEvent(ioB, outboxEvent._id);
    const [payload] = await delivered;

    expect(payload.booking.id).toBe("bullmq-outbox-probe");
    let persisted;
    for (let attempt = 0; attempt < 20; attempt += 1) {
      persisted = await NotificationOutboxEvent.findById(outboxEvent._id).lean();
      if (persisted.status === "delivered") break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    expect(persisted.status).toBe("delivered");
    expect(persisted.attempts).toBe(1);
  });

  it("replays a dead-letter outbox event once and refreshes queue metrics", async () => {
    const queueModule = await import("../src/queues/booking-notifications.js");
    const NotificationOutboxEvent = (await import("../src/models/NotificationOutboxEvent.js")).default;

    const client = createClient(urlA, {
      transports: ["websocket"],
      auth: { accessToken },
      reconnection: false,
      timeout: 4000
    });
    clients.push(client);
    await waitForEvent(client, "connect");

    const event = await NotificationOutboxEvent.create({
      eventName: "booking:status_updated",
      recipientIds: [customer._id],
      payload: {
        event: "booking.status_updated",
        booking: { id: "dead-letter-replay-probe", status: "confirmed" }
      },
      status: "dead_letter",
      attempts: 5,
      lastError: "Temporary downstream failure"
    });

    const delivered = waitForEvent(client, "booking:status_updated", 10000);
    const replayed = await queueModule.replayDeadLetterOutboxEvent(event._id, customer._id);
    expect(replayed.status).toBe("pending");

    const [payload] = await delivered;
    expect(payload.booking.id).toBe("dead-letter-replay-probe");

    let persisted;
    for (let attempt = 0; attempt < 20; attempt += 1) {
      persisted = await NotificationOutboxEvent.findById(event._id).lean();
      if (persisted.status === "delivered") break;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    expect(persisted.status).toBe("delivered");
    expect(persisted.attempts).toBe(6);
    const AdminAuditLog = (await import("../src/models/AdminAuditLog.js")).default;
    expect(await AdminAuditLog.countDocuments({ targetId: event._id, action: "notification_outbox.replay_requested" })).toBe(1);
    expect(await queueModule.replayDeadLetterOutboxEvent(event._id, customer._id)).toBeNull();

    const snapshot = await queueModule.getNotificationQueueSnapshot();
    expect(snapshot.configured).toBe(true);
    expect(snapshot.ready).toBe(true);
    expect(snapshot.outbox.delivered).toBeGreaterThanOrEqual(2);
  });
  it("records only one audit entry for concurrent replay claims", async () => {
    const queueModule = await import("../src/queues/booking-notifications.js");
    const NotificationOutboxEvent = (await import("../src/models/NotificationOutboxEvent.js")).default;
    const AdminAuditLog = (await import("../src/models/AdminAuditLog.js")).default;
    const event = await NotificationOutboxEvent.create({
      eventName: "booking:status_updated",
      recipientIds: [customer._id],
      payload: { booking: { id: "concurrent-replay-probe", status: "confirmed" } },
      status: "dead_letter",
      attempts: 5
    });
    const results = await Promise.all([
      queueModule.replayDeadLetterOutboxEvent(event._id, customer._id),
      queueModule.replayDeadLetterOutboxEvent(event._id, customer._id)
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await AdminAuditLog.countDocuments({
      targetId: event._id,
      action: "notification_outbox.replay_requested"
    })).toBe(1);
  });

});
