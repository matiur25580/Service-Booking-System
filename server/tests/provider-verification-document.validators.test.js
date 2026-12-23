import { describe, expect, it } from "@jest/globals";
import {
  providerDocumentIdSchema,
  providerDocumentUploadIntentSchema
} from "../src/validators/provider-verification-document.validators.js";

const validBody = {
  credentialType: "trade_license",
  filename: "trade-license.pdf",
  contentType: "application/pdf",
  fileSize: 1024,
  idempotencyKey: "f8b3f1d0-4e3a-4d5c-a0f7-0bbf1bb3e55c"
};

describe("provider document upload validation", () => {
  it("accepts supported document metadata", () => {
    expect(providerDocumentUploadIntentSchema.safeParse({
      body: validBody, params: {}, query: {}
    }).success).toBe(true);
  });

  it("rejects unsupported MIME types", () => {
    expect(providerDocumentUploadIntentSchema.safeParse({
      body: { ...validBody, contentType: "text/html" }, params: {}, query: {}
    }).success).toBe(false);
  });

  it("rejects documents larger than 10 MB", () => {
    expect(providerDocumentUploadIntentSchema.safeParse({
      body: { ...validBody, fileSize: 10 * 1024 * 1024 + 1 }, params: {}, query: {}
    }).success).toBe(false);
  });

  it("rejects path traversal filenames", () => {
    expect(providerDocumentUploadIntentSchema.safeParse({
      body: { ...validBody, filename: "../private.pdf" }, params: {}, query: {}
    }).success).toBe(false);
  });

  it("requires a valid document id", () => {
    expect(providerDocumentIdSchema.safeParse({
      body: {}, params: { id: "not-an-object-id" }, query: {}
    }).success).toBe(false);
  });
});
