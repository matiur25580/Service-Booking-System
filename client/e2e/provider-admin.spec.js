import { expect, test } from "@playwright/test";

const API = "**/api/v1/**";
const PROVIDER = { _id: "64b000000000000000000011", name: "Test Provider", email: "provider@example.test", role: "provider" };
const ADMIN = { _id: "64b000000000000000000012", name: "Test Admin", email: "admin@example.test", role: "admin" };
const CATEGORY = { _id: "64b000000000000000000013", name: "Plumbing", slug: "plumbing" };
const SERVICE_ID = "64b000000000000000000014";
const BOOKING_ID = "64b000000000000000000015";

const activeService = {
  _id: SERVICE_ID,
  title: "Approved plumbing service",
  description: "Reliable plumbing repairs for homes and small businesses.",
  priceAmount: 1200,
  currency: "INR",
  durationMinutes: 30,
  status: "active",
  category: CATEGORY
};

const pendingService = {
  ...activeService,
  _id: "64b000000000000000000016",
  title: "New plumbing inspection",
  status: "pending_review",
  provider: PROVIDER
};

const booking = {
  _id: BOOKING_ID,
  service: activeService,
  customer: { name: "Test Customer" },
  provider: PROVIDER,
  startAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
  priceAmount: 1200,
  currency: "INR",
  status: "pending"
};

async function installRoleApi(page, role, options = {}) {
  const user = role === "admin" ? ADMIN : PROVIDER;
  let serviceCreated = false;
  let bookingStatus = "pending";
  let serviceApproved = false;
  let availabilityCreated = false;

  await page.route(API, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace("/api/v1", "");
    const method = request.method();
    const json = (status, payload) => route.fulfill({
      status,
      contentType: "application/json",
      body: JSON.stringify(payload)
    });

    if (path === "/auth/refresh" && method === "POST") {
      return json(200, { success: true, data: { user, accessToken: `pw-${role}-token` } });
    }
    if (path === "/categories" && method === "GET") {
      return json(200, { success: true, data: { categories: [CATEGORY] } });
    }
    if (path === "/services/mine" && method === "GET") {
      return json(200, { success: true, data: { services: serviceCreated ? [{ ...pendingService }] : [activeService] } });
    }
    if (path === "/bookings/mine" && method === "GET") {
      return json(200, { success: true, data: { bookings: [{ ...booking, status: bookingStatus }] } });
    }
    if (path === "/services" && method === "POST") {
      serviceCreated = true;
      return json(201, { success: true, message: "Service submitted for admin review.", data: { service: pendingService } });
    }
    if (path === "/availability" && method === "POST") {
      availabilityCreated = true;
      return json(201, { success: true, message: "Availability slots created.", data: { createdCount: 4, slotMinutes: 15 } });
    }
    if (path === `/bookings/${BOOKING_ID}/status` && method === "PATCH") {
      bookingStatus = JSON.parse(request.postData() || "{}").status;
      return json(200, { success: true, message: "Booking status updated.", data: { booking: { ...booking, status: bookingStatus } } });
    }
    if (path === "/admin/dashboard" && method === "GET") {
      return json(200, {
        success: true,
        data: {
          stats: { totalUsers: 4, customers: 2, providers: 1, activeServices: serviceApproved ? 2 : 1, pendingServices: serviceApproved ? 0 : 1, totalBookings: 1, pendingBookings: 1, completedBookings: 0, totalReviews: 0, averageRating: 0 },
          recentBookings: [{ ...booking, status: bookingStatus }],
          pendingServiceList: serviceApproved ? [] : [{ ...pendingService, provider: PROVIDER, category: CATEGORY }]
        }
      });
    }
    if (path === "/admin/audit-logs" && method === "GET") {
      return json(200, { success: true, data: { logs: serviceApproved ? [{ _id: "64b000000000000000000017", action: "service.approved", actor: ADMIN, metadata: { serviceTitle: pendingService.title }, createdAt: new Date().toISOString() }] : [] } });
    }
    if (path === `/services/${pendingService._id}/moderation` && method === "PATCH") {
      serviceApproved = JSON.parse(request.postData() || "{}").status === "active";
      return json(200, { success: true, message: "Service approved and published.", data: { service: { ...pendingService, status: "active" } } });
    }
    return json(404, { success: false, message: `Unexpected API request: ${method} ${path}` });
  });

  await page.route("**/socket.io/**", (route) => route.abort());
}

test("provider submits a service for admin review", async ({ page }) => {
  await installRoleApi(page, "provider");
  await page.goto("/provider");

  await expect(page.getByRole("heading", { name: "Provider workspace" })).toBeVisible();
  await page.getByLabel("Service title").fill("New plumbing inspection");
  await page.getByLabel("Description").fill("A detailed inspection service for residential plumbing systems.");
  await page.getByLabel("Category").selectOption(CATEGORY._id);
  await page.getByRole("button", { name: "Submit service for review" }).click();

  await expect(page.getByRole("status")).toContainText("submitted for admin review");
  await expect(page.getByText("New plumbing inspection")).toBeVisible();
});

test("provider publishes availability and confirms a customer booking", async ({ page }) => {
  await installRoleApi(page, "provider");
  await page.goto("/provider");

  await expect(page.getByRole("heading", { name: "Publish availability" })).toBeVisible();
  await page.getByLabel("Active service").selectOption(SERVICE_ID);
  await page.getByRole("button", { name: "Publish availability" }).click();
  await expect(page.getByRole("status")).toContainText("Availability slots created");

  await expect(page.getByRole("heading", { name: "Customer bookings" })).toBeVisible();
  await page.getByRole("button", { name: "Confirm booking" }).click();
  await expect(page.getByRole("status")).toContainText("Booking status updated");
  await expect(page.getByText("confirmed", { exact: true })).toBeVisible();
});

test("admin approves a pending service and sees the audit entry", async ({ page }) => {
  await installRoleApi(page, "admin");
  await page.goto("/admin");

  await expect(page.getByRole("heading", { name: "Admin dashboard" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "New plumbing inspection" })).toBeVisible();
  await page.getByRole("button", { name: "Approve" }).click();

  await expect(page.getByText("Service approved and published.")).toBeVisible();
  await expect(page.getByText("service approved", { exact: true })).toBeVisible();
  await expect(page.getByText("No services are waiting for review.")).toBeVisible();
});
