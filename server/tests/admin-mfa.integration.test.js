import { afterAll, beforeAll, describe, expect, it, jest } from "@jest/globals";

jest.setTimeout(120000);
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import request from "supertest";
import { getAdminTotpCode } from "../src/utils/admin-mfa.js";

describe("Administrator TOTP MFA", () => {
  let replSet;
  let app;
  let User;
  let admin;
  let adminToken;
  let initialRefreshCookie;

  beforeAll(async () => {
    process.env.NODE_ENV = "test";
    process.env.CLIENT_URL = "http://localhost:3000";
    process.env.JWT_ACCESS_SECRET = "admin-mfa-integration-secret-with-sufficient-entropy";
    process.env.ADMIN_MFA_ENCRYPTION_KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: "wiredTiger" }
    });
    await mongoose.connect(replSet.getUri());
    app = (await import("../src/app.js")).default;
    User = (await import("../src/models/User.js")).default;
    await Promise.all(Object.values(mongoose.models).map((model) => model.syncIndexes()));

    admin = await User.create({
      name: "MFA Administrator",
      email: "mfa-admin@example.test",
      password: "StrongPassword123",
      role: "admin"
    });
    const login = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: admin.email, password: "StrongPassword123" })
      .expect(200);
    adminToken = login.body.data.accessToken;
    initialRefreshCookie = login.headers["set-cookie"][0].split(";")[0];
  });

  afterAll(async () => {
    await mongoose.disconnect();
    if (replSet) await replSet.stop();
  });

  it("enrolls an administrator, challenges future logins, and prevents challenge/code replay", async () => {
    const enrollment = await request(app)
      .post("/api/v1/auth/admin/mfa/enroll")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ password: "WrongPassword123" })
      .expect(401);
    expect(enrollment.body.success).toBe(false);

    const setup = await request(app)
      .post("/api/v1/auth/admin/mfa/enroll")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ password: "StrongPassword123" })
      .expect(200);
    const secret = setup.body.data.secret;
    expect(setup.body.data.provisioningUri).toContain("otpauth://totp/");
    expect(setup.body.data.provisioningUri).toContain(encodeURIComponent(admin.email));

    const invalidCode = String((Number(getAdminTotpCode(secret)) + 1) % 1000000).padStart(6, "0");
    await request(app)
      .post("/api/v1/auth/admin/mfa/confirm")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ password: "StrongPassword123", code: invalidCode })
      .expect(400);

    const setupCode = getAdminTotpCode(secret);
    const confirmation = await request(app)
      .post("/api/v1/auth/admin/mfa/confirm")
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ password: "StrongPassword123", code: setupCode })
      .expect(200);
    expect(confirmation.body.message).toMatch(/MFA enabled/i);
    await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${adminToken}`)
      .expect(401);

    const stored = await User.findById(admin._id).select("+adminMfaSecretEncrypted");
    const AdminAuditLog = (await import("../src/models/AdminAuditLog.js")).default;
    expect(await AdminAuditLog.countDocuments({ actor: admin._id, action: "admin.mfa_enabled" })).toBe(1);
    expect(stored.adminMfaSecretEncrypted).not.toBe(secret);
    expect(stored.adminMfaEnabledAt).toBeTruthy();

    const oldRefresh = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", process.env.CLIENT_URL)
      .set("Cookie", initialRefreshCookie)
      .expect(401);
    expect(oldRefresh.body.success).toBe(false);

    const passwordLogin = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: admin.email, password: "StrongPassword123" })
      .expect(200);
    expect(passwordLogin.body.mfaRequired).toBe(true);
    expect(passwordLogin.body.data.accessToken).toBeUndefined();
    expect(passwordLogin.headers["set-cookie"]).toBeUndefined();

    const challengeToken = passwordLogin.body.data.challengeToken;
    await request(app)
      .post("/api/v1/auth/admin/mfa/verify")
      .set("Origin", process.env.CLIENT_URL)
      .send({ challengeToken, code: invalidCode })
      .expect(401);

    const nextTotpStep = (Math.floor(Date.now() / 30000) + 1) * 30000;
    const loginCode = getAdminTotpCode(secret, nextTotpStep);
    const verified = await request(app)
      .post("/api/v1/auth/admin/mfa/verify")
      .set("Origin", process.env.CLIENT_URL)
      .send({ challengeToken, code: loginCode })
      .expect(200);
    expect(verified.body.data.accessToken).toBeTruthy();
    expect(verified.headers["set-cookie"]).toBeTruthy();
    await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${verified.body.data.accessToken}`)
      .expect(200);

    const rotatedCookie = verified.headers["set-cookie"][0].split(";")[0];
    const refreshed = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", process.env.CLIENT_URL)
      .set("Cookie", rotatedCookie)
      .expect(200);
    await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${refreshed.body.data.accessToken}`)
      .expect(200);
    expect(refreshed.body.data.user.adminMfaEnabled).toBe(true);

    await request(app)
      .post("/api/v1/auth/admin/mfa/verify")
      .set("Origin", process.env.CLIENT_URL)
      .send({ challengeToken, code: loginCode })
      .expect(401);

    const secondChallenge = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: admin.email, password: "StrongPassword123" })
      .expect(200);
    await request(app)
      .post("/api/v1/auth/admin/mfa/verify")
      .set("Origin", process.env.CLIENT_URL)
      .send({ challengeToken: secondChallenge.body.data.challengeToken, code: loginCode })
      .expect(401);
  });

  it("does not allow non-admin accounts to enroll MFA", async () => {
    const customer = await User.create({
      name: "MFA Customer",
      email: "mfa-customer@example.test",
      password: "StrongPassword123",
      role: "customer"
    });
    const login = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: customer.email, password: "StrongPassword123" })
      .expect(200);
    await request(app)
      .post("/api/v1/auth/admin/mfa/enroll")
      .set("Authorization", `Bearer ${login.body.data.accessToken}`)
      .send({ password: "StrongPassword123" })
      .expect(403);
  });
});
