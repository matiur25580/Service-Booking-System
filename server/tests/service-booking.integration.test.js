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

    const customerInbox = await request(app)
      .get("/api/v1/notifications?limit=10")
      .set("Authorization", `Bearer ${customerToken}`)
      .expect(200);
    expect(customerInbox.body.data.notifications).toHaveLength(5);
    expect(customerInbox.body.data.unreadCount).toBe(5);
    expect(customerInbox.body.data.notifications[0].type).toBe("booking_status_updated");

    const providerInbox = await request(app)
      .get("/api/v1/notifications?limit=10")
      .set("Authorization", `Bearer ${providerToken}`)
      .expect(200);
    expect(providerInbox.body.data.notifications).toHaveLength(5);
    expect(providerInbox.body.data.notifications[0].data.bookingId).toBe(bookingId);

    const customerNotificationId = customerInbox.body.data.notifications[0]._id;
    await request(app)
      .patch(`/api/v1/notifications/${customerNotificationId}/read`)
      .set("Authorization", `Bearer ${providerToken}`)
      .expect(404);
    await request(app)
      .patch(`/api/v1/notifications/${customerNotificationId}/read`)
      .set("Authorization", `Bearer ${customerToken}`)
      .expect(200);
    await request(app)
      .get("/api/v1/notifications/unread-count")
      .set("Authorization", `Bearer ${customerToken}`)
      .expect(200)
      .then((response) => expect(response.body.data.unreadCount).toBe(4));
    await request(app)
      .patch("/api/v1/notifications/read-all")
      .set("Authorization", `Bearer ${customerToken}`)
      .expect(200)
      .then((response) => expect(response.body.data.modifiedCount).toBe(4));
    await request(app)
      .get("/api/v1/notifications?unreadOnly=true")
      .set("Authorization", `Bearer ${customerToken}`)
      .expect(200)
      .then((response) => expect(response.body.data.notifications).toHaveLength(0));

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

  it("releases slots on cancellation and rejection and protects provider location access", async () => {
    const AvailabilitySlot = (await import("../src/models/AvailabilitySlot.js")).default;
    const slotMs = 15 * 60 * 1000;
    const firstStart = new Date(Math.ceil((Date.now() + 2 * 60 * 60 * 1000) / slotMs) * slotMs);
    const windows = [0, 60, 120].map((offset) => ({
      startAt: new Date(firstStart.getTime() + offset * 60 * 1000),
      endAt: new Date(firstStart.getTime() + (offset + 30) * 60 * 1000)
    }));

    for (const window of windows) {
      await request(app)
        .post("/api/v1/availability")
        .set("Authorization", `Bearer ${providerToken}`)
        .send({ serviceId, startAt: window.startAt.toISOString(), endAt: window.endAt.toISOString() })
        .expect(201);
    }

    const createBooking = async (startAt) => request(app)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ serviceId, startAt: startAt.toISOString() })
      .expect(201);

    const cancelledBooking = (await createBooking(windows[0].startAt)).body.data.booking;
    await request(app)
      .patch(`/api/v1/bookings/${cancelledBooking._id}/status`)
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ status: "cancelled", note: "Customer changed plans." })
      .expect(200);

    const cancelledSlots = await AvailabilitySlot.find({ _id: { $in: cancelledBooking.slotIds } }).lean();
    expect(cancelledSlots).toHaveLength(2);
    expect(cancelledSlots.every((slot) => slot.status === "available" && slot.booking === null)).toBe(true);

    const rejectedBooking = (await createBooking(windows[1].startAt)).body.data.booking;
    await request(app)
      .patch(`/api/v1/bookings/${rejectedBooking._id}/status`)
      .set("Authorization", `Bearer ${providerToken}`)
      .send({ status: "rejected", note: "Provider unavailable." })
      .expect(200);

    const rejectedSlots = await AvailabilitySlot.find({ _id: { $in: rejectedBooking.slotIds } }).lean();
    expect(rejectedSlots).toHaveLength(2);
    expect(rejectedSlots.every((slot) => slot.status === "available" && slot.booking === null)).toBe(true);

    const trackingBooking = (await createBooking(windows[2].startAt)).body.data.booking;
    await request(app)
      .patch(`/api/v1/bookings/${trackingBooking._id}/status`)
      .set("Authorization", `Bearer ${providerToken}`)
      .send({ status: "confirmed" })
      .expect(200);
    await request(app)
      .patch(`/api/v1/bookings/${trackingBooking._id}/status`)
      .set("Authorization", `Bearer ${providerToken}`)
      .send({ status: "on_the_way" })
      .expect(200);

    const locationPayload = { latitude: 25.1234, longitude: 88.1234, accuracy: 12 };
    await request(app)
      .put(`/api/v1/bookings/${trackingBooking._id}/location`)
      .set("Authorization", `Bearer ${providerToken}`)
      .send(locationPayload)
      .expect(200);

    await request(app)
      .get(`/api/v1/bookings/${trackingBooking._id}/location`)
      .set("Authorization", `Bearer ${customerToken}`)
      .expect(200)
      .then((response) => {
        expect(response.body.data.location.latitude).toBe(locationPayload.latitude);
        expect(response.body.data.location.longitude).toBe(locationPayload.longitude);
      });

    const otherCustomer = await request(app)
      .post("/api/v1/auth/register")
      .send({ name: "Other Customer", email: "other-customer@example.test", password: "StrongPassword123" })
      .expect(201);
    await request(app)
      .get(`/api/v1/bookings/${trackingBooking._id}/location`)
      .set("Authorization", `Bearer ${otherCustomer.body.data.accessToken}`)
      .expect(404);

    for (let index = 1; index < 12; index += 1) {
      await request(app)
        .put(`/api/v1/bookings/${trackingBooking._id}/location`)
        .set("Authorization", `Bearer ${providerToken}`)
        .send({ ...locationPayload, latitude: locationPayload.latitude + index / 10000 })
        .expect(200);
    }
    await request(app)
      .put(`/api/v1/bookings/${trackingBooking._id}/location`)
      .set("Authorization", `Bearer ${providerToken}`)
      .send(locationPayload)
      .expect(429);

    await request(app)
      .delete(`/api/v1/bookings/${trackingBooking._id}/location`)
      .set("Authorization", `Bearer ${providerToken}`)
      .expect(200);
    await request(app)
      .get(`/api/v1/bookings/${trackingBooking._id}/location`)
      .set("Authorization", `Bearer ${customerToken}`)
      .expect(404);
  });

});
