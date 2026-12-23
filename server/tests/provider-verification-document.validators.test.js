import { describe, expect, it } from "@jest/globals";
import { providerDocumentIdSchema, providerDocumentUploadIntentSchema } from "../src/validators/provider-verification-document.validators.js";
const body = { credentialType: "trade_license", filename: "license.pdf", contentType: "application/pdf", fileSize: 1024, idempotencyKey: "f8b3f1d0-4e3a-4d5c-a0f7-0bbf1bb3e55c" };
describe("provider document upload validation", () => {
  it("accepts supported metadata", () => expect(providerDocumentUploadIntentSchema.safeParse({ body, params: {}, query: {} }).success).toBe(true));
  it("rejects unsupported MIME types", () => expect(providerDocumentUploadIntentSchema.safeParse({ body: { ...body, contentType: "text/html" }, params: {}, query: {} }).success).toBe(false));
  it("rejects files over 10 MB", () => expect(providerDocumentUploadIntentSchema.safeParse({ body: { ...body, fileSize: 10 * 1024 * 1024 + 1 }, params: {}, query: {} }).success).toBe(false));
  it("rejects path traversal filenames", () => expect(providerDocumentUploadIntentSchema.safeParse({ body: { ...body, filename: "../license.pdf" }, params: {}, query: {} }).success).toBe(false));
  it("requires a valid document id", () => expect(providerDocumentIdSchema.safeParse({ body: {}, params: { id: "bad" }, query: {} }).success).toBe(false));
});
