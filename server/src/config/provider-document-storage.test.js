import { afterEach, describe, expect, it } from "@jest/globals";
import { createPresignedObjectUrl } from "./provider-document-storage.js";
const keys = ["PROVIDER_DOCUMENT_S3_BUCKET","PROVIDER_DOCUMENT_S3_REGION","PROVIDER_DOCUMENT_S3_ACCESS_KEY_ID","PROVIDER_DOCUMENT_S3_SECRET_ACCESS_KEY","PROVIDER_DOCUMENT_S3_SESSION_TOKEN","PROVIDER_DOCUMENT_S3_ENDPOINT"];
const previous = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
afterEach(() => { for (const k of keys) { if (previous[k] === undefined) delete process.env[k]; else process.env[k] = previous[k]; } });
describe("provider document S3 signing", () => {
  it("creates a signed PUT URL binding Content-Type", () => {
    Object.assign(process.env, { PROVIDER_DOCUMENT_S3_BUCKET:"private-documents", PROVIDER_DOCUMENT_S3_REGION:"ap-south-1", PROVIDER_DOCUMENT_S3_ACCESS_KEY_ID:"test-access", PROVIDER_DOCUMENT_S3_SECRET_ACCESS_KEY:"test-secret", PROVIDER_DOCUMENT_S3_ENDPOINT:"https://s3.ap-south-1.amazonaws.com" });
    const url = new URL(createPresignedObjectUrl({ objectKey:"quarantine/provider/123/file.pdf", method:"PUT", expiresInSeconds:300, contentType:"application/pdf" }));
    expect(url.searchParams.get("X-Amz-Algorithm")).toBe("AWS4-HMAC-SHA256");
    expect(url.searchParams.get("X-Amz-Expires")).toBe("300");
    expect(url.searchParams.get("X-Amz-SignedHeaders")).toBe("content-type;host");
    expect(url.searchParams.get("X-Amz-Signature")).toMatch(/^[a-f0-9]{64}$/);
  });
  it("fails closed without storage credentials", () => {
    for (const k of keys) delete process.env[k];
    expect(() => createPresignedObjectUrl({ objectKey:"quarantine/file.pdf", method:"PUT", expiresInSeconds:300, contentType:"application/pdf" })).toThrow("Provider document private storage is not configured.");
  });
});
