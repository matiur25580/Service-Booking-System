import { afterAll, beforeAll, describe, expect, it, jest } from "@jest/globals";

jest.setTimeout(120000);
import mongoose from "mongoose";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import request from "supertest";

describe("Trusted-operator administrator MFA recovery", () => {
  let replSet;
  let app;
  let User;
  let AdminAuditLog;
  let AdminMfaRecoveryRequest;
  let RefreshSession;
  let createAccessToken;
  let createRefreshToken;
  let hashRefreshToken;
  let encryptAdminMfaSecret;
  let generateAdminMfaSecret;
  let getAdminTotpCode;

  beforeAll(async () => {
    process.env.NODE_ENV = "test";
    process.env.CLIENT_URL = "http://localhost:3000";
    process.env.AUTH_RATE_LIMIT_TEST_NAMESPACE = "admin-mfa-trusted-recovery";
    process.env.JWT_ACCESS_SECRET = "admin-mfa-trusted-recovery-test-secret-with-sufficient-entropy";
    process.env.ADMIN_MFA_ENCRYPTION_KEY = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

    replSet = await MongoMemoryReplSet.create({
      replSet: { count: 1, storageEngine: "wiredTiger" }
    });
    await mongoose.connect(replSet.getUri());
    app = (await import("../src/app.js")).default;
    User = (await import("../src/models/User.js")).default;
    AdminAuditLog = (await import("../src/models/AdminAuditLog.js")).default;
    AdminMfaRecoveryRequest = (await import("../src/models/AdminMfaRecoveryRequest.js")).default;
    RefreshSession = (await import("../src/models/RefreshSession.js")).default;
    const tokens = await import("../src/utils/tokens.js");
    createAccessToken = tokens.createAccessToken;
    createRefreshToken = tokens.createRefreshToken;
    hashRefreshToken = tokens.hashRefreshToken;
    const mfa = await import("../src/utils/admin-mfa.js");
    encryptAdminMfaSecret = mfa.encryptAdminMfaSecret;
    generateAdminMfaSecret = mfa.generateAdminMfaSecret;
    getAdminTotpCode = mfa.getAdminTotpCode;
    await Promise.all(Object.values(mongoose.models).map((model) => model.syncIndexes()));
  });

  afterAll(async () => {
    await mongoose.disconnect();
    if (replSet) await replSet.stop();
  });

  const createEnrolledAdmin = async ({ email, permissions = [] }) => {
    const secret = generateAdminMfaSecret();
    const user = await User.create({
      name: "Recovery Operator",
      email,
      password: "StrongPassword123",
      role: "admin",
      adminPermissions: permissions,
      adminMfaSecretEncrypted: encryptAdminMfaSecret(secret),
      adminMfaEnabledAt: new Date(),
      adminMfaLastUsedStep: Math.floor(Date.now() / 30000) - 2,
      adminMfaRecoveryCodeHashes: ["old-recovery-hash"]
    });
    return {
      user,
      secret,
      token: createAccessToken(user),
      code: getAdminTotpCode(secret)
    };
  };

  it("requires a dedicated grant and enforces a different approver before atomic MFA reset", async () => {
    const requester = await createEnrolledAdmin({
      email: "recovery-requester@example.test",
      permissions: ["admin:mfa-recovery"]
    });
    const approver = await createEnrolledAdmin({
      email: "recovery-approver@example.test",
      permissions: ["admin:mfa-recovery"]
    });
    const target = await createEnrolledAdmin({ email: "recovery-target@example.test" });
    const legacyAccessToken = createAccessToken(target.user);
    const targetRefreshToken = createRefreshToken();
    await RefreshSession.create({
      user: target.user._id,
      familyId: "target-recovery-family",
      tokenHash: hashRefreshToken(targetRefreshToken),
      expiresAt: new Date(Date.now() + 60 * 60 * 1000)
    });

    const deniedOperator = await createEnrolledAdmin({ email: "recovery-unprivileged@example.test" });
    await request(app)
      .post("/api/v1/admin/security/mfa-recovery-requests")
      .set("Authorization", `Bearer ${deniedOperator.token}`)
      .set("Origin", process.env.CLIENT_URL)
      .send({
        targetAdminId: target.user._id.toString(),
        password: "StrongPassword123",
        code: deniedOperator.code,
        incidentReference: "INC-2026-104",
        verificationMethod: "pre_registered_phone",
        identityVerified: true
      })
      .expect(403);

    const created = await request(app)
      .post("/api/v1/admin/security/mfa-recovery-requests")
      .set("Authorization", `Bearer ${requester.token}`)
      .set("Origin", process.env.CLIENT_URL)
      .send({
        targetAdminId: target.user._id.toString(),
        password: "StrongPassword123",
        code: requester.code,
        incidentReference: "INC-2026-104",
        verificationMethod: "pre_registered_phone",
        identityVerified: true
      })
      .expect(201);

    const requestId = created.body.data.id;
    expect(created.body.data.status).toBe("pending");

    await request(app)
      .post(`/api/v1/admin/security/mfa-recovery-requests/${requestId}/approve`)
      .set("Authorization", `Bearer ${requester.token}`)
      .set("Origin", process.env.CLIENT_URL)
      .send({
        password: "StrongPassword123",
        code: requester.code,
        identityVerified: true
      })
      .expect(409);

    const listing = await request(app)
      .get("/api/v1/admin/security/mfa-recovery-requests")
      .set("Authorization", `Bearer ${approver.token}`)
      .set("Origin", process.env.CLIENT_URL)
      .expect(200);
    expect(listing.body.data.requests).toHaveLength(1);
    expect(listing.body.data.requests[0].target.email).toBe(target.user.email);
    expect(JSON.stringify(listing.body)).not.toContain(target.secret);
    expect(JSON.stringify(listing.body)).not.toContain("old-recovery-hash");

    const approved = await request(app)
      .post(`/api/v1/admin/security/mfa-recovery-requests/${requestId}/approve`)
      .set("Authorization", `Bearer ${approver.token}`)
      .set("Origin", process.env.CLIENT_URL)
      .send({
        password: "StrongPassword123",
        code: approver.code,
        identityVerified: true
      })
      .expect(200);

    expect(approved.body.data.reenrollmentRequired).toBe(true);
    const recovered = await User.findById(target.user._id)
      .select("+adminMfaSecretEncrypted +adminMfaRecoveryCodeHashes +adminMfaChallengeHash");
    expect(recovered.adminMfaSecretEncrypted).toBeNull();
    expect(recovered.adminMfaEnabledAt).toBeNull();
    expect(recovered.adminMfaRecoveryCodeHashes).toHaveLength(0);
    expect(recovered.adminMfaChallengeHash).toBeNull();
    expect(recovered.authVersion).toBe(1);

    const revoked = await RefreshSession.findOne({ tokenHash: hashRefreshToken(targetRefreshToken) });
    expect(revoked.revokedAt).toBeTruthy();
    await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${legacyAccessToken}`)
      .expect(401);

    const storedRequest = await AdminMfaRecoveryRequest.findById(requestId).lean();
    expect(storedRequest.status).toBe("approved");
    expect(storedRequest.approver.toString()).toBe(approver.user._id.toString());
    expect(await AdminAuditLog.countDocuments({
      targetId: target.user._id,
      action: "admin.mfa_recovery_requested"
    })).toBe(1);
    expect(await AdminAuditLog.countDocuments({
      targetId: target.user._id,
      action: "admin.mfa_recovery_approved"
    })).toBe(1);
  });

  it("rejects requester self-recovery and stale or invalid step-up credentials", async () => {
    const operator = await createEnrolledAdmin({
      email: "recovery-self@example.test",
      permissions: ["admin:mfa-recovery"]
    });
    const target = await createEnrolledAdmin({ email: "recovery-self-target@example.test" });

    await request(app)
      .post("/api/v1/admin/security/mfa-recovery-requests")
      .set("Authorization", `Bearer ${operator.token}`)
      .set("Origin", process.env.CLIENT_URL)
      .send({
        targetAdminId: operator.user._id.toString(),
        password: "StrongPassword123",
        code: operator.code,
        incidentReference: "INC-2026-105",
        verificationMethod: "in_person",
        identityVerified: true
      })
      .expect(409);

    await request(app)
      .post("/api/v1/admin/security/mfa-recovery-requests")
      .set("Authorization", `Bearer ${operator.token}`)
      .set("Origin", process.env.CLIENT_URL)
      .send({
        targetAdminId: target.user._id.toString(),
        password: "WrongPassword123",
        code: operator.code,
        incidentReference: "INC-2026-106",
        verificationMethod: "in_person",
        identityVerified: true
      })
      .expect(401);

    expect(await AdminMfaRecoveryRequest.countDocuments({ target: target.user._id })).toBe(0);
    const unchanged = await User.findById(target.user._id);
    expect(unchanged.adminMfaEnabledAt).toBeTruthy();
  });
});
