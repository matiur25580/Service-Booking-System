import { expect, test } from "@playwright/test";

const API = "**/api/v1/**";
const CUSTOMER = { _id: "64b000000000000000000001", name: "Session Customer", email: "session-customer@example.test", role: "customer" };
const PROVIDER = { _id: "64b000000000000000000002", name: "Session Provider", email: "session-provider@example.test", role: "provider" };

async function installSessionApi(page, role = "customer") {
  const calls = { refresh: 0, protectedTokens: [] };
  const user = role === "provider" ? PROVIDER : CUSTOMER;
  await page.route(API, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace("/api/v1", "");

    if (path === "/auth/refresh" && request.method() === "POST") {
      calls.refresh += 1;
      if (calls.refresh === 1) {
        return route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ success: false, message: "No active session." }) });
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: { user, accessToken: "fresh-access-token" } }) });
    }

    if (path === "/auth/login" && request.method() === "POST") {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: { user, accessToken: "expired-access-token" } }) });
    }

    if (["/services/mine", "/bookings/mine"].includes(path)) {
      calls.protectedTokens.push(request.headers()["authorization"] || "");
      if (request.headers()["authorization"] === "Bearer expired-access-token") {
        return route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ success: false, message: "Access token expired." }) });
      }
      if (request.headers()["authorization"] === "Bearer fresh-access-token") {
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: path === "/services/mine" ? { services: [] } : { bookings: [] } }) });
      }
    }

    if (path === "/categories" && request.method() === "GET") {
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: { categories: [] } }) });
    }

    return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ success: false, message: `Unexpected API request: ${request.method()} ${path}` }) });
  });
  await page.route("**/socket.io/**", (route) => route.abort());
  return calls;
}

async function signIn(page) {
  await page.goto("/login");
  await page.getByLabel("Email address").fill("user@example.test");
  await page.getByLabel("Password").fill("StrongPassword123");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(new RegExp("/account$"));
}

test("retries a protected request once after refreshing an expired access token", async ({ page }) => {
  const calls = await installSessionApi(page, "customer");
  await signIn(page);
  await page.getByRole("link", { name: "My bookings" }).click();
  await expect(page).toHaveURL(new RegExp("/account/bookings$"));
  await expect(page.getByRole("heading", { name: "My bookings" })).toBeVisible();
  await expect(page.getByText("No bookings yet.")).toBeVisible();
  expect(calls.refresh).toBe(2);
  const expiredRequests = calls.protectedTokens.filter((token) => token === "Bearer expired-access-token").length;
  const retriedRequests = calls.protectedTokens.filter((token) => token === "Bearer fresh-access-token").length;
  expect(expiredRequests).toBeGreaterThan(0);
  expect(retriedRequests).toBeGreaterThanOrEqual(expiredRequests);
});

test("coalesces simultaneous 401 responses into one refresh request", async ({ page }) => {
  const calls = await installSessionApi(page, "provider");
  await signIn(page);
  await page.getByRole("link", { name: "Provider workspace" }).click();
  await expect(page.getByRole("heading", { name: "Provider workspace" })).toBeVisible();
  await expect.poll(() => calls.protectedTokens.filter((token) => token === "Bearer fresh-access-token").length).toBeGreaterThan(0);
  const expiredRequests = calls.protectedTokens.filter((token) => token === "Bearer expired-access-token").length;
  const retriedRequests = calls.protectedTokens.filter((token) => token === "Bearer fresh-access-token").length;
  expect(retriedRequests).toBe(expiredRequests);
  expect(calls.refresh).toBe(2);
});
