import { describe, expect, it } from "@jest/globals";
import { reviewCreateSchema, reviewListSchema } from "../src/validators/review.validators.js";

const validId = "507f1f77bcf86cd799439011";
const context = { params: {}, query: {} };

describe("review request validation", () => {
  it("accepts a valid ObjectId and rating from one to five", () => {
    const result = reviewCreateSchema.safeParse({
      ...context,
      body: { bookingId: validId, rating: 5, comment: "Excellent service." }
    });
    expect(result.success).toBe(true);
  });

  it("rejects malformed booking identifiers", () => {
    const result = reviewCreateSchema.safeParse({
      ...context,
      body: { bookingId: "not-an-object-id", rating: 5 }
    });
    expect(result.success).toBe(false);
  });

  it("rejects ratings outside the one-to-five integer range", () => {
    for (const rating of [0, 6, 3.5, "5"]) {
      const result = reviewCreateSchema.safeParse({
        ...context,
        body: { bookingId: validId, rating }
      });
      expect(result.success).toBe(false);
    }
  });

  it("defaults an omitted comment to an empty string", () => {
    const result = reviewCreateSchema.safeParse({
      ...context,
      body: { bookingId: validId, rating: 4 }
    });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.body.comment).toBe("");
  });

  it("rejects comments longer than one thousand characters", () => {
    const result = reviewCreateSchema.safeParse({
      ...context,
      body: { bookingId: validId, rating: 4, comment: "x".repeat(1001) }
    });
    expect(result.success).toBe(false);
  });

  it("requires a service or provider filter and applies pagination defaults", () => {
    const missingFilter = reviewListSchema.safeParse({ body: {}, params: {}, query: {} });
    expect(missingFilter.success).toBe(false);

    const valid = reviewListSchema.safeParse({
      body: {},
      params: {},
      query: { serviceId: validId }
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.query.page).toBe(1);
      expect(valid.data.query.limit).toBe(10);
    }
  });
});
