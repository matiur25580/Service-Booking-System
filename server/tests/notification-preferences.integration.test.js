import { afterAll, beforeAll, describe, expect, it, jest } from "@jest/globals";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import request from "supertest";

jest.setTimeout(120000);

describe("Notification preference API", () => {
  let replSet;
  let app;

  beforeAll(async () => {
    process.env.CLIENT_URL = "http://localhost:3000";
    process.env.JWT_ACCESS_SECRET = "notification-preferences-test-secret-long-enough";
    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: "wiredTiger" }
    });
    await mongoose.connect(replSet.getUri());
    app = (await import("../src/app.js")).default;
    await Promise.all(Object.values(mongoose.models).map((model) => model.syncIndexes()));
  });

  afterAll(async () => {
    await mongoose.disconnect();
    if (replSet) await replSet.stop();
  });

  it("defaults live booking pop-ups to on and persists a user's opt-out", async () => {
    const registration = await request(app)
      .post("/api/v1/auth/register")
      .send({ name: "Preference Customer", email: "preference-customer@example.test", password: "StrongPassword123" })
      .expect(201);
    const token = registration.body.data.accessToken;
    const Notification = (await import("../src/models/Notification.js")).default;
    await Notification.create({
      recipient: registration.body.data.user.id,
      type: "booking_created",
      title: "Booking request submitted",
      message: "Your booking request was sent.",
      data: {
        bookingId: new mongoose.Types.ObjectId(),
        status: "pending",
        serviceTitle: "Test service",
        startAt: new Date(Date.now() + 86400000)
      },
      dedupeKey: "preference-test-inbox-record"
    });

    await request(app)
      .get("/api/v1/notifications/preferences")
      .set("Authorization", `Bearer ${token}`)
      .expect(200)
      .then((response) => expect(response.body.data.preferences).toEqual({ realtimeBookingToasts: true }));

    await request(app)
      .patch("/api/v1/notifications/preferences")
      .set("Authorization", `Bearer ${token}`)
      .send({ realtimeBookingToasts: false })
      .expect(200)
      .then((response) => expect(response.body.data.preferences.realtimeBookingToasts).toBe(false));

    await request(app)
      .get("/api/v1/notifications/preferences")
      .set("Authorization", `Bearer ${token}`)
      .expect(200)
      .then((response) => expect(response.body.data.preferences.realtimeBookingToasts).toBe(false));

    await request(app)
      .get("/api/v1/notifications")
      .set("Authorization", `Bearer ${token}`)
      .expect(200)
      .then((response) => expect(response.body.data.notifications).toHaveLength(1));

    await request(app)
      .patch("/api/v1/notifications/preferences")
      .set("Authorization", `Bearer ${token}`)
      .send({ realtimeBookingToasts: "false" })
      .expect(400);
  });

  it("keeps preferences isolated between accounts", async () => {
    const first = await request(app)
      .post("/api/v1/auth/register")
      .send({ name: "First Customer", email: "first-preference@example.test", password: "StrongPassword123" })
      .expect(201);
    const second = await request(app)
      .post("/api/v1/auth/register")
      .send({ name: "Second Customer", email: "second-preference@example.test", password: "StrongPassword123" })
      .expect(201);

    await request(app)
      .patch("/api/v1/notifications/preferences")
      .set("Authorization", `Bearer ${first.body.data.accessToken}`)
      .send({ realtimeBookingToasts: false })
      .expect(200);

    await request(app)
      .get("/api/v1/notifications/preferences")
      .set("Authorization", `Bearer ${second.body.data.accessToken}`)
      .expect(200)
      .then((response) => expect(response.body.data.preferences.realtimeBookingToasts).toBe(true));
  });

  it("requires authentication", async () => {
    await request(app).get("/api/v1/notifications/preferences").expect(401);
    await request(app).patch("/api/v1/notifications/preferences")
      .send({ realtimeBookingToasts: false }).expect(401);
  });
});
