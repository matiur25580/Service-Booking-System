import { afterEach, beforeEach, describe, expect, it, jest } from "@jest/globals";

describe("Provider verification document security", () => {
  beforeEach(() => { delete process.env.CLAMAV_HOST; delete process.env.CLAMAV_PORT; });
  afterEach(() => { jest.resetModules(); });

  it("rejects files whose signature does not match an allowed document type", async () => {
    const { scanAndStoreProviderDocument } = await import("../src/services/provider-verification-security.js");
    await expect(scanAndStoreProviderDocument(Buffer.from("not a document"), { providerId: "provider-1", originalName: "fake.pdf", declaredMimeType: "application/pdf" })).rejects.toMatchObject({ statusCode: 415 });
  });

  it("fails closed when the malware scanner is not configured", async () => {
    const { scanAndStoreProviderDocument } = await import("../src/services/provider-verification-security.js");
    await expect(scanAndStoreProviderDocument(Buffer.from("%PDF-1.7\\nvalid-looking-pdf"), { providerId: "provider-1", originalName: "license.pdf", declaredMimeType: "application/pdf" })).rejects.toMatchObject({ statusCode: 503 });
  });
});
