import { afterEach, describe, expect, it } from "@jest/globals";
import { createPresignedObjectUrl } from "./provider-document-storage.js";

const keys = [
  "PROVIDER_DOCUMENT_S3_BUCKET", "PROVIDER_DOCUMENT_S3_REGION",
  "PROVIDER_DOCUMENT_S3_ACCESS_KEY_ID", "PROVIDER_DOCUMENT_S3_SECRET_ACCESS_KEY",
  "PROVIDER_DOCUMENT_S3_SESSION_TOKEN", "PROVIDER_DOCUMENT_S3_ENDPOINT"
];
const previous = Object.fromEntries(keys.map((key) => [key, process.env[key]]));

afterEach(() => {
  for (const key of keys) {
    if (previous[key] === undefined) delete process.env[key];
    else process.env[key] = previous[key];
  }
});

describe("provider document S3 signing", () => {
  it("creates a short-lived, signed PUT URL with content type binding", () => {
    Object.assign(process.env, {
      PROVIDER_DOCUMENT_S3_BUCKET: "private-documents",
      PROVIDER_DOCUMENT_S3_REGION: "ap-south-1",
      PROVIDER_DOCUMENT_S3_ACCESS_KEY_ID: "test-access-key",
      PROVIDER_DOCUMENT_S3_SECRET_ACCESS_KEY: "test-secret-key",
      PROVIDER_DOCUMENT_S3_ENDPOINT: "https://s3.ap-south-1.amazonaws.com"
    });
    const url = new URL(createPresignedObjectUrl({
      objectKey: "quarantine/provider/123/file.pdf",
      method: "PUT",
      expiresInSeconds: 300,
      contentType: "application/pdf"
    }));
    expect(url.hostname).toBe("s3.ap-south-1.amazonaws.com");
    expect(url.pathname).toContain("/private-documents/quarantine/provider/123/file.pdf");
    expect(url.searchParams.get("X-Amz-Algorithm")).toBe("AWS4-HMAC-SHA256");
    expect(url.searchParams.get("X-Amz-Expires")).toBe("300");
    expect(url.searchParams.get("X-Amz-SignedHeaders")).toBe("content-type;host");
    expect(url.searchParams.get("X-Amz-Signature")).toMatch(/^[a-f0-9]{64}$/);
  });

  it("fails closed when private storage credentials are missing", () => {
    for (const key of keys) delete process.env[key];
    expect(() => createPresignedObjectUrl({
      objectKey: "quarantine/file.pdf", method: "PUT", expiresInSeconds: 300,
      contentType: "application/pdf"
    })).toThrow("Provider document private storage is not configured.");
  });
});
