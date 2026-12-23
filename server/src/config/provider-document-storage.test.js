import { afterEach, describe, expect, it } from "@jest/globals";
import { createProviderDocumentUploadForm } from "./provider-document-storage.js";
const keys = ["PROVIDER_DOCUMENT_S3_BUCKET","PROVIDER_DOCUMENT_S3_REGION","PROVIDER_DOCUMENT_S3_ACCESS_KEY_ID","PROVIDER_DOCUMENT_S3_SECRET_ACCESS_KEY","PROVIDER_DOCUMENT_S3_SESSION_TOKEN","PROVIDER_DOCUMENT_S3_ENDPOINT"];
const previous = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
afterEach(() => { for (const k of keys) { if (previous[k] === undefined) delete process.env[k]; else process.env[k] = previous[k]; } });
describe("provider document S3 POST signing", () => {
  it("creates a signed POST policy with a server-enforced size range", () => {
    Object.assign(process.env, { PROVIDER_DOCUMENT_S3_BUCKET:"private-documents", PROVIDER_DOCUMENT_S3_REGION:"ap-south-1", PROVIDER_DOCUMENT_S3_ACCESS_KEY_ID:"test-access", PROVIDER_DOCUMENT_S3_SECRET_ACCESS_KEY:"test-secret", PROVIDER_DOCUMENT_S3_ENDPOINT:"https://s3.ap-south-1.amazonaws.com" });
    const upload = createProviderDocumentUploadForm({ objectKey:"quarantine/provider/123/file.pdf", contentType:"application/pdf", maxBytes:10*1024*1024 });
    expect(new URL(upload.url).hostname).toBe("s3.ap-south-1.amazonaws.com");
    expect(upload.fields.key).toBe("quarantine/provider/123/file.pdf");
    expect(upload.fields["Content-Type"]).toBe("application/pdf");
    expect(upload.fields["x-amz-signature"]).toMatch(/^[a-f0-9]{64}$/);
    const policy = JSON.parse(Buffer.from(upload.fields.policy, "base64").toString("utf8"));
    expect(policy.conditions).toContainEqual(["content-length-range",1,10*1024*1024]);
  });
  it("fails closed without storage credentials", () => {
    for (const k of keys) delete process.env[k];
    expect(() => createProviderDocumentUploadForm({ objectKey:"quarantine/file.pdf", contentType:"application/pdf" })).toThrow("Provider document private storage is not configured.");
  });
});
