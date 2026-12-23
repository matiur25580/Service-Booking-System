import { describe, expect, it } from "@jest/globals";
import {
  serviceCreateSchema,
  serviceListSchema,
  serviceModerationSchema,
  serviceUpdateSchema
} from "../src/validators/service.validators.js";

const validService = {
  title: "Residential plumbing repair",
  description: "Professional plumbing repair for common residential water and pipe issues.",
  categoryId: "507f1f77bcf86cd799439011",
  priceAmount: 850,
  durationMinutes: 60
};

describe("service catalog validators", () => {
  it("accepts a valid service listing and defaults currency and images", () => {
    const result = serviceCreateSchema.safeParse({ body: validService, params: {}, query: {} });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.body.currency).toBe("INR");
      expect(result.data.body.images).toEqual([]);
    }
  });

  it("rejects invalid category IDs and out-of-range durations", () => {
    const result = serviceCreateSchema.safeParse({
      body: { ...validService, categoryId: "not-an-id", durationMinutes: 5 },
      params: {},
      query: {}
    });
    expect(result.success).toBe(false);
  });

  it("requires service duration to use 15-minute increments", () => {
    const result = serviceCreateSchema.safeParse({
      body: { ...validService, durationMinutes: 50 },
      params: {},
      query: {}
    });
    expect(result.success).toBe(false);
  });

  it("normalizes list filters and applies pagination defaults", () => {
    const result = serviceListSchema.safeParse({
      body: {},
      params: {},
      query: { page: "2", minPrice: "100", maxPrice: "900", currency: "inr", sort: "price_asc" }
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.query.page).toBe(2);
      expect(result.data.query.limit).toBe(12);
      expect(result.data.query.minPrice).toBe(100);
      expect(result.data.query.currency).toBe("INR");
    }
  });

  it("requires currency when filtering or sorting by price", () => {
    const result = serviceListSchema.safeParse({
      body: {}, params: {}, query: { minPrice: "100", sort: "price_asc" }
    });
    expect(result.success).toBe(false);
  });

  it("rejects an inverted price range", () => {
    const result = serviceListSchema.safeParse({
      body: {}, params: {}, query: { minPrice: "900", maxPrice: "100" }
    });
    expect(result.success).toBe(false);
  });

  it("requires a reason when an admin rejects a service", () => {
    const result = serviceModerationSchema.safeParse({
      body: { status: "rejected" },
      params: { id: "507f1f77bcf86cd799439011" },
      query: {}
    });
    expect(result.success).toBe(false);
  });

  it("does not allow an empty service update", () => {
    const result = serviceUpdateSchema.safeParse({
      body: {}, params: { id: "507f1f77bcf86cd799439011" }, query: {}
    });
    expect(result.success).toBe(false);
  });
});
