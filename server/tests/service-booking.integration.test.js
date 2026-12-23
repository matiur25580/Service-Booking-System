import { afterAll, beforeAll, describe, expect, it, jest } from "@jest/globals";
import mongoose from "mongoose";
import { createHmac } from "node:crypto";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import request from "supertest";
import { getAdminTotpCode } from "../src/utils/admin-mfa.js";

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
    process.env.CLIENT_URL = "http://localhost:3000";
    process.env.AUTH_RATE_LIMIT_TEST_NAMESPACE = "service-booking-integration";
    process.env.JWT_ACCESS_SECRET = "integration-test-secret-that-is-long-enough-for-hmac";
    process.env.ADMIN_MFA_ENCRYPTION_KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: "wiredTiger" }
    });
    await mongoose.connect(replSet.getUri());

    app = (await import("../src/app.js")).default;
    User = (await import("../src/models/User.js")).default;
    Category = (await import("../src/models/Category.js")).default;
    await import("../src/models/IdempotencyRecord.js");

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
    expect(adminLogin.body.mfaRequired).toBe(true);
    expect(adminLogin.body.mfaEnrollmentRequired).toBe(true);
    const setup = await request(app)
      .post("/api/v1/auth/admin/mfa/setup")
      .send({
        challengeToken: adminLogin.body.data.challengeToken,
        password: "StrongPassword123"
      })
      .expect(200);
    const enrollment = await request(app)
      .post("/api/v1/auth/admin/mfa/setup/confirm")
      .send({
        challengeToken: adminLogin.body.data.challengeToken,
        password: "StrongPassword123",
        code: getAdminTotpCode(setup.body.data.secret)
      })
      .expect(200);
    adminToken = enrollment.body.data.accessToken;
    expect(enrollment.body.data.recoveryCodes).toHaveLength(10);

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
        const moderationLogs = response.body.data.logs.filter((entry) => entry.action === "service.approved");
        expect(moderationLogs).toHaveLength(1);
        expect(moderationLogs[0].action).toBe("service.approved");
        expect(response.body.data.logs.some((entry) => entry.action === "admin.mfa_enabled")).toBe(true);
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

  it("revokes a replayed refresh-token family without affecting another device session", async () => {
    const RefreshSession = (await import("../src/models/RefreshSession.js")).default;
    const user = await User.create({
      name: "Refresh Family Customer",
      email: "refresh-family@example.test",
      password: "StrongPassword123"
    });
    const login = async () => request(app)
      .post("/api/v1/auth/login")
      .send({ email: user.email, password: "StrongPassword123" })
      .expect(200);
    const cookieFrom = (response) => response.headers["set-cookie"]
      .find((cookie) => cookie.startsWith("refreshToken="))
      .split(";")[0];

    const deviceA = await login();
    const deviceB = await login();
    const deviceACookie = cookieFrom(deviceA);
    const deviceBCookie = cookieFrom(deviceB);
    const deviceAAccessToken = deviceA.body.data.accessToken;
    const deviceBAccessToken = deviceB.body.data.accessToken;

    const rotatedA = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", process.env.CLIENT_URL)
      .set("Cookie", deviceACookie)
      .expect(200);
    const rotatedACookie = cookieFrom(rotatedA);

    const sessions = await RefreshSession.find({ user: user._id }).lean();
    const familyIds = [...new Set(sessions.map((session) => session.familyId))];
    expect(familyIds).toHaveLength(2);

    await request(app)
      .get("/api/v1/admin/dashboard")
      .expect(401);
    await request(app)
      .get("/api/v1/admin/dashboard")
      .set("Authorization", `Bearer ${deviceBAccessToken}`)
      .expect(403);

    await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", process.env.CLIENT_URL)
      .set("Cookie", deviceACookie)
      .expect(401);

    // Reuse of a consumed token revokes every refresh token and access token
    // in that device family, while the independent device family remains valid.
    await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${deviceAAccessToken}`)
      .expect(401);
    await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", process.env.CLIENT_URL)
      .set("Cookie", rotatedACookie)
      .expect(401);

    await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${deviceBAccessToken}`)
      .expect(200);
    const rotatedB = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", process.env.CLIENT_URL)
      .set("Cookie", deviceBCookie)
      .expect(200);
    const rotatedBCookie = cookieFrom(rotatedB);

    await request(app)
      .post("/api/v1/auth/logout")
      .set("Origin", process.env.CLIENT_URL)
      .set("Cookie", rotatedBCookie)
      .expect(200);
    await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${deviceBAccessToken}`)
      .expect(401);
    await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${rotatedB.body.data.accessToken}`)
      .expect(401);
  });

  it("invalidates legacy sessions and access tokens when an untracked refresh token is replayed", async () => {
    const RefreshSession = (await import("../src/models/RefreshSession.js")).default;
    const { createAccessToken, createRefreshToken, hashRefreshToken } = await import("../src/utils/tokens.js");
    const user = await User.create({
      name: "Legacy Session Customer",
      email: "legacy-session@example.test",
      password: "StrongPassword123"
    });
    const usedToken = createRefreshToken();
    const otherDeviceToken = createRefreshToken();
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

    await RefreshSession.create([
      {
        user: user._id,
        tokenHash: hashRefreshToken(usedToken),
        expiresAt,
        revokedAt: new Date()
      },
      {
        user: user._id,
        tokenHash: hashRefreshToken(otherDeviceToken),
        expiresAt
      }
    ]);
    const legacyAccessToken = createAccessToken(user);

    await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", process.env.CLIENT_URL)
      .set("Cookie", `refreshToken=${usedToken}`)
      .expect(401);

    const persistedUser = await User.findById(user._id);
    expect(persistedUser.authVersion).toBe(1);
    const sessions = await RefreshSession.find({ user: user._id }).lean();
    expect(sessions.every((session) => session.revokedAt)).toBe(true);

    await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${legacyAccessToken}`)
      .expect(401);
    await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", process.env.CLIENT_URL)
      .set("Cookie", `refreshToken=${otherDeviceToken}`)
      .expect(401);
  });

  it("allows exactly one winner across 50 simultaneous attempts for the same multi-slot booking", async () => {
    const AvailabilitySlot = (await import("../src/models/AvailabilitySlot.js")).default;
    const Booking = (await import("../src/models/Booking.js")).default;
    const slotMs = 15 * 60 * 1000;
    const startAt = new Date(Math.ceil((Date.now() + 72 * 60 * 60 * 1000) / slotMs) * slotMs);
    const endAt = new Date(startAt.getTime() + 30 * 60 * 1000);

    await request(app)
      .post("/api/v1/availability")
      .set("Authorization", `Bearer ${providerToken}`)
      .send({ serviceId, startAt: startAt.toISOString(), endAt: endAt.toISOString() })
      .expect(201);

    const beforeCount = await Booking.countDocuments();
    const attempts = await Promise.all(
      Array.from({ length: 50 }, () => request(app)
        .post("/api/v1/bookings")
        .set("Authorization", `Bearer ${customerToken}`)
        .send({ serviceId, startAt: startAt.toISOString() }))
    );

    const successes = attempts.filter((response) => response.status === 201);
    const conflicts = attempts.filter((response) => response.status === 409);
    expect(successes).toHaveLength(1);
    expect(conflicts).toHaveLength(49);
    expect(attempts.every((response) => [201, 409].includes(response.status))).toBe(true);

    const slots = await AvailabilitySlot.find({
      service: serviceId,
      startAt: { $gte: startAt, $lt: endAt }
    }).sort({ startAt: 1 }).lean();
    expect(slots).toHaveLength(2);
    expect(slots.every((slot) => slot.status === "booked")).toBe(true);
    expect(slots.every((slot) => slot.booking?.toString() === successes[0].body.data.booking._id)).toBe(true);
    expect(await Booking.countDocuments()).toBe(beforeCount + 1);
    expect(await Booking.countDocuments({ slotIds: { $in: slots.map((slot) => slot._id) } })).toBe(1);
  });

  it("rolls back slot reservations and idempotency state when a booking write fails", async () => {
    const AvailabilitySlot = (await import("../src/models/AvailabilitySlot.js")).default;
    const Booking = (await import("../src/models/Booking.js")).default;
    const IdempotencyRecord = (await import("../src/models/IdempotencyRecord.js")).default;
    const Service = (await import("../src/models/Service.js")).default;
    const customer = await User.findOne({ email: "customer@example.test" });
    const service = await Service.findById(serviceId);
    const slotMs = 15 * 60 * 1000;
    const startAt = new Date(Math.ceil((Date.now() + 10 * 60 * 60 * 1000) / slotMs) * slotMs);
    const endAt = new Date(startAt.getTime() + service.durationMinutes * 60 * 1000);
    const key = "transaction-rollback-booking-0001";

    await request(app)
      .post("/api/v1/availability")
      .set("Authorization", `Bearer ${providerToken}`)
      .send({ serviceId, startAt: startAt.toISOString(), endAt: endAt.toISOString() })
      .expect(201);

    const slots = await AvailabilitySlot.find({
      service: serviceId,
      startAt: { $gte: startAt, $lt: endAt }
    }).sort({ startAt: 1 });
    expect(slots).toHaveLength(2);

    // Seed a conflicting booking record to force the unique slotIds index to
    // reject the API's Booking.create after its transaction has reserved slots.
    const conflictingBooking = await Booking.create({
      customer: customer._id,
      provider: service.provider,
      service: service._id,
      slotIds: slots.map((slot) => slot._id),
      startAt,
      endAt,
      priceAmount: service.priceAmount,
      currency: service.currency,
      status: "pending",
      statusHistory: [{ status: "pending", changedBy: customer._id, note: "Rollback fixture." }]
    });

    await request(app)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${customerToken}`)
      .set("Idempotency-Key", key)
      .send({ serviceId, startAt: startAt.toISOString() })
      .expect(409);

    const afterFailure = await AvailabilitySlot.find({ _id: { $in: slots.map((slot) => slot._id) } }).lean();
    expect(afterFailure.every((slot) => slot.status === "available" && slot.booking === null)).toBe(true);
    expect(await IdempotencyRecord.countDocuments({ key })).toBe(0);

    await Booking.deleteOne({ _id: conflictingBooking._id });
    const retry = await request(app)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${customerToken}`)
      .set("Idempotency-Key", key)
      .send({ serviceId, startAt: startAt.toISOString() })
      .expect(201);

    expect(retry.body.data.booking.status).toBe("pending");
    expect(await IdempotencyRecord.countDocuments({ key })).toBe(1);
    const afterRetry = await AvailabilitySlot.find({ _id: { $in: slots.map((slot) => slot._id) } }).lean();
    expect(afterRetry.every((slot) => slot.status === "booked" && slot.booking?.toString() === retry.body.data.booking._id)).toBe(true);
  });

  it("replays booking creation by idempotency key and rejects key reuse with a different payload", async () => {
    const AvailabilitySlot = (await import("../src/models/AvailabilitySlot.js")).default;
    const Booking = (await import("../src/models/Booking.js")).default;
    const IdempotencyRecord = (await import("../src/models/IdempotencyRecord.js")).default;
    const slotMs = 15 * 60 * 1000;
    const startAt = new Date(Math.ceil((Date.now() + 6 * 60 * 60 * 1000) / slotMs) * slotMs);
    const concurrentStartAt = new Date(startAt.getTime() + 60 * 60 * 1000);

    for (const start of [startAt, concurrentStartAt]) {
      await request(app)
        .post("/api/v1/availability")
        .set("Authorization", `Bearer ${providerToken}`)
        .send({
          serviceId,
          startAt: start.toISOString(),
          endAt: new Date(start.getTime() + 30 * 60 * 1000).toISOString()
        })
        .expect(201);
    }

    const key = "integration-booking-intent-0001";
    const payload = { serviceId, startAt: startAt.toISOString() };
    const rollbackStartAt = new Date(startAt.getTime() + 2 * 60 * 60 * 1000);
    const rollbackKey = "integration-booking-rollback-0003";
    await request(app)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${customerToken}`)
      .set("Idempotency-Key", rollbackKey)
      .send({ serviceId, startAt: rollbackStartAt.toISOString() })
      .expect(409);
    expect(await IdempotencyRecord.countDocuments({ key: rollbackKey })).toBe(0);

    await request(app)
      .post("/api/v1/availability")
      .set("Authorization", `Bearer ${providerToken}`)
      .send({
        serviceId,
        startAt: rollbackStartAt.toISOString(),
        endAt: new Date(rollbackStartAt.getTime() + 30 * 60 * 1000).toISOString()
      })
      .expect(201);
    const afterRollbackRetry = await request(app)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${customerToken}`)
      .set("Idempotency-Key", rollbackKey)
      .send({ serviceId, startAt: rollbackStartAt.toISOString() })
      .expect(201);
    expect(afterRollbackRetry.body.data.booking.status).toBe("pending");


    await request(app)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${customerToken}`)
      .set("Idempotency-Key", "bad")
      .send(payload)
      .expect(400);
    const first = await request(app)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${customerToken}`)
      .set("Idempotency-Key", key)
      .send(payload)
      .expect(201);

    const replay = await request(app)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${customerToken}`)
      .set("Idempotency-Key", key)
      .send(payload)
      .expect(201);

    expect(replay.headers["idempotency-replayed"]).toBe("true");
    expect(replay.body.data.booking._id).toBe(first.body.data.booking._id);
    expect(await Booking.countDocuments({ _id: first.body.data.booking._id })).toBe(1);

    await request(app)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${customerToken}`)
      .set("Idempotency-Key", key)
      .send({ serviceId, startAt: concurrentStartAt.toISOString() })
      .expect(409);

    const concurrentKey = "integration-booking-intent-concurrent-0002";
    const concurrentPayload = { serviceId, startAt: concurrentStartAt.toISOString() };
    const concurrent = await Promise.all([
      request(app)
        .post("/api/v1/bookings")
        .set("Authorization", `Bearer ${customerToken}`)
        .set("Idempotency-Key", concurrentKey)
        .send(concurrentPayload),
      request(app)
        .post("/api/v1/bookings")
        .set("Authorization", `Bearer ${customerToken}`)
        .set("Idempotency-Key", concurrentKey)
        .send(concurrentPayload)
    ]);

    expect(concurrent.map((response) => response.status)).toEqual([201, 201]);
    expect(concurrent[0].body.data.booking._id).toBe(concurrent[1].body.data.booking._id);
    expect(concurrent.filter((response) => response.headers["idempotency-replayed"] === "true")).toHaveLength(1);
    expect(await IdempotencyRecord.countDocuments({ actor: (await User.findOne({ email: "customer@example.test" }))._id })).toBe(4);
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


  it("reschedules confirmed bookings atomically and supports rejection and withdrawal", async () => {
    const AvailabilitySlot = (await import("../src/models/AvailabilitySlot.js")).default;
    const slotMs = 15 * 60 * 1000;
    const firstStart = new Date(Math.ceil((Date.now() + 24 * 60 * 60 * 1000) / slotMs) * slotMs);
    const starts = [0, 60, 120, 180, 240].map((offset) => new Date(firstStart.getTime() + offset * 60 * 1000));

    for (const startAt of starts) {
      await request(app)
        .post("/api/v1/availability")
        .set("Authorization", `Bearer ${providerToken}`)
        .send({
          serviceId,
          startAt: startAt.toISOString(),
          endAt: new Date(startAt.getTime() + 30 * 60 * 1000).toISOString()
        })
        .expect(201);
    }

    const createConfirmedBooking = async (startAt) => {
      const created = await request(app)
        .post("/api/v1/bookings")
        .set("Authorization", `Bearer ${customerToken}`)
        .send({ serviceId, startAt: startAt.toISOString() })
        .expect(201);
      await request(app)
        .patch(`/api/v1/bookings/${created.body.data.booking._id}/status`)
        .set("Authorization", `Bearer ${providerToken}`)
        .send({ status: "confirmed" })
        .expect(200);
      return created.body.data.booking;
    };

    const booking = await createConfirmedBooking(starts[0]);
    const originalSlots = await AvailabilitySlot.find({ _id: { $in: booking.slotIds } }).lean();

    const requestedResponse = await request(app)
      .post(`/api/v1/bookings/${booking._id}/reschedule`)
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ startAt: starts[1].toISOString(), reason: "Customer appointment conflict." });
    process.env.NODE_ENV = "test";
    if (requestedResponse.status !== 201) {
      throw new Error("Reschedule request failed: " + JSON.stringify(requestedResponse.body));
    }
    const requested = requestedResponse;
    expect(requested.body.data.booking.rescheduleRequest.status).toBe("pending");

    const slotsBeforeApproval = await AvailabilitySlot.find({
      provider: booking.provider._id,
      startAt: { $gte: starts[0], $lt: new Date(starts[1].getTime() + 30 * 60 * 1000) }
    }).sort({ startAt: 1 }).lean();
    expect(slotsBeforeApproval.filter((slot) => slot.startAt < starts[1]).every((slot) => slot.status === "booked")).toBe(true);
    expect(slotsBeforeApproval.filter((slot) => slot.startAt >= starts[1]).every((slot) => slot.status === "available")).toBe(true);

    await request(app)
      .patch(`/api/v1/bookings/${booking._id}/reschedule`)
      .set("Authorization", `Bearer ${providerToken}`)
      .send({ decision: "approve", note: "New appointment confirmed." })
      .expect(200)
      .then((response) => {
        expect(new Date(response.body.data.booking.startAt).toISOString()).toBe(starts[1].toISOString());
        expect(response.body.data.booking.rescheduleRequest.status).toBe("approved");
        expect(response.body.data.booking.rescheduleHistory).toHaveLength(1);
      });

    const releasedOriginal = await AvailabilitySlot.find({ _id: { $in: originalSlots.map((slot) => slot._id) } }).lean();
    expect(releasedOriginal.every((slot) => slot.status === "available" && slot.booking === null)).toBe(true);
    const movedBooking = await (await import("../src/models/Booking.js")).default.findById(booking._id).lean();
    const reservedNewSlots = await AvailabilitySlot.find({ _id: { $in: movedBooking.slotIds } }).lean();
    expect(reservedNewSlots).toHaveLength(2);
    expect(reservedNewSlots.every((slot) => slot.status === "booked" && slot.booking.toString() === booking._id)).toBe(true);

    const rejectedBooking = await createConfirmedBooking(starts[2]);
    await request(app)
      .post(`/api/v1/bookings/${rejectedBooking._id}/reschedule`)
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ startAt: starts[3].toISOString() })
      .expect(201);
    await request(app)
      .patch(`/api/v1/bookings/${rejectedBooking._id}/reschedule`)
      .set("Authorization", `Bearer ${providerToken}`)
      .send({ decision: "reject", note: "Provider is unavailable at that time." })
      .expect(200);

    const rejectedState = await (await import("../src/models/Booking.js")).default.findById(rejectedBooking._id).lean();
    expect(new Date(rejectedState.startAt).toISOString()).toBe(starts[2].toISOString());
    expect(rejectedState.rescheduleRequest.status).toBe("rejected");
    expect(rejectedState.rescheduleHistory[0].decision).toBe("rejected");

    await request(app)
      .post(`/api/v1/bookings/${rejectedBooking._id}/reschedule`)
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ startAt: starts[3].toISOString() })
      .expect(201);
    await request(app)
      .delete(`/api/v1/bookings/${rejectedBooking._id}/reschedule`)
      .set("Authorization", `Bearer ${customerToken}`)
      .expect(200);

    const withdrawnState = await (await import("../src/models/Booking.js")).default.findById(rejectedBooking._id).lean();
    expect(new Date(withdrawnState.startAt).toISOString()).toBe(starts[2].toISOString());
    expect(withdrawnState.rescheduleRequest.status).toBe("withdrawn");
    expect(withdrawnState.rescheduleHistory.map((entry) => entry.decision)).toEqual(["rejected", "withdrawn"]);

    const conflictBooking = await createConfirmedBooking(starts[3]);
    await request(app)
      .post(`/api/v1/bookings/${conflictBooking._id}/reschedule`)
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ startAt: starts[4].toISOString() })
      .expect(201);

    const competingCustomer = await request(app)
      .post("/api/v1/auth/register")
      .send({ name: "Competing Customer", email: "reschedule-conflict@example.test", password: "StrongPassword123" })
      .expect(201);
    await request(app)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${competingCustomer.body.data.accessToken}`)
      .send({ serviceId, startAt: starts[4].toISOString() })
      .expect(201);

    await request(app)
      .patch(`/api/v1/bookings/${conflictBooking._id}/reschedule`)
      .set("Authorization", `Bearer ${providerToken}`)
      .send({ decision: "approve" })
      .expect(409);
    const conflictState = await (await import("../src/models/Booking.js")).default.findById(conflictBooking._id).lean();
    expect(new Date(conflictState.startAt).toISOString()).toBe(starts[3].toISOString());
    expect(conflictState.rescheduleRequest.status).toBe("pending");
    const stillReservedOriginal = await AvailabilitySlot.find({ _id: { $in: conflictBooking.slotIds } }).lean();
    expect(stillReservedOriginal.every((slot) => slot.status === "booked" && slot.booking.toString() === conflictBooking._id)).toBe(true);

    const customerNotifications = await request(app)
      .get("/api/v1/notifications?limit=50")
      .set("Authorization", `Bearer ${customerToken}`)
      .expect(200);
    const bookingNotifications = customerNotifications.body.data.notifications.filter(
      (notification) => [booking._id, rejectedBooking._id].includes(notification.data.bookingId)
    );
    expect(bookingNotifications.some((notification) => notification.type === "booking_reschedule_requested")).toBe(true);
    expect(bookingNotifications.some((notification) => notification.type === "booking_reschedule_updated")).toBe(true);
  });

  it("creates a server-priced Razorpay order, verifies capture, and fully refunds a cancelled booking", async () => {
    const slotMs = 15 * 60 * 1000;
    const startAt = new Date(Math.ceil((Date.now() + 5 * 60 * 60 * 1000) / slotMs) * slotMs);
    await request(app)
      .post("/api/v1/availability")
      .set("Authorization", `Bearer ${providerToken}`)
      .send({
        serviceId,
        startAt: startAt.toISOString(),
        endAt: new Date(startAt.getTime() + 30 * 60 * 1000).toISOString()
      })
      .expect(201);

    const bookingResponse = await request(app)
      .post("/api/v1/bookings")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ serviceId, startAt: startAt.toISOString() })
      .expect(201);
    const bookingId = bookingResponse.body.data.booking._id;

    const previous = {
      keyId: process.env.RAZORPAY_KEY_ID,
      keySecret: process.env.RAZORPAY_KEY_SECRET,
      webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET
    };
    process.env.RAZORPAY_KEY_ID = "rzp_test_integration_key";
    process.env.RAZORPAY_KEY_SECRET = "integration_key_secret";
    process.env.RAZORPAY_WEBHOOK_SECRET = "integration_webhook_secret";

    const orderId = "order_test_integration_123";
    const paymentId = "pay_test_integration_123";
    const refundId = "rfnd_test_integration_123";
    const fetchMock = jest.spyOn(globalThis, "fetch").mockImplementation(async (url, options = {}) => {
      if (String(url).endsWith("/orders") && options.method === "POST") {
        const body = JSON.parse(options.body);
        expect(body.amount).toBe(85000);
        expect(body.currency).toBe("INR");
        return new Response(JSON.stringify({ id: orderId, amount: body.amount, currency: body.currency }), {
          status: 200, headers: { "Content-Type": "application/json" }
        });
      }
      if (String(url).endsWith(`/payments/${paymentId}`) && (!options.method || options.method === "GET")) {
        return new Response(JSON.stringify({
          id: paymentId, order_id: orderId, amount: 85000, currency: "INR", status: "captured", method: "upi"
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      if (String(url).endsWith(`/payments/${paymentId}/refund`) && options.method === "POST") {
        const body = JSON.parse(options.body);
        expect(body.amount).toBe(85000);
        expect(options.headers["X-Refund-Idempotency"]).toBeTruthy();
        return new Response(JSON.stringify({
          id: refundId, payment_id: paymentId, amount: body.amount, status: "pending"
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      }
      throw new Error(`Unexpected Razorpay test request: ${url}`);
    });

    try {
      const orderResponse = await request(app)
        .post(`/api/v1/payments/bookings/${bookingId}/order`)
        .set("Authorization", `Bearer ${customerToken}`)
        .expect(200);
      expect(orderResponse.body.data.order).toMatchObject({
        id: orderId, amount: 85000, currency: "INR"
      });

      const repeatedOrderResponse = await request(app)
        .post(`/api/v1/payments/bookings/${bookingId}/order`)
        .set("Authorization", `Bearer ${customerToken}`)
        .expect(200);
      expect(repeatedOrderResponse.body.data.order).toEqual(orderResponse.body.data.order);
      expect(fetchMock.mock.calls.filter(([url, options]) => String(url).endsWith("/orders") && options?.method === "POST")).toHaveLength(1);

      const { createPaymentSignature } = await import("../src/utils/razorpay-signatures.js");
      await request(app)
        .post("/api/v1/payments/verify")
        .set("Authorization", `Bearer ${customerToken}`)
        .send({
          razorpay_order_id: orderId,
          razorpay_payment_id: paymentId,
          razorpay_signature: createPaymentSignature(orderId, paymentId, process.env.RAZORPAY_KEY_SECRET)
        })
        .expect(200)
        .then((response) => expect(response.body.data.payment.status).toBe("captured"));

      await request(app)
        .patch(`/api/v1/bookings/${bookingId}/status`)
        .set("Authorization", `Bearer ${customerToken}`)
        .send({ status: "cancelled", note: "Integration test cancellation." })
        .expect(200);

      // Repeated administrative retries during the active refund lease must not
      // create another gateway request or rotate the persisted provider key.
      const Payment = (await import("../src/models/Payment.js")).default;
      const refundBeforeRetry = await Payment.findOne({ booking: bookingId }).lean();
      expect(refundBeforeRetry.status).toBe("refund_pending");
      const refundKey = refundBeforeRetry.refundIdempotencyKey;
      const refundRetryResponses = await Promise.all([1, 2].map(() => request(app)
        .post(`/api/v1/payments/admin/bookings/${bookingId}/refund/retry`)
        .set("Authorization", `Bearer ${adminToken}`)));
      expect(refundRetryResponses.map((response) => response.status)).toEqual([202, 202]);
      expect(fetchMock.mock.calls.filter(([url, options]) => (
        String(url).endsWith(`/payments/${paymentId}/refund`) && options?.method === "POST"
      ))).toHaveLength(1);
      const refundAfterRetry = await Payment.findOne({ booking: bookingId }).lean();
      expect(refundAfterRetry.refundIdempotencyKey).toBe(refundKey);
      expect(refundAfterRetry.status).toBe("refund_pending");

      const rawBody = JSON.stringify({
        event: "refund.processed",
        payload: { refund: { entity: { id: refundId, payment_id: paymentId, amount: 85000, currency: "INR", status: "processed" } } }
      });
      const webhookSignature = createHmac("sha256", process.env.RAZORPAY_WEBHOOK_SECRET)
        .update(Buffer.from(rawBody))
        .digest("hex");

      await request(app)
        .post("/api/v1/payments/webhook")
        .set("Content-Type", "application/json")
        .set("x-razorpay-event-id", "evt_test_invalid_signature")
        .set("x-razorpay-signature", "0".repeat(64))
        .send(rawBody)
        .expect(400);

      await request(app)
        .post("/api/v1/payments/webhook")
        .set("Content-Type", "application/json")
        .set("x-razorpay-event-id", "evt_test_refund_processed_123")
        .set("x-razorpay-signature", webhookSignature)
        .send(rawBody)
        .expect(200);

      await request(app)
        .get(`/api/v1/payments/bookings/${bookingId}`)
        .set("Authorization", `Bearer ${customerToken}`)
        .expect(200)
        .then((response) => {
          expect(response.body.data.payment.status).toBe("refunded");
          expect(response.body.data.payment.refundStatus).toBe("processed");
        });

      await request(app)
        .post("/api/v1/payments/webhook")
        .set("Content-Type", "application/json")
        .set("x-razorpay-event-id", "evt_test_refund_processed_123")
        .set("x-razorpay-signature", webhookSignature)
        .send(rawBody)
        .expect(200)
        .then((response) => expect(response.body.duplicate).toBe(true));

      const concurrentEventId = "evt_test_payment_failed_concurrent_123";
      const concurrentRawBody = JSON.stringify({
        event: "payment.failed",
        payload: { payment: { entity: { id: "pay_unmatched_concurrent", order_id: "order_unmatched_concurrent", status: "failed" } } }
      });
      const concurrentSignature = createHmac("sha256", process.env.RAZORPAY_WEBHOOK_SECRET)
        .update(Buffer.from(concurrentRawBody))
        .digest("hex");
      const deliveries = await Promise.all([1, 2].map(() => request(app)
        .post("/api/v1/payments/webhook")
        .set("Content-Type", "application/json")
        .set("x-razorpay-event-id", concurrentEventId)
        .set("x-razorpay-signature", concurrentSignature)
        .send(concurrentRawBody)));
      expect(deliveries.every((response) => [200, 503].includes(response.status))).toBe(true);
      expect(deliveries.some((response) => response.status === 200)).toBe(true);
      const inFlightDelivery = deliveries.find((response) => response.status === 503);
      if (inFlightDelivery) expect(inFlightDelivery.headers["retry-after"]).toBe("30");

      const RazorpayWebhookEvent = (await import("../src/models/RazorpayWebhookEvent.js")).default;
      const processedEvent = await RazorpayWebhookEvent.findOne({ eventId: concurrentEventId });
      expect(processedEvent.status).toBe("processed");
      expect(processedEvent.attempts).toBe(1);
      expect(processedEvent.processingStartedAt).toBeNull();
    } finally {
      fetchMock.mockRestore();
      if (previous.keyId === undefined) delete process.env.RAZORPAY_KEY_ID;
      else process.env.RAZORPAY_KEY_ID = previous.keyId;
      if (previous.keySecret === undefined) delete process.env.RAZORPAY_KEY_SECRET;
      else process.env.RAZORPAY_KEY_SECRET = previous.keySecret;
      if (previous.webhookSecret === undefined) delete process.env.RAZORPAY_WEBHOOK_SECRET;
      else process.env.RAZORPAY_WEBHOOK_SECRET = previous.webhookSecret;
    }
  });

});
