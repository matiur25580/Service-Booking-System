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
  await page.getByRole("button", { name: "Verify sign-in" }).click();
  await expect(page.getByText("Authenticator code is invalid.", { exact: true })).toBeVisible();

  await page.getByLabel("Authenticator code").fill("123456");
  await page.getByRole("button", { name: "Verify sign-in" }).click();
  await expect(page).toHaveURL(/\/account$/);
  await expect(page.getByRole("heading", { name: "Hello, MFA Admin" })).toBeVisible();
});


test("first administrator login must enroll MFA and save one-time recovery codes", async ({ page }) => {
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
        mfaEnrollmentRequired: true,
        data: { challengeToken: "first-login-admin-challenge-token", expiresInSeconds: 300 }
      });
    }
    if (path === "/auth/admin/mfa/setup" && request.method() === "POST") {
      const body = JSON.parse(request.postData() || "{}");
      if (body.challengeToken !== "first-login-admin-challenge-token" || body.password !== "StrongPassword123") {
        return json(401, { success: false, message: "Password confirmation failed." });
      }
      return json(200, {
        success: true,
        data: {
          secret: "JBSWY3DPEHPK3PXP",
          provisioningUri: "otpauth://totp/Service%20Booking%20Admin%3Amfa-admin%40example.test?secret=JBSWY3DPEHPK3PXP",
          expiresAt: new Date(Date.now() + 600000).toISOString()
        }
      });
    }
    if (path === "/auth/admin/mfa/setup/confirm" && request.method() === "POST") {
      const body = JSON.parse(request.postData() || "{}");
      if (body.challengeToken !== "first-login-admin-challenge-token" || body.code !== "123456") {
        return json(400, { success: false, message: "The authenticator code is invalid or expired." });
      }
      return json(200, {
        success: true,
        data: {
          user: ADMIN,
          accessToken: "enrolled-admin-access-token",
          recoveryCodes: [
            "A1B2-C3D4-E5F6-0708", "B1C2-D3E4-F5A6-1708",
            "C1D2-E3F4-A5B6-2708", "D1E2-F3A4-B5C6-3708",
            "E1F2-A3B4-C5D6-4708", "F1A2-B3C4-D5E6-5708",
            "A2B3-C4D5-E6F7-6708", "B2C3-D4E5-F6A7-7708",
            "C2D3-E4F5-A6B7-8708", "D2E3-F4A5-B6C7-9708"
          ]
        }
      });
    }
    return json(404, { success: false, message: `Unexpected API request: ${request.method()} ${path}` });
  });
  await page.route("**/socket.io/**", (route) => route.abort());

  await page.goto("/login");
  await page.getByLabel("Email address").fill(ADMIN.email);
  await page.getByLabel("Password").fill("StrongPassword123");
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page.getByText(/must enable authenticator-based MFA/i)).toBeVisible();
  await page.getByRole("button", { name: "Set up authenticator" }).click();
  await expect(page.getByText("JBSWY3DPEHPK3PXP", { exact: true })).toBeVisible();
  await page.getByLabel("Current 6-digit authenticator code").fill("123456");
  await page.getByRole("button", { name: "Enable MFA and generate recovery codes" }).click();

  await expect(page.getByRole("heading", { name: "Save your administrator recovery codes" })).toBeVisible();
  await expect(page.getByText("A1B2-C3D4-E5F6-0708")).toBeVisible();
  await page.getByRole("button", { name: /I have saved my codes/i }).click();
  await expect(page).toHaveURL(/\/account$/);
});
