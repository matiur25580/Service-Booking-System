import { afterAll, beforeAll, describe, expect, it, jest } from "@jest/globals";
import mongoose from "mongoose";
import { createServer } from "node:http";
import { io as createClient } from "socket.io-client";
import jwt from "jsonwebtoken";
import { MongoMemoryReplSet } from "mongodb-memory-server";

jest.setTimeout(120000);

describe("Socket.IO authenticated integration", () => {
  let replSet;
  let httpServer;
  let io;
  let User;
  let customer;
  let provider;
  let outsider;
  let customerToken;
  let providerToken;
  let outsiderToken;
  let baseUrl;
  const clients = [];

  const connectClient = (token) => {
    const client = createClient(baseUrl, {
      transports: ["websocket"],
      auth: token ? { accessToken: token } : {},
      reconnection: false,
      timeout: 3000
    });
    clients.push(client);
    return client;
  };

  const waitForEvent = (emitter, event, timeout = 4000) => new Promise((resolve, reject) => {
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

  const expectConnectionRejected = async (token) => {
    const client = connectClient(token);
    const [error] = await waitForEvent(client, "connect_error");
    expect(error).toBeInstanceOf(Error);
    client.disconnect();
  };

  beforeAll(async () => {
    process.env.NODE_ENV = "test";
    process.env.CLIENT_URL = "http://localhost:3000";
    process.env.JWT_ACCESS_SECRET = "socket-integration-test-secret-long-enough-for-hmac";

    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: "wiredTiger" }
    });
    await mongoose.connect(replSet.getUri());
    User = (await import("../src/models/User.js")).default;

    [customer, provider, outsider] = await User.create([
      { name: "Socket Customer", email: "socket-customer@example.test", password: "StrongPassword123", role: "customer" },
      { name: "Socket Provider", email: "socket-provider@example.test", password: "StrongPassword123", role: "provider" },
      { name: "Socket Outsider", email: "socket-outsider@example.test", password: "StrongPassword123", role: "customer" }
    ]);

    const { createAccessToken } = await import("../src/utils/tokens.js");
    customerToken = createAccessToken(customer);
    providerToken = createAccessToken(provider);
    outsiderToken = createAccessToken(outsider);

    httpServer = createServer();
    const { initializeSocketServer } = await import("../src/realtime/socket.js");
    io = initializeSocketServer(httpServer);
    await new Promise((resolve) => httpServer.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${httpServer.address().port}`;
  });

  afterAll(async () => {
    for (const client of clients) client.disconnect();
    if (io) await new Promise((resolve) => io.close(resolve));
    await mongoose.disconnect();
    if (replSet) await replSet.stop();
  });

  it("accepts a valid access token and joins only the server-derived private room", async () => {
    const client = connectClient(customerToken);
    await waitForEvent(client, "connect");

    const serverSocket = io.sockets.sockets.get(client.id);
    expect(serverSocket).toBeDefined();
    expect([...serverSocket.rooms].sort()).toEqual([
      client.id,
      `user:${customer._id.toString()}`
    ].sort());
    expect(serverSocket.rooms.has(`user:${outsider._id.toString()}`)).toBe(false);
    client.disconnect();
  });

  it("rejects missing, malformed, expired, and inactive-user credentials", async () => {
    await expectConnectionRejected(null);
    await expectConnectionRejected("not-a-valid-jwt-token-at-all");

    const expiredToken = jwt.sign(
      { sub: customer._id.toString(), role: "customer" },
      process.env.JWT_ACCESS_SECRET,
      {
        expiresIn: -1,
        issuer: "service-booking-api",
        audience: "service-booking-client"
      }
    );
    await expectConnectionRejected(expiredToken);

    await User.updateOne({ _id: outsider._id }, { $set: { isActive: false } });
    await expectConnectionRejected(outsiderToken);
    await User.updateOne({ _id: outsider._id }, { $set: { isActive: true } });
  });

  it("rejects access tokens after the user's auth version is incremented", async () => {
    const admin = await User.create({
      name: "Revoked Socket Admin",
      email: "revoked-socket-admin@example.test",
      password: "StrongPassword123",
      role: "admin"
    });
    const { createAccessToken } = await import("../src/utils/tokens.js");
    const staleToken = createAccessToken(admin);
    await User.updateOne({ _id: admin._id }, { $inc: { authVersion: 1 } });
    await expectConnectionRejected(staleToken);
  });

  it("rejects and disconnects sockets when their refresh session family is revoked", async () => {
    const { randomUUID } = await import("node:crypto");
    const { createAccessToken, createRefreshToken, hashRefreshToken } = await import("../src/utils/tokens.js");
    const RefreshSession = (await import("../src/models/RefreshSession.js")).default;
    const familyId = randomUUID();
    const refreshToken = createRefreshToken();
    const session = await RefreshSession.create({
      user: customer._id,
      familyId,
      tokenHash: hashRefreshToken(refreshToken),
      expiresAt: new Date(Date.now() + 60 * 60 * 1000)
    });
    const familyToken = createAccessToken(customer, familyId);

    const connected = connectClient(familyToken);
    await waitForEvent(connected, "connect");

    await RefreshSession.updateOne(
      { _id: session._id },
      { $set: { revokedAt: new Date() } }
    );
    await waitForEvent(connected, "disconnect", 20000);
    expect(connected.connected).toBe(false);

    await expectConnectionRejected(familyToken);
  });

  it("disconnects an authenticated socket when its access token expires", async () => {
    const shortLivedToken = jwt.sign(
      { sub: provider._id.toString(), role: "provider" },
      process.env.JWT_ACCESS_SECRET,
      {
        expiresIn: "1s",
        issuer: "service-booking-api",
        audience: "service-booking-client"
      }
    );
    const client = connectClient(shortLivedToken);
    await waitForEvent(client, "connect");
    await waitForEvent(client, "disconnect", 3500);
    expect(client.connected).toBe(false);
  });

  it("delivers booking events to participants and location events only to the customer", async () => {
    const customerClient = connectClient(customerToken);
    const providerClient = connectClient(providerToken);
    const outsiderClient = connectClient(outsiderToken);
    await Promise.all([
      waitForEvent(customerClient, "connect"),
      waitForEvent(providerClient, "connect"),
      waitForEvent(outsiderClient, "connect")
    ]);

    const booking = {
      _id: new mongoose.Types.ObjectId(),
      customer: { _id: customer._id, name: customer.name },
      provider: { _id: provider._id, name: provider.name },
      service: { _id: new mongoose.Types.ObjectId(), title: "Plumbing" },
      status: "on_the_way",
      startAt: new Date("2030-01-01T10:00:00.000Z"),
      endAt: new Date("2030-01-01T10:30:00.000Z"),
      priceAmount: 1200,
      currency: "INR"
    };

    const customerBookingEvent = waitForEvent(customerClient, "booking:created");
    const providerBookingEvent = waitForEvent(providerClient, "booking:created");
    const { emitBookingCreated, emitProviderLocation } = await import("../src/realtime/booking.events.js");
    emitBookingCreated(io, booking);
    const [customerPayload] = await customerBookingEvent;
    const [providerPayload] = await providerBookingEvent;
    expect(customerPayload.booking.id).toBe(booking._id.toString());
    expect(providerPayload.booking.id).toBe(booking._id.toString());

    let outsiderReceivedBooking = false;
    outsiderClient.once("booking:created", () => { outsiderReceivedBooking = true; });
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(outsiderReceivedBooking).toBe(false);

    const customerLocationEvent = waitForEvent(customerClient, "booking:provider_location");
    let providerReceivedLocation = false;
    let outsiderReceivedLocation = false;
    providerClient.once("booking:provider_location", () => { providerReceivedLocation = true; });
    outsiderClient.once("booking:provider_location", () => { outsiderReceivedLocation = true; });
    emitProviderLocation(io, booking, { latitude: 25.1, longitude: 88.1 });
    const [locationPayload] = await customerLocationEvent;
    expect(locationPayload.bookingId).toBe(booking._id.toString());

    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(providerReceivedLocation).toBe(false);
    expect(outsiderReceivedLocation).toBe(false);

    customerClient.disconnect();
    providerClient.disconnect();
    outsiderClient.disconnect();
  });

  it("removes disconnected sockets from their private rooms", async () => {
    const client = connectClient(customerToken);
    await waitForEvent(client, "connect");
    const socketId = client.id;
    client.disconnect();
    await new Promise((resolve) => setTimeout(resolve, 50));

    expect(io.sockets.sockets.has(socketId)).toBe(false);
    expect(io.sockets.adapter.rooms.get(`user:${customer._id.toString()}`)?.has(socketId) || false).toBe(false);
  });
});
