import { afterAll, beforeAll, describe, expect, it, jest } from "@jest/globals";
import mongoose from "mongoose";
import { randomUUID } from "node:crypto";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import request from "supertest";
import { getAdminTotpCode } from "../src/utils/admin-mfa.js";

jest.unstable_mockModule("../src/services/provider-verification-security.js", () => ({
  scanAndStoreProviderDocument: jest.fn(async (buffer, metadata) => ({
    storageKey: `test/${metadata.providerId}/${randomUUID()}.pdf`,
    originalName: metadata.originalName,
    mimeType: "application/pdf",
    size: buffer.length,
    sha256: "a".repeat(64),
    scanStatus: "clean",
    scannedAt: new Date()
  })),
  createProviderDocumentReadUrl: jest.fn(async ({ storageKey }) => `https://private-storage.example.test/${storageKey}`),
  deleteProviderDocumentObject: jest.fn(async () => {})
}));
describe("Provider verification API integration", () => {
  let replSet;
  let app;
  let User;
  let Document;
  let providerToken;
  let customerToken;
  let adminToken;

  beforeAll(async () => {
    process.env.CLIENT_URL = "http://localhost:3000";
    process.env.AUTH_RATE_LIMIT_TEST_NAMESPACE = "provider-verification-integration";
    process.env.JWT_ACCESS_SECRET = "provider-verification-integration-secret-long-enough";
    process.env.ADMIN_MFA_ENCRYPTION_KEY = Buffer.alloc(32, 1).toString("hex");
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: "wiredTiger" } });
    await mongoose.connect(replSet.getUri());
    app = (await import("../src/app.js")).default;
    User = (await import("../src/models/User.js")).default;
    Document = (await import("../src/models/ProviderVerificationDocument.js")).default;
    await Promise.all(Object.values(mongoose.models).map((model) => model.syncIndexes()));

    const provider = await request(app).post("/api/v1/auth/register").send({
      name: "Verified Provider", email: "verified-provider@example.test",
      password: "StrongPassword123", role: "provider"
    }).expect(201);
    providerToken = provider.body.data.accessToken;

    const customer = await request(app).post("/api/v1/auth/register").send({
      name: "Verification Customer", email: "verification-customer@example.test",
      password: "StrongPassword123"
    }).expect(201);
    customerToken = customer.body.data.accessToken;

    const admin = await User.create({
      name: "Trust Admin", email: "trust-admin@example.test",
      password: "StrongPassword123", role: "admin"
    });
    const login = await request(app).post("/api/v1/auth/login")
      .send({ email: admin.email, password: "StrongPassword123" }).expect(200);
    expect(login.body.mfaEnrollmentRequired).toBe(true);
    const setup = await request(app).post("/api/v1/auth/admin/mfa/setup")
      .send({ challengeToken: login.body.data.challengeToken, password: "StrongPassword123" })
      .expect(200);
    const confirmation = await request(app).post("/api/v1/auth/admin/mfa/setup/confirm")
      .send({
        challengeToken: login.body.data.challengeToken,
        password: "StrongPassword123",
        code: getAdminTotpCode(setup.body.data.secret)
      }).expect(200);
    adminToken = confirmation.body.data.accessToken;
    expect(confirmation.body.data.recoveryCodes).toHaveLength(10);
  });

  afterAll(async () => {
    await mongoose.disconnect();
    if (replSet) await replSet.stop();
  });

  it("enforces provider-only submission, admin-only decisions, audit history and credential expiry", async () => {
    await request(app).get("/api/v1/provider-verification/mine")
      .set("Authorization", `Bearer ${customerToken}`).expect(403);

    await request(app).put("/api/v1/provider-verification")
      .set("Authorization", `Bearer ${providerToken}`)
      .send({
        legalName: "Verified Provider Legal Entity",
        businessName: "North Star Repairs",
        businessType: "sole_proprietorship",
        serviceRegion: "Uttar Dinajpur, West Bengal",
        credentials: [{
          type: "trade_license",
          issuingAuthority: "Local Municipal Authority",
          referenceCode: "PUBLIC-REGISTRY-REF-42",
          expiresAt: new Date(Date.now() + 180 * 86400000).toISOString()
        }]
      }).expect(201);

    const mine = await request(app).get("/api/v1/provider-verification/mine")
      .set("Authorization", `Bearer ${providerToken}`).expect(200);
    expect(mine.body.data.status).toBe("pending");
    expect(mine.body.data.isVerified).toBe(false);


    await request(app).put("/api/v1/provider-verification")
      .set("Authorization", `Bearer ${providerToken}`)
      .send({
        legalName: "Verified Provider Legal Entity",
        businessType: "individual",
        serviceRegion: "Uttar Dinajpur",
        credentials: [{ type: "other", issuingAuthority: "Authority" }]
      }).expect(409);

    const queue = await request(app).get("/api/v1/admin/provider-verifications?status=pending")
      .set("Authorization", `Bearer ${adminToken}`).expect(200);
    expect(queue.body.data.verifications).toHaveLength(1);
    const verificationId = queue.body.data.verifications[0]._id;

    await request(app).patch(`/api/v1/admin/provider-verifications/${verificationId}/review`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ decision: "approve", note: "Reviewed.", validUntil: new Date(Date.now() + 365 * 86400000).toISOString() })
      .expect(409);

    await request(app).post("/api/v1/provider-verification/documents")
      .set("Authorization", `Bearer ${providerToken}`)
      .attach("document", Buffer.from("%PDF-1.7\\nprovider evidence fixture"), { filename: "trade-license.pdf", contentType: "application/pdf" })
      .expect(201);



    const uploadEvidence = () => request(app).post("/api/v1/provider-verification/documents")
      .set("Authorization", `Bearer ${providerToken}`)
      .attach("document", Buffer.from("%PDF-1.7 evidence"), { filename: "evidence.pdf", contentType: "application/pdf" });
    for (let i = 0; i < 4; i++) await uploadEvidence().expect(201);
    await uploadEvidence().expect(409);
    const active = await Document.find({ verification: verificationId, deletedAt: null }).sort({ slot: 1 });
    expect(active.map(({ slot }) => slot)).toEqual([0, 1, 2, 3, 4]);
    await Document.updateOne({ _id: active[1]._id }, { $set: { deletedAt: new Date() } });
    await uploadEvidence().expect(201);
    const replacement = await Document.find({ verification: verificationId, deletedAt: null }).sort({ slot: 1 });
    expect(replacement.map(({ slot }) => slot)).toEqual([0, 1, 2, 3, 4]);

    await request(app).patch(`/api/v1/admin/provider-verifications/${verificationId}/review`)
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ decision: "approve", validUntil: new Date(Date.now() + 365 * 86400000).toISOString() })
      .expect(403);

    await request(app).patch(`/api/v1/admin/provider-verifications/${verificationId}/review`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ decision: "approve" }).expect(400);

    const validUntil = new Date(Date.now() + 120 * 86400000);
    await request(app).patch(`/api/v1/admin/provider-verifications/${verificationId}/review`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ decision: "approve", note: "Registry details checked.", validUntil: validUntil.toISOString() })
      .expect(200);

    const updatedUser = await User.findOne({ email: "verified-provider@example.test" }).lean();
    expect(updatedUser.providerVerificationStatus).toBe("approved");
    expect(updatedUser.providerVerificationExpiresAt).toBeTruthy();

    const approvedMine = await request(app).get("/api/v1/provider-verification/mine")
      .set("Authorization", `Bearer ${providerToken}`).expect(200);
    expect(approvedMine.body.data.isVerified).toBe(true);
    expect(approvedMine.body.data.verification.effectiveStatus).toBe("approved");

    await request(app).patch(`/api/v1/admin/provider-verifications/${verificationId}/review`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ decision: "reject", note: "Duplicate review attempt." }).expect(409);

    const documentId = approvedMine.body.data.verification.documents[0]._id;
    await request(app).get(`/api/v1/admin/provider-verifications/${verificationId}/documents/${documentId}/access`)
      .set("Authorization", `Bearer ${customerToken}`).expect(403);
    const documentAccess = await request(app).get(`/api/v1/admin/provider-verifications/${verificationId}/documents/${documentId}/access`)
      .set("Authorization", `Bearer ${adminToken}`).expect(200);
    expect(documentAccess.body.data.expiresInSeconds).toBe(60);
    expect(documentAccess.body.data.url).toContain("private-storage.example.test");

    const audit = await request(app).get("/api/v1/admin/audit-logs")
      .set("Authorization", `Bearer ${adminToken}`).expect(200);
    expect(audit.body.data.logs.some((entry) => entry.action === "provider.verification_approved")).toBe(true);
    expect(audit.body.data.logs.some((entry) => entry.action === "provider.verification_document_accessed")).toBe(true);
  });
});
