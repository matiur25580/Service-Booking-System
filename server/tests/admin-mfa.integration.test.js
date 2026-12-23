import { afterAll, beforeAll, describe, expect, it, jest } from "@jest/globals";

jest.setTimeout(120000);
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import request from "supertest";
import { getAdminTotpCode } from "../src/utils/admin-mfa.js";

describe("Mandatory administrator MFA and recovery codes", () => {
  let replSet;
  let app;
  let User;
  let AdminAuditLog;
  let admin;

  beforeAll(async () => {
    process.env.NODE_ENV = "test";
    process.env.CLIENT_URL = "http://localhost:3000";
    process.env.AUTH_RATE_LIMIT_TEST_NAMESPACE = "admin-mfa-integration";
    process.env.JWT_ACCESS_SECRET = "admin-mfa-integration-secret-with-sufficient-entropy";
    process.env.ADMIN_MFA_ENCRYPTION_KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: "wiredTiger" }
    });
    await mongoose.connect(replSet.getUri());
    app = (await import("../src/app.js")).default;
    User = (await import("../src/models/User.js")).default;
    AdminAuditLog = (await import("../src/models/AdminAuditLog.js")).default;
    await Promise.all(Object.values(mongoose.models).map((model) => model.syncIndexes()));

    admin = await User.create({
      name: "MFA Administrator",
      email: "mfa-admin@example.test",
      password: "StrongPassword123",
      role: "admin"
    });
  });

  afterAll(async () => {
    await mongoose.disconnect();
    if (replSet) await replSet.stop();
  });

  it("blocks un-enrolled admin sessions and completes mandatory first-login enrollment", async () => {
    const login = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: admin.email, password: "StrongPassword123" })
      .expect(200);
    expect(login.body.mfaRequired).toBe(true);
    expect(login.body.mfaEnrollmentRequired).toBe(true);
    expect(login.body.data.accessToken).toBeUndefined();
    expect(login.headers["set-cookie"]).toBeUndefined();

    const { createAccessToken, createRefreshToken, hashRefreshToken } = await import("../src/utils/tokens.js");
    const RefreshSession = (await import("../src/models/RefreshSession.js")).default;
    const legacyAccessToken = createAccessToken(admin);
    await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${legacyAccessToken}`)
      .expect(401);

    const legacyRefreshToken = createRefreshToken();
    await RefreshSession.create({
      user: admin._id,
      tokenHash: hashRefreshToken(legacyRefreshToken),
      expiresAt: new Date(Date.now() + 60 * 60 * 1000)
    });
    await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", process.env.CLIENT_URL)
      .set("Cookie", `refreshToken=${legacyRefreshToken}`)
      .expect(401);
    const revokedLegacySession = await RefreshSession.findOne({ tokenHash: hashRefreshToken(legacyRefreshToken) });
    expect(revokedLegacySession.revokedAt).toBeTruthy();

    const challengeToken = login.body.data.challengeToken;
    await request(app)
      .post("/api/v1/auth/admin/mfa/setup")
      .send({ challengeToken, password: "WrongPassword123" })
      .expect(401);

    const setup = await request(app)
      .post("/api/v1/auth/admin/mfa/setup")
      .send({ challengeToken, password: "StrongPassword123" })
      .expect(200);
    const secret = setup.body.data.secret;
    expect(setup.body.data.provisioningUri).toContain("otpauth://totp/");
    expect(setup.body.data.provisioningUri).toContain(encodeURIComponent(admin.email));

    const invalidCode = String((Number(getAdminTotpCode(secret)) + 1) % 1000000).padStart(6, "0");
    await request(app)
      .post("/api/v1/auth/admin/mfa/setup/confirm")
      .send({ challengeToken, password: "StrongPassword123", code: invalidCode })
      .expect(400);

    const setupCode = getAdminTotpCode(secret);
    const confirmation = await request(app)
      .post("/api/v1/auth/admin/mfa/setup/confirm")
      .send({ challengeToken, password: "StrongPassword123", code: setupCode })
      .expect(200);
    expect(confirmation.body.data.accessToken).toBeTruthy();
    expect(confirmation.body.data.recoveryCodes).toHaveLength(10);
    expect(confirmation.headers["set-cookie"]).toBeTruthy();

    const stored = await User.findById(admin._id)
      .select("+adminMfaSecretEncrypted +adminMfaRecoveryCodeHashes");
    expect(stored.adminMfaSecretEncrypted).not.toBe(secret);
    expect(stored.adminMfaEnabledAt).toBeTruthy();
    expect(stored.adminMfaRecoveryCodeHashes).toHaveLength(10);
    expect(stored.adminMfaRecoveryCodeHashes).not.toContain(confirmation.body.data.recoveryCodes[0]);
    expect(await AdminAuditLog.countDocuments({ actor: admin._id, action: "admin.mfa_enabled" })).toBe(1);

    const accessToken = confirmation.body.data.accessToken;
    await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(200);

    const recoveryCodes = confirmation.body.data.recoveryCodes;
    const oldChallengeLogin = await request(app)
      .post("/api/v1/auth/admin/mfa/verify")
      .set("Origin", process.env.CLIENT_URL)
      .send({ challengeToken, code: setupCode })
      .expect(401);
    expect(oldChallengeLogin.body.success).toBe(false);

    const passwordLogin = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: admin.email, password: "StrongPassword123" })
      .expect(200);
    expect(passwordLogin.body.mfaRequired).toBe(true);
    expect(passwordLogin.body.mfaEnrollmentRequired).toBe(false);
    expect(passwordLogin.body.data.accessToken).toBeUndefined();
    expect(passwordLogin.headers["set-cookie"]).toBeUndefined();

    const loginChallenge = passwordLogin.body.data.challengeToken;
    await request(app)
      .post("/api/v1/auth/admin/mfa/verify")
      .set("Origin", process.env.CLIENT_URL)
      .send({ challengeToken: loginChallenge, code: invalidCode })
      .expect(401);

    const nextTotpStep = (Math.floor(Date.now() / 30000) + 1) * 30000;
    const loginCode = getAdminTotpCode(secret, nextTotpStep);
    const verified = await request(app)
      .post("/api/v1/auth/admin/mfa/verify")
      .set("Origin", process.env.CLIENT_URL)
      .send({ challengeToken: loginChallenge, code: loginCode })
      .expect(200);
    expect(verified.body.data.accessToken).toBeTruthy();
    expect(verified.headers["set-cookie"]).toBeTruthy();
    await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${verified.body.data.accessToken}`)
      .expect(200);

    const rotatedCookie = verified.headers["set-cookie"][0].split(";")[0];
    await request(app)
      .post("/api/v1/auth/refresh")
      .set("Origin", process.env.CLIENT_URL)
      .set("Cookie", rotatedCookie)
      .expect(200);

    const recoveryLogin = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: admin.email, password: "StrongPassword123" })
      .expect(200);
    const recoveryChallenge = recoveryLogin.body.data.challengeToken;
    const recoveryLoginResult = await request(app)
      .post("/api/v1/auth/admin/mfa/verify")
      .set("Origin", process.env.CLIENT_URL)
      .send({ challengeToken: recoveryChallenge, recoveryCode: recoveryCodes[0] })
      .expect(200);
    expect(recoveryLoginResult.body.data.accessToken).toBeTruthy();

    const reuseLogin = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: admin.email, password: "StrongPassword123" })
      .expect(200);
    await request(app)
      .post("/api/v1/auth/admin/mfa/verify")
      .set("Origin", process.env.CLIENT_URL)
      .send({ challengeToken: reuseLogin.body.data.challengeToken, recoveryCode: recoveryCodes[0] })
      .expect(401);

    const remaining = await User.findById(admin._id).select("+adminMfaRecoveryCodeHashes");
    expect(remaining.adminMfaRecoveryCodeHashes).toHaveLength(9);
    expect(await AdminAuditLog.countDocuments({ actor: admin._id, action: "admin.mfa_recovery_code_used" })).toBe(1);
  });

  it("does not require MFA for customers and never permits them to start admin setup", async () => {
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
    expect(login.body.data.accessToken).toBeTruthy();
    expect(login.body.mfaRequired).toBeUndefined();

    await request(app)
      .post("/api/v1/auth/admin/mfa/setup")
      .send({ challengeToken: "invalid-challenge-token-value", password: "StrongPassword123" })
      .expect(401);
  });
});
