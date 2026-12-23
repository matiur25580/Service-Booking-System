import { describe, expect, it } from "@jest/globals";
import {
  availabilityCreateSchema,
  availabilityListSchema,
  bookingCreateSchema,
  bookingStatusSchema,
  bookingListSchema,
  bookingLocationSchema
} from "../src/validators/booking.validators.js";

const futureQuarter = () => {
  const date = new Date(Date.now() + 60 * 60 * 1000);
  date.setUTCMinutes(Math.ceil(date.getUTCMinutes() / 15) * 15, 0, 0);
  return date;
};

describe("availability and booking validators", () => {
  it("accepts a future quarter-hour availability window", () => {
    const start = futureQuarter();
    const end = new Date(start.getTime() + 60 * 60 * 1000);
    const result = availabilityCreateSchema.safeParse({
      body: {
        serviceId: "507f1f77bcf86cd799439011",
        startAt: start.toISOString(),
        endAt: end.toISOString()
      },
      params: {},
      query: {}
    });
    expect(result.success).toBe(true);
  });

  it("rejects a non-aligned or non-future availability window", () => {
    const result = availabilityCreateSchema.safeParse({
      body: {
        serviceId: "507f1f77bcf86cd799439011",
        startAt: "2020-01-01T10:05:00.000Z",
        endAt: "2020-01-01T11:05:00.000Z"
      },
      params: {},
      query: {}
    });
    expect(result.success).toBe(false);
  });

  it("requires a valid service and ordered date range for public availability", () => {
    const result = availabilityListSchema.safeParse({
      body: {},
      params: {},
      query: {
        serviceId: "507f1f77bcf86cd799439011",
        from: "2027-01-01T10:00:00.000Z",
        to: "2027-01-01T09:00:00.000Z"
      }
    });
    expect(result.success).toBe(false);
  });

  it("validates booking creation payloads", () => {
    const result = bookingCreateSchema.safeParse({
      body: {
        serviceId: "507f1f77bcf86cd799439011",
        startAt: "2027-01-01T10:00:00.000Z"
      },
      params: {},
      query: {}
    });
    expect(result.success).toBe(true);
  });

  it("rejects unsupported booking status transitions at the request boundary", () => {
    const result = bookingStatusSchema.safeParse({
      body: { status: "pending" },
      params: { id: "507f1f77bcf86cd799439011" },
      query: {}
    });
    expect(result.success).toBe(false);
  });

  it("accepts valid GPS coordinates and optional accuracy", () => {
    const result = bookingLocationSchema.safeParse({
      body: { latitude: 27.5, longitude: 88.4, accuracy: 12 },
      params: { id: "507f1f77bcf86cd799439011" },
      query: {}
    });
    expect(result.success).toBe(true);
  });

  it("rejects GPS coordinates outside geographic bounds", () => {
    const result = bookingLocationSchema.safeParse({
      body: { latitude: 91, longitude: 181 },
      params: { id: "507f1f77bcf86cd799439011" },
      query: {}
    });
    expect(result.success).toBe(false);
  });

  it("applies safe booking pagination defaults", () => {
    const result = bookingListSchema.safeParse({ body: {}, params: {}, query: {} });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.query.page).toBe(1);
      expect(result.data.query.limit).toBe(12);
    }
  });
});
