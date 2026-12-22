import { expect, test } from "@playwright/test";

const API = "**/api/v1/**";
const SERVICE_ID = "64b000000000000000000001";
const CUSTOMER = {
  _id: "64b000000000000000000002",
  name: "Test Customer",
  email: "customer@example.test",
  role: "customer"
};

const service = {
  _id: SERVICE_ID,
  title: "Home plumbing repair",
  description: "Professional repair for leaking taps and household plumbing.",
  durationMinutes: 30,
  priceAmount: 1200,
  currency: "INR",
  status: "active",
  category: { name: "Plumbing", slug: "plumbing" },
  provider: { name: "Test Provider" }
};

function nextDayAtTen(from) {
  const start = new Date(from);
  start.setHours(10, 0, 0, 0);
  return start;
}

async function mockMarketplaceApi(page, { authenticated = false, bookingConflict = false, bookingAmbiguousFailure = false } = {}) {
  let bookingAttempts = 0;
  const bookingKeys = [];
  await page.route(API, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace("/api/v1", "");

    if (path === "/auth/refresh" && request.method() === "POST") {
      if (authenticated) {
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({ success: true, data: { user: CUSTOMER, accessToken: "playwright-access-token" } })
        });
      }
      return route.fulfill({
        status: 401,
        contentType: "application/json",
        body: JSON.stringify({ success: false, message: "No active session." })
      });
    }

    if (path === "/categories" && request.method() === "GET") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: { categories: [{ _id: "64b000000000000000000003", name: "Plumbing", slug: "plumbing" }] } })
      });
    }

    if (path === "/services" && request.method() === "GET") {
      const q = url.searchParams.get("q") || "";
      const filtered = q ? [service].filter((item) => item.title.toLowerCase().includes(q.toLowerCase())) : [service];
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: { services: filtered, pagination: { page: 1, limit: 12, total: filtered.length, totalPages: filtered.length ? 1 : 0 } } })
      });
    }

    if (path === `/services/${SERVICE_ID}` && request.method() === "GET") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: { service } })
      });
    }

    if (path === "/availability" && request.method() === "GET") {
      const from = url.searchParams.get("from");
      const start = nextDayAtTen(from);
      const slots = [0, 1].map((index) => ({
        _id: `64b00000000000000000001${index}`,
        startAt: new Date(start.getTime() + index * 15 * 60 * 1000).toISOString(),
        endAt: new Date(start.getTime() + (index + 1) * 15 * 60 * 1000).toISOString()
      }));
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: { slots } })
      });
    }

    if (path === "/bookings" && request.method() === "POST") {
      bookingAttempts += 1;
      bookingKeys.push(request.headers()["idempotency-key"]);
      if (bookingAmbiguousFailure && bookingAttempts === 1) {
        return route.fulfill({
          status: 502,
          contentType: "application/json",
          body: JSON.stringify({ success: false, message: "Temporary gateway timeout." })
        });
      }
      if (bookingConflict && bookingAttempts === 1) {
        return route.fulfill({
          status: 409,
          contentType: "application/json",
          body: JSON.stringify({ success: false, message: "The selected time is no longer available. Please choose another slot." })
        });
      }
      return route.fulfill({
        status: 201,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: { booking: { _id: "64b000000000000000000004", status: "pending" } } })
      });
    }

    if (path === "/bookings/mine" && request.method() === "GET") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: { bookings: [], pagination: { page: 1, limit: 30, total: 0, totalPages: 0 } } })
      });
    }

    return route.fulfill({
      status: 404,
      contentType: "application/json",
      body: JSON.stringify({ success: false, message: `Unexpected API request: ${request.method()} ${path}` })
    });
  });

  // Keep the authenticated UI tests deterministic without requiring a live Socket.IO server.
  await page.route("**/socket.io/**", (route) => route.abort());
  return { bookingKeys };
}

test("customer can browse and search approved services", async ({ page }) => {
  await mockMarketplaceApi(page);
  await page.goto("/services");

  await expect(page.getByRole("heading", { name: "Find the right help for your next task." })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Home plumbing repair" })).toBeVisible();

  await page.getByPlaceholder("e.g. plumbing, home cleaning").fill("plumbing");
  await page.getByRole("button", { name: "Search" }).click();

  await expect(page.getByRole("heading", { name: "Home plumbing repair" })).toBeVisible();
  await expect(page.getByText("1 approved listings")).toBeVisible();
});

test("signed-in customer can request an available service booking", async ({ page }) => {
  const api = await mockMarketplaceApi(page, { authenticated: true });
  await page.goto(`/services/${SERVICE_ID}`);

  await expect(page.getByRole("heading", { name: "Home plumbing repair" })).toBeVisible();
  const slot = page.getByRole("button", { name: /10:00/ });
  await expect(slot).toBeVisible();
  await slot.click();
  await page.getByRole("button", { name: "Request booking" }).click();

  await expect(page).toHaveURL(/\/account\/bookings$/);
  await expect(page.getByRole("heading", { name: "My bookings" })).toBeVisible();
  await expect(page.getByText("No bookings yet.")).toBeVisible();
  expect(api.bookingKeys).toHaveLength(1);
  expect(api.bookingKeys[0]).toMatch(/^[A-Za-z0-9-]{36}$/);
});

test("booking conflict is shown and the customer can retry with the same idempotency key", async ({ page }) => {
  const api = await mockMarketplaceApi(page, { authenticated: true, bookingConflict: true });
  await page.goto(`/services/${SERVICE_ID}`);

  await page.getByRole("button", { name: /10:00/ }).click();
  await page.getByRole("button", { name: "Request booking" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /selected time is no longer available/i })).toBeVisible();

  await page.getByRole("button", { name: /10:00/ }).click();
  await page.getByRole("button", { name: "Request booking" }).click();
  await expect(page).toHaveURL(/\/account\/bookings$/);
  expect(api.bookingKeys).toHaveLength(2);
  expect(api.bookingKeys[0]).toBe(api.bookingKeys[1]);
});

test("booking retry after a page reload reuses the original idempotency key", async ({ page }) => {
  const api = await mockMarketplaceApi(page, { authenticated: true, bookingAmbiguousFailure: true });
  await page.goto(`/services/${SERVICE_ID}`);

  await page.getByRole("button", { name: /10:00/ }).click();
  await page.getByRole("button", { name: "Request booking" }).click();
  await expect(page.getByRole("alert").filter({ hasText: /temporary gateway timeout/i })).toBeVisible();
  const originalKey = api.bookingKeys[0];

  await page.reload();
  await page.getByRole("button", { name: /10:00/ }).click();
  await page.getByRole("button", { name: "Request booking" }).click();
  await expect(page).toHaveURL(/\/account\/bookings$/);
  expect(api.bookingKeys).toHaveLength(2);
  expect(api.bookingKeys[1]).toBe(originalKey);
});
