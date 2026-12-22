import { expect, test } from "@playwright/test";

const API = "**/api/v1/**";
const ADMIN = {
  _id: "64b000000000000000000099",
  name: "MFA Admin",
  email: "mfa-admin@example.test",
  role: "admin",
  adminMfaEnabled: true
};

test("administrator login requires a valid authenticator challenge", async ({ page }) => {
  await page.route(API, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname.replace("/api/v1", "");
    const json = (status, payload) => route.fulfill({
      status,
      contentType: "application/json",
      body: JSON.stringify(payload)
    });

    if (path === "/auth/refresh" && request.method() === "POST") {
      return json(401, { success: false, message: "No active session." });
    }
    if (path === "/auth/login" && request.method() === "POST") {
      return json(200, {
        success: true,
        mfaRequired: true,
        data: { challengeToken: "single-use-test-challenge-token", expiresInSeconds: 300 }
      });
    }
    if (path === "/auth/admin/mfa/verify" && request.method() === "POST") {
      const body = JSON.parse(request.postData() || "{}");
      if (body.challengeToken !== "single-use-test-challenge-token" || body.code !== "123456") {
        return json(401, { success: false, message: "Authenticator code is invalid." });
      }
      return json(200, {
        success: true,
        data: { user: ADMIN, accessToken: "verified-admin-access-token" }
      });
    }
    return json(404, { success: false, message: `Unexpected API request: ${request.method()} ${path}` });
  });
  await page.route("**/socket.io/**", (route) => route.abort());

  await page.goto("/login");
  await page.getByLabel("Email address").fill(ADMIN.email);
  await page.getByLabel("Password").fill("StrongPassword123");
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page.getByText(/Password verified/i)).toBeVisible();
  await page.getByLabel("Authenticator code").fill("000000");
  await page.getByRole("button", { name: "Verify code" }).click();
  await expect(page.getByText("Authenticator code is invalid.", { exact: true })).toBeVisible();

  await page.getByLabel("Authenticator code").fill("123456");
  await page.getByRole("button", { name: "Verify code" }).click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByRole("heading", { name: "Hello, MFA Admin" })).toBeVisible();
});
