import { expect, test } from "@playwright/test";

const API = "**/api/v1/**";
const PROVIDER = { _id: "64b000000000000000000021", name: "Evidence Provider", email: "evidence@example.test", role: "provider" };
const DOCUMENT = { _id: "64b000000000000000000022", originalName: "trade-license.pdf", mimeType: "application/pdf", size: 128, scanStatus: "clean", scannedAt: new Date().toISOString(), uploadedAt: new Date().toISOString() };

test("provider uploads evidence through the verification workspace", async ({ page }) => {
  let documents = [];
  await page.route(API, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace("/api/v1", "");
    const json = (status, payload) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(payload) });
    if (path === "/auth/refresh" && request.method() === "POST") {
      return json(200, { success: true, data: { user: PROVIDER, accessToken: "provider-evidence-token" } });
    }
    if (path === "/provider-verification/mine" && request.method() === "GET") {
      return json(200, { success: true, data: { status: "pending", isVerified: false, verification: { _id: "64b000000000000000000023", legalName: "Evidence Provider Legal Entity", businessType: "individual", serviceRegion: "North District", credentials: [{ type: "trade_license", issuingAuthority: "Municipal Authority" }], documents, status: "pending", effectiveStatus: "pending" } } });
    }
    if (path === "/provider-verification/documents" && request.method() === "POST") {
      documents = [DOCUMENT];
      return json(201, { success: true, message: "Document scanned and uploaded securely.", data: { document: DOCUMENT } });
    }
    return json(404, { success: false, message: `Unexpected API request: ${request.method()} ${path}` });
  });
  await page.route("**/socket.io/**", (route) => route.abort());
  await page.goto("/provider/verification");
  await expect(page.getByRole("heading", { name: "Provider verification" })).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles({
    name: "trade-license.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.7\\nfixture")
  });
  await page.getByRole("button", { name: "Upload securely" }).click();
  await expect(page.getByRole("status")).toContainText("Document scanned and uploaded securely");
  await expect(page.getByText("trade-license.pdf")).toBeVisible();
});
