import { afterAll, beforeAll, describe, expect, it, jest } from "@jest/globals";
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import request from "supertest";

jest.setTimeout(120000);

describe("Service Booking API integration", () => {
  let replSet;
  let app;
  let User;
  let Category;
  let customerToken;
  let providerToken;
  let adminToken;
  let serviceId;

  beforeAll(async () => {
    process.env.NODE_ENV = "test";
    process.env.CLIENT_URL = "http://localhost:3000";
    process.env.JWT_ACCESS_SECRET = "integration-test-secret-that-is-long-enough-for-hmac";

    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: "wiredTiger" }
    });
    await mongoose.connect(replSet.getUri());

    app = (await import("../src/app.js")).default;
    User = (await import("../src/models/User.js")).default;
    Category = (await import("../src/models/Category.js")).default;

    await Promise.all(Object.values(mongoose.models).map((model) => model.syncIndexes()));
  });

  afterAll(async () => {
    await mongoose.disconnect();
    if (replSet) await replSet.stop();
  });

  it("covers auth, moderation, atomic booking, lifecycle, and one-review-per-booking", async () => {
    const customerRegistration = await request(app)
      .post("/api/v1/auth/register")
      .send({
        name: "Integration Customer",
        email: "customer@example.test",
        password: "StrongPassword123"
      })
      .expect(201);

    customerToken = customerRegistration.body.data.accessToken;
    const oldRefreshCookie = customerRegistration.headers["set-cookie"][0].split(";")[0];

    const refreshResponse = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", process.env.CLIENT_URL)
      .set("Cookie", oldRefreshCookie)
      .expect(200);

    expect(refreshResponse.body.data.accessToken).toBeTruthy();
    await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", process.env.CLIENT_URL)
      .set("Cookie", oldRefreshCookie)
      .expect(401);

    const providerRegistration = await request(app)
      .post("/api/v1/auth/register")
      .send({
        name: "Integration Provider",
        email: "provider@example.test",
        password: "StrongPassword123",
        role: "provider"
      })
      .expect(201);
    providerToken = providerRegistration.body.data.accessToken;

    await request(app)
      .post("/api/v1/auth/register")
      .send({
        name: "Untrusted Admin",
        email: "untrusted-admin@example.test",
        password: "StrongPassword123",
        role: "admin"
      })
      .expect(400);

    const admin = await User.create({
      name: "Integration Admin",
      email: "admin@example.test",
      password: "StrongPassword123",
      role: "admin"
    });
    const adminLogin = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: admin.email, password: "StrongPassword123" })
      .expect(200);
    adminToken = adminLogin.body.data.accessToken;

    const category = await Category.create({
      name: "Home Repair",
      description: "Home maintenance and repair services."
    });

    const serviceResponse = await request(app)
      .post("/api/v1/services")
      .set("Authorization", `Bearer ${providerToken}`)
      .send({
        title: "Residential plumbing repair",
        description: "Professional plumbing repair for common residential water and pipe issues.",
        categoryId: category._id.toString(),
        priceAmount: 850,
        currency: "INR",
        durationMinutes: 30
      })
      .expect(201);

    serviceId = serviceResponse.body.data.service._id;
    expect(serviceResponse.body.data.service.status).toBe("pending_review");

    await request(app)
      .get("/api/v1/services")
      .expect(200)
      .then((response) => expect(response.body.data.services).toHaveLength(0));

    await request(app)
      .patch(`/api/v1/services/${serviceId}/moderation`)
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ status: "active" })
      .expect(403);

    await request(app)
      .patch(`/api/v1/services/${serviceId}/moderation`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ status: "active" })
      .expect(200);

    await request(app)
      .get("/api/v1/admin/audit-logs")
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200)
      .then((response) => {
        expect(response.body.data.logs).toHaveLength(1);
        expect(response.body.data.logs[0].action).toBe("service.approved");
      });

    const slotMs = 15 * 60 * 1000;
    const startAt = new Date(Math.ceil((Date.now() + 60 * 60 * 1000) / slotMs) * slotMs);
    const endAt = new Date(startAt.getTime() + 30 * 60 * 1000);

    await request(app)
      .post("/api/v1/availability")
      .set("Authorization", `Bearer ${providerToken}`)
      .send({ serviceId, startAt: startAt.toISOString(), endAt: endAt.toISOString() })
      .expect(201);

    const bookingPayload = { serviceId, startAt: startAt.toISOString() };
    const concurrentBookings = await Promise.all([
      request(app)
        .post("/api/v1/bookings")
        .set("Authorization", `Bearer ${customerToken}`)
        .send(bookingPayload),
      request(app)
        .post("/api/v1/bookings")
        .set("Authorization", `Bearer ${customerToken}`)
        .send(bookingPayload)
    ]);

    expect(concurrentBookings.map((response) => response.status).sort()).toEqual([201, 409]);
    const booking = concurrentBookings.find((response) => response.status === 201).body.data.booking;
    const bookingId = booking._id;

    for (const status of ["confirmed", "on_the_way", "in_progress", "completed"]) {
      await request(app)
        .patch(`/api/v1/bookings/${bookingId}/status`)
        .set("Authorization", `Bearer ${providerToken}`)
        .send({ status })
        .expect(200);
    }

    const reviewPayload = { bookingId, rating: 5, comment: "Excellent service and communication." };
    await request(app)
      .post("/api/v1/reviews")
      .set("Authorization", `Bearer ${customerToken}`)
      .send(reviewPayload)
      .expect(201);

    await request(app)
      .post("/api/v1/reviews")
      .set("Authorization", `Bearer ${customerToken}`)
      .send(reviewPayload)
      .expect(409);

    await request(app)
      .get(`/api/v1/reviews?serviceId=${serviceId}`)
      .expect(200)
      .then((response) => {
        expect(response.body.data.summary.totalReviews).toBe(1);
        expect(response.body.data.summary.averageRating).toBe(5);
      });

    await request(app)
      .get("/api/v1/admin/dashboard")
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(200)
      .then((response) => {
        expect(response.body.data.stats.completedBookings).toBe(1);
        expect(response.body.data.stats.totalReviews).toBe(1);
      });
  });
});
